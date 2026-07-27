import type { AreaConfig, AreaId } from "../types/dem";

export const areaConfigs = {
  baden_wuerttemberg: {
    id: "baden_wuerttemberg",
    countryId: "DE",
    countryName: "Germany",
    title: "Baden-Wuerttemberg - Sub-region Level",
    shortTitle: "Baden-Wuerttemberg",
    levelLabel: "Database Sub-region Overview",
    description:
      "Sub-regions are loaded from the server-side PostgreSQL API and represent connected areas with consistent DEM epoch availability.",
    defaultModelType: "DTM",
    modelOptions: ["DTM", "DSM"],
    sourceCrs: "EPSG:25832",
    backTarget: "germany-states",
  },
  leeds: {
    id: "leeds",
    countryId: "GB",
    countryName: "United Kingdom",
    title: "Leeds - Sub-region Level",
    shortTitle: "Leeds",
    levelLabel: "Database Sub-region Overview",
    description:
      "Leeds sub-regions are derived from Environment Agency DSM coverage events. Each sub-region is a connected tile group with the same event availability state.",
    defaultModelType: "DSM",
    modelOptions: ["DSM"],
    sourceCrs: "EPSG:27700",
    backTarget: "country",
  },
} satisfies Record<AreaId, AreaConfig>;

export function getAreaConfig(areaId: AreaId): AreaConfig {
  return areaConfigs[areaId];
}
