import {useEffect,useState} from 'react';
import type {FeatureCollection} from 'geojson';
import type {ImageSourceSpecification} from 'maplibre-gl';
import GeographicMap from './GeographicMap';
import {request,type AreaGeometry} from './types';
import type {ImpactNotification} from './subcubeTypes';
import '../odc/workbench.css';
import './geographic.css';
import './impact.css';

const route='/data-events?view=geographic';
const api='/api/geographic-analysis/cross-layer-impact';
const empty:FeatureCollection={type:'FeatureCollection',features:[]};
const colors={update:'#92174a',chunks:'#42647d',analysis:'#a26516',candidates:'#08765d'};
const number=new Intl.NumberFormat('en-GB',{maximumFractionDigits:1});

type ScenarioId='A'|'B'|'C';
interface Verification {match:boolean;expected_run_ids:string[]}
interface ScenarioSummary {id:ScenarioId;title:string;event_id:string;affected_chunks:number;affected_runs:number;
  related_candidates:number;overlapping_candidates:number;polygon_baseline_runs:number;polygon_baseline_missed_runs:number;verification:Verification;impact_notifications?:number}
interface Manifest {scenarios:ScenarioSummary[];registered_analysis_runs:number;unique_original_candidates:number;
  hillshade_corners:ImageSourceSpecification['coordinates'];geographic_detection_runs_executed:number}
interface RecordedRun {analysis_run_id:string;aoi:AreaGeometry;input_read_footprint:AreaGeometry;window_count:number;candidate_count:number}
interface MatchedRun {analysis_run_id:string;method:string;matched_chunk_ids:string[];related_candidate_ids:string[];
  observation:{dataset_id:string;observed_at:string;used_version_id:string;updated_version_id:string;identity_basis:string};
  dependencies:{chunk_id:string;overlap_m2:number}[]}
interface Candidate {event_id:string;geometry:AreaGeometry;analysis_run_ids:string[]}
interface ImpactResponse {
  scenario_id:ScenarioId;geometry_crs:string;verification:Verification;
  data_event:{event_id:string;action_id:string;simulated:boolean;dataset_id:string;observation_time:string;
    footprint:AreaGeometry;before_version_id:string;after_version_id:string;changed_pixels:number};
  affected_chunks:{chunk_id:string;geometry:AreaGeometry;changed_pixels:number}[];
  affected_analysis_runs:MatchedRun[];
  related_geographic_events:{event_id:string;matched_analysis_run_ids:string[]}[];
  spatial_context:{overlapping_candidate_ids:string[]};
  polygon_only_baseline:{analysis_run_ids:string[];missed_run_ids:string[]};
  propagation?:{triggered_by:'data_event_completion'|'manual';notification_count:number};
  impact_notifications?:ImpactNotification[];
  scene:{analysis_runs:RecordedRun[];existing_candidates:Candidate[];extent:AreaGeometry};
}

function useImpact(eventId:string|undefined){
  const [loaded,setLoaded]=useState<{eventId:string;response:ImpactResponse}|null>(null);
  const [failure,setFailure]=useState<{eventId:string;message:string}|null>(null);
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    if(!eventId)return;
    const abort=new AbortController();
    request<ImpactResponse>(`/api/data-events/${eventId}/cross-layer-impact`,{signal:abort.signal}).then(response=>{
      if(response.geometry_crs!=='EPSG:4326'||response.data_event.event_id!==eventId)throw new Error('The impact response does not match the selected event.');
      if(!abort.signal.aborted)setLoaded({eventId,response});
    }).catch((error:unknown)=>{if(!abort.signal.aborted)setFailure({eventId,message:error instanceof Error?error.message:'Unable to trace this Data Event.'});});
    return()=>abort.abort();
  },[eventId,attempt]);
  return {response:loaded?.eventId===eventId?loaded?.response:null,error:failure?.eventId===eventId?failure?.message:null,
    retry:()=>{setFailure(null);retry(value=>value+1);}};
}

function Explorer({data,manifest}:{data:ImpactResponse;manifest:Manifest}){
  const [layers,setLayers]=useState({update:true,chunks:true,analysis:true,candidates:true});
  const [chunkId,setChunk]=useState<string|null>(null);
  const [runId,setRun]=useState<string|null>(null);
  const [candidateId,setCandidate]=useState<string|null>(null);
  const [zoom,setZoom]=useState({geometry:data.scene.extent,revision:0});
  const [focus,setFocus]=useState<{id:string;revision:number}|null>(null);
  const event=data.data_event;
  const selectedChunk=data.affected_chunks.find(chunk=>chunk.chunk_id===chunkId);
  const selectedRun=data.affected_analysis_runs.find(run=>run.analysis_run_id===runId);
  const selectedInput=data.scene.analysis_runs.find(run=>run.analysis_run_id===runId);
  const currentRun=selectedInput??data.scene.analysis_runs[0];
  const visibleRelated=selectedRun?data.related_geographic_events.filter(candidate=>candidate.matched_analysis_run_ids.includes(selectedRun.analysis_run_id)):data.related_geographic_events;
  const spatial=new Set(data.spatial_context.overlapping_candidate_ids);
  const related=new Set(data.related_geographic_events.map(candidate=>candidate.event_id));
  const missed=data.polygon_only_baseline.missed_run_ids.length;
  const candidates:FeatureCollection<AreaGeometry,{event_id:string;event_type:string;display_color:string}>={type:'FeatureCollection',features:layers.candidates?
    data.scene.existing_candidates.map(candidate=>({type:'Feature',geometry:candidate.geometry,properties:{event_id:candidate.event_id,
      event_type:'construction',display_color:colors.candidates}})):[]};
  const chunks:FeatureCollection<AreaGeometry,{chunk_id:string}>={type:'FeatureCollection',features:layers.chunks?
    data.affected_chunks.map(chunk=>({type:'Feature',geometry:chunk.geometry,properties:{chunk_id:chunk.chunk_id}})):[]};
  const overlays:FeatureCollection<AreaGeometry,{kind:'update'|'dependency'}>={type:'FeatureCollection',features:[]};
  if(layers.update)overlays.features.push({type:'Feature',geometry:event.footprint,properties:{kind:'update'}});
  if(layers.analysis&&selectedInput)overlays.features.push({type:'Feature',geometry:selectedInput.input_read_footprint,properties:{kind:'dependency'}});
  const affectedCount=data.affected_analysis_runs.length;
  const context=data.scenario_id==='B'
    ?`No existing candidate overlaps this update. Recorded DSM dependencies still identify ${affectedCount} analysis runs.`
    :data.scenario_id==='C'
      ?'This update uses a neighboring DSM tile outside both recorded input areas. The dependency trace ends at the Chunk.'
      :`${spatial.size} existing candidate${spatial.size===1?'':'s'} overlap the update. ${affectedCount} analysis runs match the recorded inputs.`;

  function fit(geometry:AreaGeometry){setZoom(value=>({geometry,revision:value.revision+1}));}
  function pickChunk(id:string){setChunk(id);setRun(null);setCandidate(null);setLayers(value=>({...value,chunks:true}));}
  function pickRun(id:string){
    setRun(id);setCandidate(null);setLayers(value=>({...value,analysis:true}));
    const run=data.scene.analysis_runs.find(item=>item.analysis_run_id===id);
    if(run)fit(run.aoi);
  }
  function pickCandidate(id:string){
    setCandidate(id);setLayers(value=>({...value,candidates:true}));
    setFocus(value=>({id,revision:(value?.revision??0)+1}));
  }

  return <>
    <div className="ie-context" role="status"><b>Scenario {data.scenario_id}</b><p>{context}</p></div>
    {data.propagation&&<section className="ie-notice-banner" aria-label="Propagation result">
      <div><h2>{data.propagation.notification_count} impact notifications</h2><p>{data.propagation.notification_count
        ?'Data Event Processing automatically recorded these notices. They appear when the existing Geographic Event Subcube is retrieved.'
        :'Data Event Processing completed. This update matched no recorded analysis inputs.'}</p></div>
      {data.propagation.notification_count>0&&<a href={`${route}&mode=subcube&extract=1&notice=${event.event_id}`}>Retrieve Geographic Event Subcube →</a>}
    </section>}
    <div className="ie-explorer">
      <section className="odc-result-card ie-map-card" aria-labelledby="ie-map-title">
        <div className="ie-card-head"><div><h2 id="ie-map-title">Karlsruhe map</h2><p>Select a Chunk on the map or use the dependency trace.</p></div>
          <div className="ie-actions"><button type="button" onClick={()=>fit(data.scene.extent)}>Fit context</button>
            <button type="button" className="ie-primary" onClick={()=>{setLayers(value=>({...value,update:true}));fit(event.footprint);}}>Zoom to update</button></div></div>
        <div className="ie-layers" aria-label="Map layers">{([
          ['update','Update footprint'],['chunks','Affected DEM Chunks'],['analysis','Analysis Run input AOI'],['candidates','Existing candidates'],
        ] as const).map(([key,label])=><label key={key}><input type="checkbox" checked={layers[key]} onChange={e=>setLayers(value=>({...value,[key]:e.target.checked}))}/>
          <i style={{'--swatch':colors[key]} as React.CSSProperties} className={`ie-key-${key}`}/>{label}</label>)}</div>
        <GeographicMap aoi={layers.analysis?currentRun?.aoi??null:null} events={candidates} chunks={chunks} selected={candidateId}
          selectedChunk={selectedChunk?.chunk_id} focus={focus} fit={zoom.revision} fitGeometry={zoom.geometry} showScale
          basemap={false} alphaearth={empty} osm={empty} showAlphaearth={false} showOsm={false} overlays={overlays}
          hillshade={{url:`${api}/web-hillshade.png`,coordinates:manifest.hillshade_corners}}
          label="Karlsruhe impact map" onSelect={pickCandidate} onSelectChunk={pickChunk}/>
        <p className="ie-caption">Study AOI is outlined in blue-grey. Selecting a run shades its recorded DSM read windows in ochre. DSM hillshade © LGL Baden-Württemberg.</p>
      </section>

      <section className="odc-result-card ie-trace" aria-labelledby="ie-trace-title">
        <div className="ie-card-head"><div><h2 id="ie-trace-title">Dependency trace</h2><p>Follow the changed DSM data to the analyses that used it.</p></div></div>
        <ol className="ie-steps">
          <li><i style={{background:colors.update}}/><div><h3>Data Event</h3><p>Simulated DSM Update · {number.format(event.changed_pixels)} changed 1 m pixels</p>
            <code>{event.event_id}</code><details><summary>Observation and Action</summary>
              <dl><dt>Action</dt><dd><code>{event.action_id}</code></dd><dt>Dataset</dt><dd><code>{event.dataset_id}</code></dd>
                <dt>Acquisition</dt><dd>{event.observation_time.slice(0,10)}</dd><dt>Version</dt>
                <dd>{event.before_version_id.split(':').at(-1)} → {event.after_version_id.split(':').at(-1)}</dd></dl></details></div></li>
          <li><i style={{background:colors.chunks}}/><div><h3>Affected DEM Chunks <span>{data.affected_chunks.length}</span></h3>
            <div className="ie-options">{data.affected_chunks.map(chunk=><button key={chunk.chunk_id} type="button" aria-pressed={chunkId===chunk.chunk_id}
              onClick={()=>pickChunk(chunk.chunk_id)}><code>{chunk.chunk_id}</code><span>{chunk.changed_pixels} pixels</span></button>)}</div></div></li>
          <li><i style={{background:colors.analysis}}/><div><h3>Matched Analysis Runs <span>{affectedCount}</span></h3>
            {affectedCount===0?<p>No recorded run used this observation and changed area together.</p>:<div className="ie-options">
              {data.affected_analysis_runs.map(run=><button key={run.analysis_run_id} type="button" aria-pressed={runId===run.analysis_run_id}
                onClick={()=>pickRun(run.analysis_run_id)}><code>{run.analysis_run_id}</code>
                <span>{run.matched_chunk_ids.length} matched Chunk{run.matched_chunk_ids.length===1?'':'s'}</span></button>)}</div>}
            {selectedChunk&&!selectedRun&&<p role="status">{data.affected_analysis_runs.filter(run=>run.matched_chunk_ids.includes(selectedChunk.chunk_id)).length} run matches for this Chunk.</p>}
            {selectedRun&&<div className="ie-reason"><b>Why this run matched</b><p>{selectedRun.observation.identity_basis}.</p>
              <code>{selectedRun.observation.used_version_id}</code>
              {selectedRun.dependencies.map(dep=><p key={dep.chunk_id}><code>{dep.chunk_id}</code> · {number.format(dep.overlap_m2)} m² of actual change within recorded inputs</p>)}
              <details><summary>Detection method and input extent</summary><p>{selectedRun.method}. {selectedInput?.window_count} recorded local DSM windows per epoch.</p></details></div>}
          </div></li>
          <li><i style={{background:colors.candidates}}/><div><h3>Related Geographic Events <span>{visibleRelated.length}</span></h3>
            <p>{related.size>0?'Existing candidates linked to the matched runs. These are run-level associations.':'No existing candidates are associated through the selected update.'}</p>
            {visibleRelated.length>0&&<details><summary>Browse related event IDs</summary><div className="ie-candidates">
              {visibleRelated.map(candidate=><button key={candidate.event_id} type="button" aria-pressed={candidate.event_id===candidateId} onClick={()=>pickCandidate(candidate.event_id)}>
                <code>{candidate.event_id}</code>{spatial.has(candidate.event_id)&&<span>Direct overlap</span>}</button>)}</div></details>}
            {candidateId&&<div className="ie-reason"><b>Selected existing candidate</b><code>{candidateId}</code>
              <p>{related.has(candidateId)?'Associated with a matched run.':'Mapped for study context.'} {spatial.has(candidateId)?'Its footprint overlaps the measured update.':'Its footprint lies outside the measured update.'}</p></div>}
          </div></li>
          {data.impact_notifications&&<li><i style={{background:'#966426'}}/><div><h3>Impact notifications <span>{data.impact_notifications.length}</span></h3>
            {data.impact_notifications.length>0?<p><strong>Potentially Affected</strong> · One notification per matched Run.</p>:<p>No notification was generated for this Data Event.</p>}
            {data.impact_notifications.filter(notice=>!runId||notice.analysis_run_id===runId).map(notice=><p key={notice.notification_id}><code>{notice.notification_id}</code></p>)}
          </div></li>}
        </ol>
        <div className="ie-baseline"><b>Polygon-only baseline</b><p>{spatial.size} direct overlaps · {data.polygon_only_baseline.analysis_run_ids.length} runs inferred · {missed} affected runs missed</p></div>
      </section>
    </div>
  </>;
}

function Results({manifest,onScenario}:{manifest:Manifest;onScenario:(id:ScenarioId)=>void}){
  return <section className="odc-result-card ie-results" aria-labelledby="ie-results-title">
    <div className="ie-card-head"><div><h2 id="ie-results-title">Scenario comparison</h2><p>Expected runs independently checked against the recorded DSM input windows.</p></div>
      <div className="ie-actions"><a href={`${api}/impact-results.csv`} download>Download CSV</a>
        {manifest.scenarios[0]?.impact_notifications!==undefined&&<><a href={`${api}/listing-3x.md`} download>Listing</a>
          <a href={`${api}/figure-3xx-notification.pdf`} download>Figure PDF</a></>}</div></div>
    <div className="ie-table-wrap"><table><thead><tr><th scope="col">Scenario / Data Event</th><th scope="col">Affected Chunks</th>
      <th scope="col">Matched Runs</th><th scope="col">Related candidates</th><th scope="col">Direct overlaps</th>
      <th scope="col">Runs missed by polygon baseline</th><th scope="col">Notifications</th><th scope="col">Verification</th></tr></thead><tbody>
      {manifest.scenarios.map(s=><tr key={s.id}><th scope="row"><button type="button" onClick={()=>onScenario(s.id)}>{s.id} · {s.title}</button><code>{s.event_id}</code></th>
        <td>{s.affected_chunks}</td><td>{s.affected_runs}</td><td>{s.related_candidates}</td><td>{s.overlapping_candidates}</td>
        <td className={s.polygon_baseline_missed_runs?'ie-missed':undefined}>{s.polygon_baseline_missed_runs}</td><td>{s.impact_notifications??'—'}</td><td>{s.verification.match?'Confirmed':'Mismatch'}</td></tr>)}
    </tbody></table></div>
    <p className="ie-caption">The {manifest.unique_original_candidates} unique Construction candidates are linked to {manifest.registered_analysis_runs} recorded runs. Related events describe membership at run level. Direct spatial overlaps are shown separately.</p>
  </section>;
}

export default function ImpactExplorer(){
  const [manifest,setManifest]=useState<Manifest|null>(null);
  const [manifestError,setManifestError]=useState<string|null>(null);
  const [attempt,setAttempt]=useState(0);
  const [scenario,setScenario]=useState<ScenarioId>(()=>{
    const requested=new URLSearchParams(location.search).get('scenario');
    return requested==='A'||requested==='C'?requested:'B';
  });
  useEffect(()=>{
    const controller=new AbortController();
    request<Manifest>(`${api}/impact-experiment.json`,{signal:controller.signal}).then(value=>{
      if(controller.signal.aborted)return;
      setManifest(value);
      const requested=new URLSearchParams(location.search).get('event');
      const scenario=value.scenarios.find(item=>item.event_id===requested);
      if(scenario)setScenario(scenario.id);
    }).catch((error:unknown)=>{
      if(!controller.signal.aborted)setManifestError(error instanceof Error?error.message:'Unable to load the impact experiment.');
    });
    return()=>controller.abort();
  },[attempt]);
  useEffect(()=>{const title=document.title;document.title='Cross-Layer Impact Explorer | DEMCUBE';return()=>{document.title=title;};},[]);
  const selected=manifest?.scenarios.find(item=>item.id===scenario);
  const {response,error,retry}=useImpact(selected?.event_id);
  function choose(id:ScenarioId){
    setScenario(id);
    const url=new URL(location.href);
    url.searchParams.set('mode','impact');url.searchParams.set('scenario',id);url.searchParams.delete('event');
    history.replaceState(null,'',url);
  }
  return <div className="odc-workbench geo-workbench ie-workbench" lang="en">
    <header className="odc-header"><a className="odc-brand" href="/?area=leeds"><span>◇</span><div><strong>DEMCUBE</strong><small>LOCAL DATA WORKSPACE</small></div></a>
      <nav aria-label="Workspace"><a href="/?area=leeds">Coverage map</a><a href="/extract">Raster extraction</a><a href="/data-events">Data Event Subcube</a><a className="current" href={route}>Geographic Analysis</a></nav></header>
    <main className="odc-main ie-main">
      <nav className="ie-nav" aria-label="Geographic analysis views"><a href={route}>Map &amp; Candidates</a><a href={`${route}&mode=code`}>Discovery Code</a>
        <a href={`${route}&mode=subcube`}>Geographic Subcube</a><a href={`${route}&mode=impact`} aria-current="page">Impact Explorer</a></nav>
      <div className="ie-heading"><p className="odc-eyebrow">Chapter 3.4.4 · Karlsruhe</p><h1>Cross-Layer Impact and Notification</h1>
        <p>Follow a DSM update to the analyses that used it. Then retrieve the original results and see the data-update notice attached to them.</p></div>
      {manifest&&<div className="ie-scenarios" aria-label="Impact scenarios">{manifest.scenarios.map(item=><button key={item.id} type="button" aria-pressed={item.id===scenario} onClick={()=>choose(item.id)}>
        <b>{item.id}</b><span>{item.title}</span></button>)}</div>}
      {response&&manifest?<Explorer key={response.data_event.event_id} data={response} manifest={manifest}/>:error||manifestError?
        <div className="odc-error" role="alert"><b>Unable to load impact results</b><span>{error??manifestError}</span><button type="button" onClick={()=>{
          if(manifestError){setManifestError(null);setAttempt(value=>value+1);}else retry();
        }}>Retry</button></div>:<p role="status" className="ie-loading">Tracing recorded analysis inputs…</p>}
      {manifest&&<Results manifest={manifest} onScenario={choose}/>}
    </main>
  </div>;
}
