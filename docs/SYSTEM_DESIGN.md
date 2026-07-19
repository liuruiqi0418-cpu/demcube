# System Design

## 1. Objective

The system manages and visualizes high-resolution DEM data through a
hierarchical drill-down interface.

The hierarchy is:

```text
Europe
-> Country
-> Administrative region
-> Sub-region
-> Detailed DEM cube
```

Upper levels are lightweight indexes and summaries. Actual DEM raster
content is loaded only for a selected sub-region.

## 2. Country Level

The initial map displays European countries.

At country level, the system checks only whether high-resolution DEM
data exist.

- If high-resolution DEM data exist, display one cube above the country.
- If no high-resolution DEM data exist, display no cube.

The country cube is a binary availability symbol.

Example mock countries:

- Germany: cube
- Netherlands: cube
- Spain: cube
- Country without available high-resolution DEM data: no cube

The country cube does not represent ALS campaigns, timestamps, coverage
percentage, acquisition count, partial coverage, or real elevation
values.

## 3. Administrative-Region Level

After selecting Germany, country-level cubes disappear and German
federal states are displayed.

Each displayed state shows how many mock ALS campaigns it has
experienced. Each campaign is displayed as an independent vertical
layer.

Example mock states:

- Baden-Wuerttemberg: ALS1, ALS2, ALS3
- Bayern: ALS1, ALS2
- Berlin: ALS1

## 4. Sub-Region Level

After selecting Baden-Wuerttemberg, the map displays sub-regions.

A sub-region is a spatially connected area whose locations have the
same ALS availability state.

Example mock sub-regions:

- SR01: ALS1 + ALS2
- SR02: ALS1 + ALS2 + ALS3
- SR03: ALS1

Two areas with the same ALS state but without spatial connectivity are
different sub-regions.

Two adjacent areas with different ALS states are also different
sub-regions.

## 5. Relationship Graphs

At sub-region level, the interface can show spatial and temporal graph
views. These graph types must remain distinguishable.

### Spatial Graph

Nodes represent sub-regions.

Edges represent spatial adjacency, such as a shared boundary.

### Temporal Graph

Nodes represent sub-region campaign states or dataset components.

Edges may represent:

- temporal update
- overlap
- supersedes
- derived from
- same acquisition event

## 6. Detailed Cube Level

A detailed cube is displayed only after selecting one sub-region.

It may later contain:

- DTM
- DSM
- nDSM
- difference rasters
- valid-data masks
- metadata
- tiles or chunks
- provenance information

The first MVP uses mock cube layers rather than real raster datasets.
