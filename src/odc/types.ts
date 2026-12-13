import type { FeatureCollection, Feature } from "geojson";

export interface CatalogEvent {
  import_event_id: string; batch_key: string; imported_at: string;
  acquisition_start: string; acquisition_end: string; product: string;
  resolution_m: number; dataset_count: number;
  bbox_left: number; bbox_bottom: number; bbox_right: number; bbox_top: number;
}
export interface Catalog {
  products: { name: string; resolution_m: number; dataset_count: number;
    measurements: { name: string; dtype: string; units: string; nodata: number }[] }[];
  events: CatalogEvent[]; crs: string;
}
export interface QueryForm {
  product: string; mode: "time" | "event"; bounds: number[];
  resolution_m: number; start_date: string; end_date: string; event_id: string;
}
export interface RasterSlice {
  time: string; width: number; height: number; valid_pixels: number; total_pixels: number;
  min_m: number | null; max_m: number | null; mean_m: number | null; std_m: number | null;
  preview: (number | null)[][]; preview_stride: number; histogram: number[]; file: string;
}
export interface ExtractionResult {
  kind: "empty" | "raster"; request: QueryForm; dataset_count: number;
  datasets: { id: string; product: string; acquisition_start: string; acquisition_end: string; resolution_m: number }[];
  event_member_count: number | null; slices: RasterSlice[]; message?: string;
  aoi: Feature; footprints: FeatureCollection; elapsed_seconds: number;
  valid_pixels: number; total_pixels: number; color_min: number; color_max: number;
  metadata_coverage_percent: number; transform: number[];
}
export interface ExtractionJob {
  id: string; status: "queued" | "running" | "completed" | "error";
  logs: { stage: string; message: string; at: string }[];
  request: QueryForm; result?: ExtractionResult; error?: string;
}
