import type {Feature,FeatureCollection,Geometry,Position} from 'geojson';
export type Stage='S0'|'E01'|'E02'|'E03';
export type Kind='region'|'dataset'|'chunk';
export type ProcessingView='metadata'|'chunks'|'organization';
export interface Artifact {reference:string;sha256:string;ready:boolean;kind:string;definition?:string;}
export interface EventObservation {dataset_id:string;version_id:string;role:string;observation_time:string;product:string;raster_reference:string;}
export interface TaskDetails {coverage_status:string;content_status:string;new_coverage_m2:number;overlap_m2:number;artifact_status:string;artifacts:Record<string,Artifact>;observations:EventObservation[];statistics:{valid_pixels:number;numerical_pixels:number;significant_pixels:number;significant:boolean;significant_fraction:number;availability_changed_pixels:number;lost_valid_pixels:number;delta_min_m:number|null;delta_max_m:number|null;delta_mean_m:number|null;rmse_m:number|null;meaning:string;criteria:Record<string,number>};}
export interface Lifecycle {before_count:number;after_count:number;created_count:number;removed_count:number;split_count:number;merged_count:number;unchanged_count:number;created_ids?:string[];unchanged_ids?:string[];split_groups?:{before:string;after:string[]}[];merge_groups?:{before:string[];after:string}[];}
export interface ProcessingInfo {
  metadata:{signature_policy:string;lifecycle:Lifecycle;dataset_associations:number;maintenance_ms:number};
  chunks:{affected_count:number;processed_count:number;processing_ms:number;coverage_counts:Record<string,number>;content_counts:Record<string,number>;numerical_difference_chunks:number;significant_difference_chunks:number;criteria:Record<string,number>};
  organization:null|{event_id:string;event_type:string;event_time:string;footprint:Geometry;actions:{action_id:string;action_type:string;footprint:Geometry;actual_footprint:Geometry|null;details:{artifact_status:string;coverage:{new_coverage_m2:number;overlap_m2:number;new_observation_coverage_m2:number}}}[];observations:EventObservation[];summary:{linked_chunks:number;observation_versions:number;chunk_observation_links:number;artifacts:number}};
  output_reference:string;
}
export interface Reference {dataset_id:string;version:number;observation_time:string;raster_reference:string}
export interface State {
  regions:FeatureCollection;versions:Record<string,string>;
  event:null|{event_id:string;action_id:string;event_type:string;event_time:string;simulated:boolean};
  effect:FeatureCollection;chunks:Record<string,{datasets:Reference[];valid_ALS2:number;valid_ALS3:number}>;
  tasks:Record<string,{affected:boolean;actual_changed:boolean;changed_pixels:number;details?:TaskDetails}>;
  processing?:ProcessingInfo;
  transition:{previous_stage:Stage|null;capability_changed_area_m2:number;geometry:FeatureCollection;changed_signatures:number;added_datasets:number;removed_datasets:number;updated_versions:number};
}
export interface Overview {
  version:number;signature_policy:string;run_id:string;crs:string;resolution_m:number;chunk_size_m:number;study_area:FeatureCollection;version_references:Record<string,string>;
  sources:FeatureCollection;chunks:FeatureCollection;states:Record<Stage,State>;update_pixels:FeatureCollection;
  update_dataset_id:string;delete_dataset_id:string;
  signature_catalog:{key:string;id:string;color:string;signature:[string,unknown][];dates:string[];labels:string[]}[];
}
export interface QueryResult {stage:Stage;area_m2:number;region_count:number;chunk_count:number;dataset_count:number;chunk_ids:string[];dataset_ids:string[];geometry:FeatureCollection;require_epochs:string[]}
export interface Preview {stage:Stage;chunk_id:string;layer:string;coordinates:[number,number][];image:string;valid_pixels:number;width:number;height:number;resolution_m:number;units:string;minimum:number;maximum:number;actual_min:number|null;actual_max:number|null;colors:string[];definition:string;datasets:Reference[];stored_artifact_reference?:string|null;display_mask?:string;displayed_pixels?:number}
export interface Selection {kind:Kind;id:string;location?:[number,number];datasetIds?:string[];versionId?:string;role?:string}
export const empty:FeatureCollection={type:'FeatureCollection',features:[]};
export const stageNames:Record<Stage,string>={S0:'ALS2 baseline',E01:'Import ALS3',E02:'Update observation',E03:'Withdraw dataset'};
export const stageShort:Record<Stage,string>={S0:'S0',E01:'S1 · Import',E02:'S2 · Update',E03:'S3 · Delete'};
export function bounds(g:Geometry):[number,number,number,number]{
  let left=Infinity,bottom=Infinity,right=-Infinity,top=-Infinity;
  function visit(v:unknown){if(!Array.isArray(v))return;if(typeof v[0]==='number'){const p=v as Position;left=Math.min(left,p[0]);bottom=Math.min(bottom,p[1]);right=Math.max(right,p[0]);top=Math.max(top,p[1]);}else v.forEach(visit);}
  if(g.type==='GeometryCollection'){for(const child of g.geometries){const b=bounds(child);visit([b[0],b[1]]);visit([b[2],b[3]]);}}else visit(g.coordinates);
  return [left,bottom,right,top];
}
export function collection(feature:Feature|undefined|null):FeatureCollection{return {type:'FeatureCollection',features:feature?[feature]:[]};}
export function allGeometry(fc:FeatureCollection):Geometry{return {type:'GeometryCollection',geometries:fc.features.map(f=>f.geometry)};}
