import type { Country, FederalState } from "../types/dem";

export const countryAvailability: Country[] = [
  {
    id: "DE",
    name: "Germany",
    hasHighResolutionDEM: true,
  },
  {
    id: "GB",
    name: "United Kingdom",
    hasHighResolutionDEM: true,
  },
  {
    id: "NL",
    name: "Netherlands",
    hasHighResolutionDEM: true,
  },
  {
    id: "ES",
    name: "Spain",
    hasHighResolutionDEM: true,
  },
];

export const countryLevelDefinition =
  "Country cubes indicate only that high-resolution DEM data exist.";

export const germanyFederalStates: FederalState[] = [
  {
    id: "DE-BW",
    name: "Baden-Württemberg",
    sourceName: "Baden-W_rttemberg",
    mockCampaignCount: 3,
  },
  {
    id: "DE-BY",
    name: "Bayern",
    sourceName: "Bayern",
    mockCampaignCount: 2,
  },
  {
    id: "DE-BE",
    name: "Berlin",
    sourceName: "Berlin",
    mockCampaignCount: 1,
  },
];

export const stateLevelDefinition =
  "Flat state polygons provide administrative context. Separate square cubes above representative state points show only mock ALS campaign count and order.";
