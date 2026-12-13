import {useCallback,useEffect,useRef,useState} from 'react';
import type {FeatureCollection} from 'geojson';
import GeographicMap from './GeographicMap';
import GeographicChunkCube from './GeographicChunkCube';
import GeographicDemComparison from './GeographicDemComparison';
import {useDemScene,requestChunkRaster,clearDemRasterCache} from './useDemScene';
import {paintRaster,type DemSurface,type Domain} from './demRaster';
import {request,type AreaGeometry,type Catalog,type Job} from './types';
import type {ChunkObservation,ChunkRead,GeiCatalog,GeographicSubcubeQuery,SparseGeographicSubcube,SpatialScope} from './subcubeTypes';
import './subcube.css';
import './dem-visualization.css';

const empty:FeatureCollection<AreaGeometry,{event_id:string;event_type:string;area_m2:number}>={type:'FeatureCollection',features:[]};
const number=(v:number|null|undefined)=>v==null?'—':v.toLocaleString('en-GB',{maximumFractionDigits:2});
interface Props {preset:Catalog['preset']|undefined;job:Job|null;visible:boolean;gei:GeiCatalog|null;onRegistered:()=>void;}

function RasterPreview({data,domain,deltaLimit}:{data:ChunkRead;domain:Domain|null;deltaLimit:number|null}){
  const canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const node=canvas.current;if(!node)return;
    paintRaster(node,data,domain??[data.statistics.min??0,data.statistics.max??1],'elevation',deltaLimit??10);
  },[data,domain,deltaLimit]);
  return <div className="gs-raster-result"><canvas ref={canvas} aria-label={`${data.kind} actual Chunk raster preview`}/><div><b>{data.kind==='dsm'?'ODC DSM':data.kind==='delta_h'?'Recorded signed Δh':'Event mask'}</b><p>{data.grid.width} × {data.grid.height} · {data.grid.resolution_m} m · {data.grid.crs}</p><p>Min {number(data.statistics.min)} · Max {number(data.statistics.max)} · Mean {number(data.statistics.mean)} {data.units}</p><p>{data.statistics.valid_pixels} valid cells · {data.cache.hit?'Reused cache / evidence':'Read from ODC'}</p>{data.statistics.valid_pixels===0?<p>No valid samples at this preview resolution. Try the native grid.</p>:null}<small>Transparent DSM/Δh pixels lie outside the selected event masks or are NoData.</small></div></div>;
}

function ImpactNotifications({manifest}:{manifest:SparseGeographicSubcube}){
  const alerts=manifest.impact_notifications??[];
  if(manifest.impact_notification_status==='not_configured'||!manifest.impact_notification_status)return null;
  const updates=[...new Set(alerts.map(alert=>alert.data_event_id))];
  const focus=new URLSearchParams(location.search).get('notice');
  return <section className="odc-result-card gs-impact-notices" aria-label="Impact notifications">
    <h3>Impact notifications {alerts.length>0&&<span>{alerts.length}</span>}</h3>
    {manifest.impact_notification_status==='unavailable'?<p role="status">The notification store is currently unavailable.</p>:
      !alerts.length?<p>No data-update notifications are recorded for these retrieved versions.</p>:<>
        <p><strong>Potentially Affected</strong> · The original analyses used DEM data that has since been updated. These results contain the original candidate versions and observations.</p>
        {updates.map(id=>{
          const matches=alerts.filter(alert=>alert.data_event_id===id);
          const first=matches[0];
          return <details key={id} open={id===focus||undefined}><summary>{first.simulated?'Simulated DSM Update':'DSM Update'} · {matches.length} analysis notifications</summary>
            <p>Data Event <code>{id}</code> · DSM {first.before_version_id.split(':').at(-1)} → {first.after_version_id.split(':').at(-1)}</p>
            {matches.map(alert=><p key={alert.notification_id}>Analysis Run <code>{alert.analysis_run_id}</code> · {alert.chunk_ids.length} matched Chunk{alert.chunk_ids.length===1?'':'s'}</p>)}
            <a href={`/data-events?view=geographic&mode=impact&event=${id}`}>Trace this Data Event ↗</a>
          </details>;
        })}
      </>}
  </section>;
}

export default function GeographicSubcubeWorkspace({preset,job,visible,gei,onRegistered}:Props){
  const initialized=useRef(false);
  const initialExtraction=useRef(false);
  const readRevision=useRef(0);
  const focusRevision=useRef(0);
  const [scope,setScope]=useState<SpatialScope|null>(null),[drawn,setDrawn]=useState<AreaGeometry|null>(null);
  const [years,setYears]=useState<[string,string]>(['2016','2022']),[type,setType]=useState('Construction');
  const [productType,setProductType]=useState<'DSM'|'DTM'>('DSM');
  const [manifest,setManifest]=useState<SparseGeographicSubcube|null>(null),[selected,setSelected]=useState<string|null>(null),[event,setEvent]=useState<string|null>(null);
  const [busy,setBusy]=useState(false),[registering,setRegistering]=useState(false),[drawing,setDrawing]=useState(false),[fit,setFit]=useState(0);
  const [error,setError]=useState<string|null>(null),[message,setMessage]=useState(''),[lastQuery,setLastQuery]=useState('');
  const [preview,setPreview]=useState<ChunkRead|null>(null),[reading,setReading]=useState(false),[resolution,setResolution]=useState(4);
  const [copied,setCopied]=useState(false),[download,setDownload]=useState<string|null>(null);
  const [focusedManifest,setFocusedManifest]=useState<SparseGeographicSubcube|null>(null),[focusing,setFocusing]=useState(false);
  const [surface,setSurface]=useState<DemSurface>('elevation'),[showBounds,setShowBounds]=useState(false),[showFootprints,setShowFootprints]=useState(false),[showDelta,setShowDelta]=useState(true);
  const [sceneResolution,setSceneResolution]=useState(2),[sceneRevision,setSceneRevision]=useState(0),[loadLargeScene,setLoadLargeScene]=useState(false);
  const activeManifest=event?focusedManifest:manifest;
  const canAutoLoad=(activeManifest?.chunk_observations.length??0)<=64||loadLargeScene;
  const scene=useDemScene(activeManifest,sceneResolution,visible&&canAutoLoad,showDelta,event?10:0,sceneRevision);
  useEffect(()=>{if(preset&&!initialized.current){initialized.current=true;setScope({bounds:preset.aoi_bounds,crs:preset.crs});setYears([preset.observations.find(o=>o.role==='before')?.times[0]?.slice(0,4)??'2016',preset.observations.find(o=>o.role==='after')?.times[0]?.slice(0,4)??'2022']);}},[preset]);
  useEffect(()=>{if(visible){const timer=setTimeout(()=>setFit(v=>v+1),100);return()=>clearTimeout(timer);}},[visible]);
  useEffect(()=>{if(!activeManifest){setDownload(null);return;}const url=URL.createObjectURL(new Blob([JSON.stringify(activeManifest,null,2)],{type:'application/json'}));setDownload(url);return()=>URL.revokeObjectURL(url);},[activeManifest]);
  const query:GeographicSubcubeQuery|null=scope?{spatial_scope:scope,event_time_range:years,semantic:'Building',event_type:type.split(','),selection:'all',product_type:productType}:null;
  const focusCode=event?`\n    event_ids=${JSON.stringify([event])},`:'';
  const code=query?`from Real.scripts.geographic_event_subcube import extract_geographic_event_subcube\n\narea_A = ${JSON.stringify(scope)}\n\nsubcube = extract_geographic_event_subcube(\n    spatial_scope=area_A,\n    event_time_range=(${JSON.stringify(years[0])}, ${JSON.stringify(years[1])}),\n    semantic="Building",\n    event_type=${JSON.stringify(query.event_type)},\n    product_type=${JSON.stringify(productType)},\n    selection="all",${focusCode}\n)\n`:'Loading query context…';
  useEffect(()=>setCopied(false),[code]);
  const current=activeManifest?.chunk_observations.find(o=>o.chunk_observation_id===selected)??null;
  const currentEvents=activeManifest?.events.features.filter(f=>current?.event_ids.includes(f.properties.event_id))??[];
  const currentAssets=activeManifest?.evidence_assets.filter(a=>current&&a.chunk_ids.includes(current.chunk_id)&&a.event_ids.some(id=>current.event_ids.includes(id)))??[];
  const registered=gei?.registered_runs.find(r=>r.source_job_id===job?.id);
  const runExtraction=useCallback(async (target:GeographicSubcubeQuery)=>{
    focusRevision.current++;readRevision.current++;setFocusing(false);setFocusedManifest(null);setLoadLargeScene(false);setReading(false);setBusy(true);setError(null);setManifest(null);setSelected(null);setEvent(null);setPreview(null);setDrawing(false);
    try{const value=await request<SparseGeographicSubcube>('/api/geographic-analysis/extract',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(target)});setManifest(value);setLastQuery(JSON.stringify(target));setDrawn(null);setFit(v=>v+1);}
    catch(problem){setError(problem instanceof Error?problem.message:'Extraction failed.');setManifest(null);}finally{setBusy(false);}
  },[]);
  const extract=()=>query?runExtraction(query):Promise.resolve();
  useEffect(()=>{
    if(!visible||!query||initialExtraction.current||new URLSearchParams(location.search).get('extract')!=='1')return;
    initialExtraction.current=true;
    void runExtraction(query);
  },[visible,query,runExtraction]);
  async function register(){
    if(!job)return;setRegistering(true);setError(null);setMessage('');
    try{const result=await request<{registered_event_count:number;new_event_count:number;chunk_count:number}>('/api/geographic-analysis/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({job_id:job.id})});setMessage(`${result.registered_event_count} registered Candidates · ${result.new_event_count} new identities · ${result.chunk_count} shared grid cells. Discovery was not rerun.`);onRegistered();await extract();}
    catch(problem){setError(problem instanceof Error?problem.message:'Registration failed.');}finally{setRegistering(false);}
  }
  async function selectEvent(id:string|null){
    if(id===event&&(focusedManifest||!id))return;
    const revision=++focusRevision.current;readRevision.current++;setSelected(null);setPreview(null);setReading(false);setEvent(id);setFocusedManifest(null);setError(null);
    if(!id||!manifest){setFocusing(false);setFit(v=>v+1);return;}
    setFocusing(true);
    try{const value=await request<SparseGeographicSubcube>('/api/geographic-analysis/extract',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...manifest.query,event_ids:[id]})});if(focusRevision.current===revision){setFocusedManifest(value);setFit(v=>v+1);}}
    catch(problem){if(focusRevision.current===revision)setError(problem instanceof Error?problem.message:'Cannot retrieve this Event’s DEM observations.');}
    finally{if(focusRevision.current===revision)setFocusing(false);}
  }
  function select(observation:ChunkObservation){readRevision.current++;setReading(false);setSelected(observation.chunk_observation_id);setPreview(null);}
  function selectChunk(id:string){const observation=activeManifest?.chunk_observations.find(o=>o.chunk_id===id&&o.observation_time===current?.observation_time)??activeManifest?.chunk_observations.find(o=>o.chunk_id===id);if(observation)select(observation);}
  async function read(kind:ChunkRead['kind']){
    if(!current)return;const revision=++readRevision.current;setReading(true);setError(null);setPreview(null);
    const body={...current.read_request,kind,resolution_m:resolution,masked:true,...(kind==='delta_h'&&currentAssets.length>1?{version_id:currentEvents[0]?.properties.version_id}:{})};
    try{const value=await requestChunkRaster(body,'inspector/'+crypto.randomUUID(),20);if(readRevision.current===revision)setPreview(value);}
    catch(problem){if(readRevision.current===revision)setError(problem instanceof Error?problem.message:'Chunk read failed.');}finally{if(readRevision.current===revision)setReading(false);}
  }
  const edited=manifest&&JSON.stringify(query)!==lastQuery;
  return <div className="gs-workspace" aria-label="Geographic Event Subcube workspace">
    <section className="odc-result-card gs-query"><div className="geo-card-heading"><div><p className="odc-eyebrow">STEP 2 · GEI → SHARED CHUNKS → DEM OBSERVATIONS</p><h2>Geographic Event Subcube</h2></div><div className="geo-heading-actions"><button type="button" disabled={!query||busy||registering} onClick={()=>void extract()}>{busy?'Extracting…':'Extract Subcube'}</button>{download?<a href={download} download="geographic-event-subcube.json">Download Manifest ↓</a>:null}</div></div>
      <div className="gs-query-body"><div className="gs-registration"><div><b>{gei?.event_count??0} events in GEI · {gei?.chunk_count??0} shared cells</b><p>{registered?`Displayed run is registered (${registered.event_count} Candidates).`:'The displayed detection run can be registered without rerunning Discovery.'} Registered Candidates retain their unconfirmed detection status.</p></div><button type="button" disabled={job?.status!=='completed'||registering||busy} onClick={()=>void register()}>{registering?'Registering…':registered?'Recheck registration':'Register displayed run'}</button></div>
        <fieldset disabled={busy||registering}><div className="gs-query-fields"><label>Event interval start<input aria-label="GEI event interval start" value={years[0]} onChange={e=>setYears([e.target.value,years[1]])}/></label><label>Event interval end<input aria-label="GEI event interval end" value={years[1]} onChange={e=>setYears([years[0],e.target.value])}/></label><label>Product type<select aria-label="GEI Product type" value={productType} onChange={e=>setProductType(e.target.value as 'DSM'|'DTM')}><option>DSM</option><option>DTM</option></select></label><label>Semantic<input value="Building" readOnly/></label><label>Event type<select aria-label="GEI Event Type" value={type} onChange={e=>setType(e.target.value)}><option>Construction</option><option>Demolition</option><option value="Construction,Demolition">Construction + Demolition</option></select></label></div>
        {scope&&'bounds' in scope?<div className="gs-query-fields">{['Min easting','Min northing','Max easting','Max northing'].map((name,i)=><label key={name}>{name} · {scope.crs}<input aria-label={`GEI AOI ${name}`} type="number" value={scope.bounds[i]} onChange={e=>setScope({...scope,bounds:scope.bounds.map((v,index)=>index===i?Number(e.target.value):v)})}/></label>)}</div>:<p>Using the AOI drawn on the map. Its exact WGS84 geometry is included in Query Code.</p>}</fieldset>
        <div className="gs-query-note"><span>Event interval overlap selects events. Actual DEM observation dates define Before and After.</span><button type="button" disabled={!preset||busy} onClick={()=>{if(preset)setScope({bounds:preset.aoi_bounds,crs:preset.crs});setDrawn(null);}}>Use pilot AOI</button></div>
        {edited?<p className="gs-pending" role="status">Query inputs changed. Extract again to update the Subcube.</p>:null}{message?<p className="gs-message" role="status">{message}</p>:null}{error?<p className="odc-error" role="alert">{error}</p>:null}
      </div>
    </section>
    {activeManifest&&<ImpactNotifications manifest={activeManifest}/>}
    <div className="gs-summary" aria-label="Subcube Summary"><div><span>Matched events</span><b>{activeManifest?.summary.event_count??'—'}</b></div><div><span>Spatial Chunks</span><b>{activeManifest?.summary.chunk_count??'—'}</b></div><div><span>Chunk × observation</span><b>{activeManifest?.summary.chunk_observation_count??'—'}</b></div><div><span>ODC Datasets</span><b>{activeManifest?.summary.dataset_count??'—'}</b></div><div><span>Observation dates</span><b className="gs-dates">{activeManifest?.summary.observation_times.map(t=><span key={t}>{t.slice(0,10)}</span>)??'—'}</b></div></div>
    <section className="odc-result-card gs-dem-controls" aria-label="Real DEM visualization controls"><div className="gs-dem-control-row"><label>Subcube scope<select aria-label="DEM Event scope" value={event??'all'} disabled={!manifest||busy} onChange={e=>void selectEvent(e.target.value==='all'?null:e.target.value)}><option value="all">All matching events ({manifest?.summary.event_count??0})</option>{manifest?.events.features.map(f=><option key={f.properties.event_id} value={f.properties.event_id}>{f.properties.event_type} · {number(f.properties.area_m2)} m² · {f.properties.event_id.slice(0,12)}</option>)}</select></label><label>DEM surface<select aria-label="DEM surface style" value={surface} onChange={e=>setSurface(e.target.value as DemSurface)}><option value="elevation">Real elevation</option><option value="hillshade">Real hillshade</option></select></label><label>Common read grid<select aria-label="DEM scene resolution" value={sceneResolution} onChange={e=>setSceneResolution(Number(e.target.value))}><option value="4">4 m preview</option><option value="2">2 m preview</option><option value="1">1 m native</option></select></label></div>
      <div className="gs-dem-toggles"><label><input type="checkbox" aria-label="Show DEM event footprints" checked={showFootprints} onChange={e=>setShowFootprints(e.target.checked)}/>Event footprints</label><label><input type="checkbox" aria-label="Show DEM Chunk boundaries" checked={showBounds} onChange={e=>setShowBounds(e.target.checked)}/>Chunk boundaries</label><label><input type="checkbox" aria-label="Show Event delta-h comparison" checked={showDelta} onChange={e=>setShowDelta(e.target.checked)}/>Recorded Δh comparison</label><button type="button" disabled={!activeManifest||scene.loading||focusing} onClick={()=>{clearDemRasterCache();setSceneRevision(v=>v+1);}}>Reload DEM</button></div>
      <p className="gs-dem-status" role="status">{focusing?'Selecting the Event’s registered observations…':scene.loading?`Loading real rasters: ${scene.completed} / ${scene.total}. Shared Chunk reads are queued and reused.`:scene.total?`Real DEM ready: ${scene.dem.size} observation windows${scene.delta.size?` + ${scene.delta.size} recorded Δh windows`:''} · ${sceneResolution} m common grid.`:'Extract a Subcube, then select an Event or inspect all matching observations.'}</p>
      {!canAutoLoad&&activeManifest?<button type="button" onClick={()=>setLoadLargeScene(true)}>Load all {activeManifest.chunk_observations.length} DEM windows</button>:null}
      {Object.keys(scene.errors).length?<details className="gs-raster-errors" open><summary>{Object.keys(scene.errors).length} raster windows unavailable</summary>{Object.entries(scene.errors).map(([id,text])=><p key={id}>{id}: {text}</p>)}</details>:null}
    </section>
    <GeographicDemComparison manifest={activeManifest} scene={scene} surface={surface} footprints={showFootprints} showDelta={showDelta}/>
    <section className="odc-result-card gs-spatial"><div className="gs-map-panel"><div className="gs-panel-heading"><div><small>EXACT EVENTS + SELECTED SPATIAL CELLS</small><h3>Geographic footprints</h3></div><div><button type="button" aria-pressed={drawing} disabled={busy} onClick={()=>setDrawing(v=>!v)}>{drawing?'Cancel drawing':'Draw AOI'}</button><button type="button" onClick={()=>setFit(v=>v+1)}>Fit chunks</button></div></div>
      <GeographicMap events={manifest?.events??empty} chunks={activeManifest?.chunks} showChunks={showBounds} aoi={drawn??manifest?.aoi.geometry??preset?.aoi??null} alphaearth={empty} osm={empty} selected={event} selectedChunk={current?.chunk_id} focus={null} fit={fit} basemap showAlphaearth={false} showOsm={false} onSelect={id=>void selectEvent(id)} onSelectChunk={selectChunk} drawing={drawing} onAoi={geometry=>{setScope(geometry);setDrawn(geometry);setDrawing(false);}} onDrawEnd={()=>setDrawing(false)}/>
      <div className="gs-map-legend"><span><i style={{background:'#09876d'}}/>Construction</span><span><i style={{background:'#cf6a3d'}}/>Demolition</span>{showBounds?<span><i className="gs-chunk-key"/>Selected grid cells</span>:null}<span>Solid frame: query AOI</span></div>
      {!manifest?<p className="gs-caption">Choose an AOI and event window, then extract registered events and their observations.</p>:manifest.summary.event_count===0?<p className="gs-empty" role="status">No registered events match this query. No Chunks or time volumes are shown.</p>:<p className="gs-caption">{number(activeManifest?.summary.event_mask_area_m2??manifest.summary.event_mask_area_m2)} m² of exact event masks · {number(activeManifest?.summary.selected_chunk_area_m2??manifest.summary.selected_chunk_area_m2)} m² in selected grid cells. The whole cell is not a change footprint.</p>}
    </div></section>
    <details className="odc-result-card gs-cube-extra"><summary>3D Subcube <span>Optional spatial and temporal overview</span></summary><GeographicChunkCube manifest={activeManifest} selected={selected} onSelect={select} scene={scene} surface={surface} showBounds={showBounds} showFootprints={showFootprints}/></details>
    {activeManifest?<details className="odc-result-card gs-chunk-extra"><summary>Chunk data and provenance</summary><section className="gs-inspector"><div className="gs-observation-list"><div className="gs-panel-heading"><h3>Chunk observations</h3><small>{activeManifest.chunk_observations.length} unique volumes</small></div><div>{activeManifest.chunk_observations.map(o=><button type="button" key={o.chunk_observation_id} aria-pressed={o.chunk_observation_id===selected} aria-label={`Inspect Chunk ${o.chunk_id} at ${o.observation_time.slice(0,10)}`} onClick={()=>select(o)}><b>{o.chunk_id}</b><span>{o.observation_time.slice(0,10)} · {o.event_ids.length} events · {o.dataset_uuids.length} Datasets</span></button>)}</div></div>
      <div className="gs-observation-detail" aria-label="Geographic Chunk details">{current?<><div className="gs-panel-heading"><h3>Chunk / observation provenance</h3><button type="button" onClick={()=>{setSelected(null);setPreview(null);}}>Clear selection</button></div><dl><dt>Chunk ID</dt><dd><code>{current.chunk_id}</code></dd><dt>Actual observation</dt><dd>{current.observation_time}</dd><dt>Product / measurement</dt><dd>{current.product} / {current.measurement}</dd><dt>ODC Dataset UUIDs</dt><dd>{current.dataset_uuids.map(id=><code key={id}>{id}</code>)}</dd><dt>Event IDs</dt><dd>{current.event_ids.map(id=><button className="gs-event-link" type="button" key={id} onClick={()=>void selectEvent(id)}>{id}</button>)}</dd><dt>Mask references</dt><dd><details><summary>{current.mask_ids.length} exact event/Chunk masks in Manifest</summary>{current.mask_ids.map(id=><code key={id}>{id}</code>)}</details></dd><dt>Δh references</dt><dd>{currentAssets.map(a=><div key={a.asset_id}><code>{a.asset_id}</code><span>{a.definition}</span><code>Analysis {a.analysis_run_id}</code></div>)}</dd><dt>Provenance</dt><dd>PostgreSQL GEI → shared 256 m grid → registered ODC observations. Footprint intersection links sources; it is not per-pixel source attribution.</dd></dl>
        <details className="gs-source-details"><summary>Original Raster references and event intervals</summary>{activeManifest.observations.filter(r=>current.dataset_uuids.includes(r.uuid)).map(r=><article key={r.uuid}><b>{r.uuid}</b><code>{r.measurement_reference.path}</code><span>{r.source_crs} · {r.native_resolution_m} m · {r.vertical_reference}</span></article>)}{currentEvents.map(f=><article key={f.properties.event_id}><b>{f.properties.event_id}</b><span>{f.properties.event_time_start} → {f.properties.event_time_end}</span><span>{f.properties.method} · {f.properties.detection_status}</span></article>)}</details>
        <div className="gs-read-controls"><label>Read grid<select aria-label="Geographic Chunk read resolution" value={resolution} onChange={e=>setResolution(Number(e.target.value))}><option value="4">4 m preview</option><option value="2">2 m</option><option value="1">1 m native</option></select></label>{(['dsm','delta_h','mask'] as const).map(kind=><button type="button" key={kind} disabled={reading} onClick={()=>void read(kind)}>{kind==='dsm'?'Read DSM':kind==='delta_h'?'Read Δh':'Read Mask'}</button>)}</div>{reading?<p role="status">Reading the selected Chunk…</p>:preview?<RasterPreview data={preview} domain={scene.domain} deltaLimit={scene.deltaLimit}/>:<p className="gs-caption">Read only this cell on demand. Shared DSM cache entries are independent of Event IDs.</p>}
      </>:<div className="gs-empty">Select a Chunk in the map, a time volume in the cube, or an observation in the list.</div>}</div>
    </section></details>:null}
    <section className="odc-result-card gs-code"><div className="geo-card-heading"><div><p className="odc-eyebrow">GEI-BASED RETRIEVAL · NO DISCOVERY RERUN</p><h2>Query Code</h2></div><button type="button" onClick={()=>{void navigator.clipboard.writeText(code).then(()=>setCopied(true),()=>setCopied(false));}}>{copied?'Copied':'Copy code'}</button></div><pre><code>{code}</code></pre><p>Manifest normalizes {activeManifest?.summary.dataset_window_count??'—'} Dataset windows across {activeManifest?.summary.event_count??'—'} events. Event masks stay separate from spatial context. The current registered inputs are DSM; no DTM association is invented.</p>{activeManifest?.summary.data_coverage_by_time.map(c=><p key={c.observation_time}>DSM window coverage {c.observation_time.slice(0,10)}: {number(c.area_m2)} m² from indexed footprints. Valid pixels are checked on read.</p>)}</section>
  </div>;
}
