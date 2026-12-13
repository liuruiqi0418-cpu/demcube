import type {Subcube} from "./types";

export type TimeMode="all"|"single"|"cumulative";
export type TimeSelection={mode:TimeMode;time:number|null};
export type TimePeriod={time:number;iso:string;eventCount:number};
export type TemporalPreview=Omit<Subcube,"summary">&{
  summary:Omit<Subcube["summary"],"affected_area_m2">&{affected_area_m2:null};
};
export const timePalette=["#389b79","#288d98","#327cad","#4e60a0","#433b78"];
export const timeGradient=`linear-gradient(90deg,${timePalette.join(",")})`;

export function periodsOf(result:Subcube|null):TimePeriod[]{
  const counts=new Map<number,number>();
  for(const feature of result?.import_footprints.features??[]){
    const time=Date.parse(feature.properties.event_time);
    if(Number.isFinite(time))counts.set(time,(counts.get(time)??0)+1);
  }
  return [...counts].sort(([a],[b])=>a-b).map(([time,eventCount])=>({time,iso:new Date(time).toISOString(),eventCount}));
}

export function selectedTime(periods:TimePeriod[],selection:TimeSelection):number|null{
  return periods.find(p=>p.time===selection.time)?.time??periods.at(-1)?.time??null;
}

export function viewKey(selection:TimeSelection,periods:TimePeriod[]):string{
  return selection.mode==="all"?"all":`${selection.mode}/${selectedTime(periods,selection)}`;
}

export function rangeForView(result:Subcube,selection:TimeSelection,periods:TimePeriod[]):[string|null,string|null]{
  const time=selectedTime(periods,selection);
  if(selection.mode==="all"||time===null)return result.query.event_time_range;
  // Existing simulated import timestamps have millisecond precision. Equal timestamps
  // form one slider step but their event identities and observations remain independent.
  const end=new Date(time+1).toISOString();
  return [selection.mode==="single"?new Date(time).toISOString():result.query.event_time_range[0],end];
}

export function previewForView(result:Subcube,selection:TimeSelection,periods:TimePeriod[]):Subcube|TemporalPreview{
  const time=selectedTime(periods,selection);
  if(selection.mode==="all"||time===null)return result;
  const include=(eventTime:string)=>selection.mode==="single"?Date.parse(eventTime)===time:Date.parse(eventTime)<=time;
  const features=result.features.filter(feature=>include(feature.properties.event_time));
  const contexts=result.import_footprints.features.filter(feature=>include(feature.properties.event_time));
  const comparisons=result.height?.comparisons.filter(c=>include(c.event_time));
  return {...result,features,import_footprints:{...result.import_footprints,features:contexts},
    ...(result.height&&comparisons?{height:{...result.height,comparisons,comparison_count:comparisons.length,
      changed_comparison_count:comparisons.filter(c=>c.has_height_change_in_aoi).length,
      affected_chunks:{...result.height.affected_chunks,features:result.height.affected_chunks.features.filter(f=>include(f.properties.event_time))}}}:{}),
    query:{...result.query,event_time_range:rangeForView(result,selection,periods)},
    summary:{action_count:features.length,event_count:new Set(features.map(f=>f.properties.import_event_id)).size,
      context_event_count:contexts.length,dataset_count:new Set(features.flatMap(f=>f.properties.dataset_ids)).size,
      // Areas must come from the shared PostGIS union query, never a sum of overlapping actions.
      affected_area_m2:null}};
}

export function colorAtTime(time:number,domain:[number,number]):string{
  const fraction=domain[1]===domain[0]?1:Math.max(0,Math.min(1,(time-domain[0])/(domain[1]-domain[0])));
  const step=fraction*(timePalette.length-1),index=Math.min(timePalette.length-2,Math.floor(step)),blend=step-index;
  const rgb=(hex:string)=>[1,3,5].map(offset=>parseInt(hex.slice(offset,offset+2),16));
  const a=rgb(timePalette[index]),b=rgb(timePalette[index+1]);
  return `rgb(${a.map((channel,n)=>Math.round(channel+(b[n]-channel)*blend)).join(",")})`;
}
