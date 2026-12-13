import type {Feature,FeatureCollection} from 'geojson';
import type {AreaGeometry,DemInput} from './types';

export type SpatialScope={bounds:number[];crs:string}|AreaGeometry;
export interface GeographicSubcubeQuery {spatial_scope:SpatialScope;event_time_range:[string,string];semantic:string;event_type:string[];selection:'all';product_type:'DSM'|'DTM';event_ids?:string[];}
export interface RegisteredEvent {
  event_id:string;version_id:string;source_analysis_run:string;semantic_class:string;event_type:'construction'|'demolition';
  detection_status:string;area_m2:number;event_time_start:string;event_time_end:string;time_basis:string;
  method:string;parameters:Record<string,unknown>;provenance:Record<string,unknown>;gei_registered:true;
  observation_dataset_uuids:string[];chunk_ids:string[];evidence_asset_ids:string[];
  observation_links:{dataset_uuid:string;role:string;observation_start:string;observation_end:string}[];
  footprint_native:{crs:string;geometry:AreaGeometry};
  confidence:{value:unknown;status:string;basis:string};
  impact_notification_ids?:string[];
}
export interface ImpactNotification {
  notification_id:string;analysis_run_id:string;status:'Potentially Affected';data_event_id:string;action_id:string;
  dataset_id:string;before_version_id:string;after_version_id:string;chunk_ids:string[];simulated:boolean;
  related_candidate_count:number;retrieved_candidate_ids?:string[];triggered_by?:string;completed_at?:string;
}
export interface ChunkProperties {chunk_id:string;source_crs:number;grid_x:number;grid_y:number;size_m:number;bounds:number[];event_ids:string[];observation_ids:string[];}
export interface EventMask {mask_id:string;event_id:string;version_id:string;chunk_id:string;area_m2:number;source_crs:number;native_geometry:AreaGeometry;rasterization:string;}
export interface ChunkObservation {
  chunk_observation_id:string;chunk_id:string;observation_time:string;observation_end:string;product:string;measurement:string;
  dataset_uuids:string[];dataset_window_ids:string[];event_ids:string[];mask_ids:string[];
  read_request:{chunk_id:string;observation_time:string;product:string;product_type:'DSM'|'DTM';measurement:string;kind:string;event_ids:string[];spatial_scope:SpatialScope};
}
export interface DatasetWindow {window_id:string;chunk_id:string;dataset_uuid:string;measurement:string;observation_time:string;observation_end:string;source_crs:string;bounds:number[];window_crs:string;native_resolution_m:number;raster_reference:{path:string};event_ids:string[];mask_ids:string[];detection_event_ids:string[];context_event_ids:string[];}
export interface EvidenceAsset {asset_id:string;analysis_run_id:string;source_job_id:string;artifact:string;sha256:string;definition:string;crs:string;analysis_bounds:number[];chunk_ids:string[];event_ids:string[];version_ids:string[];}
export interface SparseGeographicSubcube {
  kind:'geographic_event_subcube';manifest_version:string;manifest_id:string;query:GeographicSubcubeQuery;
  aoi:Feature<AreaGeometry>;grid:{size_m:number;origin:number[];source_crs:number|null;registry:string};
  axes:{x:string;y:string;z:string;observation_times:string[]};events:FeatureCollection<AreaGeometry,RegisteredEvent>;
  chunks:FeatureCollection<AreaGeometry,ChunkProperties>;event_masks:FeatureCollection<AreaGeometry,EventMask>;
  observations:DemInput[];dataset_windows:DatasetWindow[];chunk_observations:ChunkObservation[];evidence_assets:EvidenceAsset[];
  impact_notification_status?:'available'|'not_configured'|'unavailable';impact_notifications?:ImpactNotification[];
  summary:{event_count:number;chunk_count:number;chunk_observation_count:number;dataset_count:number;dataset_window_count:number;observation_times:string[];event_mask_area_m2:number;selected_chunk_area_m2:number;data_extent:AreaGeometry|null;coverage_basis:string;data_coverage_by_time:{observation_time:string;area_m2:number;valid_pixels_verified:boolean;basis:string}[];product_type:'DSM'|'DTM';events_without_product_pair:number};
  provenance:{selection_source:string;discovery_rerun:false;temporal_semantics:string;shared_data:string};gei_registered:true;database_written:false;
}
export interface GeiCatalog {implemented:boolean;event_count:number;chunk_count:number;registered_runs:{analysis_run_id:string;source_job_id:string;event_count:number}[];}
export interface ChunkRead {
  kind:'dsm'|'delta_h'|'mask';chunk_id:string;observation_time:string|null;observation_times:string[];dataset_uuids:string[];event_ids:string[];event_version_ids:string[];
  grid:{crs:string;bounds:number[];resolution_m:number;width:number;height:number;transform:number[];coordinates:number[][];nodata:null;row_order:string;resampling:string};values:(number|null)[][];
  units:string;statistics:{valid_pixels:number;min:number|null;max:number|null;mean:number|null};cache:{hit:boolean;key:string|null;shared_across_events:boolean};
  evidence:{sha256:string;analysis_run_id:string}[];
}
