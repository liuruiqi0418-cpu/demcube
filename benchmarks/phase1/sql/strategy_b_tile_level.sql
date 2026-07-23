-- Benchmark phase: Phase 1A - Revised AOI Design and Smoke Benchmark.
-- Strategy name: Strategy B - EuroDEM tile-level baseline.
-- Tables used: eurodem.state_tile_link, eurodem.state_dataset_link.
-- Tables intentionally excluded: eurodem.sub_region_state,
--   eurodem.sub_region_geometry as a precomputed coverage index, agdc.dataset
--   for lookup.
-- Input parameters: AOI geometry from shared AOI CTE, model_type DTM,
--   required_epoch_set ALS12 or ALS123, required_epochs text array.
-- Output fields: strategy, AOI metadata, required epoch set, intersected tile
--   count, normalized tile IDs, normalized ODC dataset IDs, dataset IDs grouped
--   by campaign, result counts, exact clipped coverage area and intersected
--   sub-region count from tile membership.
-- Uses sub-region state: no.
--
-- Strategy B: tile-level baseline using EuroDEM tile metadata and dataset
-- links. This query does not use eurodem.sub_region_state or
-- eurodem.sub_region_geometry as a precomputed coverage index.

__AOI_CTES__,
candidate_tiles AS (
  SELECT
    t.coverage_version,
    t.tile_id,
    t.model_type,
    t.temporal_stack_id,
    t.sub_region_id,
    ST_Intersection(
      ST_MakeEnvelope(t.bbox_left, t.bbox_bottom, t.bbox_right, t.bbox_top, 25832),
      a.geom
    ) AS clipped_geom
  FROM eurodem.state_tile_link t
  JOIN latest_coverage l ON l.coverage_version = t.coverage_version
  JOIN params p ON p.model_type = t.model_type
  CROSS JOIN aoi a
  WHERE ST_Area(ST_Intersection(
    ST_MakeEnvelope(t.bbox_left, t.bbox_bottom, t.bbox_right, t.bbox_top, 25832),
    a.geom
  )) > 0
),
tile_campaigns AS (
  SELECT
    t.coverage_version,
    t.tile_id,
    t.model_type,
    t.temporal_stack_id,
    t.sub_region_id,
    t.clipped_geom,
    array_agg(DISTINCT d.campaign ORDER BY d.campaign) AS campaigns
  FROM candidate_tiles t
  JOIN eurodem.state_dataset_link d
    ON d.coverage_version = t.coverage_version
   AND d.tile_id = t.tile_id
   AND d.model_type = t.model_type
   AND d.temporal_stack_id = t.temporal_stack_id
  GROUP BY
    t.coverage_version,
    t.tile_id,
    t.model_type,
    t.temporal_stack_id,
    t.sub_region_id,
    t.clipped_geom
),
complete_tiles AS (
  SELECT tc.*
  FROM tile_campaigns tc
  CROSS JOIN params p
  WHERE p.required_epochs <@ tc.campaigns
),
result_datasets AS (
  SELECT
    d.tile_id,
    d.campaign,
    d.odc_dataset_id,
    t.clipped_geom
  FROM complete_tiles t
  JOIN eurodem.state_dataset_link d
    ON d.coverage_version = t.coverage_version
   AND d.tile_id = t.tile_id
   AND d.model_type = t.model_type
   AND d.temporal_stack_id = t.temporal_stack_id
  JOIN params p ON d.campaign = ANY(p.required_epochs)
),
coverage_summary AS (
  SELECT COALESCE(sum(ST_Area(clipped_geom)), 0)::double precision AS coverage_area_sqm
  FROM complete_tiles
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
  'strategy_b_tile_level'::text AS strategy,
  m.aoi_name,
  m.aoi_category,
  m.aoi_size_class,
  m.is_primary_aoi,
  p.required_epoch_set,
  m.aoi_area_sqm,
  m.als12_proportion,
  m.als123_proportion,
  (SELECT count(DISTINCT tile_id)::int FROM candidate_tiles) AS intersected_tile_count,
  array_agg(DISTINCT r.tile_id ORDER BY r.tile_id) FILTER (WHERE r.tile_id IS NOT NULL) AS tile_ids,
  array_agg(DISTINCT r.odc_dataset_id::text ORDER BY r.odc_dataset_id::text) FILTER (WHERE r.odc_dataset_id IS NOT NULL) AS dataset_ids,
  COALESCE((SELECT dataset_ids_by_campaign FROM campaign_json), '{}'::jsonb) AS dataset_ids_by_campaign,
  count(DISTINCT r.tile_id)::int AS result_tile_count,
  count(DISTINCT r.odc_dataset_id)::int AS result_dataset_count,
  (SELECT coverage_area_sqm FROM coverage_summary) AS coverage_area_sqm,
  (SELECT count(DISTINCT sub_region_id)::int FROM candidate_tiles) AS intersected_sub_region_count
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
