import type { Country } from "../types/dem";

export const countryAvailability: Country[] = [
  {
    id: "DE",
    name: "Germany",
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
