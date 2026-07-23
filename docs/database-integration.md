# Database Integration

## Architecture

The frontend must not connect directly to PostgreSQL. All PostgreSQL access must
go through a server-side API.

The frontend requests map-ready JSON or GeoJSON from the API. The API is
responsible for database connections, SQL execution, credential handling,
coordinate conversion, and response shaping.

## Relevant Tables

The database integration is expected to involve `eurodem` tables for DEM-domain
metadata and `agdc` tables for Open Data Cube dataset metadata.

Before writing queries, inspect the live schema and confirm table names, column
names, geometry columns, coordinate reference systems, indexes, and
relationships. Do not assume columns from documentation alone.

## Intended Query Chain

1. Query country or administrative-region metadata.
2. Query available DEM or ALS campaign metadata for the selected hierarchy level.
3. Query bbox previews for fast map display where appropriate.
4. Query exact sub-region geometry only when the milestone requires exact polygons.
5. Query ODC dataset records and raster references only after a specific sub-region is selected.

Use parameterized SQL for all user-controlled or route-controlled values.

## Coordinate Systems

Source coordinates are expected to be EPSG:25832, but this must be verified
against the database schema and metadata.

Any GeoJSON returned to MapLibre must be EPSG:4326. Coordinate transformation
should happen server-side before returning GeoJSON to the frontend.

## Credentials And Environment Variables

Never hard-code, print, expose, or commit database credentials.

Database credentials must live only in server-side environment variables or
secret management. Do not use `VITE_*` variables for database credentials,
because Vite exposes them to frontend code.
