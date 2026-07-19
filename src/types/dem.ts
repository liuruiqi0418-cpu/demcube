export type HierarchyLevel = "country" | "germany-states";

export interface Country {
  id: string;
  name: string;
  hasHighResolutionDEM: boolean;
}

export interface CountryCubeProperties extends Country {
  symbolRole: "binary_dem_availability";
}

export interface ViewState {
  level: HierarchyLevel;
  selectedCountryId?: string;
}
