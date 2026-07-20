import type { FeatureCollection, Polygon } from "geojson";
import type { StateCubeMetadata } from "../types/dem";

export const stateCubeMetadata: StateCubeMetadata[] = [
  {
    stateId: "DE-BW",
    stateName: "Baden-Württemberg",
    sourceName: "Baden-W_rttemberg",
    center: [9.05, 48.62],
    campaignIds: ["ALS1", "ALS2", "ALS3"],
    layerCount: 3,
  },
  {
    stateId: "DE-BY",
    stateName: "Bayern",
    sourceName: "Bayern",
    center: [11.35, 48.82],
    campaignIds: ["ALS1", "ALS2"],
    layerCount: 2,
  },
  {
    stateId: "DE-BE",
    stateName: "Berlin",
    sourceName: "Berlin",
    center: [13.405, 52.52],
    campaignIds: ["ALS1"],
    layerCount: 1,
  },
];

export const cubeFootprintHalfSizeDegrees = 0.16;

export function createStateCubeFootprints(): FeatureCollection<Polygon> {
  return {
    type: "FeatureCollection",
    features: stateCubeMetadata.map((cube) => {
      const [lng, lat] = cube.center;
      const half = cubeFootprintHalfSizeDegrees;

      return {
        type: "Feature",
        properties: {
          stateId: cube.stateId,
          stateName: cube.stateName,
          sourceName: cube.sourceName,
          campaignCount: cube.campaignIds.length,
          campaignIds: cube.campaignIds.join(","),
        },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [lng - half, lat - half],
              [lng + half, lat - half],
              [lng + half, lat + half],
              [lng - half, lat + half],
              [lng - half, lat - half],
            ],
          ],
        },
      };
    }),
  };
}
