-- Benchmark phase: Phase 1A - Revised AOI Design and Smoke Benchmark.
-- Strategy name: Strategy C - EuroDEM sub-region coverage-index method.
-- Tables used: eurodem.sub_region_state, eurodem.sub_region_geometry,
--   eurodem.state_tile_link, eurodem.state_dataset_link.
-- Tables intentionally excluded: agdc.dataset for lookup, agdc.dataset_type
--   for lookup.
-- Input parameters: AOI geometry from shared AOI CTE, model_type DTM,
--   required_epoch_set ALS12 or ALS123, required_epochs text array.
-- Output fields: strategy, AOI metadata, required epoch set, intersected tile
--   count, normalized tile IDs, normalized ODC dataset IDs, dataset IDs grouped
--   by campaign, result counts, exact clipped coverage area and matched
--   sub-region count.
-- Uses sub-region state: yes.
--
-- Strategy C: EuroDEM sub-region coverage-index method.

__AOI_CTES__,
matched_subregions AS (
  SELECT
    s.coverage_version,
    s.sub_region_id,
    s.model_type,
    s.temporal_stack_id,
    g.geom
  FROM eurodem.sub_region_state s
  JOIN eurodem.sub_region_geometry g
    ON g.coverage_version = s.coverage_version
   AND g.sub_region_id = s.sub_region_id
   AND g.model_type = s.model_type
   AND g.epoch_set = s.epoch_set
   AND g.temporal_stack_id = s.temporal_stack_id
  JOIN latest_coverage l ON l.coverage_version = s.coverage_version
  JOIN params p
    ON p.model_type = s.model_type
   AND p.required_epochs <@ string_to_array(s.temporal_stack_id, '_')
  CROSS JOIN aoi a
  WHERE ST_Area(ST_Intersection(g.geom, a.geom)) > 0
),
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
  FROM matched_subregions s
  JOIN eurodem.state_tile_link t
    ON t.coverage_version = s.coverage_version
   AND t.sub_region_id = s.sub_region_id
   AND t.model_type = s.model_type
   AND t.temporal_stack_id = s.temporal_stack_id
  CROSS JOIN aoi a
  WHERE ST_Area(ST_Intersection(
    ST_MakeEnvelope(t.bbox_left, t.bbox_bottom, t.bbox_right, t.bbox_top, 25832),
    a.geom
  )) > 0
),
result_datasets AS (
  SELECT
    d.tile_id,
    d.campaign,
    d.odc_dataset_id,
    t.clipped_geom
  FROM candidate_tiles t
  JOIN eurodem.state_dataset_link d
    ON d.coverage_version = t.coverage_version
   AND d.tile_id = t.tile_id
   AND d.model_type = t.model_type
   AND d.temporal_stack_id = t.temporal_stack_id
  JOIN params p ON d.campaign = ANY(p.required_epochs)
),
coverage_summary AS (
  SELECT COALESCE(sum(ST_Area(clipped_geom)), 0)::double precision AS coverage_area_sqm
  FROM candidate_tiles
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
  'strategy_c_subregion'::text AS strategy,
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
  (SELECT count(DISTINCT sub_region_id)::int FROM matched_subregions) AS intersected_sub_region_count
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
