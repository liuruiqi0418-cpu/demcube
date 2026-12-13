import {useEffect,useMemo,useRef,useState} from "react";
import type {MouseEvent} from "react";
import type {HeightComparison,HeightData} from "./heightTypes";
import {deltaColor} from "./heightTypes";
import HeightChunkCube from "./HeightChunkCube";

interface Props {
  data:HeightData;selected:string|null;range:[string|null,string|null];
  onSelect:(comparison:HeightComparison)=>void;onBack:()=>void;
}

function PixelView({comparison}:{comparison:HeightComparison}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const [zoom,setZoom]=useState(1),[cell,setCell]=useState<{row:number;column:number}|null>(null);
  const preview=comparison.preview;
  const rows=preview?.values.length??0,columns=preview?.values[0]?.length??0;
  useEffect(()=>{
    const node=canvas.current,context=node?.getContext("2d");if(!node||!context||!preview||!columns||!rows)return;
    node.width=columns;node.height=rows;
    const pixels=context.createImageData(columns,rows);
    preview.values.forEach((row,y)=>row.forEach((value,x)=>{
      if(value!==null)pixels.data.set([...deltaColor(value,preview.color_limit_m),255],(y*columns+x)*4);
    }));
    context.putImageData(pixels,0,0);
    if(cell){context.strokeStyle="#102f45";context.lineWidth=.3;context.strokeRect(cell.column+.1,cell.row+.1,.8,.8);}
  },[preview,columns,rows,cell]);
  function inspect(event:MouseEvent<HTMLCanvasElement>){
    const rect=event.currentTarget.getBoundingClientRect();
    setCell({row:Math.min(rows-1,Math.max(0,Math.floor((event.clientY-rect.top)/rect.height*rows))),
      column:Math.min(columns-1,Math.max(0,Math.floor((event.clientX-rect.left)/rect.width*columns)))});
  }
  if(!preview||!rows||!columns)return <div className="de-empty"><b>{comparison.status}</b><p>{comparison.reason}</p></div>;
  const value=cell?preview.values[cell.row][cell.column]:undefined;
  const stride=preview.stride,resolution=comparison.parameters.comparison_resolution_m;
  return <div className="de-pixel-view">
    <div className="de-pixel-toolbar"><h3>Pixel height differences · Δh</h3><label>Pixel zoom <input aria-label="Pixel zoom" type="range" min="1" max="6" step=".5" value={zoom} onChange={event=>setZoom(Number(event.target.value))}/><span>{zoom}×</span></label></div>
    <div className="de-pixel-viewport"><canvas ref={canvas} role="img" aria-label={`DSM height difference ${rows} by ${columns} ${stride===1?"pixels":"preview samples"} for chunk ${comparison.chunk_id}`} onClick={inspect} style={{width:`${zoom*100}%`}}/></div>
    <div className="de-height-legend"><span>−{preview.color_limit_m} m <i className="difference"/> +{preview.color_limit_m} m</span><span><i className="de-nodata"/>NoData / outside AOI</span></div>
    <div className="de-pixel-inspect"><label>Row <input aria-label="Pixel row" type="number" min="1" max={rows} value={cell?cell.row+1:""} onChange={event=>{const row=Number(event.target.value)-1;if(row>=0&&row<rows&&Number.isInteger(row))setCell({row,column:cell?.column??0});}}/></label><label>Column <input aria-label="Pixel column" type="number" min="1" max={columns} value={cell?cell.column+1:""} onChange={event=>{const column=Number(event.target.value)-1;if(column>=0&&column<columns&&Number.isInteger(column))setCell({row:cell?.row??0,column});}}/></label>
      <output aria-live="polite" data-testid="pixel-value">{cell?`Row ${cell.row+1}, column ${cell.column+1} · ${value===null?"NoData / outside AOI":`Δh ≈ ${value?.toFixed(4)} m`}`:"Click a pixel to inspect its signed height difference."}</output>
    </div>
    <p className="de-pixel-note">Δh = new DSM − reference DSM · tolerance {comparison.parameters.numerical_tolerance_m} m · comparison resolution {resolution??"unknown"} m. {stride===1?"Each displayed cell is one comparison pixel.":`Sampled preview: every ${stride}th comparison pixel; use the full Δh GeoTIFF for all pixels.`} Transparent cells are unassessed here.</p>
    <div className="de-height-downloads">{comparison.delta_reference?<a href={comparison.delta_reference}>Download full Δh GeoTIFF</a>:null}{comparison.mask_reference?<a href={comparison.mask_reference}>Download change mask</a>:null}</div>
  </div>;
}

export default function HeightChangeExplorer({data,selected,range,onSelect,onBack}:Props){
  const current=data.comparisons.find(c=>c.comparison_id===selected);
  const peers=useMemo(()=>current?data.comparisons.filter(c=>c.chunk_id===current.chunk_id&&c.import_event_id===current.import_event_id):[],[data,current]);
  const changedChunks=new Set(data.comparisons.filter(c=>c.status==="complete"&&c.has_height_change_in_aoi).map(c=>c.chunk_id)).size;
  return <section className="de-height-explorer" aria-label="Height change drill-down" data-level={current?"pixels":"chunks"}>
    <div className="odc-result-card de-drill-heading">
      <p className="odc-eyebrow">IMPORT → CHANGED CHUNKS → PIXEL DETAILS</p>
      <nav aria-label="Height change breadcrumb"><button type="button" onClick={onBack} aria-current={current?undefined:"page"}>1 · Changed chunks</button><span aria-hidden="true">→</span><span aria-current={current?"page":undefined}>2 · {current?current.chunk_id:"Select a chunk"}</span><span aria-hidden="true">→</span><span>3 · Inspect Δh pixels</span></nav>
      <p className="de-drill-query">DSM / Import / height_changed · <time>{range[0]??"Open start"}</time> ≤ event time &lt; <time>{range[1]??"Open end"}</time></p>
      <p>{current?`Selected chunk ${current.chunk_id} · Import ${current.event_time}. The AOI and query window stay fixed.`:`${changedChunks} changed chunks in this view. Select a 256 m chunk to open its pixel differences and source observations.`}</p>
    </div>
    {current?<div className="odc-result-card de-pixel-card">
      <div className="de-pixel-heading"><div><p className="odc-eyebrow">CHUNK → PIXELS</p><h2>{current.chunk_id}</h2><p>Import {current.event_time} · {current.status}</p></div><button type="button" onClick={onBack}>← Back to changed chunks</button></div>
      {peers.length>1?<label className="de-comparison-picker">Comparison in this chunk <select aria-label="Comparison in selected chunk" value={current.comparison_id} onChange={event=>{const comparison=peers.find(c=>c.comparison_id===event.target.value);if(comparison)onSelect(comparison);}}>{peers.map(c=><option key={c.comparison_id} value={c.comparison_id}>{c.status} · {c.new_dataset_uuid.slice(0,8)} / {c.reference_dataset_uuid?.slice(0,8)??"no reference"}</option>)}</select></label>:null}
      <PixelView key={current.comparison_id} comparison={current}/>
      <div className="de-pixel-sources">{current.observations.map(o=><div key={o.role+o.odc_dataset_uuid}><b>{o.role==="new"?"New DSM":"Reference DSM"}</b><span>{o.observation_start.slice(0,10)} → {o.observation_end.slice(0,10)}</span><code>{o.odc_dataset_uuid}</code></div>)}</div>
    </div>:<HeightChunkCube data={data} selected={null} onSelect={onSelect}/>}
  </section>;
}
