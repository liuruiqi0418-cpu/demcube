import {useEffect,useRef} from 'react';
import type {AreaGeometry} from './types';
import type {ChunkRead,SparseGeographicSubcube} from './subcubeTypes';
import type {DemScene} from './useDemScene';
import {paintRaster,observationLabel,elevationGradient,differenceGradient,type DemSurface,type Domain} from './demRaster';

function nativeFootprint(ctx:CanvasRenderingContext2D,geometry:AreaGeometry,bounds:number[],width:number,height:number){
  const polygons=geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates;
  ctx.beginPath();for(const polygon of polygons)for(const ring of polygon){ring.forEach((p,i)=>{const x=(p[0]-bounds[0])/(bounds[2]-bounds[0])*width,y=(bounds[3]-p[1])/(bounds[3]-bounds[1])*height;if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});ctx.closePath();}
  ctx.strokeStyle='#203b32';ctx.lineWidth=2.3;ctx.stroke();ctx.strokeStyle='#ffe18b';ctx.lineWidth=1.1;ctx.stroke();
}

function Mosaic({manifest,rasters,domain,surface,deltaLimit,footprints,label,time}:{manifest:SparseGeographicSubcube;rasters:ChunkRead[];domain:Domain|null;surface:DemSurface;deltaLimit:number;footprints:boolean;label:string;time:string}){
  const canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const node=canvas.current;if(!node||!domain||!rasters.length)return;
    const bounds=[Math.min(...manifest.chunks.features.map(c=>c.properties.bounds[0])),Math.min(...manifest.chunks.features.map(c=>c.properties.bounds[1])),Math.max(...manifest.chunks.features.map(c=>c.properties.bounds[2])),Math.max(...manifest.chunks.features.map(c=>c.properties.bounds[3]))];
    const resolution=rasters[0].grid.resolution_m;
    const reduction=Math.max(1,(bounds[2]-bounds[0])/resolution/1400,(bounds[3]-bounds[1])/resolution/1400);
    node.width=Math.max(1,Math.round((bounds[2]-bounds[0])/resolution/reduction));node.height=Math.max(1,Math.round((bounds[3]-bounds[1])/resolution/reduction));
    const ctx=node.getContext('2d');if(!ctx)return;ctx.clearRect(0,0,node.width,node.height);ctx.imageSmoothingEnabled=false;
    for(const raster of rasters){
      const image=document.createElement('canvas');paintRaster(image,raster,domain,surface,deltaLimit);
      const b=raster.grid.bounds;ctx.drawImage(image,(b[0]-bounds[0])/(bounds[2]-bounds[0])*node.width,(bounds[3]-b[3])/(bounds[3]-bounds[1])*node.height,(b[2]-b[0])/(bounds[2]-bounds[0])*node.width,(b[3]-b[1])/(bounds[3]-bounds[1])*node.height);
    }
    if(footprints)for(const event of manifest.events.features){if(event.properties.footprint_native?.crs===rasters[0].grid.crs)nativeFootprint(ctx,event.properties.footprint_native.geometry,bounds,node.width,node.height);}
  },[manifest,rasters,domain,surface,deltaLimit,footprints]);
  return <article className="gs-dem-card"><h4>{label}</h4>{rasters.length&&domain?<canvas ref={canvas} aria-label={label} data-observation-time={time} data-raster-count={rasters.length} data-domain={JSON.stringify(domain)} data-resolution={rasters[0].grid.resolution_m}/>:<div className="gs-dem-placeholder">{domain?'Loading recorded raster windows…':'No raster data available yet.'}</div>}<p>{rasters.length} real raster windows · {rasters[0]?.grid.crs??'Common source CRS'} · {rasters[0]?.grid.resolution_m??'—'} m</p></article>;
}

export default function GeographicDemComparison({manifest,scene,surface,footprints,showDelta}:{manifest:SparseGeographicSubcube|null;scene:DemScene;surface:DemSurface;footprints:boolean;showDelta:boolean}){
  if(!manifest)return <section className="odc-result-card gs-event-comparison"><div className="gs-panel-heading"><h3>Before / After / Change</h3></div><p className="gs-caption">Extract a Subcube to compare the real DEM before and after the detected events.</p></section>;
  if(!manifest.events.features.length)return <section className="odc-result-card gs-event-comparison" aria-label="Before After DEM comparison"><div className="gs-panel-heading"><h3>Before / After / Change</h3></div><p className="gs-empty" role="status">{manifest.summary.events_without_product_pair?`No registered Before / After ${manifest.query.product_type} pair is associated with these events. No ${manifest.query.product_type} data is substituted.`:'No registered events match this query. No DEM comparison is available.'}</p></section>;
  const event=manifest.events.features.length===1?manifest.events.features[0].properties:null;
  const vertical=[...new Set(manifest.observations.map(o=>o.vertical_reference))].join(' / ');
  return <section className="odc-result-card gs-event-comparison" aria-label="Before After DEM comparison"><div className="gs-panel-heading"><div><small>REAL DEM OBSERVATIONS</small><h3>Before / After / Change</h3></div><span>{event?'Selected event':`${manifest.summary.event_count} matching events`}</span></div>
    <div className="gs-dem-comparison-grid">{manifest.axes.observation_times.map((time,index)=>{
      const ids=manifest.chunk_observations.filter(g=>g.observation_time===time).map(g=>g.chunk_observation_id);
      const rasters=ids.map(id=>scene.dem.get(id)).filter((r):r is ChunkRead=>!!r);
      return <Mosaic key={time} manifest={manifest} rasters={rasters} domain={scene.domain} surface={surface} deltaLimit={scene.deltaLimit??10} footprints={footprints} label={`(${String.fromCharCode(97+index)}) ${observationLabel(manifest,time)}`} time={time}/>;
    })}{showDelta?<Mosaic manifest={manifest} rasters={[...scene.delta.values()]} domain={scene.domain} surface={surface} deltaLimit={scene.deltaLimit??10} footprints={footprints} label="(c) Change - After minus Before" time="paired_difference"/>:null}</div>
    <div className="gs-dem-legends">{scene.domain?<div><b>{manifest.query.product_type}</b><span>{surface==='hillshade'?'Dark':`${scene.domain[0].toFixed(2)} m`}</span><i style={{background:surface==='hillshade'?'linear-gradient(90deg,#232323,#fff)':elevationGradient}}/><span>{surface==='hillshade'?'Bright':`${scene.domain[1].toFixed(2)} m`}</span></div>:null}{showDelta&&scene.deltaLimit?<div><b>Change</b><span>-{scene.deltaLimit.toFixed(2)} m</span><i style={{background:differenceGradient}}/><span>+{scene.deltaLimit.toFixed(2)} m</span></div>:null}</div>
    <p className="gs-caption">Same extent and read grid. Both dates share one elevation scale ({vertical}). Change = After - Before. Blank areas are unselected Chunks or NoData.</p>
    {showDelta&&!manifest.evidence_assets.length?<p className="gs-caption">No recorded elevation difference is associated with these observations.</p>:null}
    <details className="gs-event-provenance"><summary>Event details, observation UUIDs and provenance</summary>{event?<><p>Event ID: <code>{event.event_id}</code></p><p>Estimated event interval: {event.event_time_start.slice(0,10)} to {event.event_time_end.slice(0,10)}. Exact occurrence date is unknown.</p><p>Confidence: {typeof event.confidence?.value==='number'?`${event.confidence.value} (source-reported)`:'Not provided - the detector does not emit a calibrated probability.'}</p><p>Detection: {event.method} / {event.detection_status}</p></>:<p>Showing the selected sparse DEM windows for all {manifest.summary.event_count} matching events. Select an individual event above to inspect its own data.</p>}{manifest.axes.observation_times.map(time=><article key={time}><b>{observationLabel(manifest,time)}</b>{manifest.observations.filter(o=>o.observation_start===time).map(o=><div key={o.uuid}><code>{o.uuid}</code><span>{o.product} / {o.measurement} - native {o.native_resolution_m} m</span></div>)}</article>)}{event?<><p>Analysis Run: <code>{event.source_analysis_run}</code></p><pre>{JSON.stringify(event.provenance,null,2)}</pre></>:null}</details>
  </section>;
}
