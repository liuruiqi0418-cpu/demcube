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
  layerCount: number;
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
