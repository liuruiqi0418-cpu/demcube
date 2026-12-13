import {useMemo,useRef,useState} from "react";
import type {PointerEvent} from "react";
import type {Aoi} from "./types";
import {boundsOf,rectangle} from "./types";
import type {HeightComparison,HeightData} from "./heightTypes";
import {layerProjection,shadeColor} from "./subcubeLayers";
import "./subcube.css";

interface Props {data:HeightData;selected:string|null;onSelect:(comparison:HeightComparison)=>void;}
interface ChangedChunk {key:string;chunkId:string;time:number;geometry:Aoi;comparisons:HeightComparison[];}
const number=(value:number|null|undefined)=>value==null?"—":value.toLocaleString("en-GB",{maximumFractionDigits:2});

export default function HeightChunkCube({data,selected,onSelect}:Props){
  const chunks=useMemo(()=>{
    const groups=new Map<string,ChangedChunk>();
    for(const comparison of data.comparisons){
      if(comparison.status!=="complete"||!comparison.has_height_change_in_aoi)continue;
      const feature=data.affected_chunks.features.find(f=>f.properties.chunk_id===comparison.chunk_id&&f.properties.action_id===comparison.action_id);
      if(!feature)continue;
      const key=`${comparison.import_event_id}/${comparison.chunk_id}`;
      if(!groups.has(key))groups.set(key,{key,chunkId:comparison.chunk_id,time:Date.parse(comparison.event_time),geometry:feature.geometry,comparisons:[]});
      groups.get(key)!.comparisons.push(comparison);
    }
    return [...groups.values()].sort((a,b)=>a.time-b.time||a.chunkId.localeCompare(b.chunkId));
  },[data]);
  const [angle,setAngle]=useState(-28),[tilt,setTilt]=useState(34),[thickness,setThickness]=useState(22),[zoom,setZoom]=useState(1);
  const drag=useRef<{x:number;y:number;angle:number;tilt:number;moved:boolean}|null>(null),suppressClick=useRef(false);
  const allBounds=chunks.map(chunk=>boundsOf(chunk.geometry));
  const extent=allBounds.length?rectangle([Math.min(...allBounds.map(b=>b[0])),Math.min(...allBounds.map(b=>b[1])),Math.max(...allBounds.map(b=>b[2])),Math.max(...allBounds.map(b=>b[3]))]):null;
  const times=[...new Set(chunks.map(chunk=>chunk.time))];
  const step=Math.min(thickness+18,220/Math.max(1,times.length-1));
  const depth=times.length>1?Math.min(thickness,step*.7):thickness;
  const height=Math.max(460,(times.length-1)*step+depth+340);
  const projection=extent?layerProjection(extent,angle,tilt,0,560,0):null;
  const vertices=projection?chunks.flatMap(chunk=>{
    const rings=chunk.geometry.type==="Polygon"?chunk.geometry.coordinates:chunk.geometry.coordinates.flat();
    const bottom=times.indexOf(chunk.time)*step;
    return rings.flatMap(ring=>ring.flatMap(point=>[projection.point(point,bottom),projection.point(point,bottom+depth)]));
  }):[];
  const minX=vertices.length?Math.min(...vertices.map(p=>p[0])):0,maxX=vertices.length?Math.max(...vertices.map(p=>p[0])):0;
  const minY=vertices.length?Math.min(...vertices.map(p=>p[1])):0,maxY=vertices.length?Math.max(...vertices.map(p=>p[1])):0;
  const fitScale=vertices.length?Math.min(750/Math.max(1,maxX-minX),(height-140)/Math.max(1,maxY-minY)):1;
  const translateX=425-(minX+maxX)/2*fitScale,translateY=height/2-(minY+maxY)/2*fitScale;
  const current=chunks.find(chunk=>chunk.comparisons.some(c=>c.comparison_id===selected));
  const uniqueChunks=new Set(chunks.map(chunk=>chunk.chunkId)).size;
  function reset(){setAngle(-28);setTilt(34);setThickness(22);setZoom(1);}
  function select(chunk:ChangedChunk){onSelect(chunk.comparisons.find(c=>c.comparison_id===selected)??chunk.comparisons[0]);}
  function move(event:PointerEvent<SVGSVGElement>){
    const start=drag.current;if(!start)return;const dx=event.clientX-start.x,dy=event.clientY-start.y;
    if(Math.hypot(dx,dy)>5){start.moved=true;suppressClick.current=true;}
    if(start.moved){setAngle(Math.max(-85,Math.min(85,start.angle+dx*.3)));setTilt(Math.max(12,Math.min(60,start.tilt+dy*.18)));}
  }
  return <section className="odc-result-card de-cube de-changed-cube" aria-label="Changed chunks in 3D">
    <div className="de-cube-heading"><div><p className="odc-eyebrow">HEIGHT CHANGES · LOCAL CHUNK VIEW</p><h2>Changed chunks in 3D</h2><p>Fitted to confirmed changed chunks in your current AOI and time view.</p></div><div className="de-cube-totals"><strong>{uniqueChunks}<small>Changed chunks</small></strong><strong>{times.length}<small>Import times</small></strong></div></div>
    <div className="de-cube-toolbar"><div><button type="button" onClick={reset}>Fit changed chunks</button><button type="button" aria-label="Zoom out changed chunks" disabled={zoom<=.7} onClick={()=>setZoom(z=>Math.max(.7,z-.2))}>−</button><button type="button" aria-label="Zoom in changed chunks" disabled={zoom>=2} onClick={()=>setZoom(z=>Math.min(2,z+.2))}>＋</button></div><label>Display thickness<input aria-label="Changed chunk thickness" type="range" min="8" max="40" value={thickness} onChange={e=>setThickness(Number(e.target.value))}/></label></div>
    {!chunks.length||!projection?<div className="de-empty" role="status"><b>No confirmed changed chunks in this view</b><p>No 3D blocks are drawn. Check comparison statuses below; missing processing does not mean no change.</p></div>:<div className="de-cube-layout de-chunk-layout">
      <div className="de-cube-figure"><div className="de-cube-instructions">Drag to rotate · Click a changed chunk · 256 m grid</div>
        <svg className="de-cube-svg de-chunk-svg" viewBox={`0 0 850 ${height}`} aria-label="Local changed-chunk volumes" role="group" data-chunk-count={uniqueChunks} data-view-bounds={JSON.stringify(boundsOf(extent!))}
          onPointerDown={event=>{if(event.button===0){suppressClick.current=false;drag.current={x:event.clientX,y:event.clientY,angle,tilt,moved:false};}}} onPointerMove={move}
          onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}} onPointerLeave={()=>{drag.current=null;}}
          onClickCapture={event=>{if(suppressClick.current){event.stopPropagation();event.preventDefault();suppressClick.current=false;}}}>
          <g transform={`translate(${425*(1-zoom)} ${height/2*(1-zoom)}) scale(${zoom}) translate(${translateX} ${translateY}) scale(${fitScale})`}>
            {[...chunks].sort((a,b)=>{
              const centre=(geometry:Aoi)=>{const [w,s,e,n]=boundsOf(geometry);return projection.point([(w+e)/2,(s+n)/2],0)[1];};
              return a.time-b.time||centre(a.geometry)-centre(b.geometry);
            }).map(chunk=>{
              const bottom=times.indexOf(chunk.time)*step,top=bottom+depth;
              const active=chunk.key===current?.key;
              return <g key={chunk.key} className={`de-height-chunk-block ${active?"selected":""}`} data-chunk-id={chunk.chunkId} data-event-time={new Date(chunk.time).toISOString()}
                role="button" tabIndex={0} aria-label={`Select changed chunk ${chunk.chunkId} at ${new Date(chunk.time).toISOString().slice(0,10)}`} onClick={()=>select(chunk)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();select(chunk);}}}>
                <title>{chunk.chunkId} · {new Date(chunk.time).toISOString().slice(0,10)} · {chunk.comparisons.length} comparison(s)</title>
                {projection.sides(chunk.geometry,bottom,top).map((face,index)=><path key={index} className="de-chunk-side" d={face.path} fill={shadeColor(active?"#6d9fc4":"#91adc3",face.shade)} stroke="#244a69" strokeWidth={active?2:1.3}/>)}
                <path className="de-chunk-top" d={projection.path(chunk.geometry,top)} fill={active?"#629f91":"#94b9ac"} fillRule="evenodd" stroke="#315d7b" strokeWidth="1.8"/>
                <path d={projection.path(chunk.geometry,top)} fill="none" stroke={active?"#082c49":"#315d7b"} strokeWidth={active?3:1.8}/>
              </g>;
            })}
          </g>
          <text x="425" y={height-24} textAnchor="middle" className="de-cube-axis">Local 256 m chunks · horizontal geometry to scale</text>
        </svg>
        <div className="de-height-legend"><span><i style={{background:"#94b9ac"}}/>Confirmed height-change chunk</span><small>Click a chunk to inspect its Δh pixels.</small></div>
      </div>
      <aside className="de-cube-sidebar" aria-label="Visible changed chunks"><div className="de-cube-side-heading"><b>{uniqueChunks} changed grid {uniqueChunks===1?"cell":"cells"}</b><span>No full-AOI slabs or unchanged chunks</span></div><div className="de-changed-chunk-list">{chunks.map(chunk=><button type="button" key={chunk.key} aria-label={`Locate changed chunk ${chunk.chunkId} at ${new Date(chunk.time).toISOString().slice(0,10)}`} aria-pressed={chunk.key===current?.key} onClick={()=>select(chunk)}><b>{chunk.chunkId}</b><span>{new Date(chunk.time).toISOString().slice(0,10)} UTC</span><small>{chunk.comparisons.length} comparison(s) with changes in AOI</small><small>Chunk Δh range: {number(Math.min(...chunk.comparisons.map(c=>c.chunk_statistics.delta_min_m??0)))} to {number(Math.max(...chunk.comparisons.map(c=>c.chunk_statistics.delta_max_m??0)))} m</small></button>)}</div></aside>
    </div>}
    <p className="de-cube-caption">Overview: each block represents a changed 256 m chunk at an Import time. Select a block to drill into its pixel differences. Vertical separation shows Import order; block thickness is a display setting. Processing statuses remain available below.</p>
  </section>;
}
