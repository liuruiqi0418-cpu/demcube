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

German federal-state polygons are administrative map background only.
They remain flat and are used for boundaries, hover highlighting,
labels or tooltips, click interaction, and camera fitting.

Mock ALS campaign availability is shown separately with small symbolic
square cubes placed above representative center points for selected
states. Cube footprints must not follow the shape of federal-state
polygons.

Each campaign is displayed as one contiguous vertical layer inside the
symbolic square cube. The height of one layer equals the base of the
next layer. There are no empty gaps between campaign layers.

Example mock states:

- Baden-Wuerttemberg: ALS1, ALS2, ALS3
- Bayern: ALS1, ALS2
- Berlin: ALS1

The total cube height represents only campaign count and order. It does
not represent terrain elevation, DEM pixel values, data volume, coverage
percentage, or acquisition quality.

## 4. Sub-Region Level

After selecting Baden-Wuerttemberg, the map displays sub-regions.

A sub-region is a spatially connected area whose locations have the
same ALS availability state.

Example mock sub-regions:

- BW-SR-01: ALS1 + ALS2 + ALS3, signature 111
- BW-SR-02: ALS1 + ALS2 + ALS3, signature 111
- BW-SR-03: ALS1 + ALS2, signature 110
- BW-SR-04: ALS1 + ALS2, signature 110
- BW-SR-05: ALS1 + ALS2 + ALS3, signature 111
- BW-SR-06: ALS1 + ALS2, signature 110

Two areas with the same ALS state but without spatial connectivity are
different sub-regions.

Two adjacent areas with different ALS states are also different
sub-regions.

## 5. Relationship Graphs

At sub-region level, the interface can show a compact layered
state-relationship graph. Each sub-region appears exactly once, in the
layer representing its final ALS availability state.

### Layered State Graph

Nodes represent sub-regions.

Layer 111 contains sub-regions with ALS1 + ALS2 + ALS3.

Layer 110 contains sub-regions with ALS1 + ALS2.

Solid edges represent same-state spatial adjacency among sub-regions in
the same state layer.

Dashed edges represent cross-state spatial adjacency between neighboring
sub-regions of different states. They do not represent temporal
continuity.

Do not duplicate one sub-region across ALS1, ALS2, and ALS3 layers.
Do not draw vertical temporal-continuity lines for the same sub-region
across campaign layers.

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
