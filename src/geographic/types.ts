import type {Feature,FeatureCollection,Polygon,MultiPolygon} from 'geojson';

export type AreaGeometry=Polygon|MultiPolygon;
export interface DemInput {
  uuid:string;role:'before'|'after';product:string;measurement:string;
  nominal_datetime:string;observation_start:string;observation_end:string;source_crs:string;
  native_resolution_m:number;vertical_reference:string;source_uris:string[];
  measurement_reference:{path:string};measurement_definition?:{nodata:number;units:string;dtype:string};
  metadata_sha256?:string;
}
export interface CandidateProperties {
  event_id:string;event_type:'construction'|'demolition';semantic_class:string;detection_status:string;
  area_m2:number;analysis_run:string;dem_dataset_uuids:string[];analysis_input_dataset_uuids:string[];
  dem_inputs:DemInput[];dataset_membership_basis:string;chunk_references:string[];
  vertical_datum_status:string;parameters:{height_threshold_m:number;min_area_m2:number;similarity_quantile:number;similarity_cutoff:number};
  method?:string;observation_time_range?:[string,string];gei_registered?:false;id_scope?:string;semantic_status?:string;
  event_time_interval?:{start:string;end:string;basis:string;occurrence_time_known:false};
  height_change?:{definition:string;units:string;valid_pixels:number;mean_m:number;median_m:number;min_m:number;max_m:number;raster_reference:string};
}
export type Candidate=Feature<AreaGeometry,CandidateProperties>;
export type Candidates=FeatureCollection<AreaGeometry,CandidateProperties>;
export interface Parameters {height_threshold_m:number;alphaearth_quantile:number;min_change_area_m2:number;candidate_buffer_m?:number;}
export interface Job {
  id:string;status:'queued'|'running'|'completed'|'error'|'interrupted';created_at:string;
  started_at?:string;completed_at?:string;message?:string;query?:Parameters&{aoi_bounds:number[]};
  result?:{status:string;analysis_run:string;candidate_count:number;dataset_count:number;database_written:boolean;gei_registered:boolean};
  operation?:'geographic_event_discovery';discovery_request?:DiscoveryQuery&Parameters;
}
export interface Catalog {
  preset:{aoi:AreaGeometry;aoi_bounds:number[];crs:string;resolution_m:number;alphaearth_years:number[];
    osm_snapshots:string[];parameters:Parameters;scope:string;
    observations:{role:string;product:string;measurement:string;times:string[]}[]};jobs:Job[];
}
export interface Summary {
  analysis_run:string;pipeline_status:string;aoi_bounds:number[];crs:string;aoi_area_m2:number;
  common_valid_area_m2:number;full_pipeline_event_count:number;vertical_datum_status:string;
  osm_sources:{year:number;snapshot:string;features:number}[];
  benchmark:{window_count:number;method_a_requested_dem_area_m2:number;method_b_requested_dem_area_m2:number};
  aoi_geometry?:AreaGeometry;operation?:string;
}
export interface DiscoveryQuery {
  spatial_scope:{bounds:number[];crs:string};observation_time_range:[string,string];
  semantic:'Building';event_type:('Construction'|'Demolition')[];
}
export interface Result {
  job:Job;events:Candidates;summary:Summary;inputs:DemInput[];
  alphaearth:FeatureCollection;osm:FeatureCollection;
  process:ProcessFigures|null;majorCandidates:Candidates|null;
}
export interface ProcessFigures {
  status:'ready';analysis_run:string;alphaearth_years:number[];osm_snapshots:string[];
  alphaearth_region_count:number;retained_region_count:number;excluded_region_count:number;
  verification_area_m2:number;event_count:number;event_types:{construction:number;demolition:number};
  height_threshold_m:number;min_change_area_m2:number;full_aoi_baseline_computed:boolean;
  discovery_rerun:false;database_written:false;verification_display:string;
  policy:'osm_support_only'|'union_buffer_local_dsm';original_event_count:number;gei_registered:false;
  osm_region_count?:number;union_area_m2?:number;buffered_area_m2?:number;candidate_buffer_m?:number;read_area_m2?:number;read_reduction_fraction?:number;
  presentation?:{version:string;presentation_only:true;analysis_recomputed:false;candidate_geometry_exact:true;
    counts:{ae_total:number;ae_shown:number;osm_addition_groups:number;osm_removal_groups:number;search_regions_total:number;search_regions_shown:number;candidates_total:number;candidates_shown:number};
    parameters:{ae_min_area_m2:number;osm_merge_gap_m:number;osm_min_area_m2:number;search_min_area_m2:number;candidate_display_min_area_m2:number};
    representative_labels:{display_id:string;event_id:string;area_m2:number;event_type:string}[];scope_note:string};
}
export interface SubcubeQuery {
  spatial_scope:{bounds:number[];crs:string};event_time_range:[string,string];semantic:string;
  event_type:string[];selection:'all';job_id?:string;
}
export interface GeographicSubcube extends Candidates {
  query:SubcubeQuery&{source_policy:string;temporal_semantics:string};
  source:null|{job_id:string;analysis_run:string;status:string;source_candidate_count:number};
  summary:{candidate_count:number;matched_candidate_count:number;dataset_count:number;affected_area_m2:number;event_types:Record<string,number>};
  observations:DemInput[];database_written:false;gei_registered:false;
  aoi?:Feature<AreaGeometry>;
  coverage?:{query_area_m2:number;within_source_extent_m2:number;outside_source_extent_m2:number;outside_extent_status:string;city_boundary_used:false};
}
export const artifact=(id:string,name:string)=>`/api/geographic-analysis/jobs/${encodeURIComponent(id)}/files/${encodeURIComponent(name)}`;
export async function request<T>(url:string,options?:RequestInit):Promise<T>{
  const response=await fetch(url,options);const value=await response.json();
  if(!response.ok)throw Error(value.error??'The analysis request failed.');
  return value as T;
}
export const candidateColors={construction:'#09876d',demolition:'#d1693e'};
