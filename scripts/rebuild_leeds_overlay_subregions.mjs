/* global console, process */

import pg from "pg";

const { Pool } = pg;

const pool = new Pool();

const sql = `
CREATE TEMP TABLE tmp_leeds_overlay_subregions ON COMMIT DROP AS
WITH source AS (
  SELECT
    coverage_version,
    country_code,
    region_code,
    area_id,
    model_type,
    source_crs,
    tile_id,
    event_id,
    event_label,
    resolution_m,
    geom
  FROM eurodem.coverage_dataset_link
  WHERE area_id = 'leeds'
    AND model_type = 'DSM'
),
event_order AS (
  SELECT
    e.event_id,
    e.event_label,
    e.start_datetime,
    e.end_datetime,
    dense_rank() OVER (
      ORDER BY e.start_datetime, e.end_datetime, e.event_id
    ) AS event_order
  FROM eurodem.coverage_event e
  WHERE e.area_id = 'leeds'
    AND e.model_type = 'DSM'
),
event_coverage AS (
  SELECT
    s.event_id,
    min(s.event_label) AS event_label,
    ST_UnaryUnion(ST_Collect(s.geom)) AS geom
  FROM source s
  GROUP BY s.event_id
),
event_boundaries AS (
  SELECT ST_UnaryUnion(ST_Collect(ST_Boundary(geom))) AS geom
  FROM event_coverage
),
coverage_union AS (
  SELECT ST_UnaryUnion(ST_Collect(geom)) AS geom
  FROM event_coverage
),
atomic_cells AS (
  SELECT
    row_number() OVER () AS cell_id,
    (ST_Dump(
      ST_CollectionExtract(
        ST_Polygonize(event_boundaries.geom),
        3
      )
    )).geom AS geom
  FROM event_boundaries
),
covered_cells AS (
  SELECT a.cell_id, a.geom
  FROM atomic_cells a
  CROSS JOIN coverage_union u
  WHERE ST_Covers(u.geom, ST_PointOnSurface(a.geom))
    AND NOT ST_IsEmpty(a.geom)
    AND ST_Area(a.geom) > 0
),
labeled_cells AS (
  SELECT
    c.cell_id,
    c.geom,
    array_agg(ec.event_id ORDER BY eo.event_order) AS event_ids,
    array_agg(ec.event_label ORDER BY eo.event_order) AS event_labels,
    array_to_string(array_agg(ec.event_id ORDER BY eo.event_order), '__') AS temporal_stack_id
  FROM covered_cells c
  JOIN event_coverage ec
    ON ST_Covers(ec.geom, ST_PointOnSurface(c.geom))
  JOIN event_order eo
    ON eo.event_id = ec.event_id
  GROUP BY c.cell_id, c.geom
),
clustered AS (
  SELECT
    event_ids,
    event_labels,
    temporal_stack_id,
    unnest(ST_ClusterIntersecting(geom)) AS cluster_geom
  FROM labeled_cells
  GROUP BY event_ids, event_labels, temporal_stack_id
),
components AS (
  SELECT
    row_number() OVER (ORDER BY cardinality(event_ids), temporal_stack_id, ST_Area(cluster_geom) DESC) AS component_index,
    event_ids,
    event_labels,
    temporal_stack_id,
    ST_Multi(ST_CollectionExtract(ST_UnaryUnion(cluster_geom), 3)) AS geom
  FROM clustered
),
component_tiles AS (
  SELECT
    c.component_index,
    count(DISTINCT s.tile_id)::integer AS tile_count,
    to_jsonb(array_agg(DISTINCT s.tile_id ORDER BY s.tile_id)) AS tile_ids,
    count(DISTINCT s.resolution_m) AS resolution_count,
    min(s.resolution_m) AS min_resolution_m
  FROM components c
  JOIN source s
    ON s.event_id = ANY(c.event_ids)
   AND ST_Intersects(s.geom, c.geom)
  GROUP BY c.component_index
)
SELECT
  min(s.coverage_version) AS coverage_version,
  min(s.country_code) AS country_code,
  min(s.region_code) AS region_code,
  min(s.area_id) AS area_id,
  min(s.model_type) AS model_type,
  min(s.source_crs)::integer AS source_crs,
  'GB_ENG_LEEDS_DSM_SR' || lpad(c.component_index::text, 4, '0') AS sub_region_id,
  (
    SELECT e.resolution_m
    FROM eurodem.coverage_event e
    WHERE e.area_id = 'leeds'
      AND e.model_type = 'DSM'
      AND e.event_id = c.event_ids[cardinality(c.event_ids)]
    LIMIT 1
  ) AS resolution_m,
  cardinality(c.event_ids)::integer AS event_count,
  c.event_ids,
  c.event_labels,
  c.temporal_stack_id,
  ct.tile_count,
  ct.tile_ids,
  ST_XMin(c.geom)::double precision AS bbox_left,
  ST_YMin(c.geom)::double precision AS bbox_bottom,
  ST_XMax(c.geom)::double precision AS bbox_right,
  ST_YMax(c.geom)::double precision AS bbox_top,
  c.geom,
  ST_Transform(c.geom, 4326) AS geom_4326
FROM components c
JOIN component_tiles ct
  ON ct.component_index = c.component_index
CROSS JOIN source s
WHERE NOT ST_IsEmpty(c.geom)
GROUP BY
  c.component_index,
  c.event_ids,
  c.event_labels,
  c.temporal_stack_id,
  c.geom,
  ct.tile_count,
  ct.tile_ids,
  ct.resolution_count,
  ct.min_resolution_m;

DELETE FROM eurodem.area_sub_region_geometry
WHERE area_id = 'leeds'
  AND model_type = 'DSM';

INSERT INTO eurodem.area_sub_region_geometry (
  coverage_version,
  country_code,
  region_code,
  area_id,
  model_type,
  source_crs,
  sub_region_id,
  resolution_m,
  event_count,
  event_ids,
  event_labels,
  temporal_stack_id,
  tile_count,
  tile_ids,
  bbox_left,
  bbox_bottom,
  bbox_right,
  bbox_top,
  geom,
  geom_4326
)
SELECT
  coverage_version,
  country_code,
  region_code,
  area_id,
  model_type,
  source_crs,
  sub_region_id,
  resolution_m,
  event_count,
  event_ids,
  event_labels,
  temporal_stack_id,
  tile_count,
  tile_ids,
  bbox_left,
  bbox_bottom,
  bbox_right,
  bbox_top,
  geom,
  geom_4326
FROM tmp_leeds_overlay_subregions;
`;

const validationSql = `
SELECT
  count(*)::int AS sub_region_count,
  count(*) FILTER (WHERE ST_IsValid(geom))::int AS valid_count,
  count(*) FILTER (WHERE NOT ST_IsEmpty(geom))::int AS non_empty_count,
  count(*) FILTER (WHERE ST_SRID(geom) = 27700)::int AS source_srid_count,
  count(*) FILTER (WHERE ST_SRID(geom_4326) = 4326)::int AS frontend_srid_count,
  min(event_count)::int AS min_event_count,
  max(event_count)::int AS max_event_count,
  count(*) FILTER (WHERE resolution_m IS NULL)::int AS mixed_resolution_count
FROM eurodem.area_sub_region_geometry
WHERE area_id = 'leeds'
  AND model_type = 'DSM'
`;

try {
  await pool.query("BEGIN");
  await pool.query(sql);
  const validation = await pool.query(validationSql);
  const summary = validation.rows[0];

  if (
    summary.sub_region_count <= 0 ||
    summary.sub_region_count !== summary.valid_count ||
    summary.sub_region_count !== summary.non_empty_count ||
    summary.sub_region_count !== summary.source_srid_count ||
    summary.sub_region_count !== summary.frontend_srid_count
  ) {
    throw new Error(`Validation failed: ${JSON.stringify(summary)}`);
  }

  await pool.query("COMMIT");
  console.log("Leeds overlay sub-region rebuild committed.");
  console.table([summary]);
} catch (error) {
  await pool.query("ROLLBACK");
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
