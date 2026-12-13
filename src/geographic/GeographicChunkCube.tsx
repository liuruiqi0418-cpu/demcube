import {useMemo,useRef,useState} from 'react';
import {layerProjection,shadeColor} from '../dataEvents/subcubeLayers';
import {boundsOf,rectangle} from '../dataEvents/types';
import type {ChunkObservation,SparseGeographicSubcube} from './subcubeTypes';
import type {DemScene} from './useDemScene';
import {rasterTexture,observationLabel,elevationGradient,type DemSurface} from './demRaster';

interface Props {manifest:SparseGeographicSubcube|null;selected:string|null;onSelect:(observation:ChunkObservation)=>void;scene?:DemScene;surface?:DemSurface;showBounds?:boolean;showFootprints?:boolean;}
export default function GeographicChunkCube({manifest,selected,onSelect,scene,surface='elevation',showBounds=false,showFootprints=true}:Props){
  const [angle,setAngle]=useState(-28),[tilt,setTilt]=useState(34),[thickness,setThickness]=useState(22),[gap,setGap]=useState(180);
  const drag=useRef<{x:number;y:number;angle:number;tilt:number;moved:boolean}|null>(null),suppressClick=useRef(false);
  const groups=manifest?.chunk_observations??[],times=manifest?.axes.observation_times??[];
  const chunks=useMemo(()=>new Map(manifest?.chunks.features.map(f=>[f.properties.chunk_id,f])??[]),[manifest]);
  const textures=useMemo(()=>new Map(scene?.domain?[...scene.dem].map(([id,data])=>[id,rasterTexture(data,scene.domain!,surface)]):[]),[scene?.dem,scene?.domain,surface]);
  const boxes=[...chunks.values()].map(f=>boundsOf(f.geometry));
  const extent=boxes.length?rectangle([Math.min(...boxes.map(b=>b[0])),Math.min(...boxes.map(b=>b[1])),Math.max(...boxes.map(b=>b[2])),Math.max(...boxes.map(b=>b[3]))]):null;
  const projection=extent?layerProjection(extent,angle,tilt,0,500,0):null;
  const milliseconds=times.map(Date.parse),low=Math.min(...milliseconds),high=Math.max(...milliseconds);
  const z=(time:string)=>(Date.parse(time)-low)/Math.max(1,high-low)*gap;
  const vertices=projection?groups.flatMap(g=>{const geometry=chunks.get(g.chunk_id)!.geometry;const rings=geometry.type==='Polygon'?geometry.coordinates:geometry.coordinates.flat();return rings.flatMap(r=>r.flatMap(p=>[projection.point(p,z(g.observation_time)),projection.point(p,z(g.observation_time)+thickness)]));}):[];
  const xs=vertices.map(p=>p[0]),ys=vertices.map(p=>p[1]);
  const width=720,height=570;
  const scale=vertices.length?Math.min(610/(Math.max(...xs)-Math.min(...xs)),420/(Math.max(...ys)-Math.min(...ys))):1;
  const tx=width/2-(Math.min(...xs)+Math.max(...xs))/2*scale,ty=height/2-(Math.min(...ys)+Math.max(...ys))/2*scale;
  function reset(){setAngle(-28);setTilt(34);setThickness(22);setGap(180);}
  return <section className="gs-cube" aria-label="Geographic Event sparse observation cube"><div className="gs-panel-heading"><div><small>X / Y / OBSERVATION TIME</small><h3>Sparse DEM Subcube</h3></div><button type="button" onClick={reset}>Fit cube</button></div>
    {!groups.length||!projection?<div className="gs-empty">Run extraction to show registered event-related Chunks at their actual observation times.</div>:<>
      <svg viewBox={`0 0 ${width} ${height}`} className="gs-cube-svg" role="group" aria-label="Geographic sparse Chunk volumes" data-chunk-count={chunks.size} data-observation-count={times.length} data-elevation-domain={JSON.stringify(scene?.domain??null)} data-real-raster-count={textures.size} data-surface={surface}
        onPointerDown={e=>{suppressClick.current=false;drag.current={x:e.clientX,y:e.clientY,angle,tilt,moved:false};}}
        onPointerMove={e=>{const d=drag.current;if(!d||!(e.buttons&1))return;if(Math.hypot(e.clientX-d.x,e.clientY-d.y)>5)d.moved=true;if(d.moved){setAngle(d.angle+(e.clientX-d.x)*.35);setTilt(Math.max(15,Math.min(65,d.tilt+(e.clientY-d.y)*.2)));}}}
        onPointerUp={()=>{suppressClick.current=drag.current?.moved??false;drag.current=null;}}
        onPointerLeave={()=>{if(drag.current?.moved)suppressClick.current=true;drag.current=null;}}>
        <g transform={`translate(${tx} ${ty}) scale(${scale})`}>
          {[...groups].sort((a,b)=>Date.parse(a.observation_time)-Date.parse(b.observation_time)||((chunks.get(b.chunk_id)!.properties.grid_y-chunks.get(a.chunk_id)!.properties.grid_y))).map(g=>{
            const geometry=chunks.get(g.chunk_id)!.geometry,bottom=z(g.observation_time),top=bottom+thickness,active=selected===g.chunk_observation_id;
            const image=textures.get(g.chunk_observation_id),quad=image?.coordinates.map(p=>projection.point(p,top));
            const masks=manifest!.event_masks.features.filter(f=>f.properties.chunk_id===g.chunk_id&&g.event_ids.includes(f.properties.event_id));
            return <g key={g.chunk_observation_id} className={`gs-volume ${active?'selected':''}`} role="button" tabIndex={0} aria-pressed={active}
              aria-label={`Select Chunk ${g.chunk_id} at ${g.observation_time.slice(0,10)}`} data-chunk-id={g.chunk_id} data-observation-time={g.observation_time} data-raster-status={image?'loaded':scene?.errors[g.chunk_observation_id]?'error':'loading'}
              onClick={()=>{if(!suppressClick.current)onSelect(g);}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(g);}}}>
              <title>{g.chunk_id} · {g.observation_time.slice(0,10)} · {g.event_ids.length} events · {g.dataset_uuids.length} Datasets</title>
              {projection.sides(geometry,bottom,top).map((f,i)=><path key={i} d={f.path} fill={shadeColor(active?'#d1b489':'#bdcbbb',f.shade)} stroke={showBounds?'#506856':'#879a87'} strokeWidth={showBounds?1:.35}/>)}
              <path d={projection.path(geometry,top)} fill={image?'#e9eee6':'#e5eae7'} fillRule="evenodd" stroke="none"/>
              {image&&quad?<g clipPath={`url(#gs-raster-${g.chunk_observation_id})`}><defs><clipPath id={`gs-raster-${g.chunk_observation_id}`}><path d={projection.path(geometry,top)}/></clipPath></defs><image className="gs-dem-texture" data-observation-id={g.chunk_observation_id} href={image.url} width={image.width} height={image.height} preserveAspectRatio="none" style={{imageRendering:'pixelated'}} transform={`matrix(${(quad[1][0]-quad[0][0])/image.width} ${(quad[1][1]-quad[0][1])/image.width} ${(quad[3][0]-quad[0][0])/image.height} ${(quad[3][1]-quad[0][1])/image.height} ${quad[0][0]} ${quad[0][1]})`}/></g>:null}
              {showFootprints?masks.map(mask=><g className="gs-dem-event-overlay" key={mask.properties.mask_id}><path d={projection.path(mask.geometry,top+.1)} fill="none" stroke="#244237" strokeWidth="1.5"/><path d={projection.path(mask.geometry,top+.1)} fill="none" stroke="#ffdc83" strokeWidth=".7"/></g>):null}
              {active||showBounds?<path d={projection.path(geometry,top)} fill="none" stroke={active?'#b77015':'#526f59'} strokeWidth={active?2.5:.9}/>:null}
            </g>;
          })}
        </g>
        <text x="18" y="28" className="gs-axis-label">Time ↑</text>
        {times.map((time,i)=>{const y=ty-(z(time)+thickness)*scale;return <g key={time} data-time-layer={time}><rect x="12" y={y-15} width="114" height="23" rx="4" fill="#f6f9f4"/><rect x="18" y={y-8} width="8" height="8" fill={i?'#438a72':'#426f9b'}/><text x="32" y={y} className="gs-axis-label">{time.slice(0,10)}</text></g>;})}
        <text x="360" y="550" textAnchor="middle" className="gs-axis-label">Easting / Northing · shared 256 m cells</text>
      </svg>
      <div className="gs-cube-controls"><label>Thickness<input aria-label="Geographic Chunk thickness" type="range" min="8" max="38" value={thickness} onChange={e=>setThickness(Number(e.target.value))}/></label><label>Time separation<input aria-label="Geographic time separation" type="range" min="90" max="260" value={gap} onChange={e=>setGap(Number(e.target.value))}/></label></div>
      {scene?.domain?<div className="gs-surface-legend"><span>{surface==='elevation'?`${scene.domain[0].toFixed(2)} m`:'Dark'}</span><i style={{background:surface==='elevation'?elevationGradient:'linear-gradient(90deg,#232323,#fff)'}}/><span>{surface==='elevation'?`${scene.domain[1].toFixed(2)} m`:'Bright'}</span><small>{surface==='elevation'?'Shared elevation scale across both epochs':'Fixed hillshade: azimuth 315°, altitude 45°, z factor 1'}</small></div>:null}
      <div className="gs-observation-roles">{times.map(time=><span key={time}>{observationLabel(manifest!,time)}</span>)}</div>
      <p className="gs-caption">Surfaces show real ODC DEM pixels. Amber outlines mark event footprints, not the entire cell. Gray gaps indicate missing/NoData samples or data still loading. Time separation and thickness are display settings, not elevation or Δh.</p>
    </>}
  </section>;
}
