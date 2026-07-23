export type HierarchyLevel =
  | "country"
  | "germany-states"
  | "bw-subregions";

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
export type DatabaseTemporalStackId = "ALS1_ALS2" | "ALS1_ALS2_ALS3";
export type AvailabilityFocus = "all" | DatabaseTemporalStackId;
export type SubregionViewMode = "map" | "sparse-cube";
export type SparseCubeColorMode =
  | "sub_region_id"
  | "temporal_stack_id"
  | "campaign";
export type SparseCubeLayerFilter = "all" | "ALS1" | "ALS2" | "ALS3";

export interface DatabaseSubregionProperties {
  sub_region_id: string;
  coverage_version: string;
  model_type: string;
  epoch_set: string;
  temporal_stack_id: string;
  tile_count: number;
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
  campaign: "ALS1" | "ALS2" | "ALS3";
  campaign_index: number;
  odc_dataset_id: string;
  odc_product_name: string | null;
}

export interface SparseCubeResponse {
  model_type: DatabaseModelType;
  coverage_version: string | null;
  campaigns: Array<"ALS1" | "ALS2" | "ALS3">;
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
}
