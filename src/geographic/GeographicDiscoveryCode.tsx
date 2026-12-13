import {useState} from 'react';
import type {Catalog,DiscoveryQuery,Job,Parameters} from './types';

interface Props {
  query:DiscoveryQuery|null;parameters:Parameters;preset:Catalog['preset']|undefined;
  job:Job|null;busy:boolean;onChange:(query:DiscoveryQuery)=>void;onRun:()=>void;
}

export default function GeographicDiscoveryCode({query,parameters,preset,job,busy,onChange,onRun}:Props){
  const [language,setLanguage]=useState<'python'|'http'>('python');
  const [copied,setCopied]=useState(''),[copyError,setCopyError]=useState(false);
  const body=query?{...query,...parameters}:null;
  const python=query?`from Real.scripts.geographic_event_discovery import discover_geographic_events

area_A = {
    "bounds": ${JSON.stringify(query.spatial_scope.bounds)},
    "crs": ${JSON.stringify(query.spatial_scope.crs)},
}

events = discover_geographic_events(
    spatial_scope=area_A,
    observation_time_range=(${JSON.stringify(query.observation_time_range[0])}, ${JSON.stringify(query.observation_time_range[1])}),
    semantic="Building",
    event_type=${JSON.stringify(query.event_type)},
    height_threshold_m=${parameters.height_threshold_m},
    alphaearth_quantile=${parameters.alphaearth_quantile},
    min_change_area_m2=${parameters.min_change_area_m2},
    candidate_buffer_m=${parameters.candidate_buffer_m??10},
)
`:'Loading the reviewed discovery inputs…';
  const code=language==='python'?python:`POST ${window.location.origin}/api/geographic-analysis/discover\nContent-Type: application/json\n\n${JSON.stringify(body,null,2)}\n`;
  async function copy(){try{await navigator.clipboard.writeText(code);setCopied(code);setCopyError(false);}catch{setCopyError(true);}}
  function bounds(index:number,value:string){if(query)onChange({...query,spatial_scope:{...query.spatial_scope,bounds:query.spatial_scope.bounds.map((old,i)=>i===index?Number(value):old)}});}
  return <section className="odc-result-card geo-code-panel" aria-label="Geographic Event Discovery code">
    <div className="geo-card-heading"><div><p className="odc-eyebrow">STEP 1 · GEOGRAPHIC EVENT DISCOVERY</p><h2>Discovery Code</h2></div><div className="geo-heading-actions" role="group" aria-label="Discovery code language"><button type="button" aria-pressed={language==='python'} onClick={()=>setLanguage('python')}>Python</button><button type="button" aria-pressed={language==='http'} onClick={()=>setLanguage('http')}>HTTP</button><button type="button" onClick={()=>void copy()}>{copied===code?'Copied':'Copy code'}</button><button type="button" className="geo-run-query" disabled={!query||busy} onClick={onRun}>{busy?'Discovering…':'Run Discovery'}</button></div></div>
    <div className="geo-code-body"><h3>Discover Building Construction and Demolition</h3><p>AlphaEarth and historical OSM independently propose regions. Their buffered union selects local ODC DSM reads. DSM changes define candidate footprints; OSM adds semantic evidence. Each call creates a fresh file-based run without first computing a full-AOI DSM difference.</p>
      {query?<fieldset className="geo-discovery-controls" disabled={busy}><div className="geo-retrieval-settings"><label>Observation start<input aria-label="Discovery observation start" value={query.observation_time_range[0]} placeholder="YYYY or YYYY-MM-DD" onChange={e=>onChange({...query,observation_time_range:[e.target.value,query.observation_time_range[1]]})}/></label><label>Observation end<input aria-label="Discovery observation end" value={query.observation_time_range[1]} placeholder="YYYY or YYYY-MM-DD" onChange={e=>onChange({...query,observation_time_range:[query.observation_time_range[0],e.target.value]})}/></label><label>Semantic<input value="Building" readOnly/></label><label>Event type<select aria-label="Discovery Event Type" value={query.event_type.join(',')} onChange={e=>onChange({...query,event_type:e.target.value.split(',') as DiscoveryQuery['event_type']})}><option>Construction</option><option>Demolition</option><option value="Construction,Demolition">Construction + Demolition</option></select></label></div>
      <div className="geo-query-aoi"><div><b>Explicit discovery AOI · {query.spatial_scope.crs}</b><button type="button" disabled={!preset} onClick={()=>preset&&onChange({...query,spatial_scope:{bounds:preset.aoi_bounds,crs:preset.crs}})}>Use pilot example bounds</button></div><div className="geo-retrieval-settings">{['Min easting','Min northing','Max easting','Max northing'].map((name,i)=><label key={name}>{name}<input aria-label={`Discovery AOI ${name}`} type="number" step="any" value={query.spatial_scope.bounds[i]} onChange={e=>bounds(i,e.target.value)}/></label>)}</div><p>The API also accepts an exact WGS84 Polygon/MultiPolygon. The current evidence supports this pilot extent, not all Karlsruhe.</p></div></fieldset>:null}
      <pre className="geo-query-code"><code>{code}</code></pre>{copyError?<p role="status">Clipboard access is unavailable. Select and copy the code above.</p>:null}
      <p>The observation window must contain both reviewed DSM epochs. Year/date bounds include the final year/day. The returned interval brackets the evidence; the exact physical event date is unknown.</p><p>Outputs are provisional Geographic Event Candidates with detection evidence. Register a completed run and retrieve its observation Chunks in the Geographic Subcube tab.</p>
      {job?<details className="geo-transport-details"><summary>Saved discovery job and result files</summary><pre><code>{`GET ${window.location.origin}/api/geographic-analysis/jobs/${job.id}\nGET ${window.location.origin}/api/geographic-analysis/jobs/${job.id}/files/events.geojson${job.operation==='geographic_event_discovery'?`\nGET ${window.location.origin}/api/geographic-analysis/jobs/${job.id}/files/discovery.json`:''}`}</code></pre></details>:null}
    </div>
  </section>;
}
