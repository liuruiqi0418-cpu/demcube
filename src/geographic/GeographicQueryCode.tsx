import {useEffect,useRef,useState} from 'react';
import type {Catalog,GeographicSubcube,Job,Parameters,SubcubeQuery} from './types';

interface Props {
  parameters:Parameters;preset:Catalog['preset']|undefined;job:Job|null;hasResult:boolean;
  onExtract:(query:SubcubeQuery)=>Promise<GeographicSubcube>;onShowMap:(subcube:GeographicSubcube)=>void;
}

export default function GeographicQueryCode({parameters,preset,job,hasResult,onExtract,onShowMap}:Props){
  const [language,setLanguage]=useState<'python'|'http'>('python');
  const [copied,setCopied]=useState(''),[copyError,setCopyError]=useState(false);
  const [years,setYears]=useState<[string,string]>(['2016','2022']);
  const [bounds,setBounds]=useState(['','','','']);
  const [source,setSource]=useState<'latest'|'displayed'>('latest');
  const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[extracted,setExtracted]=useState<GeographicSubcube|null>(null);
  const [lastQuery,setLastQuery]=useState('');
  const initialized=useRef(false);
  useEffect(()=>{
    if(!preset||initialized.current)return;initialized.current=true;
    const early=preset.observations.find(o=>o.role==='before')?.times[0]?.slice(0,4);
    const late=preset.observations.find(o=>o.role==='after')?.times[0]?.slice(0,4);
    if(early&&late)setYears([early,late]);
    setBounds(preset.aoi_bounds.map(String));
  },[preset]);
  useEffect(()=>{if(extracted?.source&&job&&extracted.source.job_id!==job.id)setExtracted(null);},[job?.id]);
  const base=window.location.origin;
  const query:SubcubeQuery={spatial_scope:{bounds:bounds.map(Number),crs:preset?.crs??''},event_time_range:years,semantic:'Building',
    event_type:['Construction'],selection:'all',
    ...(source==='displayed'&&job?{job_id:job.id}:{})};
  const python=`from Real.scripts.geographic_event_subcube import extract_geographic_event_subcube\n\narea_A = {\n    "bounds": ${JSON.stringify(query.spatial_scope.bounds)},\n    "crs": ${JSON.stringify(query.spatial_scope.crs)},\n}\n\nsubcube = extract_geographic_event_subcube(\n    spatial_scope=area_A,\n    event_time_range=(${JSON.stringify(years[0])}, ${JSON.stringify(years[1])}),\n    semantic="Building",\n    event_type=${JSON.stringify(query.event_type)},\n    selection="all",${query.job_id?`\n    job_id=${JSON.stringify(query.job_id)},`:''}\n)\n`;
  const code=language==='python'?python:`POST ${base}/api/geographic-analysis/extract\nContent-Type: application/json\n\n${JSON.stringify(query,null,2)}\n`;
  const valid=years.every(y=>/^\d{4}$/.test(y)&&Number(y)>=1900&&Number(y)<=2100)&&years[0]<=years[1]
    &&bounds.every(v=>v.trim()!==''&&Number.isFinite(Number(v)))&&Number(bounds[0])<Number(bounds[2])&&Number(bounds[1])<Number(bounds[3]);
  const signature=JSON.stringify(query);
  async function copy(){
    try{await navigator.clipboard.writeText(code);setCopied(code);setCopyError(false);}catch{setCopyError(true);}
  }
  async function run(){
    setBusy(true);setError(null);setExtracted(null);
    try{setExtracted(await onExtract(query));setLastQuery(signature);}
    catch(problem){setError(problem instanceof Error?problem.message:'Subcube extraction failed.');}
    finally{setBusy(false);}
  }
  return <section className="odc-result-card geo-code-panel" aria-label="Geographic Analysis query code">
    <div className="geo-card-heading"><div><p className="odc-eyebrow">DYNAMIC GEOGRAPHIC SUBCUBE EXTRACTION</p><h2>Query Code</h2></div><div className="geo-heading-actions" role="group" aria-label="Query code language"><button type="button" aria-pressed={language==='python'} onClick={()=>setLanguage('python')}>Python</button><button type="button" aria-pressed={language==='http'} onClick={()=>setLanguage('http')}>HTTP</button><button type="button" onClick={()=>void copy()}>{copied===code?'Copied':'Copy code'}</button><button type="button" className="geo-run-query" disabled={!preset||busy||!valid} onClick={()=>void run()}>{busy?'Extracting…':'Run Query'}</button></div></div>
    <div className="geo-code-body"><h3>Retrieve a Geographic Event Candidate Subcube</h3><p>Query existing results. This call returns matching Candidate geometries, observations and source-run references without running the analysis again.</p>
      <div className="geo-retrieval-settings"><label>Start year<input aria-label="Query start year" type="number" min="1900" max="2100" value={years[0]} onChange={e=>setYears(old=>[e.target.value,old[1]])}/></label><label>End year<input aria-label="Query end year" type="number" min="1900" max="2100" value={years[1]} onChange={e=>setYears(old=>[old[0],e.target.value])}/></label><label>Event type<select aria-label="Query Event Type" value="Construction" disabled><option>Construction</option></select></label><label>Source analysis<select aria-label="Query source analysis" value={source} onChange={e=>setSource(e.target.value as 'latest'|'displayed')}><option value="latest">Latest completed analysis</option><option value="displayed" disabled={!job}>Displayed saved analysis</option></select></label></div>
      <div className="geo-query-aoi"><div><b>Explicit query AOI · {preset?.crs??'Loading CRS…'}</b><button type="button" disabled={!preset} onClick={()=>preset&&setBounds(preset.aoi_bounds.map(String))}>Use pilot example bounds</button></div><div className="geo-retrieval-settings">{['Min easting','Min northing','Max easting','Max northing'].map((name,index)=><label key={name}>{name}<input aria-label={`Query AOI ${name}`} type="number" step="any" value={bounds[index]} onChange={e=>setBounds(old=>old.map((value,i)=>i===index?e.target.value:value))}/></label>)}</div><p>This rectangle is an AOI within the Karlsruhe study area. It is not Karlsruhe’s city boundary.</p></div>
      <pre className="geo-query-code"><code>{code}</code></pre>{copyError?<p role="status">Clipboard access is unavailable. Select and copy the code above.</p>:null}
      {error?<p role="alert" className="geo-query-error">{error}</p>:null}
      {extracted?<div className="geo-query-result" role="status"><div><b>{extracted.summary.candidate_count} matching Candidates</b><span>{extracted.summary.dataset_count} ODC observations · {extracted.summary.affected_area_m2.toLocaleString('en-GB',{maximumFractionDigits:1})} m² affected area</span><small>{signature===lastQuery?'Query result is ready.':'Controls changed. Run Query again to apply them.'}</small></div><button type="button" onClick={()=>onShowMap(extracted)}>Show on map →</button></div>:null}
      {extracted?.coverage?<p className="geo-query-coverage">Query AOI: {extracted.coverage.query_area_m2.toLocaleString('en-GB',{maximumFractionDigits:0})} m² · Within saved analysis extent: {extracted.coverage.within_source_extent_m2.toLocaleString('en-GB',{maximumFractionDigits:0})} m² · Outside extent (unassessed): {extracted.coverage.outside_source_extent_m2.toLocaleString('en-GB',{maximumFractionDigits:0})} m²</p>:null}
      <p>Only the explicit AOI above is queried. Existing results cover the saved pilot extent; areas outside it are unassessed. Named whole-city retrieval is not implemented. The time range tests overlap with the actual DSM observation bracket, not an exact construction date. Python runs from the workspace root in the ODC environment.</p>
      <p>All matching Construction Candidates are returned without ranking.</p>
      <details className="geo-transport-details"><summary>Advanced: job submission and saved-run HTTP calls</summary><p>Use the analysis controls to generate new Candidates. The extraction query above only retrieves saved ones.</p><pre><code>{`POST ${base}/api/geographic-analysis/jobs\nContent-Type: application/json\n\n${JSON.stringify(parameters,null,2)}${job?`\n\nGET ${base}/api/geographic-analysis/jobs/${job.id}${hasResult?`\nGET ${base}/api/geographic-analysis/jobs/${job.id}/files/events.geojson`:''}`:''}`}</code></pre></details>
    </div>
  </section>;
}
