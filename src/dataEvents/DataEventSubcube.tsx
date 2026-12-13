import {useEffect,useId,useMemo,useRef,useState} from "react";
import type {PointerEvent} from "react";
import type {Subcube} from "./types";
import {changeColors,changeLabels} from "./types";
import {colorAtTime,selectedTime,type TimeSelection} from "./timeline";
import {layerProjection,layersOf,shadeColor} from "./subcubeLayers";
import "./subcube.css";

interface Props{
  fullResult:Subcube;view:Pick<Subcube,"features"|"import_footprints">;
  selection:TimeSelection;selectedAction:string|null;selectedEventId:string|null;
  colorMode:"time"|"change";
  onSelectEvent:(eventId:string,time:number,actionId?:string)=>void;
  onAll:()=>void;
}
const day=(value:string)=>new Date(value).toISOString().slice(0,10);
const area=(value:number)=>`${(value/1e6).toLocaleString("en-GB",{maximumFractionDigits:3})} km²`;
const shortBatch=(value:string)=>value.replace("leeds-initial-","");

export default function DataEventSubcube({fullResult,view,selection,selectedAction,selectedEventId,colorMode,onSelectEvent,onAll}:Props){
  const layers=useMemo(()=>layersOf(fullResult),[fullResult]);
  const [angle,setAngle]=useState(-28),[tilt,setTilt]=useState(34),[gap,setGap]=useState(0),[thickness,setThickness]=useState(12),[zoom,setZoom]=useState(1);
  const drag=useRef<{x:number;y:number;angle:number;tilt:number;moved:boolean}|null>(null);
  const wasDrag=useRef(false),navigation=useRef<HTMLDivElement>(null);
  const id=useId().replace(/:/g,"");
  const times=layers.map(layer=>({time:layer.time,iso:layer.iso,eventCount:layer.events.length}));
  const chosenEvent=fullResult.import_footprints.features.find(f=>f.properties.import_event_id===selectedEventId);
  const activeTime=chosenEvent?Date.parse(chosenEvent.properties.event_time):selection.mode==="all"&&selection.time===null?null:selectedTime(times,selection);
  const active=layers.find(layer=>layer.time===activeTime);
  const visibleIds=new Set(view.import_footprints.features.map(f=>f.properties.import_event_id));
  const domain:[number,number]=[layers[0]?.time??0,layers.at(-1)?.time??0];
  // Thickness is a display dimension, independent of event durations and DEM heights.
  const slabDepth=320/Math.max(layers.length,4)*thickness/12,pitch=slabDepth+gap;
  const stackTop=Math.max(0,layers.length-1)*pitch+slabDepth;
  const height=Math.max(660,stackTop+370,layers.length*20+220),base=height-165;
  const projection=layerProjection(fullResult.aoi.geometry,angle,tilt,base);
  const extent=projection.corners.map(c=>projection.point(c,0));
  const labelX=Math.max(...extent.map(p=>p[0]))+20;
  const anchorY=(Math.min(...extent.map(p=>p[1]))+Math.max(...extent.map(p=>p[1])))/2;
  const labelCentre=anchorY-(Math.max(0,layers.length-1)*pitch/2+slabDepth);
  const rightCorner=projection.corners[extent.findIndex(p=>p[0]===Math.max(...extent.map(v=>v[0])))];
  const aoiPolygons=fullResult.aoi.geometry.type==="Polygon"?[fullResult.aoi.geometry.coordinates]:fullResult.aoi.geometry.coordinates;
  const frameCorners=aoiPolygons.flatMap(polygon=>polygon[0].slice(0,-1).filter((_,index)=>index%Math.max(1,Math.ceil((polygon[0].length-1)/4))===0));
  const eventColor=(time:number)=>colorAtTime(time,domain);
  function choose(time:number,eventId?:string,actionId?:string){
    const layer=layers.find(l=>l.time===time),event=layer?.events.find(e=>e.properties.import_event_id===eventId)??layer?.events[0];
    if(event)onSelectEvent(event.properties.import_event_id,time,actionId);
  }
  useEffect(()=>{
    const list=navigation.current,button=list?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if(!list||!button)return;
    const top=button.getBoundingClientRect().top-list.getBoundingClientRect().top+list.scrollTop;
    if(top<list.scrollTop||top+button.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=Math.max(0,top-list.clientHeight/2);
  },[activeTime]);
  function move(event:PointerEvent<SVGSVGElement>){
    const start=drag.current;if(!start)return;
    const dx=event.clientX-start.x,dy=event.clientY-start.y;
    if(Math.hypot(dx,dy)>5){start.moved=true;wasDrag.current=true;}
    if(start.moved){setAngle(Math.max(-85,Math.min(85,start.angle+dx*.3)));setTilt(Math.max(12,Math.min(60,start.tilt+dy*.18)));}
  }
  function reset(){setAngle(-28);setTilt(34);setGap(0);setThickness(12);setZoom(1);}
  return <section className="odc-result-card de-cube" aria-label="Layered Data Event Subcube">
    <div className="de-cube-heading"><div><p className="odc-eyebrow">SPACE × EVENT TIME</p><h2>Your Data Event Subcube</h2><p>Explore the same AOI across event-time layers and trace each Import to its slice.</p></div><div className="de-cube-totals"><strong>{layers.length}<small>Time layers</small></strong><strong>{fullResult.import_footprints.features.length}<small>Independent Imports</small></strong><strong>{fullResult.summary.dataset_count}<small>Related observations</small></strong></div></div>
    <div className="de-cube-toolbar"><div role="group" aria-label="Subcube layout"><button type="button" aria-pressed={gap===0} onClick={()=>setGap(0)}>Compact cube</button><button type="button" aria-pressed={gap>0} onClick={()=>setGap(12)}>Exploded layers</button></div><label>Separation<input aria-label="Subcube layer spacing" type="range" min="0" max="42" step="1" value={gap} onChange={event=>setGap(Number(event.target.value))}/></label><label>Thickness<input aria-label="Subcube layer thickness" type="range" min="6" max="24" step="1" value={thickness} onChange={event=>setThickness(Number(event.target.value))}/></label><div><button type="button" onClick={onAll} disabled={selection.mode==="all"}>Show all periods</button><button type="button" onClick={reset}>Reset stack view</button><button type="button" aria-label="Zoom out Subcube" disabled={zoom<=.7} onClick={()=>setZoom(z=>Math.max(.7,z-.15))}>−</button><button type="button" aria-label="Zoom in Subcube" disabled={zoom>=1.6} onClick={()=>setZoom(z=>Math.min(1.6,z+.15))}>＋</button></div></div>
    {!layers.length?<div className="de-empty"><b>No Import events in this query window</b><p>There are no event-time slices to display. Adjust the AOI or dates and query again.</p></div>:<div className="de-cube-layout">
      <div className="de-cube-figure"><div className="de-cube-instructions">Drag to rotate · Click a solid layer or date · Newer above</div>
        <svg className="de-cube-svg" role="group" aria-label="Rotatable space-time slices" data-layout={gap===0?"compact":"exploded"} data-layer-thickness={slabDepth} viewBox={`0 0 900 ${height}`}
          onPointerDown={event=>{if(event.button!==0)return;wasDrag.current=false;drag.current={x:event.clientX,y:event.clientY,angle,tilt,moved:false};}}
          onPointerMove={move} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}
          onPointerLeave={()=>{drag.current=null;}}
          onClickCapture={event=>{if(wasDrag.current){event.stopPropagation();event.preventDefault();wasDrag.current=false;}}}>
          <defs><marker id={`${id}-arrow`} markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6" fill="none" stroke="#80958d"/></marker>
            <filter id={`${id}-shadow`} x="-30%" y="-80%" width="160%" height="260%"><feGaussianBlur stdDeviation="9"/></filter>
            {layers.map(layer=><clipPath id={`${id}-clip-${layer.index}`} key={layer.time}><path d={projection.path(fullResult.aoi.geometry,layer.index*pitch+slabDepth)} fillRule="evenodd" clipRule="evenodd"/></clipPath>)}
          </defs>
          <g transform={`translate(${450*(1-zoom)} ${height/2*(1-zoom)}) scale(${zoom})`}>
            <path d={projection.path(fullResult.aoi.geometry,-14)} fill="#37516c" fillOpacity=".16" fillRule="evenodd" filter={`url(#${id}-shadow)`} pointerEvents="none"/>
            <line x1="60" y1={base+80} x2="60" y2={Math.max(35,base-stackTop-115)} stroke="#526c82" strokeWidth="1.6" markerEnd={`url(#${id}-arrow)`}/>
            <text x="34" y={base+70} transform={`rotate(-90 34 ${base+70})`} className="de-cube-axis">Simulated Import time ↑ · equally spaced layers</text>
            {layers.map(layer=>{
              const bottom=layer.index*pitch,top=bottom+slabDepth;
              const y=labelCentre+((layers.length-1)/2-layer.index)*Math.max(20,pitch),color=eventColor(layer.time),isActive=layer.time===activeTime;
              const visible=layer.events.some(event=>visibleIds.has(event.properties.import_event_id));
              return <g className={`de-cube-layer ${visible?"in-view":"reference"} ${isActive?"focused":""}`} key={layer.time} data-layer-time={layer.iso} data-event-count={layer.events.length} data-in-view={visible} data-bottom={bottom} data-top={top}>
                {projection.sides(fullResult.aoi.geometry,bottom,top).map((face,index)=><path key={index} className="de-cube-slab-side" d={face.path} fill={visible?shadeColor("#b6c9db",face.shade):"none"} fillOpacity={isActive?0.65:0.33} stroke={isActive?"#21445e":visible?"#547389":"#91a3b2"} strokeWidth={isActive?1.6:0.8} strokeOpacity={visible?0.85:0.35} onClick={()=>choose(layer.time)}/>)}
                <path className="de-cube-plate" d={projection.path(fullResult.aoi.geometry,top)} fillRule="evenodd" fill={visible?"#eaf1f7":"#edf0f3"} fillOpacity={isActive?0.24:visible?0.035:0.01} stroke={isActive?"#183e5a":visible?"#50718a":"#a0afba"} strokeWidth={isActive?2.8:1.25} strokeOpacity={visible?1:0.5} onClick={()=>choose(layer.time)}>
                  <title>{`Layer ${layer.index+1} · ${layer.iso} · Imports: ${layer.events.length} · Actions: ${layer.actions.length}`}</title>
                </path>
                {visible?<g>
                  {layer.actions.map(action=>{
                    const p=action.properties,fill=colorMode==="time"?color:changeColors[p.change_type];
                    return <g key={p.action_id}>
                      {projection.sides(action.geometry,bottom,top).map((face,index)=><path key={index} className="de-cube-impact-side" data-action-id={p.action_id} d={face.path} fill={shadeColor(fill,face.shade)} fillOpacity=".98" stroke={shadeColor(fill,.5)} strokeWidth=".8" onClick={()=>choose(layer.time,p.import_event_id,p.action_id)}/>)}
                      <path className="de-cube-impact" data-action-id={p.action_id} data-event-id={p.import_event_id} d={projection.path(action.geometry,top)} clipPath={`url(#${id}-clip-${layer.index})`} fillRule="evenodd" fill={fill} fillOpacity=".96" stroke={p.action_id===selectedAction?"#092b42":shadeColor(fill,.62)} strokeWidth={p.action_id===selectedAction?3:1.5} onClick={()=>choose(layer.time,p.import_event_id,p.action_id)}><title>{`${p.change_type} · ${area(p.area_m2)} · ${p.action_id}`}</title></path>
                    </g>;
                  })}
                </g>:null}
                {(()=>{const anchor=projection.point(rightCorner,top);return <path d={`M${anchor[0]},${anchor[1]} L${labelX-9},${y}`} className="de-cube-leader" stroke={isActive?"#24475f":"#7d93a6"} strokeWidth={isActive?1.6:0.8} strokeOpacity={visible?0.85:0.35} fill="none" pointerEvents="none"/>;})()}
                <g className="de-cube-layer-tag" role="button" tabIndex={0} aria-label={`Select time layer ${layer.iso}`} onClick={()=>choose(layer.time)} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();choose(layer.time);}}}>
                  <rect x={labelX-5} y={y-10} width="212" height="19" rx="4" fill={isActive?"#dbe8f3":"#f5f8fc"} fillOpacity=".98"/>
                  <circle cx={labelX+2} cy={y} r={isActive?4:3} fill={visible?color:"#8395a4"}/><text x={labelX+12} y={y+3.5} fill={visible?"#23435d":"#738797"}>{`L${String(layer.index+1).padStart(2,"0")}  ${layer.iso.slice(0,10)}  · ${layer.events.length} ${layer.events.length===1?"Import":"Imports"}`}</text>
                </g>
              </g>;
            })}
            <g className="de-cube-outer-frame" pointerEvents="none"><path d={projection.path(fullResult.aoi.geometry,0)} fill="none" stroke="#294b67" strokeWidth="2.2"/><path d={projection.path(fullResult.aoi.geometry,stackTop)} fill="none" stroke="#294b67" strokeWidth="2.2"/>{frameCorners.map((corner,index)=>{const first=projection.point(corner,0),last=projection.point(corner,stackTop);return <line key={index} x1={first[0]} y1={first[1]} x2={last[0]} y2={last[1]} stroke="#294b67" strokeWidth="1.8"/>;})}</g>
            {(()=>{const origin=projection.point(projection.corners[0],0),east=projection.point(projection.corners[1],0),north=projection.point(projection.corners[3],0);return <g className="de-cube-xy-axis"><line x1={origin[0]} y1={origin[1]} x2={east[0]} y2={east[1]} stroke="#93a995" markerEnd={`url(#${id}-arrow)`}/><line x1={origin[0]} y1={origin[1]} x2={north[0]} y2={north[1]} stroke="#93a995" markerEnd={`url(#${id}-arrow)`}/><text x={(origin[0]+east[0])/2} y={(origin[1]+east[1])/2+26}>East E</text><text x={(origin[0]+north[0])/2-35} y={(origin[1]+north[1])/2}>North N</text><text x="345" y={height-18} textAnchor="middle">Same AOI · geographic space</text></g>;})()}
          </g>
        </svg>
        <div className="de-cube-key"><span><i className="aoi"/>AOI display cell</span><span><i style={{background:colorMode==="time"?eventColor(activeTime??domain[1]):changeColors.new_coverage}}/>Impact volumes</span><span><i className="reference"/>Reference layers outside this time view</span></div>
      </div>
      <aside className="de-cube-sidebar" aria-label="Subcube layers and events"><div className="de-cube-side-heading"><b>Layers → Events → DEM observations</b><span>Newest first · Select to link with the 2D map</span></div>
        <div className="de-cube-layer-list" ref={navigation}>{[...layers].reverse().map(layer=><button type="button" key={layer.time} aria-label={`Browse layer ${layer.index+1} ${layer.iso.slice(0,10)}`} aria-pressed={activeTime===layer.time} onClick={()=>choose(layer.time)}><i style={{background:eventColor(layer.time)}}/><span><b>L{String(layer.index+1).padStart(2,"0")} · {layer.iso.slice(0,10)}</b><small>Imports: {layer.events.length} · Actions: {layer.actions.length}</small></span><em>{layer.actions.length?"View":"No selected impact"}</em></button>)}</div>
        <div className="de-cube-layer-detail" aria-label="Selected layer details">{active?<><h3>Layer {active.index+1} · {active.iso.slice(0,10)} UTC</h3><p>Imports: {active.events.length} · Actions: {active.actions.length} · Related DEM observations: {new Set(active.actions.flatMap(f=>f.properties.dataset_ids)).size}</p>
          {active.events.map(event=>{
            const p=event.properties,actions=active.actions.filter(a=>a.properties.import_event_id===p.import_event_id);
            const observations=[...new Map(actions.flatMap(a=>a.properties.observations).map(o=>[o.odc_dataset_uuid,o])).values()];
            return <article className={p.import_event_id===selectedEventId?"selected":""} key={p.import_event_id}><button type="button" className="de-cube-select-event" aria-label={`Select slice event ${p.import_event_id}`} onClick={()=>choose(active.time,p.import_event_id)}><b>Import · {shortBatch(p.batch_key)}</b><span>Locate on map ↗</span></button><dl><dt>Import Event ID</dt><dd>{p.import_event_id}</dd><dt>Data Event ID</dt><dd>{p.event_id}</dd><dt>Spatial impacts within AOI</dt><dd>New {area(p.impact_areas_in_aoi_m2.new_coverage??0)} · Overlap {area(p.impact_areas_in_aoi_m2.existing_coverage??0)}</dd></dl>
              {actions.map(action=><button className="de-cube-select-action" type="button" key={action.properties.action_id} aria-label={`Select slice Action ${action.properties.action_id}`} onClick={()=>choose(active.time,p.import_event_id,action.properties.action_id)}><i style={{background:changeColors[action.properties.change_type]}}/>{changeLabels[action.properties.change_type]}<span>{area(action.properties.area_m2)}</span></button>)}
              {!actions.length?<p className="de-cube-no-action">{fullResult.query.change_types.includes("height_changed")?"No confirmed content-change result for this event in the AOI. Check processed comparison statuses; missing results do not mean no change.":"No impact areas match the selected change types. The real event and AOI layer remain visible."}</p>:null}
              {observations.length?<details><summary>Related DEM observations · {observations.length}</summary>{observations.map(o=><div className="de-cube-observation" key={o.odc_dataset_uuid}><b>{day(o.observation_start)} → {day(o.observation_end)}</b><span>{o.odc_product_name}</span><code>{o.odc_dataset_uuid}</code>{o.source_uris.map(uri=><code key={uri}>{uri}</code>)}</div>)}</details>:null}
            </article>;
          })}</>:<div className="de-cube-prompt"><b>The logical subcube for this query</b><p>Each slice represents an event time. Colored areas are actual Action footprints.</p><p>Select a layer to inspect its events, impacts and linked ODC observations.</p></div>}</div>
      </aside>
    </div>}
    <p className="de-cube-caption">The vertical axis shows simulated Import time in equally spaced event steps. Layer thickness and separation are display settings, not DEM height, duration or added coverage. Colored volumes follow the actual impact footprints. Observation times are listed separately. Gray reference layers are excluded from current-view statistics.</p>
  </section>;
}
