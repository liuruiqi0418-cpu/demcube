import type {FeatureCollection} from "geojson";
import type {ExpressionSpecification} from "maplibre-gl";
import type {Aoi,Observation} from "./types";
export interface HeightOptions {pixel_threshold_m:number;min_changed_area_m2:number|null;min_changed_fraction:number|null;}
export type DifferenceType="data_coverage_change"|"numerical_height_difference"|"no_difference";
export interface DeltaStatistics {valid_pixel_count:number;changed_pixel_count?:number;delta_min_m:number|null;delta_max_m:number|null;delta_mean_m:number|null;
  exceedance_fraction?:number|null;changed_area_m2?:number;exceedance_pixel_count?:number;nonzero_pixel_count?:number;pixel_threshold_m?:number;
  delta_median_m?:number|null;delta_std_m?:number|null;delta_quantiles_m?:Record<string,number>;meaningful_height_change?:boolean|null;decision_status?:string;}
export interface ChunkSummary {chunk_id:string;import_event_id:string;new_dataset_uuid:string;comparison_resolution_m?:number|null;statistics:DeltaStatistics;aoi_statistics:DeltaStatistics;difference_types:DifferenceType[];meaningful_height_change:boolean|null;assessment_status?:string;}
export interface HeightComparison {
  comparison_id:string;action_id:string;event_id:string;import_event_id:string;event_time:string;batch_key:string;chunk_id:string;
  new_dataset_uuid:string;reference_dataset_uuid:string|null;
  management_change_type:string;status:string;reason:string;has_height_change:boolean;has_height_change_in_aoi:boolean;
  changed_area_in_aoi_m2:number;chunk_statistics:DeltaStatistics;aoi_delta_statistics?:DeltaStatistics;
  difference_types?:DifferenceType[];meaningful_height_change?:boolean|null;coverage_mask_reference?:string;
  coverage_statistics?:{new_only_pixel_count:number;reference_only_pixel_count:number;neither_valid_pixel_count:number;has_coverage_change:boolean}|null;
  observations:(Omit<Observation,"affected_footprint">&{role:"reference"|"new"})[];
  parameters:{numerical_tolerance_m:number;comparison_resolution_m?:number;vertical_reference:string;vertical_reference_source:string};
  delta_reference:string|null;mask_reference:string|null;delta_file_reference:string|null;mask_file_reference:string|null;changed_geometry:Aoi|null;
  preview?:{values:(number|null)[][];chunk_values?:(number|null)[][];coordinates:[number,number][];stride:number;color_limit_m:number};
}
export interface ChunkProperties {chunk_id:string;action_id:string;import_event_id:string;event_time:string;comparison_ids:string[];has_height_change_in_aoi:boolean;}
export type GridState="changed"|"no_detected_change"|"unprocessed"|"not_comparable";
export interface QueryGridProperties {chunk_id:string;assessment_state:GridState;comparison_ids:string[];expected_import_ids:string[];assessed_import_ids:string[];source_crs:number;size_m:number;difference_types?:DifferenceType[];primary_difference_type?:DifferenceType|GridState;meaningful_height_change?:boolean|null;}
export type ChunkDisplayAssessment="criteria_met"|"criteria_not_met"|"not_evaluated"|"no_difference"|"unprocessed"|"not_comparable";
export const changedChunkColor="#d87421";
export const binaryChunkFillOpacity:ExpressionSpecification=["case",["==",["get","display_assessment"],"criteria_met"],0.5,0];
export function chunkAssessmentLabel(state:ChunkDisplayAssessment):string{
  return {criteria_met:"Changed",criteria_not_met:"Unchanged under current criteria",no_difference:"No Difference",not_evaluated:"Not assessed: configure area/fraction criteria",unprocessed:"Not fully processed",not_comparable:"No comparable DSM pair"}[state];
}
export function chunkDisplayAssessment(p:QueryGridProperties):ChunkDisplayAssessment{
  if(p.meaningful_height_change===true)return "criteria_met";
  if(p.assessment_state==="unprocessed"||p.expected_import_ids.some(id=>!p.assessed_import_ids.includes(id)))return "unprocessed";
  if(p.primary_difference_type==="no_difference")return "no_difference";
  if(p.meaningful_height_change===false)return "criteria_not_met";
  if(p.primary_difference_type==="not_comparable"||p.assessment_state==="not_comparable")return "not_comparable";
  return "not_evaluated";
}
export function chunkDisplayCounts(grid:FeatureCollection<Aoi,QueryGridProperties>|null){
  const counts:Record<ChunkDisplayAssessment,number>={criteria_met:0,criteria_not_met:0,not_evaluated:0,no_difference:0,unprocessed:0,not_comparable:0};
  for(const f of grid?.features??[])counts[chunkDisplayAssessment(f.properties)]++;
  return counts;
}
export interface HeightData {comparisons:HeightComparison[];affected_chunks:FeatureCollection<Aoi,ChunkProperties>;comparison_count:number;changed_comparison_count:number;coverage_note:string;statistics_scope:string;
  query_grid?:FeatureCollection<Aoi,QueryGridProperties>;query_grid_summary?:Record<GridState|"total",number>;
  chunk_summaries?:ChunkSummary[];difference_type_summary?:Record<DifferenceType|"not_comparable"|"unprocessed",number>;analysis_options?:HeightOptions;}
export interface HeightExample {aoi:Aoi;bounds:number[];aoi_crs:number;event_time_range:[string,string];preferred_chunk_id?:string;preferred_chunk_valid_fraction?:number;label?:string;}
export interface HeightCatalog {example:HeightExample;map_example?:HeightExample|null;policy:{numerical_tolerance_m:number;vertical_reference:string};statuses:{status:string;count:number}[];figure:string;}
export function queryGridFeatures(data:HeightData):FeatureCollection<Aoi,QueryGridProperties>{
  if(data.query_grid)return data.query_grid;
  const chunks=new Map<string,FeatureCollection<Aoi,QueryGridProperties>["features"][number]>();
  for(const feature of data.affected_chunks.features){
    const records=data.comparisons.filter(c=>c.chunk_id===feature.properties.chunk_id);
    const state:GridState=records.some(c=>c.status==="complete"&&c.has_height_change_in_aoi)?"changed":records.some(c=>c.status==="complete")?"no_detected_change":"not_comparable";
    chunks.set(feature.properties.chunk_id,{...feature,properties:{chunk_id:feature.properties.chunk_id,assessment_state:state,
      comparison_ids:records.map(c=>c.comparison_id),expected_import_ids:[],assessed_import_ids:[...new Set(records.map(c=>c.import_event_id))],source_crs:0,size_m:256}});
  }
  return {type:"FeatureCollection",features:[...chunks.values()]};
}
export function changedChunkFeatures(data:HeightData):HeightData["affected_chunks"] {
  const comparisons=data.comparisons.filter(c=>c.status==="complete"&&c.has_height_change_in_aoi);
  const chunks=new Map<string,HeightData["affected_chunks"]["features"][number]>();
  for(const feature of data.affected_chunks.features){
    const id=feature.properties.chunk_id;
    if(chunks.has(id))continue;
    const coverage=(c:HeightComparison)=>c.chunk_statistics.valid_pixel_count/((256/(c.parameters.comparison_resolution_m??2))**2);
    const matches=comparisons.filter(c=>c.chunk_id===id).sort((a,b)=>coverage(b)-coverage(a)||Date.parse(b.event_time)-Date.parse(a.event_time));
    if(matches.length)chunks.set(id,{...feature,properties:{...feature.properties,
      comparison_ids:matches.map(c=>c.comparison_id),has_height_change_in_aoi:true}});
  }
  return {type:"FeatureCollection",features:[...chunks.values()]};
}
export function inspectableChunkFeatures(data:HeightData):HeightData["affected_chunks"]{
  const features=new Map<string,HeightData["affected_chunks"]["features"][number]>();
  for(const feature of data.affected_chunks.features){
    if(features.has(feature.properties.chunk_id))continue;
    // Open a comparison explaining the binary Changed label, then prefer broad
    // valid coverage. Without a positive verdict, open the best-covered latest pair.
    const score=(c:HeightComparison)=>comparisonStatistics(data,c).valid_pixel_count/((256/(c.parameters.comparison_resolution_m??2))**2);
    const meetsCriteria=(c:HeightComparison)=>Number((comparisonSummary(data,c)?.meaningful_height_change??c.meaningful_height_change)===true);
    const records=data.comparisons.filter(c=>c.chunk_id===feature.properties.chunk_id&&c.status==="complete").sort((a,b)=>meetsCriteria(b)-meetsCriteria(a)||score(b)-score(a)||
      Date.parse(b.event_time)-Date.parse(a.event_time)||b.chunk_statistics.valid_pixel_count-a.chunk_statistics.valid_pixel_count);
    if(records.length)features.set(feature.properties.chunk_id,{...feature,properties:{...feature.properties,comparison_ids:records.map(c=>c.comparison_id),has_height_change_in_aoi:records.some(c=>c.has_height_change_in_aoi)}});
  }
  return {type:"FeatureCollection",features:[...features.values()]};
}
export function heightDifferenceRms(stats:DeltaStatistics):number|null{
  if(!stats.valid_pixel_count||stats.delta_mean_m==null||stats.delta_std_m==null||!Number.isFinite(stats.delta_mean_m)||!Number.isFinite(stats.delta_std_m))return null;
  // Population variance + squared mean equals mean squared signed difference.
  return Math.hypot(stats.delta_mean_m,stats.delta_std_m);
}
function comparisonStatistics(data:HeightData,c:HeightComparison):DeltaStatistics{
  return comparisonSummary(data,c)?.statistics??c.chunk_statistics;
}
function comparisonSummary(data:HeightData,c:HeightComparison):ChunkSummary|undefined{
  return data.chunk_summaries?.find(s=>s.chunk_id===c.chunk_id&&s.import_event_id===c.import_event_id&&s.new_dataset_uuid===c.new_dataset_uuid&&
    (s.comparison_resolution_m==null||s.comparison_resolution_m===c.parameters.comparison_resolution_m));
}
export function deltaColor(value:number,limit=5):[number,number,number]{
  const fraction=Math.min(1,Math.abs(value)/limit),end=value<0?[42,91,164]:[194,46,53];
  return end.map((v,index)=>Math.round([245,246,248][index]*(1-fraction)+v*fraction)) as [number,number,number];
}
