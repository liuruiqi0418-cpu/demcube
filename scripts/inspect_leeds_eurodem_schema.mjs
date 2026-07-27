/* global console */

import pg from "pg";

const { Pool } = pg;

const pool = new Pool();

try {
  const columns = await pool.query(`
    SELECT
      table_name,
      column_name,
      data_type,
      udt_name
    FROM information_schema.columns
    WHERE table_schema = 'eurodem'
      AND table_name IN (
        'coverage_event',
        'coverage_dataset_link',
        'area_sub_region_geometry',
        'tile_temporal_state'
      )
    ORDER BY table_name, ordinal_position
  `);
  const counts = await pool.query(`
    SELECT 'coverage_event' AS table_name, count(*)::int AS row_count
    FROM eurodem.coverage_event
    WHERE area_id = 'leeds'
    UNION ALL
    SELECT 'coverage_dataset_link', count(*)::int
    FROM eurodem.coverage_dataset_link
    WHERE area_id = 'leeds'
    UNION ALL
    SELECT 'area_sub_region_geometry', count(*)::int
    FROM eurodem.area_sub_region_geometry
    WHERE area_id = 'leeds'
    UNION ALL
    SELECT 'tile_temporal_state', count(*)::int
    FROM eurodem.tile_temporal_state
    WHERE area_id = 'leeds'
    ORDER BY table_name
  `);

  console.log("Columns:");
  console.table(columns.rows);
  console.log("Leeds row counts:");
  console.table(counts.rows);
} finally {
  await pool.end();
}
