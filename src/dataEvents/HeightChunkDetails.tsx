import type {HeightComparison,HeightData} from "./heightTypes";
import {heightDifferenceRms} from "./heightTypes";

export default function HeightChunkDetails({data,current,onSelect}:{data:HeightData;current:HeightComparison;onSelect:(comparison:HeightComparison)=>void}){
  const comparisons=data.comparisons.filter(c=>c.chunk_id===current.chunk_id&&c.status==="complete"&&c.preview);
  const imports=[...new Map(comparisons.map(c=>[c.import_event_id,c])).values()];
  const selected=comparisons.filter(c=>c.import_event_id===current.import_event_id);
  const observations=[...new Map(selected.flatMap(c=>c.observations.map(o=>[o.role+o.odc_dataset_uuid,o] as const))).values()];
  const summaries=data.chunk_summaries?.filter(s=>s.chunk_id===current.chunk_id&&s.import_event_id===current.import_event_id)??[];
  const number=(v:number|null|undefined)=>v==null?"—":v.toLocaleString("en-GB",{maximumFractionDigits:4});
  return <div className="de-chunk-details" aria-label="Selected chunk details">
    <div className="de-chunk-context">
      {imports.length>1?<label>Import <select aria-label="Import in selected chunk" value={current.import_event_id} onChange={event=>{const comparison=imports.find(c=>c.import_event_id===event.target.value);if(comparison)onSelect(comparison);}}>{imports.map(c=><option key={c.import_event_id} value={c.import_event_id}>{c.event_time.slice(0,10)} · {c.import_event_id.slice(0,8)}</option>)}</select></label>:<span>Import · {current.event_time.slice(0,10)}</span>}
      <span>Full chunk · {current.parameters.comparison_resolution_m??"—"} m pixels · Δh = new − reference</span>
    </div>
    {summaries.map(s=><div className="de-chunk-analytics" key={s.new_dataset_uuid}>
      <p><b>{s.difference_types.map(t=>({data_coverage_change:"Data Coverage Change",numerical_height_difference:"Numerical Height Difference",no_difference:"No Difference"})[t]).join(" · ")||"Not comparable"}</b> · {s.new_dataset_uuid.slice(0,8)} · {s.assessment_status??"compared pixels"}</p>
      <p>Valid pixels: {number(s.statistics.valid_pixel_count)} · |Δh| &gt; {s.statistics.pixel_threshold_m} m: {number(s.statistics.exceedance_pixel_count)} ({number(s.statistics.exceedance_fraction==null?null:s.statistics.exceedance_fraction*100)}%) · Area: {number(s.statistics.changed_area_m2)} m²</p>
      <p>RMS Δh: {number(heightDifferenceRms(s.statistics))} m · Δh min / median / max: {number(s.statistics.delta_min_m)} / {number(s.statistics.delta_median_m)} / {number(s.statistics.delta_max_m)} m · Std: {number(s.statistics.delta_std_m)} m</p>
      <p>Meaningful height change: {s.meaningful_height_change==null?"not configured / not assessed":s.meaningful_height_change?"configured criteria met":"configured criteria not met"}</p>
    </div>)}
    <details><summary>Source data and downloads</summary><div className="de-chunk-source-list">{observations.map(o=><div key={o.role+o.odc_dataset_uuid}><b>{o.role==="new"?"New DSM":"Reference DSM"} · {o.observation_start.slice(0,10)}</b><code>{o.odc_dataset_uuid}</code></div>)}{selected.map(c=><div key={c.comparison_id}>{c.delta_reference?<a href={c.delta_reference}>Δh GeoTIFF · {c.comparison_id.slice(0,8)}</a>:null}{c.mask_reference?<a href={c.mask_reference}>Change mask</a>:null}{c.coverage_mask_reference?<a href={c.coverage_mask_reference}>Coverage mask</a>:null}</div>)}</div></details>
  </div>;
}
