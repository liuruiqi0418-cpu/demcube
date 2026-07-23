-- Benchmark phase: Phase 1A - Revised AOI Design and Smoke Benchmark.
-- Strategy name: Strategy A - native ODC dataset-level baseline.
-- Tables used: agdc.dataset, agdc.dataset_type.
-- Tables intentionally excluded: eurodem.sub_region_state,
--   eurodem.sub_region_geometry, eurodem.state_tile_link,
--   eurodem.state_dataset_link.
-- Input parameters: AOI geometry from shared AOI CTE, model_type DTM,
--   required_epoch_set ALS12 or ALS123, required_epochs text array.
-- Output fields: strategy, AOI metadata, required epoch set, normalized tile
--   IDs, normalized ODC dataset IDs, dataset IDs grouped by campaign, result
--   counts, approximate coverage area and sub-region count placeholder.
-- Uses sub-region state: no.
--
-- This query uses only agdc.dataset and agdc.dataset_type for dataset lookup.
-- The shared AOI CTE is injected by run_phase1_benchmark.mjs. AOI generation
-- uses EuroDEM geometry only to define benchmark input geometries, not to
-- perform the native ODC lookup.

__AOI_CTES__,
product_map AS (
  SELECT *
  FROM (
    VALUES
      (10::smallint, 'ALS1'::text),
      (12::smallint, 'ALS2'::text),
      (14::smallint, 'ALS3'::text)
  ) AS product(dataset_type_ref, campaign)
),
aoi_4326 AS (
  SELECT
    a.aoi_name,
    ST_Transform(a.geom, 4326) AS geom
  FROM aoi a
),
aoi_bounds AS (
  SELECT
    aoi_name,
    ST_YMin(geom) AS min_lat,
    ST_YMax(geom) AS max_lat,
    ST_XMin(geom) AS min_lon,
    ST_XMax(geom) AS max_lon
  FROM aoi_4326
),
native_dataset_base AS (
  SELECT
    regexp_replace(d.metadata #>> '{properties,odc:region_code}', '^.*_', '') AS tile_id,
    d.id AS odc_dataset_id,
    pm.campaign,
    LEAST(
      (d.metadata #>> '{extent,lat,begin}')::double precision,
      (d.metadata #>> '{extent,lat,end}')::double precision
    ) AS min_lat,
    GREATEST(
      (d.metadata #>> '{extent,lat,begin}')::double precision,
      (d.metadata #>> '{extent,lat,end}')::double precision
    ) AS max_lat,
    LEAST(
      (d.metadata #>> '{extent,lon,begin}')::double precision,
      (d.metadata #>> '{extent,lon,end}')::double precision
    ) AS min_lon,
    GREATEST(
      (d.metadata #>> '{extent,lon,begin}')::double precision,
      (d.metadata #>> '{extent,lon,end}')::double precision
    ) AS max_lon
  FROM agdc.dataset d
  JOIN product_map pm ON pm.dataset_type_ref = d.dataset_type_ref
  WHERE d.archived IS NULL
    AND d.metadata #>> '{properties,odc:region_code}' IS NOT NULL
    AND d.metadata #>> '{extent,lat,begin}' IS NOT NULL
    AND d.metadata #>> '{extent,lat,end}' IS NOT NULL
    AND d.metadata #>> '{extent,lon,begin}' IS NOT NULL
    AND d.metadata #>> '{extent,lon,end}' IS NOT NULL
),
native_dataset_geometry AS (
  SELECT
    tile_id,
    odc_dataset_id,
    campaign,
    min_lat,
    max_lat,
    min_lon,
    max_lon,
    ST_MakeEnvelope(min_lon, min_lat, max_lon, max_lat, 4326) AS geom_4326
  FROM native_dataset_base
),
native_candidates AS (
  SELECT
    b.tile_id,
    b.odc_dataset_id,
    b.campaign
  FROM native_dataset_geometry b
  CROSS JOIN aoi_bounds bounds
  CROSS JOIN aoi_4326 a
  WHERE b.min_lat < bounds.max_lat
    AND b.max_lat > bounds.min_lat
    AND b.min_lon < bounds.max_lon
    AND b.max_lon > bounds.min_lon
    AND ST_Area(ST_Intersection(b.geom_4326, a.geom)) > 0
),
complete_tiles AS (
  SELECT c.tile_id
  FROM native_candidates c
  CROSS JOIN params p
  GROUP BY c.tile_id, p.required_epochs
  HAVING p.required_epochs <@ array_agg(DISTINCT c.campaign ORDER BY c.campaign)
),
result_datasets AS (
  SELECT c.*
  FROM native_candidates c
  JOIN complete_tiles t ON t.tile_id = c.tile_id
  JOIN params p ON c.campaign = ANY(p.required_epochs)
),
campaign_groups AS (
  SELECT
    campaign,
    array_agg(DISTINCT odc_dataset_id::text ORDER BY odc_dataset_id::text) AS dataset_ids
  FROM result_datasets
  GROUP BY campaign
),
campaign_json AS (
  SELECT jsonb_object_agg(campaign, dataset_ids ORDER BY campaign) AS dataset_ids_by_campaign
  FROM campaign_groups
)
SELECT
  'strategy_a_native_odc'::text AS strategy,
  m.aoi_name,
  m.aoi_category,
  m.aoi_size_class,
  m.is_primary_aoi,
  p.required_epoch_set,
  m.aoi_area_sqm,
  m.als12_proportion,
  m.als123_proportion,
  NULL::int AS intersected_tile_count,
  array_agg(DISTINCT r.tile_id ORDER BY r.tile_id) FILTER (WHERE r.tile_id IS NOT NULL) AS tile_ids,
  array_agg(DISTINCT r.odc_dataset_id::text ORDER BY r.odc_dataset_id::text) FILTER (WHERE r.odc_dataset_id IS NOT NULL) AS dataset_ids,
  COALESCE((SELECT dataset_ids_by_campaign FROM campaign_json), '{}'::jsonb) AS dataset_ids_by_campaign,
  count(DISTINCT r.tile_id)::int AS result_tile_count,
  count(DISTINCT r.odc_dataset_id)::int AS result_dataset_count,
  count(DISTINCT r.tile_id)::double precision * 1000000 AS coverage_area_sqm,
  NULL::int AS intersected_sub_region_count
FROM params p
CROSS JOIN aoi_metadata m
LEFT JOIN result_datasets r ON true
GROUP BY
  m.aoi_name,
  m.aoi_category,
  m.aoi_size_class,
  m.is_primary_aoi,
  p.required_epoch_set,
  m.aoi_area_sqm,
  m.als12_proportion,
  m.als123_proportion
