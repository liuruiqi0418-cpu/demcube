import {useEffect,useMemo,useState} from 'react';
import type {ChunkObservation,ChunkRead,SparseGeographicSubcube} from './subcubeTypes';
import {domainOf} from './demRaster';

type ReadRequest=Record<string,unknown>;
interface Cached {promise:Promise<ChunkRead>;time:number;data?:ChunkRead;task?:Task;}
interface Task {priority:number;run:()=>Promise<void>;}
const cache=new Map<string,Cached>(),queue:Task[]=[];let active=0;
function pump(){while(active<2&&queue.length){queue.sort((a,b)=>b.priority-a.priority);const task=queue.shift()!;active++;void task.run().finally(()=>{active--;pump();});}}
function prune(){let cells=[...cache.values()].reduce((sum,v)=>sum+(v.data?v.data.grid.width*v.data.grid.height:0),0);for(const [key,entry] of cache){if(cache.size<=64&&cells<=2500000)break;if(entry.data){cells-=entry.data.grid.width*entry.data.grid.height;cache.delete(key);}}}
export function clearDemRasterCache(){for(const [key,value] of cache)if(value.data)cache.delete(key);}

export function requestChunkRaster(body:ReadRequest,key:string,priority=0):Promise<ChunkRead>{
  const found=cache.get(key);
  if(found&&(!found.data||Date.now()-found.time<300000)){if(found.task)found.task.priority=Math.max(found.task.priority,priority);return found.promise;}
  let resolve!:(data:ChunkRead)=>void,reject!:(error:Error)=>void;
  const promise=new Promise<ChunkRead>((yes,no)=>{resolve=yes;reject=no;});const entry:Cached={promise,time:Date.now()};cache.set(key,entry);
  const task:Task={priority,run:async()=>{
    try{
      let data:ChunkRead|undefined;
      for(let attempt=0;attempt<8;attempt++){
        const response=await fetch('/api/geographic-analysis/chunks/read',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
        if(response.status===429){await new Promise(r=>setTimeout(r,Math.min(2000,350*(attempt+1))));continue;}
        const result=await response.json();if(!response.ok)throw Error(result.error??'Raster read failed.');data=result as ChunkRead;break;
      }
      if(!data)throw Error('Raster readers are busy. Retry loading the data.');
      const g=data.grid;if(!g||data.values.length!==g.height||data.values.some(row=>row.length!==g.width)||!g.coordinates?.length)throw Error('The raster response has no valid georeferenced grid.');
      entry.data=data;entry.time=Date.now();resolve(data);prune();
    }catch(error){cache.delete(key);reject(error instanceof Error?error:Error('Raster read failed.'));}
  }};entry.task=task;queue.push(task);pump();return promise;
}

function contentKey(manifest:SparseGeographicSubcube,group:ChunkObservation,resolution:number,kind:string,deltaSha?:string){
  const hashes=group.dataset_uuids.map(id=>{const r=manifest.observations.find(o=>o.uuid===id) as {metadata_sha256?:string}|undefined;return[id,r?.metadata_sha256];}).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
  return JSON.stringify([kind,group.chunk_id,kind==='dsm'?group.observation_time:deltaSha,group.product,group.measurement,resolution,hashes,'full_context_native_average_v2']);
}
function checkGrid(data:ChunkRead,manifest:SparseGeographicSubcube,group:ChunkObservation,resolution:number){
  const chunk=manifest.chunks.features.find(c=>c.properties.chunk_id===group.chunk_id)!.properties;
  if(data.chunk_id!==group.chunk_id||data.grid.crs!==`EPSG:${chunk.source_crs}`||data.grid.resolution_m!==resolution||data.grid.bounds.some((v,i)=>Math.abs(v-chunk.bounds[i])>1e-6)
    ||Math.abs(data.grid.transform[0]-resolution)>1e-9||Math.abs(data.grid.transform[4]+resolution)>1e-9)throw Error('Observation rasters do not share the requested common Chunk grid.');
  if(data.kind==='dsm'&&(data.observation_time!==group.observation_time||JSON.stringify([...data.dataset_uuids].sort())!==JSON.stringify([...group.dataset_uuids].sort())))throw Error('The returned observation/Dataset UUIDs differ from this Manifest. Extract again before comparing.');
}
interface SceneState {owner:string;dem:Map<string,ChunkRead>;delta:Map<string,ChunkRead>;errors:Record<string,string>;completed:number;total:number;}
const empty=():SceneState=>({owner:'',dem:new Map(),delta:new Map(),errors:{},completed:0,total:0});

export function useDemScene(manifest:SparseGeographicSubcube|null,resolution:number,enabled:boolean,includeDelta:boolean,priority:number,revision:number){
  const [state,setState]=useState<SceneState>(empty);
  const owner=JSON.stringify([manifest?.manifest_id,resolution,enabled,includeDelta,priority,revision]);
  useEffect(()=>{
    if(!manifest||!enabled){setState(empty());return;}
    let live=true;
    const groups=manifest.chunk_observations;
    const deltaGroups=includeDelta?[...new Map(groups.map(g=>[g.chunk_id,g])).values()].filter(g=>manifest.evidence_assets.some(a=>a.chunk_ids.includes(g.chunk_id))):[];
    const total=groups.length+deltaGroups.length;setState({...empty(),owner,total});
    const store=(key:string,kind:'dem'|'delta',value:ChunkRead)=>{if(live)setState(old=>({...old,[kind]:new Map(old[kind]).set(key,value),completed:old.completed+1}));};
    const fail=(key:string,error:unknown)=>{if(live)setState(old=>({...old,completed:old.completed+1,errors:{...old.errors,[key]:error instanceof Error?error.message:'Raster unavailable.'}}));};
    for(const group of groups){
      const body={...group.read_request,kind:'dsm',resolution_m:resolution,masked:false,...(manifest.events.features.length===1?{version_id:manifest.events.features[0].properties.version_id}:{})};
      void requestChunkRaster(body,contentKey(manifest,group,resolution,'dsm'),priority).then(data=>{checkGrid(data,manifest,group,resolution);store(group.chunk_observation_id,'dem',data);}).catch(error=>fail(group.chunk_observation_id,error));
    }
    for(const group of deltaGroups){
      const assets=manifest.evidence_assets.filter(a=>a.chunk_ids.includes(group.chunk_id));
      if(assets.length!==1){fail('delta/'+group.chunk_id,Error('Multiple Δh evidence assets: select one event.'));continue;}
      const body={...group.read_request,kind:'delta_h',resolution_m:resolution,masked:false,...(manifest.events.features.length===1?{version_id:manifest.events.features[0].properties.version_id}:{})};
      void requestChunkRaster(body,contentKey(manifest,group,resolution,'delta_h',assets[0].sha256),priority).then(data=>{checkGrid(data,manifest,group,resolution);if(data.evidence?.[0]?.sha256!==assets[0].sha256)throw Error('The Δh evidence differs from the selected Event version.');store(group.chunk_id,'delta',data);}).catch(error=>fail('delta/'+group.chunk_id,error));
    }
    return()=>{live=false;};
  },[manifest,manifest?.manifest_id,resolution,enabled,includeDelta,priority,revision,owner]);
  const view=state.owner===owner?state:{...empty(),total:enabled?(manifest?.chunk_observations.length??0):0};
  const domain=useMemo(()=>domainOf(view.dem.values()),[view.dem]);
  const deltaDomain=useMemo(()=>domainOf(view.delta.values()),[view.delta]);
  const deltaLimit=deltaDomain?Math.max(.1,Math.abs(deltaDomain[0]),Math.abs(deltaDomain[1])):null;
  return {...view,domain,deltaLimit,loading:view.completed<view.total};
}
export type DemScene=ReturnType<typeof useDemScene>;
