# MVP Plan

## Goal

Create an interactive frontend prototype that demonstrates the complete
hierarchical navigation concept using mock data.

The MVP must demonstrate:

```text
Europe
-> Germany
-> Bundesland
-> Sub-region
-> Detailed cube
```

## Milestone 1: Project Foundation

- Create a React and TypeScript frontend.
- Add a map component.
- Add hierarchy-level state.
- Add back navigation.
- Add mock-data directories.

## Milestone 2: Country Level

- Display a European map.
- Define mock DEM availability for Germany, Netherlands, and Spain.
- Display one cube for every country with available high-resolution DEM.
- Do not display ALS information at this level.

## Milestone 3: German State Level

- Display German state boundaries.
- Keep German state polygons flat.
- Place one small independent symbolic square cube above
  Baden-Wuerttemberg with three contiguous ALS layers.
- Place one small independent symbolic square cube above Bayern with two
  contiguous ALS layers.
- Place one small independent symbolic square cube above Berlin with one
  ALS layer.
- Do not use state polygon geometry as an ALS cube footprint.

## Milestone 4: Sub-Region Level

- Add mock Baden-Wuerttemberg sub-region polygons.
- Assign campaign availability signatures.
- Display a compact layered state-relationship graph.
- Place each sub-region exactly once in its final availability state
  layer.
- Distinguish same-state spatial adjacency from cross-state spatial
  adjacency.
- Synchronize map and graph selection for sub-regions when feasible.

## Milestone 5: Detailed Cube

- Select a sub-region.
- Display mock campaign layers.
- Display mock dataset metadata.
- Provide navigation back to the previous level.

## Not Included In The First MVP

- real multi-terabyte DEM data
- PostGIS
- ODC
- STAC
- TiTiler
- automatic sub-region generation
- authentication
- machine learning
- production deployment
