import {useEffect,useState} from "react";
import type {TimePeriod,TimeSelection} from "./timeline";

interface Props{
  periods:TimePeriod[];selection:TimeSelection;onChange:(selection:TimeSelection)=>void;
  pending:boolean;error:string|null;onRetry:()=>void;visibleEvents:number;
}

export default function DataEventTimeline({periods,selection,onChange,pending,error,onRetry,visibleEvents}:Props){
  const [playing,setPlaying]=useState(false);
  const found=periods.findIndex(p=>p.time===selection.time);
  const index=found>=0?found:Math.max(0,periods.length-1);
  const active=periods[index];
  function step(next:number){
    const period=periods[Math.max(0,Math.min(periods.length-1,next))];
    if(period)onChange({mode:selection.mode==="all"?"single":selection.mode,time:period.time});
  }
  useEffect(()=>{
    if(!playing||pending||error||!periods.length)return;
    if(index>=periods.length-1){const timer=setTimeout(()=>setPlaying(false),0);return()=>clearTimeout(timer);}
    const timer=setTimeout(()=>onChange({mode:selection.mode==="all"?"single":selection.mode,time:periods[index+1].time}),1300);
    return()=>clearTimeout(timer);
  },[playing,pending,error,index,periods,selection.mode,onChange]);
  const count=periods.reduce((sum,p)=>sum+p.eventCount,0);
  return <section className="de-timeline" aria-label="Event timeline">
    <div className="de-timeline-heading"><div><b>Browse event time</b><span>{selection.mode==="all"?`All ${periods.length} periods · ${count} independent events`:active?`${active.iso.slice(0,10)} UTC · Period ${index+1} / ${periods.length}`:"No events to browse"}</span></div>
      <div className="de-time-modes">{([["all","All periods"],["single","Single period"],["cumulative","Cumulative to period"]] as const).map(([mode,label])=><button key={mode} type="button" disabled={!periods.length} aria-pressed={selection.mode===mode} onClick={()=>{setPlaying(false);onChange({mode,time:active?.time??null});}}>{label}</button>)}</div>
    </div>
    <div className="de-time-controls"><button type="button" aria-label="Previous period" disabled={!periods.length||index===0} onClick={()=>{setPlaying(false);step(index-1);}}>‹</button>
      <button type="button" aria-label={playing?"Pause timeline":"Play timeline"} disabled={periods.length<2} onClick={()=>{
        if(playing){setPlaying(false);return;}
        const next=selection.mode==="all"||index===periods.length-1?0:index;
        onChange({mode:selection.mode==="all"?"single":selection.mode,time:periods[next].time});setPlaying(true);
      }}>{playing?"Ⅱ":"▶"}</button>
      <input type="range" aria-label="Event period" min={0} max={Math.max(0,periods.length-1)} step={1} value={index} disabled={periods.length<2}
        aria-valuetext={active?`${active.iso.slice(0,10)}, ${active.eventCount} independent Imports`:"No events"}
        onChange={event=>{setPlaying(false);step(Number(event.currentTarget.value));}}/>
      <button type="button" aria-label="Next period" disabled={!periods.length||index===periods.length-1} onClick={()=>{setPlaying(false);step(index+1);}}>›</button>
    </div>
    <div className="de-time-endpoints"><span>{periods[0]?.iso.slice(0,10)??"—"}</span><span>{periods.at(-1)?.iso.slice(0,10)??"—"}</span></div>
    <p>{selection.mode==="all"?"Drag the slider to browse periods. Colors can show event recency.":selection.mode==="cumulative"?`Impacts through this period within the current query · Events: ${visibleEvents}.`:`Independent events in this period: ${active?.eventCount??0}. Events sharing a timestamp retain separate identities.`}
      {pending?<span className="de-temporal-pending"> Calculating union area…</span>:null}</p>
    <small>Periods use simulated import time. Cumulative mode combines this query's impacts while retaining the full historical coverage baseline.</small>
    {error?<div className="de-time-error" role="alert">{error}<button type="button" onClick={onRetry}>Retry this period</button></div>:null}
  </section>;
}
