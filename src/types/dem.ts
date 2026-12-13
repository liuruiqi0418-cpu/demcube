export type HierarchyLevel =
  | "country"
  | "germany-states"
  | "bw-subregions"
  | "leeds-subregions";

export type AreaId = "baden_wuerttemberg" | "leeds";

export interface Country {
  id: string;
  name: string;
  hasHighResolutionDEM: boolean;
}

export interface CountryCubeProperties extends Country {
  symbolRole: "binary_dem_availability";
}

export interface FederalState {
  id: string;
  name: string;
  sourceName: string;
  mockCampaignCount: number;
}

export interface FederalStateHover {
  id: string;
  name: string;
  mockCampaignCount: number;
}

export interface StateCubeMetadata {
  stateId: string;
  stateName: string;
  sourceName: string;
  center: [number, number];
  campaignIds: string[];
}

export type TemporalSignature = "110" | "111";

export interface SubRegion {
  id: string;
  administrativeRegionId: "DE-BW";
  name: string;
  campaignIds: string[];
  temporalSignature: TemporalSignature;
}

export type SubRegionHover = SubRegion;

export type SubregionLoadStatus = "idle" | "loading" | "success" | "empty" | "error";
export type DatasetLoadStatus = "idle" | "loading" | "success" | "empty" | "error";
export type DatabaseModelType = "DTM" | "DSM";
export type DatabaseTemporalStackId = string;
export type AvailabilityFocus = "all" | DatabaseTemporalStackId;
export type SubregionViewMode = "tile-events" | "subregions" | "sparse-cube";
export type SparseCubeColorMode =
  | "sub_region_id"
  | "temporal_stack_id"
  | "campaign";
export type SubregionMapColorMode = "sub_region_id" | "temporal_state";
export type SparseCubeLayerFilter = "all" | string;

export interface TimelineEvent {
  id: string;
  label: string;
  order: number;
  importedAt?: string;
  batchKey?: string;
}

export interface ImportEvent {
  import_event_id: string;
  batch_key: string;
  imported_at: string;
  acquisition_start: string;
  acquisition_end: string;
  is_simulated: boolean;
  time_basis: string;
  source_coverage_event_id: string;
  dataset_count: number;
}

export interface ImportEventsResponse {
  events: ImportEvent[];
  summary: {
    import_events: number;
    distinct_simulated_times: number;
    dataset_links: number;
  };
}

export interface AreaConfig {
  id: AreaId;
  countryId: string;
  countryName: string;
  title: string;
  shortTitle: string;
  levelLabel: string;
  description: string;
  defaultModelType: DatabaseModelType;
  modelOptions: DatabaseModelType[];
  defaultResolutionM?: number;
  resolutionOptions?: number[];
  sourceCrs: string;
  backTarget: "country" | "germany-states";
}

export interface DatabaseSubregionProperties {
  sub_region_id: string;
  coverage_version: string;
  country_code?: string;
  region_code?: string;
  area_id?: AreaId;
  model_type: string;
  epoch_set: string;
  temporal_stack_id: string;
  tile_count: number;
  source_crs?: number;
  resolution_m?: number | null;
  event_count?: number;
  event_labels?: string[];
  event_orders?: number[];
  first_event_order?: number;
  latest_event_order?: number;
  color_index?: number;
  state_order?: number;
  state_label?: string;
  geometry_sort_area?: number;
}

export interface DatabaseSubregionFeature {
  type: "Feature";
  id: string;
  properties: DatabaseSubregionProperties;
  geometry: {
    type: "Polygon" | "MultiPolygon";
    coordinates: unknown;
  };
}

export interface DatabaseSubregionFeatureCollection {
  type: "FeatureCollection";
  features: DatabaseSubregionFeature[];
}

export interface SubregionTileProperties {
  tile_id: string;
  source_tile_id?: string | null;
  sub_region_id: string;
  model_type: DatabaseModelType;
  temporal_stack_id: DatabaseTemporalStackId;
  resolution_m?: number | null;
  dataset_count: number;
}

export interface SubregionTileFeature {
  type: "Feature";
  id: string;
  properties: SubregionTileProperties;
  geometry: {
    type: "Polygon";
    coordinates: unknown;
  };
}

export interface SubregionTileFeatureCollection {
  type: "FeatureCollection";
  features: SubregionTileFeature[];
}

export interface TileEventProperties {
  tile_id: string;
  source_tile_id?: string | null;
  model_type: DatabaseModelType;
  campaign: string;
  campaign_index: number;
  sub_region_id?: string | null;
  temporal_stack_id?: DatabaseTemporalStackId | null;
  resolution_m?: number | null;
  dataset_count: number;
}

export interface TileEventFeature {
  type: "Feature";
  id: string;
  properties: TileEventProperties;
  geometry: {
    type: "Polygon" | "MultiPolygon";
    coordinates: unknown;
  };
}

export interface TileEventFeatureCollection {
  type: "FeatureCollection";
  features: TileEventFeature[];
}

export interface DatasetLink {
  tile_id: string;
  campaign: string;
  odc_dataset_id: string;
  odc_product_name: string | null;
  measurement_paths: unknown;
}

export interface DatasetLinkResponse {
  sub_region_id: string;
  count: number;
  datasets: DatasetLink[];
}

export interface DatasetSummary {
  campaign: string;
  productName: string;
  count: number;
}

export interface SubregionLineageNode {
  id: string;
  label: string;
  event_label: string;
  event_labels: string[];
  step_index: number;
  tile_count: number;
  selected_tile_count: number;
  is_current: boolean;
}

export interface SubregionLineageEdge {
  source: string;
  target: string;
  type: "derived_from";
}

export interface SubregionLineageResponse {
  sub_region_id: string;
  area_id: AreaId;
  nodes: SubregionLineageNode[];
  edges: SubregionLineageEdge[];
}

export interface SparseCubeBounds {
  minTileX: number;
  minTileY: number;
  maxTileX: number;
  maxTileY: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface SparseCubeSubregionSummary {
  sub_region_id: string;
  temporal_stack_id: DatabaseTemporalStackId;
  tile_count: number;
  voxel_count: number;
}

export interface SparseCubeVoxel {
  coverage_version: string;
  tile_id: string;
  tile_x: number;
  tile_y: number;
  bbox_left: number;
  bbox_bottom: number;
  bbox_right: number;
  bbox_top: number;
  model_type: DatabaseModelType;
  temporal_stack_id: DatabaseTemporalStackId;
  sub_region_id: string;
  campaign: string;
  campaign_index: number;
  odc_dataset_id: string;
  odc_product_name: string | null;
}

export interface SparseCubeResponse {
  area_id: AreaId;
  model_type: DatabaseModelType;
  coverage_version: string | null;
  campaigns: string[];
  bounds: SparseCubeBounds | null;
  subregions: SparseCubeSubregionSummary[];
  voxels: SparseCubeVoxel[];
}

export interface SpatialRelationship {
  sourceSubRegionId: string;
  targetSubRegionId: string;
  type: "spatial_adjacent";
}

export interface ViewState {
  level: HierarchyLevel;
  selectedCountryId?: string;
  selectedStateId?: string;
  selectedSubRegionId?: string;
  selectedAreaId?: AreaId;
}
