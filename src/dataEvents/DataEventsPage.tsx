import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import type {Aoi,ChangeType,EventCatalog,ImportCatalogEvent,Subcube,EventMapFocus} from "./types";
import {boundsOf,changeColors,changeLabels,rectangle} from "./types";
import DataEventMap from "./DataEventMap";
import DataEventTimeline from "./DataEventTimeline";
import DataEventSubcube from "./DataEventSubcube";
import HeightComparisonPanel from "./HeightComparisonPanel";
import HeightChunkDetails from "./HeightChunkDetails";
import {inspectableChunkFeatures,queryGridFeatures,chunkDisplayCounts,chunkDisplayAssessment,chunkAssessmentLabel,changedChunkColor} from "./heightTypes";
import type {HeightCatalog,HeightComparison} from "./heightTypes";
import {colorAtTime,periodsOf,previewForView,rangeForView,timeGradient,viewKey,type TimeSelection} from "./timeline";
import "../odc/workbench.css";
import "./data-events.css";

const km=(area:number)=>`${(area/1_000_000).toLocaleString("en-GB",{maximumFractionDigits:3})} km²`;
const date=(value:string)=>value.slice(0,10);
const batch=(value:string)=>value.replace("leeds-initial-","");
const numberLabel=(value:number)=>value.toLocaleString("en-GB",{maximumSignificantDigits:4});
const heightQueryRange:[string,string]=["2000-01-16T01:00:00+01:00","2011-01-01T01:00:00+01:00"];
function timeWindow(start:string,end:string):[string|null,string|null]{
  const first=Date.parse(`${start}T00:00:00Z`),last=Date.parse(`${end}T00:00:00Z`);
  return [start&&Number.isFinite(first)?new Date(first).toISOString():null,
    end&&Number.isFinite(last)?new Date(last+86_400_000).toISOString():null];
}

async function api<T>(url:string,options?:RequestInit):Promise<T>{
  const response=await fetch(url,options);const value=await response.json();
  if(!response.ok)throw new Error(value.error??"Data event query failed.");return value as T;
}

export default function DataEventsPage(){
  const heightEntry=useRef(new URLSearchParams(window.location.search).get("view")==="height-change");
  const [exactRange,setExactRange]=useState<[string,string]|null>(heightEntry.current?heightQueryRange:null);
  const [catalog,setCatalog]=useState<EventCatalog|null>(null);
  const [heightCatalog,setHeightCatalog]=useState<HeightCatalog|null>(null),[selectedComparison,setSelectedComparison]=useState<string|null>(null);
  const [processing,setProcessing]=useState(false),[processingNote,setProcessingNote]=useState<string|null>(null);
  const [aoi,setAoi]=useState<Aoi|null>(null),[bounds,setBounds]=useState(["","","",""]);
  const [changes,setChanges]=useState<ChangeType[]>(heightEntry.current?["height_changed"]:["new_coverage"]);
  const [startDate,setStartDate]=useState(""),[endDate,setEndDate]=useState("");
  // Editable starting values for the binary map; backend retrieval defaults stay unchanged.
  const [pixelThreshold,setPixelThreshold]=useState("1"),[minArea,setMinArea]=useState(""),[minFraction,setMinFraction]=useState("0.01");
  const heightOptions=useMemo(()=>({pixel_threshold_m:Number(pixelThreshold),min_changed_area_m2:minArea.trim()?Number(minArea):null,min_changed_fraction:minFraction.trim()?Number(minFraction):null}),[pixelThreshold,minArea,minFraction]);
  const [fullResult,setResult]=useState<Subcube|null>(null),[busy,setBusy]=useState(false);
  const [timeSelection,setTimeSelection]=useState<TimeSelection>({mode:"all",time:null});
  const [timeViews,setTimeViews]=useState<Record<string,Subcube>>({});
  const [timeError,setTimeError]=useState<{key:string;message:string}|null>(null);
  const [colorMode,setColorMode]=useState<"time"|"change">("time");
  const [error,setError]=useState<string|null>(null),[drawing,setDrawing]=useState(false);
  const [selected,setSelected]=useState<string|null>(null);
  const [focus,setFocus]=useState<EventMapFocus|null>(null);
  const mapCard=useRef<HTMLElement|null>(null);
  const controller=useRef<AbortController|null>(null);
  const [tab,setTab]=useState<"events"|"code">("events");
  const heightMode=changes.includes("height_changed"),heightOnly=changes.length===1&&heightMode;
  const periods=useMemo(()=>periodsOf(fullResult),[fullResult]);
  const temporalKey=viewKey(timeSelection,periods);
  const canonicalResult=timeSelection.mode==="all"||!periods.length?fullResult:timeViews[temporalKey]??null;
  const temporalError=timeError?.key===temporalKey?timeError.message:null;
  const temporalPending=!!fullResult&&!canonicalResult&&!temporalError;
  const result=useMemo(()=>canonicalResult??(fullResult?previewForView(fullResult,timeSelection,periods):null),
    [canonicalResult,fullResult,timeSelection,periods]);
  const effectiveRange=fullResult?rangeForView(fullResult,timeSelection,periods):exactRange??timeWindow(startDate,endDate);
  const timeDomain:[number,number]=[periods[0]?.time??0,periods.at(-1)?.time??0];
  const changeTimeView=useCallback((selection:TimeSelection)=>{
    setTimeSelection(selection);setSelected(null);setSelectedComparison(null);setFocus(null);
  },[]);
  useEffect(()=>{
    const abort=new AbortController();
    api<HeightCatalog>("/api/data-events/heights/catalog",{signal:abort.signal}).then(value=>{
      setHeightCatalog(value);
      if(heightEntry.current){heightEntry.current=false;const example=value.map_example??value.example;useHeightQuery(example.aoi);setProcessingNote(`${example.label??"Leeds example AOI"} · 2000–2011. Blue boundary: query area; grid: all query chunks.`);}
    }).catch(()=>{});
    return()=>abort.abort();
  },[]);
  useEffect(()=>{
    if(!temporalPending||!fullResult||!aoi)return;
    const abort=new AbortController();
    const timer=setTimeout(()=>{
      api<Subcube>("/api/data-events/extract",{method:"POST",headers:{"Content-Type":"application/json"},signal:abort.signal,
        body:JSON.stringify({aoi,aoi_crs:4326,product:fullResult.query.product,event_types:fullResult.query.event_types,
          change_types:fullResult.query.change_types,event_time_range:effectiveRange,height_options:fullResult.height?.analysis_options??heightOptions})})
        .then(value=>{if(!abort.signal.aborted)setTimeViews(previous=>({...previous,[temporalKey]:value}));})
        .catch((problem:unknown)=>{if(!abort.signal.aborted)setTimeError({key:temporalKey,message:problem instanceof Error?problem.message:"Time view query failed."});});
    },160);
    return()=>{abort.abort();clearTimeout(timer);};
  },[temporalPending,fullResult,aoi,temporalKey,effectiveRange[0],effectiveRange[1],heightOptions]);
  useEffect(()=>{
    const old=document.title;document.title="Import · Data Event Subcube | DEMCUBE";
    const abort=new AbortController();
    api<EventCatalog>("/api/data-events/catalog",{signal:abort.signal}).then(value=>{
      setCatalog(value);
      if(value.events.length){
        const extents=value.events.map(event=>boundsOf(event.sample_aoi));
        const geometry=rectangle([Math.min(...extents.map(b=>b[0])),Math.min(...extents.map(b=>b[1])),Math.max(...extents.map(b=>b[2])),Math.max(...extents.map(b=>b[3]))]);
        setAoi(current=>current??geometry);setBounds(current=>current.some(v=>v.trim())?current:boundsOf(geometry).map(n=>n.toFixed(7)));
        setStartDate(date(value.events[0].event_time));setEndDate(date(value.events.at(-1)!.event_time));
      }
    }).catch((e:unknown)=>{if(!abort.signal.aborted)setError(e instanceof Error?e.message:"Could not load the event catalog.");});
    return()=>{abort.abort();controller.current?.abort();document.title=old;};
  },[]);
  function clear(){heightEntry.current=false;controller.current?.abort();setBusy(false);setProcessing(false);setProcessingNote(null);setResult(null);setSelected(null);setSelectedComparison(null);setError(null);setFocus(null);setTimeSelection({mode:"all",time:null});setTimeViews({});setTimeError(null);}
  function changeAoi(geometry:Aoi){clear();setDrawing(false);setAoi(geometry);setBounds(boundsOf(geometry).map(n=>n.toFixed(7)));}
  function toggleDrawing(){
    heightEntry.current=false;
    if(drawing){setDrawing(false);return;}
    setFocus(null);setDrawing(true);
    requestAnimationFrame(()=>mapCard.current?.querySelector(".de-map")?.scrollIntoView({behavior:"smooth",block:"center"}));
  }
  async function run(geometry=aoi,types=changes,start=startDate,end=endDate,preciseRange=exactRange){
    if(!geometry){setError("Draw an AOI on the map or apply coordinates first.");return;}
    if(!types.length){setError("Select at least one change type.");return;}
    if(!preciseRange&&start&&end&&start>end){setError("The start date must not be later than the end date.");return;}
    const range=preciseRange??timeWindow(start,end);
    if(preciseRange&&(!preciseRange.every(value=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)&&Number.isFinite(Date.parse(value)))||Date.parse(preciseRange[0])>=Date.parse(preciseRange[1]))){setError("Enter timezone-aware timestamps with start before the exclusive end.");return;}
    if(!preciseRange&&((start&&!range[0])||(end&&!range[1]))){setError("Enter valid event dates.");return;}
    controller.current?.abort();const abort=new AbortController();controller.current=abort;
    setBusy(true);setError(null);setSelected(null);setSelectedComparison(null);setResult(null);setFocus(null);setTimeSelection({mode:"all",time:null});setTimeViews({});setTimeError(null);
    try{
      const subcube=await api<Subcube>("/api/data-events/extract",{method:"POST",headers:{"Content-Type":"application/json"},signal:abort.signal,
        body:JSON.stringify({aoi:geometry,aoi_crs:4326,product:"DSM",event_types:["Import"],change_types:types,event_time_range:range,height_options:types.includes("height_changed")?heightOptions:undefined})});
      if(!abort.signal.aborted){setResult(subcube);setSelected(null);}
    }catch(e){if(!abort.signal.aborted)setError(e instanceof Error?e.message:"Query failed.");}
    finally{if(!abort.signal.aborted)setBusy(false);}
  }
  function useCase(event:ImportCatalogEvent){
    const day=date(event.event_time);
    changeAoi(event.sample_aoi);setStartDate(day);setEndDate(day);setExactRange(null);setChanges(["new_coverage"]);
    void run(event.sample_aoi,["new_coverage"],day,day,null);
  }
  function useHeightExample(){
    if(!heightCatalog)return;
    const example=heightCatalog.example,start=example.event_time_range[0].slice(0,10),end=new Date(Date.parse(example.event_time_range[1])-86400000).toISOString().slice(0,10);
    changeAoi(example.aoi);setStartDate(start);setEndDate(end);setExactRange(null);setChanges(["height_changed"]);
    void run(example.aoi,["height_changed"],start,end,null);
  }
  function useHeightQuery(geometry=aoi){
    if(!geometry){setError("Draw or apply an AOI first.");return;}
    changeAoi(geometry);setChanges(["height_changed"]);setExactRange([...heightQueryRange]);
    void run(geometry,["height_changed"],"","",heightQueryRange);
  }
  function selectMapAction(actionId:string,comparisonId?:string){
    const comparison=result?.height?.comparisons.find(c=>c.comparison_id===comparisonId);
    if(comparison)selectComparison(comparison);else{setSelected(actionId);setSelectedComparison(null);}
  }
  async function compareDrawnAoi(){
    if(!aoi){setError("Draw an AOI first.");return;}
    if(!exactRange&&startDate&&endDate&&startDate>endDate){setError("The start date must not be later than the end date.");return;}
    const geometry=aoi,types=[...changes],start=startDate,end=endDate;
    controller.current?.abort();const abort=new AbortController();controller.current=abort;
    setBusy(true);setProcessing(true);setProcessingNote(null);setError(null);setResult(null);setSelected(null);setSelectedComparison(null);setFocus(null);setTimeViews({});setTimeError(null);setTimeSelection({mode:"all",time:null});
    try{
      const report=await api<{event_count:number;grid_cell_count:number;message:string}>("/api/data-events/heights/process",{method:"POST",headers:{"Content-Type":"application/json"},signal:abort.signal,
        body:JSON.stringify({aoi:geometry,aoi_crs:4326,product:"DSM",event_types:["Import"],event_time_range:exactRange??timeWindow(start,end)})});
      if(abort.signal.aborted)return;
      setProcessing(false);setProcessingNote(`${report.event_count} Imports · ${report.grid_cell_count} grid cells. ${report.message}`);
      await run(geometry,types,start,end);
    }catch(problem){if(!abort.signal.aborted){setError(problem instanceof Error?problem.message:"AOI comparison failed.");setBusy(false);setProcessing(false);}}
  }
  function selectComparison(comparison:HeightComparison){
    setSelected(comparison.action_id);setSelectedComparison(comparison.comparison_id);setFocus(old=>({eventId:comparison.import_event_id,comparisonId:comparison.comparison_id,revision:(old?.revision??0)+1}));
    requestAnimationFrame(()=>mapCard.current?.scrollIntoView({behavior:"smooth",block:"start"}));
  }
  function backToChunks(){setSelected(null);setSelectedComparison(null);setFocus(old=>({eventId:"",target:"changes",revision:(old?.revision??0)+1}));}
  function applyBounds(){
    const values=bounds.map(Number);
    if(bounds.some(v=>!v.trim())||!values.every(Number.isFinite)||values[0]>=values[2]||values[1]>=values[3]||
      values[0]<-180||values[2]>180||values[1]<-90||values[3]>90){setError("Enter valid bounds: west < east and south < north.");return;}
    changeAoi(rectangle(values));
  }
  function locate(importId:string){
    setFocus(old=>({eventId:importId,revision:(old?.revision??0)+1}));
    setSelected(result?.features.find(f=>f.properties.import_event_id===importId)?.properties.action_id??null);
  }
  function selectCubeEvent(importId:string,time:number,actionId?:string){
    changeTimeView({mode:"single",time});
    setFocus(old=>({eventId:importId,revision:(old?.revision??0)+1}));
    setSelected(actionId??fullResult?.features.find(f=>f.properties.import_event_id===importId)?.properties.action_id??null);
  }
  function download(){
    if(!canonicalResult)return;const url=URL.createObjectURL(new Blob([JSON.stringify({...canonicalResult,
      visualization:{time_mode:timeSelection.mode,selected_event_time:timeSelection.time===null?null:new Date(timeSelection.time).toISOString(),
        full_query_event_time_range:fullResult?.query.event_time_range,color_mode:colorMode}},null,2)],{type:"application/geo+json"}));
    const link=document.createElement("a");link.href=url;link.download="leeds-data-event-subcube.geojson";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const detail=result?.features.find(f=>f.properties.action_id===selected)?.properties;
  const heightComparison=result?.height?.comparisons.find(c=>c.comparison_id===selectedComparison);
  const preferredChunk=heightCatalog?.map_example?.preferred_chunk_id;
  const heightChunks=result?.height?inspectableChunkFeatures(result.height).features.sort((a,b)=>Number(b.properties.chunk_id===preferredChunk)-Number(a.properties.chunk_id===preferredChunk)||a.properties.chunk_id.localeCompare(b.properties.chunk_id)):[];
  const heightGrid=result?.height?queryGridFeatures(result.height):null;
  const differenceCounts=result?.height?.difference_type_summary;
  const assessmentCounts=chunkDisplayCounts(heightGrid);
  const unchangedCount=assessmentCounts.criteria_not_met+assessmentCounts.no_difference;
  const unknownCount=assessmentCounts.not_evaluated+assessmentCounts.unprocessed+assessmentCounts.not_comparable;
  const significanceConfigured=result?.height?.analysis_options?.min_changed_area_m2!=null||result?.height?.analysis_options?.min_changed_fraction!=null;
  const appliedOptions=result?.height?.analysis_options;
  const appliedCriteria=appliedOptions?[
    appliedOptions.min_changed_fraction==null?null:`≥ ${numberLabel(appliedOptions.min_changed_fraction*100)}% of valid compared pixels`,
    appliedOptions.min_changed_area_m2==null?null:`≥ ${numberLabel(appliedOptions.min_changed_area_m2)} m²`,
  ].filter(Boolean).join(" and "):"";
  const eventRange=effectiveRange;
  const pythonTime=(value:string|null)=>value?JSON.stringify(value):"None";
  const optionsCode=`{"pixel_threshold_m": ${heightOptions.pixel_threshold_m}, "min_changed_area_m2": ${heightOptions.min_changed_area_m2??"None"}, "min_changed_fraction": ${heightOptions.min_changed_fraction??"None"}}`;
  const code=`from Real.scripts.data_event_subcube import extract_data_event_subcube\n\narea_A = ${aoi?JSON.stringify(aoi):"None"}\n\nsubcube = extract_data_event_subcube(\n    aoi=area_A,\n    product="DSM",\n    event_types=["Import"],\n    change_types=${JSON.stringify(changes)},\n    aoi_crs=4326,\n${heightMode?`    height_options=${optionsCode},\n`:""}    event_time_range=(${pythonTime(eventRange[0])}, ${pythonTime(eventRange[1])}),\n)\n# Time is [start, end); historical references remain available.`;

  return <div className={`odc-workbench de-workbench ${heightOnly?"de-height-page":""}`} lang="en">
    <header className="odc-header"><a className="odc-brand" href="/?area=leeds"><span>◇</span><div><strong>DEMCUBE</strong><small>LOCAL DATA WORKSPACE</small></div></a>
      <nav><a href="/data-events?view=maintenance">Capability Explorer</a><a href="/?area=leeds">Coverage map</a><a href="/extract">Raster extraction</a><a className="current" href="/data-events">Data Event Subcube</a><a href="/data-events?view=geographic">Geographic Analysis</a></nav>
      <span className={`odc-connection ${catalog?.processing?.current?"online":""}`}><i/>{catalog?.processing?.current?"Import impacts ready":"Checking event index…"}</span>
    </header>
    <main className="odc-main de-main">
      <div className="odc-page-heading"><div><p className="odc-eyebrow">DISSERTATION 3.3.6 · EXAMPLE {heightMode?"2":"1"}</p><h1>Explore Import events in space and time</h1><p>{heightMode?"Choose an AOI and time range to inspect chunk-based DSM height differences following Import.":"Choose an AOI and time range to discover Import events and their effects on DSM coverage."}</p></div><a className="odc-text-link" href="/extract">Open raster extraction →</a></div>
      <details className="de-example-cases"><summary>Optional: load a real example (AOI and dates only; no event ID filter)</summary><div className="de-case-strip" aria-label="Real-data examples">{catalog?.cases.map(c=><button type="button" key={c.key} disabled={busy} onClick={()=>useCase(c.event)} aria-label={`Load ${c.label}`}><span className={`de-case-icon ${c.key}`}>{c.key==="first"?"＋":c.key==="overlap"?"＝":"◩"}</span><div><b>{c.label}</b><small>{date(c.event.event_time)} · {batch(c.event.batch_key)}</small></div><span>New {km(c.event.new_coverage_m2)}<small>Overlap {km(c.event.existing_coverage_m2)}</small></span><i>↗</i></button>)}</div></details>
      <div className="odc-layout de-layout">
        <aside className="odc-query-panel" aria-label="Data Event query settings"><div className="odc-panel-title"><h2>Subcube query</h2><span>Import / Example {heightMode?"2":"1"}</span></div>
          <form onSubmit={e=>{e.preventDefault();void run();}}><fieldset disabled={busy||!catalog?.processing?.current}>
            {heightOnly?<div className="de-query-context">DSM · Import · height_changed</div>:<section className="odc-form-section"><h3><b>01</b> Product and event</h3><label>DEM Product<select aria-label="DEM Product" defaultValue="DSM"><option>DSM</option></select></label><p className="de-hint">Coverage history combines the native 0.25 / 0.5 / 1 / 2 m products.</p><label>Event Type<select aria-label="Event Type" defaultValue="Import"><option>Import</option></select></label>
              <p className="de-hint">Discover all Imports in the query window without selecting event IDs.</p>
            </section>}
            <section className="odc-form-section"><h3><b>{heightOnly?"01":"02"}</b> Event time range <span>{exactRange?"[start, end)":"UTC · Inclusive dates"}</span></h3>
              <label className="de-exact-toggle"><input type="checkbox" aria-label="Use exact event timestamps" checked={exactRange!==null} onChange={event=>{clear();setExactRange(event.target.checked?[...heightQueryRange]:null);}}/>Use exact timestamps</label>
              {exactRange?<div className="de-exact-inputs"><label>Start · inclusive<input aria-label="Exact event start" type="text" value={exactRange[0]} onChange={event=>{clear();setExactRange([event.target.value,exactRange[1]]);}}/></label><label>End · exclusive<input aria-label="Exact event end" type="text" value={exactRange[1]} onChange={event=>{clear();setExactRange([exactRange[0],event.target.value]);}}/></label></div>:<div className="odc-input-pair"><label>Start date<input aria-label="Event start date" type="date" value={startDate} onChange={e=>{clear();setStartDate(e.target.value);}}/></label><label>End date<input aria-label="Event end date" type="date" value={endDate} onChange={e=>{clear();setEndDate(e.target.value);}}/></label></div>}
              <button className="de-apply-bounds" type="button" onClick={()=>{clear();setExactRange(null);setStartDate("");setEndDate("");}}>Any event time</button><p className="de-hint">Filter by simulated Import time. Exact timestamps retain their timezone offset and exclusive end; historical references remain available.</p>
            </section>
            {!heightOnly?<section className="odc-form-section"><h3><b>03</b> Change Type</h3><div className="de-changes">{(Object.keys(changeLabels) as ChangeType[]).map(type=><label key={type}><input type="checkbox" aria-label={type} checked={changes.includes(type)} onChange={e=>{clear();setChanges(old=>e.target.checked?[...old,type]:old.filter(t=>t!==type));}}/><i style={{background:changeColors[type]}}/><span><b>{type}</b><small>{changeLabels[type]}</small></span></label>)}</div><p className="de-hint">new_observation is an independent observation dimension and may overlap either coverage category.</p>{heightCatalog?<><button type="button" className="de-apply-bounds" onClick={useHeightExample}>Load small Leeds height example</button><p className="de-hint">The sample is optional. Draw your own AOI and compare its pixels below. Numerical differences do not identify geographic events.</p><a className="de-height-figure-link" href={heightCatalog.figure} target="_blank" rel="noreferrer">View sample four-panel result ↗</a></>:null}</section>:null}
            <section className="odc-form-section"><h3><b>{heightOnly?"02":"04"}</b> Select AOI <span>Longitude / latitude · EPSG:4326</span></h3><button type="button" className={`odc-sample-button ${drawing?"drawing":""}`} aria-pressed={drawing} onClick={toggleDrawing}>{drawing?"Drawing: drag a rectangle on the map":"▣ Draw AOI on the map"}</button><p className="de-hint">Draw any rectangle on the 2D map. The sample bounds are optional and never constrain your AOI.</p>
              <div className="odc-coordinate-grid de-coordinates">{["West","South","East","North"].map((label,index)=><label key={label}>{label}<input aria-label={label} type="number" step="any" value={bounds[index]} onChange={e=>setBounds(old=>old.map((value,n)=>n===index?e.target.value:value))}/></label>)}</div><button type="button" className="de-apply-bounds" onClick={applyBounds}>Apply AOI bounds</button>
            </section>
            {!heightOnly?<section className="odc-form-section"><button type="button" className="odc-sample-button" onClick={()=>useHeightQuery()}>Visualize height changes · 2000–2011</button><p className="de-hint">Use the current AOI with your exact Import window: 2000-01-16T01:00:00+01:00 to 2011-01-01T01:00:00+01:00 (exclusive).</p></section>:null}
            {heightMode?<details className="odc-form-section de-height-options" open={heightOnly}><summary>Difference thresholds</summary><label>Pixel |Δh| threshold (m)<input aria-label="Pixel difference threshold" type="number" required min="0" step="any" value={pixelThreshold} onChange={e=>{clear();setPixelThreshold(e.target.value);}}/></label><label>Minimum changed area (m², optional)<input aria-label="Minimum changed area" type="number" min="0" step="any" value={minArea} placeholder="Not configured" onChange={e=>{clear();setMinArea(e.target.value);}}/></label><label>Minimum fraction (0–1, optional)<input aria-label="Minimum changed fraction" type="number" min="0" max="1" step="any" value={minFraction} placeholder="Not configured" onChange={e=>{clear();setMinFraction(e.target.value);}}/></label><p>Starting values: |Δh| &gt; 1 m in at least 1% of valid compared pixels. Adjust these values for your data. Area and fraction conditions both apply when supplied. Clearing both leaves classification unassessed.</p></details>:null}
            {heightMode?<details className="odc-form-section de-height-processing"><summary>Process a new AOI</summary><button type="button" className="odc-sample-button" onClick={()=>void compareDrawnAoi()}>Compare and extract drawn AOI</button><p className="de-hint">For a new area, compare its DSM pixels first. Interactive limit: 16 grid cells, 4 Imports and 32 event–cell combinations. Choose a short event window; historical references are selected independently.</p></details>:null}
            <button type="submit" className="odc-run-button" aria-label="Extract Data Event Subcube">{busy?"Extracting Subcube…":"Extract Data Event Subcube"}<span aria-hidden="true">→</span></button>
            <p className="odc-form-footnote">Clip Action footprints dynamically without copying DEM rasters.</p>
          </fieldset></form>
          <div className="de-method-note"><b>{heightMode?"Comparison basis":"Coverage basis"}</b><p>Original ODC metadata footprints; areas use the source CRS (EPSG:{catalog?.processing?.source_crs??"…"}).</p><p>{heightMode?"Δh uses jointly valid pixels on an aligned grid within 256 m chunks. Reference DSMs must have been imported and observed earlier. Numerical differences do not identify geographic events.":"Simultaneous independent events share the earlier coverage baseline. No ordering is inferred. No NoData masking or Δh analysis is performed."}</p></div>
        </aside>
        <div className="odc-results-column">
          {!heightOnly?<div className="odc-stat-grid"><div><span>Matching Actions</span><strong>{result?.summary.action_count??"—"}</strong><p>{result?.summary.event_count??"—"} matching Data Events</p></div><div><span>Affected area (union)</span><strong>{result?.summary.affected_area_m2!=null?(result.summary.affected_area_m2/1e6).toLocaleString("en-GB",{maximumFractionDigits:3}):temporalPending?"Calculating":"—"}<small>km²</small></strong><p>Spatial union for the current time view and change types</p></div><div><span>Related DEM observations</span><strong>{result?.summary.dataset_count??"—"}</strong><p>Only datasets contributing to the AOI</p></div><div><span>Imports in this view</span><strong>{result?.summary.context_event_count??"—"}</strong><p>Includes imports with no new coverage</p></div></div>:null}
          {error?<div role="alert" className="odc-error"><b>Query incomplete</b><span>{error}</span></div>:null}
          {processingNote?<div className="de-processing-note" role="status">{processingNote}</div>:null}
          {catalog?.processing&&!catalog.processing.current?<div role="alert" className="odc-error">Import or ODC metadata has changed. Reprocess Import impacts before querying.</div>:null}
          {fullResult&&result&&!heightMode?<DataEventSubcube fullResult={fullResult} view={result} selection={timeSelection} selectedAction={selected} selectedEventId={detail?.import_event_id??focus?.eventId??null} colorMode={colorMode} onSelectEvent={selectCubeEvent} onAll={()=>changeTimeView({mode:"all",time:timeSelection.time})}/>:null}
          <section className={`odc-result-card de-map-card ${heightOnly?"de-height-map-card":""}`} ref={mapCard}>
            <div className="de-map-heading"><div><p className="odc-eyebrow">{heightOnly?"HEIGHT CHANGE SUBCUBE":"DYNAMIC DATA EVENT SUBCUBE"}</p><h2>{heightOnly?(heightComparison?`Chunk ${heightComparison.chunk_id}`:"Query area and chunks"):"Spatial impacts"}</h2></div>
              <div>{heightComparison?<button type="button" onClick={backToChunks}>← Back to chunks</button>:<>
                <button type="button" className={drawing?"active":""} aria-pressed={drawing} disabled={busy} onClick={toggleDrawing}>{drawing?"Cancel drawing":"Draw AOI"}</button>
                <button type="button" disabled={!aoi||busy} onClick={()=>setFocus(old=>({eventId:"",target:heightOnly?"query":"aoi",revision:(old?.revision??0)+1}))}>{heightOnly?"Fit query":"Fit AOI"}</button>
              </>}<button type="button" disabled={!canonicalResult} onClick={download}>↓ Download Subcube</button></div>
            </div>
            {heightOnly?<div className="de-height-map-context" aria-live="polite"><span>{heightGrid?.features.length??0} chunks in query · Changed · {assessmentCounts.criteria_met} · Unchanged · {unchangedCount}{unknownCount?` · Not assessed · ${unknownCount}`:""}{heightComparison?` · Import ${heightComparison.event_time.slice(0,10)}`:" · Click a cell to inspect pixels"}</span>{!heightComparison&&heightChunks.length>0?<select aria-label="Select chunk" value="" onChange={event=>{const comparison=result?.height?.comparisons.find(c=>c.comparison_id===event.target.value);if(comparison)selectComparison(comparison);}}><option value="">Choose a compared chunk…</option>{heightChunks.map(f=>{const gridCell=heightGrid?.features.find(g=>g.properties.chunk_id===f.properties.chunk_id);return <option key={f.properties.chunk_id} value={f.properties.comparison_ids[0]}>{f.properties.chunk_id} · {gridCell?chunkAssessmentLabel(chunkDisplayAssessment(gridCell.properties)):"Not assessed"}</option>;})}</select>:null}</div>:<div className="de-color-controls" role="group" aria-label="Visualization color mode"><span>Color by</span><button type="button" aria-pressed={colorMode==="time"} onClick={()=>setColorMode("time")}>Event time</button><button type="button" aria-pressed={colorMode==="change"} onClick={()=>setColorMode("change")}>Change type</button><small>{colorMode==="time"?"Newer events draw above older ones. Time colors stay fixed within this query.":"Colors distinguish impact categories."}</small></div>}
            {heightOnly&&result?.height?<p className="de-analysis-note">{heightComparison?`Orange pixels: |Δh| > ${numberLabel(appliedOptions?.pixel_threshold_m??1)} m; other pixels are transparent. NoData is excluded. `:""}{significanceConfigured?`Changed: |Δh| > ${numberLabel(appliedOptions!.pixel_threshold_m)} m covering ${appliedCriteria}, in any compared Import in this query. Unchanged means these criteria are not met.`:"Set an area or fraction criterion to classify Changed / Unchanged. Unassessed cells remain transparent with dashed boundaries."}</p>:null}
            <DataEventMap aoi={aoi} result={result} drawing={drawing} focusChanges={heightOnly} colorMode={colorMode} timeDomain={timeDomain} selectedAction={selected} selectedComparison={selectedComparison} focus={focus} onAoi={changeAoi} onAction={selectMapAction} onDrawEnd={()=>setDrawing(false)}/>
            {drawing?<div className="de-map-status" role="status">Drag a rectangle on this map. Release to set your AOI; Escape cancels.</div>:busy?<div className="de-map-status" role="status">{processing?"Comparing DSM pixels in your drawn AOI and selected event window…":"Finding events and clipping impacts to the AOI and event time…"}</div>:!result?<div className="de-map-status">Choose an AOI and event dates, then run the query. No event IDs are needed.</div>:null}
            {colorMode==="time"&&changes.some(type=>type!=="height_changed")?<div className="de-time-legend" aria-label="Event recency legend"><span>Earlier {periods[0]?.iso.slice(0,10)??"—"}</span><i style={{background:timeGradient}}/><span>Later {periods.at(-1)?.iso.slice(0,10)??"—"}</span><small>Simulated import time · not elevation or observation recency</small></div>:null}
            {heightOnly?<div className="de-map-legend"><span><i className="aoi"/>Query boundary</span><span><i style={{border:"1px solid #83958f"}}/>All 256 m query chunks</span>{heightComparison?<><span><i style={{background:changedChunkColor}}/>Changed pixels · |Δh| &gt; {appliedOptions?.pixel_threshold_m??1} m</span><span><i style={{background:"transparent",border:"1px solid #83958f"}}/>Other valid pixels · transparent</span><span>NoData · not compared</span></>:<><span><i style={{background:changedChunkColor,opacity:.5}}/>Changed · {assessmentCounts.criteria_met}</span><span><i style={{background:"transparent",border:"1px solid #83958f"}}/>Unchanged · {unchangedCount}</span>{!!unknownCount?<span><i style={{background:"transparent",border:"1px dashed #697e94"}}/>Not assessed · {unknownCount}</span>:null}</>}</div>:<div className="de-map-legend">{(Object.keys(changeLabels) as ChangeType[]).filter(type=>changes.includes(type)).map(type=><span key={type}>{colorMode==="change"?<i style={{background:changeColors[type]}}/>:null}{type}</span>)}<span><i className="aoi"/>AOI</span></div>}
            {heightOnly&&result?.height?<details className="de-height-extra"><summary>Descriptive difference categories</summary><p className="de-analysis-note">Numerical Height Difference: {differenceCounts?.numerical_height_difference??0} · Data Coverage Change: {differenceCounts?.data_coverage_change??0} · No Difference: {differenceCounts?.no_difference??0}. Coverage and numerical differences can coexist. Raw differences, distributions and masks remain available regardless of the binary criteria.</p></details>:null}
            {heightOnly&&heightComparison&&result?.height?<HeightChunkDetails data={result.height} current={heightComparison} onSelect={selectComparison}/>:null}
            {heightOnly&&result?.height&&!heightChunks.length?<p className="de-height-empty" role="status">No comparable height pairs in this query. {result.height.coverage_note}</p>:null}
            {heightOnly&&fullResult?<details className="de-height-extra"><summary>Browse Import times</summary><DataEventTimeline periods={periods} selection={timeSelection} onChange={changeTimeView} pending={temporalPending} error={temporalError} onRetry={()=>setTimeError(null)} visibleEvents={result?.summary.context_event_count??0}/></details>:null}
            {fullResult&&!heightMode?<DataEventTimeline periods={periods} selection={timeSelection} onChange={changeTimeView} pending={temporalPending} error={temporalError} onRetry={()=>setTimeError(null)} visibleEvents={result?.summary.context_event_count??0}/>:null}
          </section>
          {result?.height&&!heightOnly?<HeightComparisonPanel data={result.height} selected={selectedComparison} onSelect={selectComparison}/>:null}
          {heightOnly?<details className="de-height-extra"><summary>Query code and processing status</summary><div className="odc-code-view"><pre><code>{code}</code></pre></div>{result?.height?<p className="de-height-empty">{result.height.coverage_note} {result.height.comparison_count} assessed records.</p>:null}</details>:null}
          {!heightOnly?<div className="de-detail-grid">
            <section className="odc-result-card de-events"><div className="de-panel-heading"><div className="de-panel-tabs"><button aria-pressed={tab==="events"} type="button" onClick={()=>setTab("events")}>Events and Actions</button><button aria-pressed={tab==="code"} type="button" onClick={()=>setTab("code")}>Query code</button></div></div>
              {tab==="code"?<div className="odc-code-view"><p>Python API: Real/scripts/data_event_subcube.py</p><pre><code>{code}</code></pre></div>:<>
                {result&&result.features.length===0?<div className="de-empty" role="status"><b>No matching impact areas</b><p>{heightOnly?"No processed changed-pixel footprint intersects this AOI. Inspect the comparison statuses below; unprocessed regions are not assessed.":"No Actions match the current AOI and filters. Matching Import events remain in the list even when they have no selected impact."}</p></div>:null}
                {!result?<div className="de-empty"><b>Ready to query</b><p>Results will list events and Actions. Select an event to locate it on the map.</p></div>:null}
                <div className="de-event-list">{result?.import_footprints.features.map(feature=>{
                  const p=feature.properties;const actions=result.features.filter(f=>f.properties.import_event_id===p.import_event_id);
                  return <article key={p.import_event_id} className={detail?.import_event_id===p.import_event_id?"selected":""}><button type="button" className="de-event-locate" onClick={()=>locate(p.import_event_id)} aria-label={`Locate ${p.batch_key}`}><span><b><i className="de-event-time-dot" style={{background:colorAtTime(Date.parse(p.event_time),timeDomain)}}/>{date(p.event_time)}</b><small>{batch(p.batch_key)}</small></span><strong>{actions.length} Actions <i>↗</i></strong></button><div className="de-event-areas"><span>New {km(p.impact_areas_in_aoi_m2.new_coverage??0)}</span><span>Overlap {km(p.impact_areas_in_aoi_m2.existing_coverage??0)}</span></div>{actions.length?<div className="de-action-list">{actions.map(action=><button type="button" key={action.properties.action_id} aria-label={`View Action ${action.properties.action_id}`} onClick={()=>setSelected(action.properties.action_id)}><i style={{background:changeColors[action.properties.change_type]}}/>{action.properties.change_type}<span>{km(action.properties.area_m2)}</span></button>)}</div>:<p className="de-no-action">{heightOnly?"No confirmed height-change result in this AOI. The region may be unprocessed or not comparable; see comparison statuses.":"This event has no selected change type within the AOI."}</p>}</article>;
                })}</div>
              </>}
            </section>
            <section className="odc-result-card de-provenance" aria-label="Action provenance"><div className="de-panel-heading"><h3>Action provenance</h3><span>Traceable</span></div>{detail?<div className="de-provenance-body"><span className="de-change-badge" style={{color:changeColors[detail.change_type]}}>{detail.change_type}</span><dl><dt>Product / Event Type</dt><dd>{detail.product} / {detail.event_type}</dd><dt>Import Event ID</dt><dd><code>{detail.import_event_id}</code></dd><dt>Data Event ID</dt><dd><code>{detail.event_id}</code></dd><dt>Action ID</dt><dd><code>{detail.action_id}</code></dd><dt>Simulated import time (UTC)</dt><dd>{date(detail.event_time)}</dd><dt>Affected area within AOI</dt><dd>{km(detail.area_m2)}</dd></dl><h4>DEM Observations · {detail.observations.length}</h4><div className="de-observations">{detail.observations.map(observation=><article key={observation.odc_dataset_uuid}><span>Observation time (UTC)</span><b>{date(observation.observation_start)} → {date(observation.observation_end)}</b><span>ODC Dataset UUID</span><code>{observation.odc_dataset_uuid}</code><small>{observation.odc_product_name}</small><details><summary>Dataset references</summary>{observation.source_uris.map(uri=><code key={uri}>{uri}</code>)}{Object.entries(observation.measurements).map(([name,measurement])=><p key={name}><b>{name}</b><code>{measurement.path}</code></p>)}</details></article>)}</div></div>:<div className="de-empty"><b>Select an impact area</b><p>Select an Action to inspect its event IDs, observation times and original ODC references.</p></div>}</section>
          </div>:null}
        </div>
      </div>
      <footer className="odc-page-footer"><span>{heightMode?"EXAMPLE 2 — DEM HEIGHT CHANGES FOLLOWING IMPORT":"EXAMPLE 1 — NEW DATA COVERAGE (IMPORT)"}</span><span>{catalog?.processing?.dataset_count??"—"} indexed datasets · {catalog?.processing?.event_count??"—"} Import Events · {heightMode?"chunk-based raster comparison":"metadata coverage analysis"}</span></footer>
    </main>
  </div>;
}
