import type { Feature, FeatureCollection, Polygon, MultiPolygon } from "geojson";
import type {HeightData} from "./heightTypes";

export type ChangeType="new_coverage"|"existing_coverage"|"new_observation"|"height_changed";
export type Aoi=Polygon|MultiPolygon;
export interface EventMapFocus {eventId:string;revision:number;comparisonId?:string;target?:"aoi"|"changes"|"query";}
export interface Observation {
  odc_dataset_uuid:string;odc_product_name:string;observation_start:string;observation_end:string;
  source_uris:string[];measurements:Record<string,{path:string}>;affected_footprint:Aoi;
}
export interface ImpactProperties {
  action_id:string;event_id:string;import_event_id:string;batch_key:string;
  product:string;event_type:string;event_time:string;change_type:ChangeType;area_m2:number;
  dataset_ids:string[];observations:Observation[];source_crs:number;
}
export type ImpactFeature=Feature<Aoi,ImpactProperties>;
export interface ImportProperties {
  event_id:string;import_event_id:string;batch_key:string;event_time:string;product:string;
  area_in_aoi_m2:number;impact_areas_in_aoi_m2:Partial<Record<ChangeType,number>>;
}
export interface Subcube extends FeatureCollection<Aoi,ImpactProperties> {
  height?:HeightData;
  import_footprints:FeatureCollection<Aoi,ImportProperties>;aoi:Feature<Aoi>;
  query:{product:string;event_types:string[];change_types:ChangeType[];import_event_ids:string[]|null;aoi_crs:number;event_time_range:[string|null,string|null]};
  summary:{action_count:number;event_count:number;context_event_count:number;dataset_count:number;affected_area_m2:number};
  processing:{version:string;source_crs:number;source_signature:string;temporal_policy:string;coverage_basis:string};
}
export interface ImportCatalogEvent {
  import_event_id:string;event_id:string;batch_key:string;event_time:string;source_crs:number;
  import_area_m2:number;new_coverage_m2:number;existing_coverage_m2:number;new_observation_m2:number;sample_aoi:Aoi;
}
export interface EventCatalog {
  processing:{current:boolean;source_crs:number;event_count:number;dataset_count:number;processed_at:string};
  events:ImportCatalogEvent[];cases:{key:string;label:string;event:ImportCatalogEvent}[];
}
export const changeLabels:Record<ChangeType,string>={new_coverage:"New spatial coverage",existing_coverage:"Overlap with existing coverage",new_observation:"New observation availability",height_changed:"Numerical DSM height differences"};
export const changeColors:Record<ChangeType,string>={new_coverage:"#15996c",existing_coverage:"#ce8842",new_observation:"#397ac0",height_changed:"#a83e66"};

export function boundsOf(geometry:Aoi):[number,number,number,number] {
  const positions=geometry.type==="Polygon"?geometry.coordinates.flat():geometry.coordinates.flat(2);
  return [Math.min(...positions.map(p=>p[0])),Math.min(...positions.map(p=>p[1])),Math.max(...positions.map(p=>p[0])),Math.max(...positions.map(p=>p[1]))];
}
export function rectangle(bounds:number[]):Polygon {
  const [w,s,e,n]=bounds;return {type:"Polygon",coordinates:[[[w,s],[e,s],[e,n],[w,n],[w,s]]]};
}
