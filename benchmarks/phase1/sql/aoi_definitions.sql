-- Benchmark phase: Phase 1A - Revised AOI Design and Smoke Benchmark.
-- Strategy name: Shared AOI definition CTE.
-- Tables used: eurodem.sub_region_geometry.
-- Tables intentionally excluded: agdc.* and dataset-link tables.
-- Input parameters: AOI ID, model_type DTM, required epoch set and required
--   epochs array supplied by the benchmark runner.
-- Output fields: AOI geometry in EPSG:25832, AOI category, size class,
--   primary/best-case flag, AOI area and ALS12/ALS123 composition metrics.
-- Uses sub-region state: no; uses generated sub-region geometry only to define
--   benchmark input AOIs consistently across strategies.
--
WITH params AS (
  SELECT
    '__AOI_NAME__'::text AS aoi_name,
    '__MODEL_TYPE__'::text AS model_type,
    __REQUIRED_EPOCHS_ARRAY__ AS required_epochs,
    '__REQUIRED_EPOCH_SET__'::text AS required_epoch_set
),
latest_coverage AS (
  SELECT coverage_version
  FROM eurodem.sub_region_geometry
  ORDER BY coverage_version DESC
  LIMIT 1
),
coverage_state AS (
  SELECT
    g.temporal_stack_id,
    ST_UnaryUnion(ST_Collect(g.geom)) AS geom
  FROM eurodem.sub_region_geometry g
  JOIN latest_coverage l ON l.coverage_version = g.coverage_version
  JOIN params p ON p.model_type = g.model_type
  GROUP BY g.temporal_stack_id
),
coverage_union AS (
  SELECT ST_UnaryUnion(ST_Collect(geom)) AS geom
  FROM coverage_state
),
als12_coverage AS (
  SELECT geom
  FROM coverage_state
  WHERE temporal_stack_id = 'ALS1_ALS2'
),
als123_coverage AS (
  SELECT geom
  FROM coverage_state
  WHERE temporal_stack_id = 'ALS1_ALS2_ALS3'
),
largest_als12 AS (
  SELECT g.sub_region_id, g.geom
  FROM eurodem.sub_region_geometry g
  JOIN latest_coverage l ON l.coverage_version = g.coverage_version
  JOIN params p ON p.model_type = g.model_type
  WHERE g.temporal_stack_id = 'ALS1_ALS2'
  ORDER BY g.tile_count DESC, g.sub_region_id
  LIMIT 1
),
largest_als123 AS (
  SELECT g.sub_region_id, g.geom
  FROM eurodem.sub_region_geometry g
  JOIN latest_coverage l ON l.coverage_version = g.coverage_version
  JOIN params p ON p.model_type = g.model_type
  WHERE g.temporal_stack_id = 'ALS1_ALS2_ALS3'
  ORDER BY g.tile_count DESC, g.sub_region_id
  LIMIT 1
),
shared_boundary AS (
  SELECT ST_Intersection(ST_Boundary(a12.geom), ST_Boundary(a123.geom)) AS geom
  FROM als12_coverage a12
  CROSS JOIN als123_coverage a123
),
mixed_center AS (
  SELECT
    CASE
      WHEN ST_IsEmpty(b.geom) THEN
        ST_LineInterpolatePoint(ST_ShortestLine(a12.geom, a123.geom), 0.5)
      ELSE
        ST_PointOnSurface(ST_Buffer(b.geom, 100))
    END AS geom
  FROM shared_boundary b
  CROSS JOIN als12_coverage a12
  CROSS JOIN als123_coverage a123
),
aoi_catalog AS (
  SELECT *
  FROM (
    VALUES
      ('small_als12_only', 'ALS12-only', 'small', true, 5000::double precision,
       '10 km by 10 km AOI clipped inside ALS1+ALS2-only coverage'),
      ('medium_als12_only', 'ALS12-only', 'medium', true, 15000::double precision,
       '30 km by 30 km AOI clipped inside ALS1+ALS2-only coverage'),
      ('small_als123_only', 'ALS123-only', 'small', true, 5000::double precision,
       '10 km by 10 km AOI clipped inside ALS1+ALS2+ALS3 coverage'),
      ('medium_als123_only', 'ALS123-only', 'medium', true, 15000::double precision,
       '30 km by 30 km AOI clipped inside ALS1+ALS2+ALS3 coverage'),
      ('small_mixed', 'Mixed', 'small', true, 5000::double precision,
       '10 km by 10 km AOI centered near the ALS12/ALS123 boundary'),
      ('medium_mixed', 'Mixed', 'medium', true, 15000::double precision,
       '30 km by 30 km AOI centered near the ALS12/ALS123 boundary'),
      ('large_mixed', 'Mixed', 'large', true, NULL::double precision,
       'All current DTM coverage, crossing ALS12 and ALS123 states'),
      ('medium_subregion_aligned_best_case', 'ALS123-only', 'medium', false, NULL::double precision,
       'Best-case AOI exactly aligned to the largest ALS123 sub-region')
  ) AS catalog(aoi_name, aoi_category, aoi_size_class, is_primary_aoi, half_size_m, description)
),
aoi AS (
  SELECT
    c.aoi_name,
    c.aoi_category,
    c.aoi_size_class,
    c.is_primary_aoi,
    c.description,
    CASE
      WHEN c.aoi_name = 'small_als12_only' OR c.aoi_name = 'medium_als12_only' THEN
        ST_Intersection(
          ST_MakeEnvelope(
            ST_X(ST_PointOnSurface(a12_seed.geom)) - c.half_size_m,
            ST_Y(ST_PointOnSurface(a12_seed.geom)) - c.half_size_m,
            ST_X(ST_PointOnSurface(a12_seed.geom)) + c.half_size_m,
            ST_Y(ST_PointOnSurface(a12_seed.geom)) + c.half_size_m,
            25832
          ),
          a12.geom
        )
      WHEN c.aoi_name = 'small_als123_only' OR c.aoi_name = 'medium_als123_only' THEN
        ST_Intersection(
          ST_MakeEnvelope(
            ST_X(ST_PointOnSurface(a123_seed.geom)) - c.half_size_m,
            ST_Y(ST_PointOnSurface(a123_seed.geom)) - c.half_size_m,
            ST_X(ST_PointOnSurface(a123_seed.geom)) + c.half_size_m,
            ST_Y(ST_PointOnSurface(a123_seed.geom)) + c.half_size_m,
            25832
          ),
          a123.geom
        )
      WHEN c.aoi_name = 'small_mixed' OR c.aoi_name = 'medium_mixed' THEN
        ST_Intersection(
          ST_MakeEnvelope(
            ST_X(mixed.geom) - c.half_size_m,
            ST_Y(mixed.geom) - c.half_size_m,
            ST_X(mixed.geom) + c.half_size_m,
            ST_Y(mixed.geom) + c.half_size_m,
            25832
          ),
          u.geom
        )
      WHEN c.aoi_name = 'large_mixed' THEN u.geom
      WHEN c.aoi_name = 'medium_subregion_aligned_best_case' THEN a123_seed.geom
      ELSE u.geom
    END AS geom
  FROM aoi_catalog c
  CROSS JOIN coverage_union u
  CROSS JOIN als12_coverage a12
  CROSS JOIN als123_coverage a123
  CROSS JOIN largest_als12 a12_seed
  CROSS JOIN largest_als123 a123_seed
  CROSS JOIN mixed_center mixed
  JOIN params p ON p.aoi_name = c.aoi_name
),
aoi_state_overlap AS (
  SELECT
    a.aoi_name,
    ST_Area(a.geom) AS aoi_area_sqm,
    COALESCE(ST_Area(ST_Intersection(a.geom, a12.geom)), 0) AS als12_area_sqm,
    COALESCE(ST_Area(ST_Intersection(a.geom, a123.geom)), 0) AS als123_area_sqm
  FROM aoi a
  CROSS JOIN als12_coverage a12
  CROSS JOIN als123_coverage a123
),
aoi_metadata AS (
  SELECT
    a.aoi_name,
    a.aoi_category,
    a.aoi_size_class,
    a.is_primary_aoi,
    a.description,
    o.aoi_area_sqm,
    o.als12_area_sqm,
    o.als123_area_sqm,
    CASE WHEN o.aoi_area_sqm = 0 THEN 0 ELSE o.als12_area_sqm / o.aoi_area_sqm END AS als12_proportion,
    CASE WHEN o.aoi_area_sqm = 0 THEN 0 ELSE o.als123_area_sqm / o.aoi_area_sqm END AS als123_proportion
  FROM aoi a
  JOIN aoi_state_overlap o ON o.aoi_name = a.aoi_name
)
