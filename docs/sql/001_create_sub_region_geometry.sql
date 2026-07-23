-- Build exact tile-grid-based sub-region footprints.
--
-- Canonical source:
--   eurodem.state_tile_link
--
-- The resulting geometry is derived from tile membership. It does not use
-- agdc.dataset.metadata geometry and does not use the coarse bbox stored in
-- eurodem.sub_region_state as the geometry source.
--
-- Safety:
--   Run with psql -v ON_ERROR_STOP=1.
--   Validation assertions run before COMMIT. Any failed assertion aborts and
--   rolls back the transaction.

BEGIN;

CREATE TABLE eurodem.sub_region_geometry (
  coverage_version text NOT NULL,
  sub_region_id text NOT NULL,
  model_type text NOT NULL,
  epoch_set text NOT NULL,
  temporal_stack_id text NOT NULL,
  tile_count integer NOT NULL,
  geom geometry(MultiPolygon, 25832) NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT sub_region_geometry_pkey PRIMARY KEY (
    coverage_version,
    sub_region_id,
    model_type,
    epoch_set,
    temporal_stack_id
  )
);

INSERT INTO eurodem.sub_region_geometry (
  coverage_version,
  sub_region_id,
  model_type,
  epoch_set,
  temporal_stack_id,
  tile_count,
  geom
)
SELECT
  coverage_version,
  sub_region_id,
  model_type,
  epoch_set,
  temporal_stack_id,
  count(*)::integer AS tile_count,
  ST_Multi(
    ST_CollectionExtract(
      ST_UnaryUnion(
        ST_Collect(
          ST_MakeEnvelope(
            bbox_left,
            bbox_bottom,
            bbox_right,
            bbox_top,
            25832
          )
        )
      ),
      3
    )
  )::geometry(MultiPolygon, 25832) AS geom
FROM eurodem.state_tile_link
GROUP BY
  coverage_version,
  sub_region_id,
  model_type,
  epoch_set,
  temporal_stack_id;

CREATE INDEX sub_region_geometry_geom_gix
  ON eurodem.sub_region_geometry
  USING gist (geom);

CREATE INDEX sub_region_geometry_model_type_idx
  ON eurodem.sub_region_geometry (model_type);

CREATE INDEX sub_region_geometry_temporal_stack_id_idx
  ON eurodem.sub_region_geometry (temporal_stack_id);

CREATE INDEX sub_region_geometry_model_temporal_idx
  ON eurodem.sub_region_geometry (model_type, temporal_stack_id);

-- Validation SQL runs before COMMIT.

WITH source_groups AS (
  SELECT
    coverage_version,
    sub_region_id,
    model_type,
    epoch_set,
    temporal_stack_id
  FROM eurodem.state_tile_link
  GROUP BY
    coverage_version,
    sub_region_id,
    model_type,
    epoch_set,
    temporal_stack_id
)
SELECT
  (SELECT count(*) FROM source_groups) AS expected_rows,
  (SELECT count(*) FROM eurodem.sub_region_geometry) AS actual_rows;

SELECT
  count(*) AS total_rows,
  count(*) FILTER (WHERE ST_SRID(geom) = 25832) AS srid_25832_rows,
  count(*) FILTER (WHERE ST_IsValid(geom)) AS valid_rows,
  count(*) FILTER (WHERE ST_IsEmpty(geom)) AS empty_rows
FROM eurodem.sub_region_geometry;

SELECT
  GeometryType(geom) AS geometry_type,
  ST_GeometryType(geom) AS st_geometry_type,
  count(*) AS row_count
FROM eurodem.sub_region_geometry
GROUP BY GeometryType(geom), ST_GeometryType(geom)
ORDER BY geometry_type;

WITH source_counts AS (
  SELECT
    coverage_version,
    sub_region_id,
    model_type,
    epoch_set,
    temporal_stack_id,
    count(*)::integer AS source_tile_count
  FROM eurodem.state_tile_link
  GROUP BY
    coverage_version,
    sub_region_id,
    model_type,
    epoch_set,
    temporal_stack_id
)
SELECT
  g.coverage_version,
  g.sub_region_id,
  g.model_type,
  g.epoch_set,
  g.temporal_stack_id,
  g.tile_count AS stored_tile_count,
  s.source_tile_count,
  g.tile_count = s.source_tile_count AS tile_count_matches
FROM eurodem.sub_region_geometry g
JOIN source_counts s
  ON s.coverage_version = g.coverage_version
 AND s.sub_region_id = g.sub_region_id
 AND s.model_type = g.model_type
 AND s.epoch_set = g.epoch_set
 AND s.temporal_stack_id = g.temporal_stack_id
ORDER BY
  g.model_type,
  g.temporal_stack_id,
  g.sub_region_id;

SELECT
  coverage_version,
  sub_region_id,
  model_type,
  epoch_set,
  temporal_stack_id,
  tile_count,
  round((ST_Area(geom) / 1000000.0)::numeric, 3) AS area_sq_km,
  ST_NumGeometries(geom) AS polygon_components,
  ST_IsValid(geom) AS is_valid,
  ST_IsEmpty(geom) AS is_empty
FROM eurodem.sub_region_geometry
ORDER BY
  model_type,
  temporal_stack_id,
  sub_region_id;

SELECT
  model_type,
  temporal_stack_id,
  count(*) AS sub_region_count,
  sum(tile_count) AS total_tiles,
  round((sum(ST_Area(geom)) / 1000000.0)::numeric, 3) AS total_area_sq_km
FROM eurodem.sub_region_geometry
GROUP BY model_type, temporal_stack_id
ORDER BY model_type, temporal_stack_id;

DO $$
DECLARE
  bad_count integer;
BEGIN
  SELECT count(*) INTO bad_count FROM eurodem.sub_region_geometry;
  IF bad_count <> 8 THEN
    RAISE EXCEPTION 'Expected 8 sub-region geometry rows, found %', bad_count;
  END IF;

  SELECT count(*) INTO bad_count
  FROM eurodem.sub_region_geometry
  WHERE ST_SRID(geom) <> 25832;
  IF bad_count <> 0 THEN
    RAISE EXCEPTION 'Found % geometries with unexpected SRID', bad_count;
  END IF;

  SELECT count(*) INTO bad_count
  FROM eurodem.sub_region_geometry
  WHERE NOT ST_IsValid(geom);
  IF bad_count <> 0 THEN
    RAISE EXCEPTION 'Found % invalid geometries', bad_count;
  END IF;

  SELECT count(*) INTO bad_count
  FROM eurodem.sub_region_geometry
  WHERE ST_IsEmpty(geom);
  IF bad_count <> 0 THEN
    RAISE EXCEPTION 'Found % empty geometries', bad_count;
  END IF;

  SELECT count(*) INTO bad_count
  FROM eurodem.sub_region_geometry
  WHERE GeometryType(geom) <> 'MULTIPOLYGON'
     OR ST_GeometryType(geom) <> 'ST_MultiPolygon';
  IF bad_count <> 0 THEN
    RAISE EXCEPTION 'Found % non-MultiPolygon geometries', bad_count;
  END IF;

  WITH source_counts AS (
    SELECT
      coverage_version,
      sub_region_id,
      model_type,
      epoch_set,
      temporal_stack_id,
      count(*)::integer AS source_tile_count
    FROM eurodem.state_tile_link
    GROUP BY
      coverage_version,
      sub_region_id,
      model_type,
      epoch_set,
      temporal_stack_id
  )
  SELECT count(*) INTO bad_count
  FROM eurodem.sub_region_geometry g
  FULL JOIN source_counts s
    ON s.coverage_version = g.coverage_version
   AND s.sub_region_id = g.sub_region_id
   AND s.model_type = g.model_type
   AND s.epoch_set = g.epoch_set
   AND s.temporal_stack_id = g.temporal_stack_id
  WHERE g.tile_count IS DISTINCT FROM s.source_tile_count
     OR g.sub_region_id IS NULL
     OR s.sub_region_id IS NULL;
  IF bad_count <> 0 THEN
    RAISE EXCEPTION 'Found % tile_count or source group mismatches', bad_count;
  END IF;

  WITH expected(model_type, temporal_stack_id, expected_count) AS (
    VALUES
      ('DSM', 'ALS1_ALS2', 1),
      ('DSM', 'ALS1_ALS2_ALS3', 3),
      ('DTM', 'ALS1_ALS2', 2),
      ('DTM', 'ALS1_ALS2_ALS3', 2)
  ),
  actual AS (
    SELECT model_type, temporal_stack_id, count(*)::integer AS actual_count
    FROM eurodem.sub_region_geometry
    GROUP BY model_type, temporal_stack_id
  )
  SELECT count(*) INTO bad_count
  FROM expected e
  FULL JOIN actual a
    ON a.model_type = e.model_type
   AND a.temporal_stack_id = e.temporal_stack_id
  WHERE a.actual_count IS DISTINCT FROM e.expected_count
     OR a.model_type IS NULL
     OR e.model_type IS NULL;
  IF bad_count <> 0 THEN
    RAISE EXCEPTION 'Grouped distribution validation failed for % groups', bad_count;
  END IF;

  SELECT count(*) INTO bad_count
  FROM pg_constraint
  WHERE conname = 'sub_region_geometry_pkey'
    AND conrelid = 'eurodem.sub_region_geometry'::regclass
    AND contype = 'p';
  IF bad_count <> 1 THEN
    RAISE EXCEPTION 'Primary key constraint was not created';
  END IF;

  IF to_regclass('eurodem.sub_region_geometry_geom_gix') IS NULL THEN
    RAISE EXCEPTION 'GiST geometry index was not created';
  END IF;

  IF to_regclass('eurodem.sub_region_geometry_model_type_idx') IS NULL
     OR to_regclass('eurodem.sub_region_geometry_temporal_stack_id_idx') IS NULL
     OR to_regclass('eurodem.sub_region_geometry_model_temporal_idx') IS NULL THEN
    RAISE EXCEPTION 'One or more B-tree query indexes were not created';
  END IF;
END $$;

COMMIT;
