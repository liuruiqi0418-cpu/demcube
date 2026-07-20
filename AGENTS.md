# AGENTS.md

## Project Purpose

This repository implements a hierarchical management and visualization
prototype for high-resolution, multi-temporal DEM data.

Before writing or modifying application code, read:

- docs/SYSTEM_DESIGN.md
- docs/DATA_MODEL.md
- docs/UI_FLOW.md
- docs/MVP_PLAN.md

These documents are the source of truth for the MVP.

## Non-Negotiable Domain Rules

1. At country level, a cube represents only whether high-resolution DEM
   data exist in that country.
2. The country-level cube must not represent ALS campaign count, ALS1,
   ALS2, ALS3, temporal coverage, partial coverage, or actual DEM
   values.
3. ALS campaign information is introduced only after entering a country
   and displaying its administrative regions.
4. For Germany, Baden-Wuerttemberg has three mock ALS campaigns, Bayern
   has two mock ALS campaigns, and Berlin has one mock ALS campaign.
5. German federal-state polygons remain flat administrative boundaries.
   Do not extrude state polygons into ALS campaign layers.
6. ALS campaign cubes at state level are independent symbolic square
   cubes placed above representative state points. Their footprints do
   not follow administrative boundaries.
7. State-level campaign layers are vertically contiguous: the height of
   one layer equals the base of the next layer. Do not add empty gaps.
8. A sub-region is a spatially connected area with an identical ALS
   availability state.
9. Disconnected areas with the same ALS state are separate sub-regions.
10. Spatial adjacency and temporal relationships are separate graph
   relationship types.
11. Actual DEM cubes, tiles, raster values, and detailed dataset
   components are loaded only after a specific sub-region is selected.
12. Do not model the system as one dense global spatio-temporal cube.

## Development Rules

- Develop incrementally.
- Begin with static mock GeoJSON and mock metadata.
- Do not add a backend or production database in the first MVP.
- Do not add ODC, STAC, authentication, or machine learning initially.
- Preserve drill-down and back navigation.
- Do not change domain definitions without updating the documentation.
- Do not commit or push changes unless the user explicitly asks.
- Run build and lint checks before completing implementation tasks once
  application code exists.
