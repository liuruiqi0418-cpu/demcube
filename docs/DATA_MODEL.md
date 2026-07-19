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

Example:

```json
{
  "id": "DE-BW",
  "countryId": "DE",
  "name": "Baden-Wuerttemberg",
  "campaignIds": ["ALS1", "ALS2", "ALS3"]
}
```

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
  "id": "BW-SR-01",
  "administrativeRegionId": "DE-BW",
  "name": "Sub-region 01",
  "campaignIds": ["ALS1", "ALS2"],
  "temporalSignature": "110",
  "geometryReference": "bw-subregions.geojson"
}
```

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
