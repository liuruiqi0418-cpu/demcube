# Sub-Region Plan

## Purpose

Sub-regions are spatially connected DEM coverage areas defined by consistent
temporal availability. They are not administrative districts.

## Milestone 1: Bbox-Based Visualization

Use bbox previews for fast, temporary visualization while validating the
hierarchy and metadata flow.

Bbox previews must be clearly labeled as previews. They must not be presented as
exact sub-region polygon geometry.

The existing navigation, breadcrumb, Back button, hover, selection, and
metadata-panel behavior must be preserved.

## Milestone 2: Exact PostGIS Geometry

Replace bbox previews with exact sub-region polygons from PostGIS.

The API should return MapLibre-ready GeoJSON in EPSG:4326. Source coordinates
are expected to be EPSG:25832, but this must be verified before implementation.

Exact polygons should represent connected areas with consistent DEM epoch
availability.

## Milestone 3: ODC Dataset And Raster Loading

After a specific sub-region is selected, query ODC dataset metadata and expose
available dataset components such as DTM, DSM, nDSM, masks, and derived rasters.

Do not load real raster data at country or administrative-region level. Raster
loading belongs only after a specific sub-region or dataset is selected.
