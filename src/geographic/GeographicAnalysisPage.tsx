import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {FeatureCollection} from 'geojson';
import GeographicMap from './GeographicMap';
import GeographicDiscoveryCode from './GeographicDiscoveryCode';
import GeographicSubcubeWorkspace from './GeographicSubcubeWorkspace';
import ImpactExplorer from './ImpactExplorer';
import type {GeiCatalog} from './subcubeTypes';
import {artifact,candidateColors,request,type Candidate,type Candidates,type Catalog,type DemInput,type DiscoveryQuery,type Job,type Parameters,type ProcessFigures,type Result,type Summary} from './types';
import '../odc/workbench.css';
import './geographic.css';

const empty:FeatureCollection={type:'FeatureCollection',features:[]};
const noCandidates:Candidates={type:'FeatureCollection',features:[]};
const area=(value:number)=>value.toLocaleString('en-GB',{maximumFractionDigits:0});
const shortDate=(value:string)=>value.slice(0,10);
const label=(feature:Candidate)=>`${feature.properties.event_type==='construction'?'Construction':'Demolition'} · ${area(feature.properties.area_m2)} m²`;

export default function GeographicAnalysisPage(){
  const mode=new URLSearchParams(location.search).get('mode');
  return mode==='impact'||mode==='revalidation'?<ImpactExplorer/>:<DiscoveryWorkspace/>;
}

function DiscoveryWorkspace(){
  const [catalog,setCatalog]=useState<Catalog|null>(null),[catalogRevision,refreshCatalog]=useState(0);
  const [job,setJob]=useState<Job|null>(null),[jobId,setJobId]=useState<string|null>(null);
  const [result,setResult]=useState<Result|null>(null),[loading,setLoading]=useState(false),[submitting,setSubmitting]=useState(false);
  const [parameters,setParameters]=useState<Parameters>({height_threshold_m:2,alphaearth_quantile:.1,min_change_area_m2:16});
  const [error,setError]=useState<string|null>(null),[selected,setSelected]=useState<string|null>(null);
  const [focus,setFocus]=useState<{id:string;revision:number}|null>(null),[fit,setFit]=useState(0);
  const [construction,setConstruction]=useState(true),[demolition,setDemolition]=useState(true),[search,setSearch]=useState('');
  const [showAlphaearth,setShowAlphaearth]=useState(false),[showOsm,setShowOsm]=useState(false),[basemap,setBasemap]=useState(true);
  const [showAllCandidates,setShowAllCandidates]=useState(false);
  const mode=new URLSearchParams(location.search).get('mode');
  const [view,setView]=useState<'map'|'code'|'subcube'>(mode==='subcube'||mode==='code'?mode:'map');
  const [subcubeOpened,setSubcubeOpened]=useState(new URLSearchParams(location.search).get('mode')==='subcube');
  const [gei,setGei]=useState<GeiCatalog|null>(null);
  const [discoveryQuery,setDiscoveryQuery]=useState<DiscoveryQuery|null>(null);
  const initialized=useRef(false),viewRevision=useRef(0),details=useRef<HTMLElement|null>(null);
  const active=job?.status==='queued'||job?.status==='running';
  useEffect(()=>{const old=document.title;document.title='Geographic Analysis | DEMCUBE';return()=>{document.title=old;};},[]);
  useEffect(()=>{const abort=new AbortController();request<GeiCatalog>('/api/geographic-analysis/gei',{signal:abort.signal}).then(value=>{if(!abort.signal.aborted)setGei(value);}).catch(()=>{});return()=>abort.abort();},[catalogRevision]);
  useEffect(()=>{
    const abort=new AbortController();
    request<Catalog>('/api/geographic-analysis/catalog',{signal:abort.signal}).then(value=>{
      if(abort.signal.aborted)return;setCatalog(value);
      if(!initialized.current){
        initialized.current=true;setParameters(value.preset.parameters);
        setDiscoveryQuery({spatial_scope:{bounds:value.preset.aoi_bounds,crs:value.preset.crs},
          observation_time_range:[value.preset.observations.find(o=>o.role==='before')?.times[0]?.slice(0,4)??'2016',value.preset.observations.find(o=>o.role==='after')?.times[0]?.slice(0,4)??'2022'],
          semantic:'Building',event_type:['Construction']});
        const requested=new URLSearchParams(location.search).get('job');
        const initial=value.jobs.find(j=>j.id===requested)??value.jobs.find(j=>j.status==='completed')??value.jobs[0];
        if(initial)setJobId(initial.id);
      }
    }).catch((problem:unknown)=>{if(!abort.signal.aborted)setError(problem instanceof Error?problem.message:'Cannot load the analysis catalog.');});
    return()=>abort.abort();
  },[catalogRevision]);

  useEffect(()=>{
    if(!jobId)return;
    const abort=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
    const revision=++viewRevision.current;
    setResult(null);setSelected(null);setFocus(null);setError(null);setLoading(true);setShowAllCandidates(false);
    const valid=()=>!abort.signal.aborted&&revision===viewRevision.current;
    async function poll(){
      try{
        const state=await request<Job>(`/api/geographic-analysis/jobs/${jobId}`,{signal:abort.signal});
        if(!valid())return;setJob(state);
        if(state.status==='queued'||state.status==='running'){setLoading(false);timer=setTimeout(()=>void poll(),1200);return;}
        if(state.status==='error'||state.status==='interrupted'){setLoading(false);refreshCatalog(value=>value+1);return;}
        const get=<T,>(name:string)=>request<T>(artifact(state.id,name),{signal:abort.signal});
        const [events,summary,inputs,alphaearth,osm,process]=await Promise.all([
          get<Candidates>('events.geojson'),get<Summary>('summary.json'),get<DemInput[]>('inputs.json'),
          get<FeatureCollection>('alphaearth-candidates.geojson'),get<FeatureCollection>('osm-evidence.geojson'),get<ProcessFigures>('process.json').catch(()=>null)]);
        if(!valid())return;
        if(events.type!=='FeatureCollection'||!Array.isArray(events.features))throw Error('Invalid Candidate GeoJSON result.');
        const majorCandidates=process?.presentation?await get<Candidates>('figure-candidates.geojson'):null;
        if(!valid())return;
        if(majorCandidates){
          const sourceIds=new Set(events.features.map(f=>f.properties.event_id));
          if(majorCandidates.type!=='FeatureCollection'||!Array.isArray(majorCandidates.features)||majorCandidates.features.length!==process!.presentation!.counts.candidates_shown||majorCandidates.features.some(f=>!sourceIds.has(f.properties.event_id)))throw Error('The major Candidate selection does not match this run. Reload the saved figure results.');
        }
        setResult({job:state,events,summary,inputs,alphaearth,osm,process,majorCandidates});setLoading(false);setFit(value=>value+1);
        setSelected(null);
        refreshCatalog(value=>value+1);
      }catch(problem){if(valid()){setLoading(false);setError(problem instanceof Error?problem.message:'Cannot load this analysis result.');}}
    }
    void poll();
    return()=>{abort.abort();if(timer)clearTimeout(timer);};
  },[jobId]);

  const candidateData=result?.events??noCandidates;
  const displayCandidates=useMemo<Candidates>(()=>{
    if(!result?.majorCandidates||showAllCandidates)return candidateData;
    const ids=new Set(result.majorCandidates.features.map(f=>f.properties.event_id));
    return {...noCandidates,features:candidateData.features.filter(f=>ids.has(f.properties.event_id))};
  },[candidateData,result?.majorCandidates,showAllCandidates]);
  const filtered=useMemo<Candidates>(()=>({...noCandidates,features:displayCandidates.features.filter(f=>
    (f.properties.event_type==='construction'?construction:demolition)&&
    (!search||`${f.properties.event_id} ${f.properties.event_type}`.toLowerCase().includes(search.toLowerCase())))}),[displayCandidates,construction,demolition,search]);
  const sorted=useMemo(()=>[...filtered.features].sort((a,b)=>b.properties.area_m2-a.properties.area_m2),[filtered]);
  const selectedFeature=filtered.features.find(f=>f.properties.event_id===selected)??null;
  const counts=useMemo(()=>({construction:displayCandidates.features.filter(f=>f.properties.event_type==='construction').length,
    demolition:displayCandidates.features.filter(f=>f.properties.event_type==='demolition').length}),[displayCandidates]);
  useEffect(()=>{if(selected&&!filtered.features.some(f=>f.properties.event_id===selected)){setSelected(null);setFocus(null);}},[filtered,selected]);
  const select=useCallback((id:string)=>{setSelected(id);setFocus(old=>({id,revision:(old?.revision??0)+1}));},[]);
  const viewJob=catalog?.jobs.find(j=>j.id===jobId);
  const usedParameters=viewJob?.discovery_request??viewJob?.query??parameters;
  const unionMode=result?.process?.policy==='union_buffer_local_dsm';
  const presentation=result?.process?.presentation;
  const preset=catalog?.preset;
  const aoi=result?.summary.aoi_geometry??((!result||JSON.stringify(result.summary.aoi_bounds)===JSON.stringify(preset?.aoi_bounds))?preset?.aoi??null:null);

  async function run(){
    if(!discoveryQuery)return;
    setError(null);setSubmitting(true);setConstruction(true);setDemolition(true);setSearch('');
    try{
      const submitted=await request<Job>('/api/geographic-analysis/discover',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...discoveryQuery,...parameters})});
      setJob(submitted);setJobId(submitted.id);setView('map');refreshCatalog(value=>value+1);
    }catch(problem){setError(problem instanceof Error?problem.message:'Cannot submit this analysis.');}
    finally{setSubmitting(false);}
  }

  return <div className="odc-workbench geo-workbench" lang="en">
    <header className="odc-header"><a className="odc-brand" href="/?area=leeds"><span>◇</span><div><strong>DEMCUBE</strong><small>LOCAL DATA WORKSPACE</small></div></a>
      <nav aria-label="Workspace"><a href="/?area=leeds">Coverage map</a><a href="/extract">Raster extraction</a><a href="/data-events">Data Event Subcube</a><a className="current" href="/data-events?view=geographic" aria-current="page">Geographic Analysis</a></nav>
      <span className={`odc-connection ${catalog?'online':''}`}><i/>{catalog?'Local ODC pilot':'Connecting…'}</span>
    </header>
    <main className="odc-main geo-main">
      <div className="odc-page-heading"><div><p className="odc-eyebrow">{view==='subcube'?'GEOGRAPHIC EVENT SUBCUBE · GEI RETRIEVAL':'STEP 1 · GEOGRAPHIC EVENT DISCOVERY'}</p><h1>{view==='subcube'?'Explore events through their DEM observations.':'See the evidence. Explore the Candidates.'}</h1><p>{view==='subcube'?'Registered events → shared 256 m cells → sparse ODC observations.':'(AlphaEarth + historical OSM) -> buffered union -> local ODC DSM verification.'}</p></div><span className="geo-provisional">{view==='subcube'?'Registered Candidates · GEI':'Provisional detection results'}</span></div>
      <div className="geo-layout">
        <aside className="odc-query-panel geo-sidebar" aria-label="Geographic analysis settings">
          <div className="odc-panel-title"><h2>Analysis workspace</h2><span>1 km² pilot</span></div>
          <section className="geo-side-section"><h3><b>01</b> Reviewed study area</h3><strong>Karlsruhe, Germany</strong><p>Supplied evidence covers this 1 km² area. Other areas need matching AlphaEarth / OSM evidence and reviewed ODC inputs.</p>
            <div className="geo-source-times">{preset?.observations.map(o=><div key={o.role}><span>{o.role==='before'?'Earlier DSM':'Later DSM'}</span><b>{o.times.map(shortDate).join(' / ')||'Not supplied'}</b><small>{o.measurement} · {preset.resolution_m} m · {o.product.replace('de_bw_lgl_','')}</small></div>)}</div>
            <details><summary>Study area coordinates</summary><p>{preset?.crs??'Loading CRS…'}</p><code>{preset?.aoi_bounds.join(', ')}</code></details>
          </section>
          <form hidden={view==='subcube'} onSubmit={event=>{event.preventDefault();void run();}}><fieldset disabled={!catalog||active||submitting}>
            <section className="geo-side-section"><h3><b>02</b> Parameters for next run</h3>
              <label>Height threshold (m)<input aria-label="Height threshold (m)" type="number" min="0.1" max="100" step="0.1" value={parameters.height_threshold_m} onChange={event=>setParameters(p=>({...p,height_threshold_m:Number(event.target.value)}))}/></label>
              <label>Low-similarity quantile <output>{Math.round(parameters.alphaearth_quantile*100)}%</output><input aria-label="Low-similarity quantile" type="range" min="0.01" max="0.5" step="0.01" value={parameters.alphaearth_quantile} onChange={event=>setParameters(p=>({...p,alphaearth_quantile:Number(event.target.value)}))}/></label>
              <label>Minimum Candidate area (m²)<input aria-label="Minimum Candidate area (m²)" type="number" min="1" step="1" value={parameters.min_change_area_m2} onChange={event=>setParameters(p=>({...p,min_change_area_m2:Number(event.target.value)}))}/></label>
              <label>Candidate buffer (m)<input aria-label="Candidate buffer (m)" type="number" min="0" max="100" step="1" value={parameters.candidate_buffer_m??10} onChange={event=>setParameters(p=>({...p,candidate_buffer_m:Number(event.target.value)}))}/></label>
              <button type="submit" className="odc-run-button">{active?'Analysis in progress…':submitting?'Submitting…':'Run Geographic Discovery'}<span aria-hidden="true">→</span></button><p>Reads the reviewed ODC Datasets and saves a new file-based run.</p>
            </section>
          </fieldset></form>
          <section className="geo-side-section"><h3><b>03</b> Saved analyses</h3><label>Open saved run<select aria-label="Open saved run" value={jobId??''} disabled={submitting} onChange={event=>setJobId(event.target.value)}><option value="" disabled>Select a saved run</option>{catalog?.jobs.map(item=><option key={item.id} value={item.id}>{new Date(item.created_at).toLocaleString('en-GB',{timeZone:'UTC',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})} UTC · {item.status}{item.result?` · ${item.result.candidate_count} Candidates`:''}</option>)}</select></label>
            <button type="button" className="geo-text-button" onClick={()=>refreshCatalog(value=>value+1)}>Refresh saved runs ↻</button>
            {job?<div className="geo-job-status" role="status"><b>{job.status==='completed'?job.result?.status.replaceAll('_',' '):job.status}</b><code>{job.id}</code>{active?<><div className="geo-progress" role="progressbar" aria-label="Geographic analysis running"><i/></div><p>Queued or reading ODC pixels and evaluating the evidence. You can return to this run later.</p></>:null}</div>:null}
          </section>
          <div className="geo-method-note"><b>Evidence, not confirmed projects</b><p>DSM: actual 2016 / 2022 acquisitions. AlphaEarth: {preset?.alphaearth_years.join(' / ')??'2017 / 2022'}. OSM snapshots describe mapping, not construction dates. Register detected Candidates in Geographic Subcube; registration keeps their unconfirmed status.</p></div>
        </aside>
        <div className="geo-content">
          {error?<div className="odc-error" role="alert"><b>Unable to load analysis</b><span>{error}</span><button type="button" onClick={()=>{setError(null);refreshCatalog(value=>value+1);}}>Retry catalog</button></div>:null}
          {job&&(job.status==='error'||job.status==='interrupted')?<div className="odc-error" role="alert"><b>Analysis {job.status}</b><span>{job.message??'This run has no completed result.'}</span></div>:null}
          <div className="odc-stat-grid geo-stats" hidden={view==='subcube'}><div><span>Candidates shown</span><strong>{result?filtered.features.length:'—'}</strong><p>{result?`${candidateData.features.length} saved in this run`:'A completed run will appear here'}</p></div><div><span>Jointly valid DSM area</span><strong>{result?(result.summary.common_valid_area_m2/1e6).toLocaleString('en-GB',{maximumFractionDigits:3}):'—'}<small>km²</small></strong><p>Paired valid pixels in the source analysis</p></div><div><span>Real ODC input Datasets</span><strong>{result?result.inputs.length:'—'}</strong><p>UUIDs and actual acquisition dates</p></div><div><span>Current run threshold</span><strong>{result?usedParameters.height_threshold_m:'—'}<small>m</small></strong><p>{result?`Minimum area ${usedParameters.min_change_area_m2} m²`:'Numerical parameters, not confidence'}</p></div></div>
          <div className="geo-view-navigation"><div className="geo-view-tabs" role="tablist" aria-label="Analysis view"><button type="button" role="tab" id="geo-map-tab" aria-selected={view==='map'} aria-controls="geo-map-panel" onClick={()=>{setView('map');setFit(value=>value+1);}}>Map &amp; Candidates</button><button type="button" role="tab" id="geo-code-tab" aria-selected={view==='code'} aria-controls="geo-code-panel" onClick={()=>setView('code')}>Discovery Code</button><button type="button" role="tab" id="geo-subcube-tab" aria-selected={view==='subcube'} aria-controls="geo-subcube-panel" onClick={()=>{setSubcubeOpened(true);setView('subcube');}}>Geographic Subcube</button></div><a href="/data-events?view=geographic&amp;mode=impact">Impact Explorer ↗</a></div>
          <div id="geo-subcube-panel" role="tabpanel" aria-labelledby="geo-subcube-tab" hidden={view!=='subcube'}>{subcubeOpened?<GeographicSubcubeWorkspace preset={preset} job={job} visible={view==='subcube'} gei={gei} onRegistered={()=>refreshCatalog(v=>v+1)}/>:null}</div>
          <div id="geo-code-panel" role="tabpanel" aria-labelledby="geo-code-tab" hidden={view!=='code'}><GeographicDiscoveryCode query={discoveryQuery} parameters={parameters} preset={preset} job={job} busy={active||submitting} onChange={setDiscoveryQuery} onRun={()=>void run()}/></div>
          <div id="geo-map-panel" className="geo-result-panels" role="tabpanel" aria-labelledby="geo-map-tab" hidden={view!=='map'}>
          <section className="odc-result-card geo-map-card">
            <div className="geo-card-heading"><div><p className="odc-eyebrow">REAL ODC RESULTS · EPSG:4326 DISPLAY</p><h2>{unionMode?'Geographic Event Candidates':'Original saved Candidates (OSM required)'}</h2></div><div className="geo-heading-actions"><button type="button" onClick={()=>setFit(value=>value+1)} disabled={!catalog}>Fit study area</button>{result?<a href={artifact(result.job.id,'events.geojson')} download>↓ GeoJSON</a>:null}</div></div>
            <div className="geo-map-controls"><label><input type="checkbox" aria-label="Show construction Candidates" checked={construction} onChange={e=>setConstruction(e.target.checked)}/><i style={{background:candidateColors.construction}}/>Construction <b>{counts.construction}</b></label><label><input type="checkbox" aria-label="Show demolition Candidates" checked={demolition} onChange={e=>setDemolition(e.target.checked)}/><i style={{background:candidateColors.demolition}}/>Demolition <b>{counts.demolition}</b></label>{result?.majorCandidates?<><span className="geo-control-divider"/><label><input type="checkbox" aria-label="Show all saved Candidates" checked={showAllCandidates} onChange={e=>{setShowAllCandidates(e.target.checked);setSelected(null);setFocus(null);setFit(v=>v+1);}}/>Show all ({candidateData.features.length})</label></>:null}<span className="geo-control-divider"/><label><input type="checkbox" checked={showAlphaearth} aria-label="Show AlphaEarth regions" onChange={e=>setShowAlphaearth(e.target.checked)}/>AlphaEarth regions</label><label><input type="checkbox" checked={showOsm} aria-label="Show historical OSM differences" onChange={e=>setShowOsm(e.target.checked)}/>OSM differences</label><label><input type="checkbox" checked={basemap} aria-label="Show basemap" onChange={e=>setBasemap(e.target.checked)}/>Basemap</label></div>
            {result?.majorCandidates?<p className="geo-map-scope" role="status">{showAllCandidates?`${filtered.features.length} of ${candidateData.features.length} Candidates shown. All saved results are available.`:`${filtered.features.length} of ${candidateData.features.length} Candidates shown. Major candidates match the publication figure; display area ≥ ${presentation?.parameters.candidate_display_min_area_m2} m². Analysis results are unchanged.`}</p>:null}
            <div className="geo-explorer"><div className="geo-map-wrap"><GeographicMap candidateStyle={result?.majorCandidates&&!showAllCandidates?'outline':'solid'} events={filtered} aoi={aoi} alphaearth={result?.alphaearth??empty} osm={result?.osm??empty} selected={selectedFeature?.properties.event_id??null} focus={focus} fit={fit} basemap={basemap} showAlphaearth={showAlphaearth} showOsm={showOsm} onSelect={select}/>
              {loading?<div className="geo-map-note" role="status">Loading this run’s real result artifacts…</div>:!result?<div className="geo-map-note">{active?'Analysis is running. Candidate polygons appear after completion.':'Choose a completed run or start the reviewed pilot.'}</div>:filtered.features.length===0?<div className="geo-map-note" role="status">{candidateData.features.length?'No Candidates match the current filters.':'No Geographic Event Candidates were produced by this run.'}</div>:null}
              <div className="geo-map-caption">Solid frame: source-analysis AOI · Yellow edge: selected Candidate</div>
            </div><aside className="geo-candidate-panel" aria-label="Candidate result list"><div><h3>{filtered.features.length} visible Candidates</h3><span>{candidateData.features.length} saved in this run · {result?.majorCandidates&&!showAllCandidates?'major candidates':'all candidates'}</span><input type="search" aria-label="Search Candidates" placeholder="Search type or Candidate ID" value={search} onChange={e=>setSearch(e.target.value)}/></div><div className="geo-candidate-list">{sorted.map((feature,index)=><button type="button" key={feature.properties.event_id} aria-label={`Select Candidate ${feature.properties.event_id}`} aria-pressed={selectedFeature?.properties.event_id===feature.properties.event_id} onClick={()=>select(feature.properties.event_id)}><span className="geo-list-number">{String(index+1).padStart(2,'0')}</span><div><b style={{color:candidateColors[feature.properties.event_type]}}>{label(feature)}</b><small>{feature.properties.event_id.slice(0,18)}…</small><span>DSM-supported · Candidate</span></div><i>↗</i></button>)}</div></aside></div>
            <div className="geo-selection-bar">{selectedFeature?<><span><b>{label(selectedFeature)}</b> · selected Candidate</span><button type="button" onClick={()=>details.current?.scrollIntoView({behavior:'smooth',block:'start'})}>Inspect evidence ↓</button><button type="button" onClick={()=>{setSelected(null);setFocus(null);}}>Clear selection</button></>:<span>Click a polygon or list entry to inspect its evidence and ODC sources.</span>}<small>Changes are provisional; neither project counts nor confirmed events.</small></div>
          </section>
          <section id="discovery-process" className="odc-result-card geo-evidence" aria-label="Progressive Discovery evidence"><div className="geo-card-heading"><div><p className="odc-eyebrow">{presentation?'DISCOVERY PROCESS':unionMode?'MULTISOURCE-GUIDED LOCAL ANALYSIS':'REVISED VIEW - OSM IS SUPPORTING EVIDENCE'}</p><h2>{presentation?'Coarse-to-fine geographic event discovery':unionMode?'Independent proposals, buffered union, local DSM':'DSM change candidates with OSM evidence'}</h2></div><span>{presentation?<span className="geo-publication-downloads"><a href={artifact(result!.job.id,'figure.png')} download aria-label="Download figure PNG">PNG</a><a href={artifact(result!.job.id,'figure.pdf')} download aria-label="Download figure PDF">PDF</a><a href={artifact(result!.job.id,'figure.svg')} download aria-label="Download figure SVG">SVG</a></span>:'Click a figure to open full size'}</span></div>
            {presentation?<ol className="geo-process-flow geo-publication-flow" aria-label="Discovery selection stages"><li><b>01</b><span>Potential change</span></li><li><b>02</b><span>Building-change evidence</span></li><li><b>03</b><span>Candidate search regions</span></li><li><b>04</b><span>DSM-supported candidates</span></li></ol>:unionMode?<ol className="geo-process-flow" aria-label="Discovery selection stages"><li><b>{result.process?.alphaearth_region_count}</b><span>AlphaEarth proposals</span></li><li><b>{result.process?.osm_region_count}</b><span>Independent OSM patches</span></li><li><b>+{result.process?.candidate_buffer_m} m</b><span>Union and boundary buffer</span></li><li><b>{area(result.process?.read_area_m2??0)} m²</b><span>Local DSM verification</span></li></ol>:<ol className="geo-process-flow" aria-label="Discovery selection stages"><li><b>{result?.process?.alphaearth_region_count??'—'}</b><span>AlphaEarth regions</span></li><li><b>{result?.process?.retained_region_count??'—'}</b><span>Continue to DSM - OSM optional</span></li><li><b>{result?.process?`${area(result.process.verification_area_m2)} m²`:'—'}</b><span>DSM verification area</span></li><li><b>{result?.process?.event_count??'—'}</b><span>DSM change candidates</span></li></ol>}
            <div className="geo-stage-grid">{(presentation?[
              {name:'AlphaEarth proposals',file:'process-alphaearth.png',note:`Major low-similarity regions (${presentation.counts.ae_shown} shown); similarity background retained.`},
              {name:'Historical OSM proposals',file:'process-osm.png',note:'Nearby mapped additions and removals are merged into major proposal zones for display.'},
              {name:'Candidate search regions',file:'process-union.png',note:'Major portions of the actual analysis domain. Dark green: union core; light green: buffered search region.'},
              {name:'DSM-supported candidates',file:'process-dem.png',note:`Faded local elevation difference with ${presentation.counts.candidates_shown} major, exact candidate footprints. G01-G03 reference saved candidates.`}
            ]:unionMode?[
              {name:'AlphaEarth independent proposals',file:'process-alphaearth.png',note:'Low temporal similarity proposes regions independently of historical OSM.'},
              {name:'Historical OSM independent proposals',file:'process-osm.png',note:'Mapped additions and removals across the AOI, including regions outside AlphaEarth proposals.'},
              {name:'Candidate union and buffer',file:'process-union.png',note:`AlphaEarth UNION historical OSM, expanded by ${result?.process?.candidate_buffer_m} m and clipped to the AOI.`},
              {name:'Local DSM height verification',file:'process-dem.png',note:`Raw local DSM difference. Candidate polygons are checked separately: |Δh| ≥ ${result?.process?.height_threshold_m} m and 8-connected area ≥ ${result?.process?.min_change_area_m2} m², with topology repair. Vegetation exclusion and building confirmation are not implemented.`}
            ]:[
              {name:'AlphaEarth potential change',file:'process-alphaearth.png',note:`${result?.process?.alphaearth_years.join(' → ')??'Temporal similarity'}: outlined regions are the initial change hypotheses.`},
              {name:'OSM supporting evidence - no exclusion',file:'process-osm.png',note:`All ${result?.process?.retained_region_count??'--'} AlphaEarth regions continue to DSM verification. Red/blue are OSM additions/removals, not mandatory masks.`},
              {name:'DSM verification in all AlphaEarth regions',file:'process-dem.png',note:`All AlphaEarth regions display signed DSM height differences, including those without OSM support. Height threshold: ${result?.process?.height_threshold_m??'—'} m.`},
              {name:'DSM change candidates - OSM annotated',file:'process-events.png',note:`${result?.process?.event_types.construction??'—'} positive-height / ${result?.process?.event_types.demolition??'—'} negative-height candidates. OSM annotates entire polygons; it does not clip them. Building semantics remain unconfirmed.`}
            ]).map((stage,index)=><article key={stage.file}><div><span>{String(index+1).padStart(2,'0')}</span><h3>{stage.name}</h3></div>{result?.process?<a href={artifact(result.job.id,stage.file)+'?style=publication-v1'} target="_blank" rel="noreferrer"><img src={artifact(result.job.id,stage.file)+'?style=publication-v1'} alt={stage.name} loading="lazy"/></a>:<div className="geo-figure-placeholder">{result?'Progressive figures are not available for this run.':'Available with a completed run'}</div>}<p>{stage.note}</p></article>)}</div>
            <p className="geo-process-note">{presentation?`For readability, minor regions are omitted and nearby OSM objects are aggregated only in this figure. Candidate footprints shown are at least ${presentation.parameters.candidate_display_min_area_m2} m²; the analysis threshold remains ${result?.process?.min_change_area_m2} m². All ${presentation.counts.candidates_total} saved candidates and the actual read domain remain unchanged.`:unionMode?`Independent proposal union selects the analysis domain. Buffer: ${result?.process?.candidate_buffer_m} m. Only local DSM windows were read; no full-AOI DSM baseline was computed. Read-area reduction compares requests against a hypothetical full grid, not measured runtime. Results retain actual observation brackets and ODC UUIDs and are not yet GEI-registered.`:<>Revised interpretation: candidate footprints come from DSM height and area thresholds inside all AlphaEarth regions. OSM only annotates evidence; candidates without matching OSM records remain visible. Construction/Demolition are hypotheses, not confirmed building events. These derived candidates are not GEI-registered. The original saved map and {result?.process?.original_event_count??'--'} source-run candidates above are unchanged. The source run also computed a full-AOI baseline.</>}</p>
            {presentation?<details className="geo-figure-details"><summary>Figure settings and representative IDs</summary><p>Display thresholds: AlphaEarth {presentation.parameters.ae_min_area_m2} m²; merged OSM {presentation.parameters.osm_min_area_m2} m²; merge gap {presentation.parameters.osm_merge_gap_m} m; major search components {presentation.parameters.search_min_area_m2} m². These are cartographic settings, not detection thresholds.</p><div>{presentation.representative_labels.map(item=><p key={item.display_id}><b>{item.display_id}</b><code>{item.event_id}</code></p>)}</div><a href={artifact(result!.job.id,'figure.json')} download>Figure provenance and display parameters</a></details>:null}
            {result?.process?<p className="geo-process-note"><a href={artifact(result.job.id,'process-candidates.geojson')} download>{unionMode?'Download Geographic Event Candidates (GeoJSON)':'Download revised DSM change candidates (GeoJSON)'}</a></p>:null}
            {result&&result.process?.full_aoi_baseline_computed!==false?<details className="geo-baseline-reference"><summary>Full-AOI DSM difference - baseline reference only</summary><p>This is the original full-area comparison, separate from the retained-region views above.</p><a href={artifact(result.job.id,'dem.png')} target="_blank" rel="noreferrer"><img src={artifact(result.job.id,'dem.png')} alt="Full-AOI DSM difference baseline reference" loading="lazy"/></a></details>:null}
          </section>
          <div className="geo-details-grid"><section className="odc-result-card geo-candidate-detail" aria-label="Candidate evidence and provenance" ref={details}><div className="geo-card-heading"><div><p className="odc-eyebrow">TRACE THIS RESULT</p><h2>Candidate evidence and provenance</h2></div><span className="geo-provisional">Candidate</span></div>{selectedFeature?<div className="geo-detail-body"><h3 style={{color:candidateColors[selectedFeature.properties.event_type]}}>{label(selectedFeature)}</h3><dl><dt>Candidate ID</dt><dd><code>{selectedFeature.properties.event_id}</code></dd><dt>Analysis Run</dt><dd><code>{selectedFeature.properties.analysis_run}</code></dd><dt>Detection method</dt><dd>{selectedFeature.properties.method??'AlphaEarth → historical OSM → DSM differencing'}</dd><dt>Observation bracket</dt><dd>{selectedFeature.properties.observation_time_range?.map(shortDate).join(' → ')??[...new Set(selectedFeature.properties.dem_inputs.map(input=>shortDate(input.observation_start)))].sort().join(' → ')} · exact occurrence date unknown</dd><dt>GEI registration</dt><dd>Run-scoped detection ID. Persistent GEI identities and mappings are shown in Geographic Subcube.</dd>{selectedFeature.properties.height_change?<><dt>Signed Δh evidence</dt><dd>Mean {selectedFeature.properties.height_change.mean_m.toFixed(2)} m · median {selectedFeature.properties.height_change.median_m.toFixed(2)} m · {selectedFeature.properties.height_change.valid_pixels} valid pixels<br/>{selectedFeature.properties.height_change.definition}</dd></>:null}<dt>Semantic class / status</dt><dd>{selectedFeature.properties.semantic_class} / {selectedFeature.properties.detection_status}</dd><dt>Numerical evidence</dt><dd>|Δh| threshold {selectedFeature.properties.parameters.height_threshold_m} m · area ≥ {selectedFeature.properties.parameters.min_area_m2} m²</dd><dt>AlphaEarth gate</dt><dd>Lowest {Math.round(selectedFeature.properties.parameters.similarity_quantile*100)}% similarity · cutoff {selectedFeature.properties.parameters.similarity_cutoff.toFixed(4)}</dd></dl><h4>Intersecting ODC observations · {selectedFeature.properties.dem_inputs.length}</h4>{selectedFeature.properties.dem_inputs.map(input=><article className="geo-observation" key={input.uuid}><div><b>{input.role==='before'?'Earlier DSM':'Later DSM'}</b><span>{shortDate(input.observation_start)}</span></div><code>{input.uuid}</code><small>{input.product} · {input.measurement} · {input.native_resolution_m} m</small><details><summary>Dataset references and metadata</summary><dl><dt>Actual acquisition</dt><dd>{input.observation_start}</dd><dt>Nominal campaign date</dt><dd>{input.nominal_datetime}</dd><dt>Source CRS / height reference</dt><dd>{input.source_crs} / {input.vertical_reference}</dd><dt>NoData / units</dt><dd>{input.measurement_definition?.nodata??'See indexed measurement'} / {input.measurement_definition?.units??'See product'}</dd></dl>{input.source_uris.map(uri=><code key={uri}>{uri}</code>)}<code>{input.measurement_reference.path}</code></details></article>)}<p className="geo-detail-note">{selectedFeature.properties.dataset_membership_basis}. This run has {result?.inputs.length} ODC input Datasets in total. GEI registration associates these footprints with the shared 256 m Chunk registry. Local detection I/O windows remain distinct from registered Chunks.</p></div>:<div className="geo-empty">Select a visible Candidate to view its real input UUIDs and evidence.</div>}</section>
            <section className="odc-result-card geo-run-detail"><div className="geo-card-heading"><div><p className="odc-eyebrow">REPRODUCIBLE CONTEXT</p><h2>Run and interpretation</h2></div></div>{result?<div className="geo-detail-body"><dl><dt>Analysis Run ID</dt><dd><code>{result.summary.analysis_run}</code></dd><dt>Job ID</dt><dd><code>{result.job.id}</code></dd><dt>Operation</dt><dd>{result.job.operation==='geographic_event_discovery'?'Fresh ODC-backed discovery':'Saved legacy detection run'}</dd><dt>Result status</dt><dd>{result.summary.pipeline_status}</dd><dt>Analysis CRS / resolution</dt><dd>{result.summary.crs} / {preset?.resolution_m} m</dd><dt>Input observations</dt><dd>{result.inputs.length} real ODC Datasets</dd><dt>Registered geographic events</dt><dd>{gei?.registered_runs.find(r=>r.source_job_id===result.job.id)?`${gei.registered_runs.find(r=>r.source_job_id===result.job.id)!.event_count} Candidates registered in GEI`:'Detection files only; register this run in Geographic Subcube'}</dd></dl><h4>Interpret with the evidence</h4><p>{result.summary.vertical_datum_status}.</p><p>AlphaEarth and DSM use different start years. Historical OSM mapping differences do not establish construction dates. {unionMode?'The proposal union and buffer bound the local search; changes outside it are not assessed.':'The original gate can exclude unknown regions or truncate change geometry.'}</p><p>Numerical DSM changes can also reflect acquisition, processing or registration differences. These are not independently confirmed geographic events.</p><div className="geo-downloads"><a href={artifact(result.job.id,'records.json')} download>Candidate records ↓</a><a href={artifact(result.job.id,'inputs.json')} download>ODC inputs ↓</a>{result.job.operation==='geographic_event_discovery'?<a href={artifact(result.job.id,'discovery.json')} download>Discovery result ↓</a>:null}<a href={artifact(result.job.id,'delta-h.tif')} download>Signed Δh raster ↓</a><a href={artifact(result.job.id,'summary.json')} download>Summary ↓</a><a href={artifact(result.job.id,'odc-reads.json')} download>Read log ↓</a></div></div>:<div className="geo-empty">Run context will appear with a completed result.</div>}</section></div>
          </div>
        </div>
      </div><footer className="odc-page-footer"><span>GEOGRAPHIC EVENT ANALYSIS · LOCAL KARLSRUHE PILOT</span><span>Real ODC inputs · separate Discovery and GEI retrieval · shared Chunk grid</span></footer>
    </main>
  </div>;
}
