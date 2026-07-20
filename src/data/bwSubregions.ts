import type { SpatialRelationship, SubRegion } from "../types/dem";

export const bwSubregions: SubRegion[] = [
  {
    id: "BW-SR-01",
    administrativeRegionId: "DE-BW",
    name: "Sub-region 01",
    campaignIds: ["ALS1", "ALS2", "ALS3"],
    temporalSignature: "111",
    resolutionMeters: 1,
    modelTypes: ["DTM", "DSM"],
    datasetCount: 6,
    bbox: [7.65, 48.75, 8.55, 49.55],
    labelCenter: [8.1, 49.15],
  },
  {
    id: "BW-SR-02",
    administrativeRegionId: "DE-BW",
    name: "Sub-region 02",
    campaignIds: ["ALS1", "ALS2", "ALS3"],
    temporalSignature: "111",
    resolutionMeters: 1,
    modelTypes: ["DTM", "DSM"],
    datasetCount: 6,
    bbox: [8.55, 48.75, 9.45, 49.55],
    labelCenter: [9, 49.15],
  },
  {
    id: "BW-SR-03",
    administrativeRegionId: "DE-BW",
    name: "Sub-region 03",
    campaignIds: ["ALS1", "ALS2"],
    temporalSignature: "110",
    resolutionMeters: 1,
    modelTypes: ["DTM", "DSM"],
    datasetCount: 4,
    bbox: [9.45, 48.75, 10.3, 49.55],
    labelCenter: [9.875, 49.15],
  },
  {
    id: "BW-SR-04",
    administrativeRegionId: "DE-BW",
    name: "Sub-region 04",
    campaignIds: ["ALS1", "ALS2"],
    temporalSignature: "110",
    resolutionMeters: 1,
    modelTypes: ["DTM", "DSM"],
    datasetCount: 4,
    bbox: [7.65, 47.75, 8.55, 48.75],
    labelCenter: [8.1, 48.25],
  },
  {
    id: "BW-SR-05",
    administrativeRegionId: "DE-BW",
    name: "Sub-region 05",
    campaignIds: ["ALS1", "ALS2", "ALS3"],
    temporalSignature: "111",
    resolutionMeters: 1,
    modelTypes: ["DTM", "DSM"],
    datasetCount: 6,
    bbox: [8.55, 47.75, 9.45, 48.75],
    labelCenter: [9, 48.25],
  },
  {
    id: "BW-SR-06",
    administrativeRegionId: "DE-BW",
    name: "Sub-region 06",
    campaignIds: ["ALS1", "ALS2"],
    temporalSignature: "110",
    resolutionMeters: 1,
    modelTypes: ["DTM", "DSM"],
    datasetCount: 4,
    bbox: [9.45, 47.75, 10.3, 48.75],
    labelCenter: [9.875, 48.25],
  },
];

export const bwSubregionById = new Map(
  bwSubregions.map((subregion) => [subregion.id, subregion])
);

export const spatialRelationships: SpatialRelationship[] = [
  {
    sourceSubRegionId: "BW-SR-01",
    targetSubRegionId: "BW-SR-02",
    type: "spatial_adjacent",
  },
  {
    sourceSubRegionId: "BW-SR-01",
    targetSubRegionId: "BW-SR-04",
    type: "spatial_adjacent",
  },
  {
    sourceSubRegionId: "BW-SR-02",
    targetSubRegionId: "BW-SR-03",
    type: "spatial_adjacent",
  },
  {
    sourceSubRegionId: "BW-SR-02",
    targetSubRegionId: "BW-SR-05",
    type: "spatial_adjacent",
  },
  {
    sourceSubRegionId: "BW-SR-03",
    targetSubRegionId: "BW-SR-06",
    type: "spatial_adjacent",
  },
  {
    sourceSubRegionId: "BW-SR-04",
    targetSubRegionId: "BW-SR-05",
    type: "spatial_adjacent",
  },
  {
    sourceSubRegionId: "BW-SR-05",
    targetSubRegionId: "BW-SR-06",
    type: "spatial_adjacent",
  },
];

export const signatureLayers = [
  {
    signature: "111",
    label: "ALS1 + ALS2 + ALS3",
    subRegionIds: ["BW-SR-01", "BW-SR-02", "BW-SR-05"],
  },
  {
    signature: "110",
    label: "ALS1 + ALS2",
    subRegionIds: ["BW-SR-03", "BW-SR-04", "BW-SR-06"],
  },
] as const;
