# Data Model

This document defines the MVP data model and prevents ambiguity between
countries, ALS campaigns, sub-regions, dataset components, and events.

## Country

```ts
interface Country {
  id: string;
  name: string;
  hasHighResolutionDEM: boolean;
}
```

Country-level DEM availability is binary.

The country object does not contain ALS campaign information in the
MVP.

## Administrative Region

```ts
interface AdministrativeRegion {
  id: string;
  countryId: string;
  name: string;
  campaignIds: string[];
}
```

Administrative-region geometries are flat map boundaries. They are not
used as ALS cube footprints and must not be extruded into campaign
layers.

Example:

```json
{
  "id": "DE-BW",
  "countryId": "DE",
  "name": "Baden-Wuerttemberg",
  "campaignIds": ["ALS1", "ALS2", "ALS3"]
}
```

## State Cube Symbol

```ts
interface StateCubeSymbol {
  stateId: string;
  stateName: string;
  center: [number, number];
  campaignIds: string[];
}
```

State cube symbols are independent visual objects placed above a
representative point for a state.

The cube footprint is a small regular square generated from the center
coordinate. It does not follow the administrative boundary geometry.

Campaign layers inside a state cube are vertically contiguous:

```text
ALS1 base = 0
ALS1 height = layerThickness
ALS2 base = layerThickness
ALS2 height = 2 * layerThickness
ALS3 base = 2 * layerThickness
ALS3 height = 3 * layerThickness
```

State cube layers represent only mock campaign count and order. They do
not represent elevation, DEM values, data volume, coverage percentage,
or acquisition quality.

## Sub-Region

```ts
interface SubRegion {
  id: string;
  administrativeRegionId: string;
  name: string;
  campaignIds: string[];
  temporalSignature: string;
  geometryReference: string;
}
```

Example:

```json
{
  "id": "BW-SR-03",
  "administrativeRegionId": "DE-BW",
  "name": "Sub-region 03",
  "campaignIds": ["ALS1", "ALS2"],
  "temporalSignature": "110",
  "geometryReference": "bw-subregions.geojson"
}
```

The current MVP uses six mock Baden-Wuerttemberg sub-regions arranged in
a conceptual 2-row by 3-column layout:

- BW-SR-01: signature 111
- BW-SR-02: signature 111
- BW-SR-03: signature 110
- BW-SR-04: signature 110
- BW-SR-05: signature 111
- BW-SR-06: signature 110

## Spatial Relationship

```ts
interface SpatialRelationship {
  sourceSubRegionId: string;
  targetSubRegionId: string;
  type: "spatial_adjacent";
}
```

Spatial relationships connect sub-regions through geographic adjacency.

## Temporal Relationship

```ts
interface TemporalRelationship {
  sourceComponentId: string;
  targetComponentId: string;
  type:
    | "temporal_update"
    | "overlap"
    | "supersedes"
    | "derived_from"
    | "same_event";
}
```

Temporal relationships connect dataset states, campaign states, or
dataset components through time-related meaning.

For the sub-region graph MVP, temporal availability is represented as a
layer assignment, not as repeated sub-region nodes across ALS1, ALS2,
and ALS3:

```ts
interface SubRegionStateLayer {
  signature: "110" | "111";
  label: string;
  subRegionIds: string[];
}
```

Each sub-region appears exactly once, only in the layer representing its
final availability state.

## Dataset Component

```ts
interface DatasetComponent {
  id: string;
  subRegionId: string;
  campaignId: string;
  modelType: "DTM" | "DSM" | "nDSM";
  resolution: number;
  dataReference?: string;
}
```

Dataset components belong to a selected sub-region and are not loaded
at country level.

## Event

ALS1, ALS2, and ALS3 are campaign identifiers or dataset timestamps.
They are not events.

An event is an operation such as:

- acquisition
- import
- generation
- update
- correction
- harmonization
- derivation
