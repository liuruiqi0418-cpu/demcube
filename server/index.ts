import express, { type Request, type Response } from "express";
import { pool } from "./db.js";
import { registerOdcRoutes } from "./odc.js";
import { registerDataEventRoutes } from "./dataEvents.js";
import { registerGeographicRoutes } from "./geographicAnalysis.js";
import { registerMaintenanceRoutes } from "./maintenance.js";

interface SubregionRow {
  coverage_version: string;
  sub_region_id: string;
  country_code: string | null;
  region_code: string | null;
  area_id: string | null;
  model_type: string;
  epoch_set: string;
  temporal_stack_id: string;
  tile_count: number;
  source_crs: number | null;
  resolution_m: number | null;
  event_count: number | null;
  event_labels: string[] | null;
  geometry: string;
}

interface DatasetRow {
  tile_id: string;
  campaign: string;
  odc_dataset_id: string;
  odc_product_name: string | null;
  measurement_paths: unknown;
}

interface SubregionTileRow {
  tile_id: string;
  source_tile_id: string | null;
  sub_region_id: string;
  model_type: string;
  temporal_stack_id: string;
  resolution_m: number | null;
  dataset_count: number;
  geometry: string;
}

interface TileEventRow {
  tile_id: string;
  source_tile_id: string | null;
  model_type: string;
  campaign: string;
  campaign_index: number;
  sub_region_id: string | null;
  temporal_stack_id: string | null;
  resolution_m: number | null;
  dataset_count: number;
  geometry: string;
}

interface LeedsSelectedSubregionRow {
  coverage_version: string;
  country_code: string;
  region_code: string;
  area_id: string;
  model_type: string;
  sub_region_id: string;
  temporal_stack_id: string;
  resolution_m: number | null;
  event_ids: string[];
  event_labels: string[];
  tile_ids: string[];
}

interface BwSelectedSubregionRow {
  coverage_version: string;
  model_type: string;
  sub_region_id: string;
  temporal_stack_id: string;
  event_labels: string[];
}

interface CoverageTileEventRow {
  tile_id: string;
  event_id: string;
  event_label: string;
  bbox_left: number;
  bbox_bottom: number;
  bbox_right: number;
  bbox_top: number;
}

interface LineageTile {
  key: string;
  tileId: string;
  bboxLeft: number;
  bboxBottom: number;
  bboxRight: number;
  bboxTop: number;
  eventIds: Set<string>;
}

interface InternalLineageNode {
  id: string;
  label: string;
  event_label: string;
  event_labels: string[];
  step_index: number;
  tile_count: number;
  selected_tile_count: number;
  is_current: boolean;
  tileKeys: Set<string>;
}

interface SparseCubeVoxelRow {
  area_id: string;
  coverage_version: string;
  tile_id: string;
  tile_x: number;
  tile_y: number;
  bbox_left: number;
  bbox_bottom: number;
  bbox_right: number;
  bbox_top: number;
  model_type: string;
  temporal_stack_id: string;
  sub_region_id: string;
  campaign: string;
  campaign_index: number;
  odc_dataset_id: string;
  odc_product_name: string | null;
}

const app = express();
registerOdcRoutes(app);
registerDataEventRoutes(app);
registerMaintenanceRoutes(app);
const port = Number(process.env.PORT ?? 3001);
const safeIdentifierPattern = /^[A-Za-z0-9_,.-]+$/;
const supportedAreaIds = new Set(["baden_wuerttemberg", "leeds"]);

function getQueryString(value: unknown) {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

function getRouteParam(value: string | string[] | undefined) {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

function isSafeQueryValue(value: string) {
  return safeIdentifierPattern.test(value);
}

function getAreaId(value: unknown) {
  const areaId = getQueryString(value) ?? "baden_wuerttemberg";

  return supportedAreaIds.has(areaId) ? areaId : null;
}

function sendServerError(response: Response, message: string) {
  response.status(500).json({
    ok: false,
    error: message,
  });
}

function getTileKey(row: CoverageTileEventRow) {
  return [
    row.tile_id,
    row.bbox_left,
    row.bbox_bottom,
    row.bbox_right,
    row.bbox_top,
  ].join("|");
}

function buildLineageTiles(rows: CoverageTileEventRow[]) {
  const tiles = new Map<string, LineageTile>();

  rows.forEach((row) => {
    const key = getTileKey(row);
    const existing = tiles.get(key) ?? {
      key,
      tileId: row.tile_id,
      bboxLeft: row.bbox_left,
      bboxBottom: row.bbox_bottom,
      bboxRight: row.bbox_right,
      bboxTop: row.bbox_top,
      eventIds: new Set<string>(),
    };

    existing.eventIds.add(row.event_id);
    tiles.set(key, existing);
  });

  return [...tiles.values()];
}

function bboxesTouch(left: LineageTile, right: LineageTile) {
  const tolerance = 0.01;
  const xTouch =
    Math.abs(left.bboxRight - right.bboxLeft) <= tolerance ||
    Math.abs(right.bboxRight - left.bboxLeft) <= tolerance;
  const yTouch =
    Math.abs(left.bboxTop - right.bboxBottom) <= tolerance ||
    Math.abs(right.bboxTop - left.bboxBottom) <= tolerance;
  const xOverlap =
    left.bboxLeft <= right.bboxRight + tolerance &&
    right.bboxLeft <= left.bboxRight + tolerance;
  const yOverlap =
    left.bboxBottom <= right.bboxTop + tolerance &&
    right.bboxBottom <= left.bboxTop + tolerance;

  return (xTouch && yOverlap) || (yTouch && xOverlap);
}

function getConnectedComponents(tiles: LineageTile[]) {
  const visited = new Set<string>();
  const components: LineageTile[][] = [];

  tiles.forEach((tile) => {
    if (visited.has(tile.key)) {
      return;
    }

    const queue = [tile];
    const component: LineageTile[] = [];
    visited.add(tile.key);

    while (queue.length > 0) {
      const current = queue.shift();

      if (!current) {
        continue;
      }

      component.push(current);

      tiles.forEach((candidate) => {
        if (visited.has(candidate.key) || !bboxesTouch(current, candidate)) {
          return;
        }

        visited.add(candidate.key);
        queue.push(candidate);
      });
    }

    components.push(component);
  });

  return components;
}

function componentOverlapsSelected(
  component: LineageTile[],
  selectedTileIds: Set<string>
) {
  return component.filter((tile) => selectedTileIds.has(tile.tileId)).length;
}

function buildLineageResponse({
  areaId,
  subRegionId,
  eventIds,
  eventLabels,
  selectedTileIds,
  tileEventRows,
}: {
  areaId: string;
  subRegionId: string;
  eventIds: string[];
  eventLabels: string[];
  selectedTileIds: Set<string>;
  tileEventRows: CoverageTileEventRow[];
}) {
  const tiles = buildLineageTiles(tileEventRows);
  const internalNodes: InternalLineageNode[] = [
    {
      id: "root",
      label: "Selected tile set",
      event_label: "selected_extent",
      event_labels: [],
      step_index: 0,
      tile_count: selectedTileIds.size,
      selected_tile_count: selectedTileIds.size,
      is_current: false,
      tileKeys: new Set(
        tiles
          .filter((tile) => selectedTileIds.has(tile.tileId))
          .map((tile) => tile.key)
      ),
    },
  ];

  eventIds.forEach((_, eventIndex) => {
    const prefixEventIds = eventIds.slice(0, eventIndex + 1);
    const eligibleTiles = tiles.filter((tile) =>
      prefixEventIds.every((eventId) => tile.eventIds.has(eventId))
    );
    const matchingComponents = getConnectedComponents(eligibleTiles)
      .map((component) => ({
        component,
        selectedOverlap: componentOverlapsSelected(component, selectedTileIds),
      }))
      .filter((entry) => entry.selectedOverlap > 0);

    matchingComponents.forEach((entry, componentIndex) => {
      const latestEventLabel =
        eventLabels[eventIndex] ?? prefixEventIds[eventIndex] ?? `T${eventIndex + 1}`;

      internalNodes.push({
        id: `step-${eventIndex + 1}-${componentIndex + 1}`,
        label:
          eventIndex === eventIds.length - 1
            ? "Current sub-region"
            : `Historical component ${componentIndex + 1}`,
        event_label: latestEventLabel,
        event_labels: eventLabels.slice(0, eventIndex + 1),
        step_index: eventIndex + 1,
        tile_count: entry.component.length,
        selected_tile_count: entry.selectedOverlap,
        is_current: eventIndex === eventIds.length - 1,
        tileKeys: new Set(entry.component.map((tile) => tile.key)),
      });
    });
  });

  const edges = internalNodes.flatMap((source) =>
    internalNodes
      .filter((target) => target.step_index === source.step_index + 1)
      .filter((target) =>
        [...source.tileKeys].some((tileKey) => target.tileKeys.has(tileKey))
      )
      .map((target) => ({
        source: source.id,
        target: target.id,
        type: "derived_from" as const,
      }))
  );

  return {
    sub_region_id: subRegionId,
    area_id: areaId,
    nodes: internalNodes.map((node) => ({
      id: node.id,
      label: node.label,
      event_label: node.event_label,
      event_labels: node.event_labels,
      step_index: node.step_index,
      tile_count: node.tile_count,
      selected_tile_count: node.selected_tile_count,
      is_current: node.is_current,
    })),
    edges,
  };
}

app.get("/api/health/database", async (_request, response) => {
  try {
    const result = await pool.query<{
      database: string;
      postgis: boolean;
    }>(
      `
        SELECT
          current_database() AS database,
          EXISTS (
            SELECT 1
            FROM pg_extension
            WHERE extname = 'postgis'
          ) AS postgis
      `
    );
    const row = result.rows[0];

    response.json({
      ok: Boolean(row?.postgis),
      database: row?.database,
      postgis: Boolean(row?.postgis),
    });
  } catch {
    sendServerError(response, "Database health check failed.");
  }
});

app.get("/api/import-events", async (request: Request, response: Response) => {
  const areaId = getQueryString(request.query.areaId);
  if (areaId !== "leeds") {
    response.status(400).json({ ok: false, error: "Simulated import events are available for Leeds." });
    return;
  }
  try {
    const result = await pool.query<{
      imported_at: Date;
      dataset_count: number;
    }>(`
      SELECT e.import_event_id, e.batch_key, e.imported_at,
             e.acquisition_start, e.acquisition_end, e.time_basis, e.is_simulated,
             e.source_coverage_event_id,
             count(d.odc_dataset_id)::integer AS dataset_count
      FROM eurodem.import_event e
      LEFT JOIN eurodem.import_event_dataset d USING (import_event_id)
      WHERE e.area_id = $1 AND e.model_type = $2
      GROUP BY e.import_event_id
      ORDER BY e.imported_at, e.batch_key
    `, [areaId, "DSM"]);
    response.json({
      events: result.rows,
      summary: {
        import_events: result.rows.length,
        distinct_simulated_times: new Set(result.rows.map((row) => row.imported_at.toISOString())).size,
        dataset_links: result.rows.reduce((total, row) => total + row.dataset_count, 0),
      },
    });
  } catch {
    sendServerError(response, "Simulated import event query failed.");
  }
});

app.get("/api/import-events/:importEventId/tiles", async (request: Request, response: Response) => {
  const importEventId = getRouteParam(request.params.importEventId);
  if (!importEventId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(importEventId)) {
    response.status(400).json({ ok: false, error: "A valid import event UUID is required." });
    return;
  }
  try {
    const event = await pool.query(
      "SELECT import_event_id FROM eurodem.import_event WHERE import_event_id=$1::uuid AND area_id=$2 AND model_type=$3",
      [importEventId, "leeds", "DSM"]
    );
    if (event.rows.length === 0) {
      response.status(404).json({ ok: false, error: "Import event was not found." });
      return;
    }
    const result = await pool.query<TileEventRow>(`
      SELECT concat_ws('|', e.import_event_id, l.tile_id, l.odc_dataset_id) AS tile_id,
             l.tile_id AS source_tile_id, l.model_type, e.batch_key AS campaign,
             0::integer AS campaign_index, NULL::text AS sub_region_id,
             NULL::text AS temporal_stack_id, l.resolution_m,
             1::integer AS dataset_count,
             ST_AsGeoJSON(ST_Transform(l.geom, 4326), 6) AS geometry
      FROM eurodem.import_event e
      JOIN eurodem.import_event_dataset d USING (import_event_id)
      JOIN eurodem.coverage_dataset_link l
        ON l.odc_dataset_id = d.odc_dataset_id
       AND l.coverage_version = e.coverage_version
       AND l.area_id = e.area_id AND l.model_type = e.model_type
       AND l.event_id = e.source_coverage_event_id
      WHERE e.import_event_id = $1::uuid AND e.area_id = $2
      ORDER BY l.tile_id, l.odc_dataset_id
    `, [importEventId, "leeds"]);
    response.json({
      type: "FeatureCollection",
      features: result.rows.map(({ geometry, ...properties }) => ({
        type: "Feature", id: properties.tile_id,
        properties: { ...properties, import_event_id: importEventId },
        geometry: JSON.parse(geometry) as unknown,
      })),
    });
  } catch {
    sendServerError(response, "Import event footprint query failed.");
  }
});

app.get("/api/subregions", async (request: Request, response: Response) => {
  const areaId = getAreaId(request.query.areaId);
  const modelType = getQueryString(request.query.modelType);
  const temporalStackId = getQueryString(request.query.temporalStackId);
  const coverageVersion = getQueryString(request.query.coverageVersion);
  const resolutionM = getQueryString(request.query.resolutionM);

  if (!areaId || !modelType) {
    response.status(400).json({
      ok: false,
      error: "areaId and modelType are required.",
    });
    return;
  }

  const queryValues = [areaId, modelType, temporalStackId, coverageVersion, resolutionM].filter(
    (value): value is string => Boolean(value)
  );

  if (!queryValues.every(isSafeQueryValue)) {
    response.status(400).json({
      ok: false,
      error: "One or more query parameters contain unsupported characters.",
    });
    return;
  }

  try {
    const result =
      areaId === "leeds"
        ? await pool.query<SubregionRow>(
            `
              SELECT
                coverage_version,
                sub_region_id,
                country_code,
                region_code,
                area_id,
                model_type,
                array_to_string(event_labels, ',') AS epoch_set,
                temporal_stack_id,
                tile_count,
                source_crs,
                resolution_m,
                event_count,
                event_labels,
                ST_AsGeoJSON(geom_4326, 6) AS geometry
              FROM eurodem.area_sub_region_geometry
              WHERE area_id = $1
                AND model_type = $2
                AND ($3::text IS NULL OR temporal_stack_id = $3)
                AND ($4::text IS NULL OR coverage_version = $4)
                AND ($5::double precision IS NULL OR resolution_m = $5::double precision)
              ORDER BY resolution_m, event_count, sub_region_id
            `,
            [areaId, modelType, temporalStackId, coverageVersion, resolutionM]
          )
        : await pool.query<SubregionRow>(
            `
              SELECT
                coverage_version,
                sub_region_id,
                'DE'::text AS country_code,
                'BW'::text AS region_code,
                'baden_wuerttemberg'::text AS area_id,
                model_type,
                epoch_set,
                temporal_stack_id,
                tile_count,
                25832::integer AS source_crs,
                NULL::double precision AS resolution_m,
                NULL::integer AS event_count,
                string_to_array(epoch_set, ',') AS event_labels,
                ST_AsGeoJSON(ST_Transform(geom, 4326), 6) AS geometry
              FROM eurodem.sub_region_geometry
              WHERE model_type = $1
                AND ($2::text IS NULL OR temporal_stack_id = $2)
                AND ($3::text IS NULL OR coverage_version = $3)
              ORDER BY sub_region_id
            `,
            [modelType, temporalStackId, coverageVersion]
          );

    response.json({
      type: "FeatureCollection",
      features: result.rows.map((row) => ({
        type: "Feature",
        id: row.sub_region_id,
        properties: {
          sub_region_id: row.sub_region_id,
          coverage_version: row.coverage_version,
          country_code: row.country_code,
          region_code: row.region_code,
          area_id: row.area_id,
          model_type: row.model_type,
          epoch_set: row.epoch_set,
          temporal_stack_id: row.temporal_stack_id,
          tile_count: row.tile_count,
          source_crs: row.source_crs,
          resolution_m: row.resolution_m,
          event_count: row.event_count,
          event_labels: row.event_labels,
        },
        geometry: JSON.parse(row.geometry) as unknown,
      })),
    });
  } catch {
    sendServerError(response, "Sub-region query failed.");
  }
});

app.get(
  "/api/subregions/:subRegionId/datasets",
  async (request: Request, response: Response) => {
    const areaId = getAreaId(request.query.areaId);
    const subRegionId = getRouteParam(request.params.subRegionId);

    if (!areaId || !subRegionId || !isSafeQueryValue(subRegionId)) {
      response.status(400).json({
        ok: false,
        error: "areaId and subRegionId are required and must be supported.",
      });
      return;
    }

    try {
      const result =
        areaId === "leeds"
          ? await pool.query<DatasetRow>(
              `
                SELECT
                  l.tile_id,
                  l.event_label AS campaign,
                  l.odc_dataset_id::text AS odc_dataset_id,
                  l.odc_product_name,
                  l.measurement_paths
                FROM eurodem.area_sub_region_geometry s
                JOIN eurodem.coverage_dataset_link l
                  ON l.coverage_version = s.coverage_version
                 AND l.country_code = s.country_code
                 AND l.region_code = s.region_code
                 AND l.area_id = s.area_id
                 AND l.model_type = s.model_type
                 AND l.event_id = ANY(s.event_ids)
                 AND l.tile_id IN (
                    SELECT jsonb_array_elements_text(s.tile_ids)
                 )
                WHERE s.area_id = $1
                  AND s.sub_region_id = $2
                ORDER BY l.tile_id, l.event_label, l.odc_dataset_id
              `,
              [areaId, subRegionId]
            )
          : await pool.query<DatasetRow>(
              `
                SELECT
                  tile_id,
                  campaign,
                  odc_dataset_id::text AS odc_dataset_id,
                  odc_product_name,
                  measurement_paths
                FROM eurodem.state_dataset_link
                WHERE sub_region_id = $1
                ORDER BY tile_id, campaign
              `,
              [subRegionId]
            );

      response.json({
        sub_region_id: subRegionId,
        count: result.rowCount,
        datasets: result.rows,
      });
    } catch {
      sendServerError(response, "Dataset link query failed.");
    }
  }
);

app.get(
  "/api/subregions/:subRegionId/tiles",
  async (request: Request, response: Response) => {
    const areaId = getAreaId(request.query.areaId);
    const subRegionId = getRouteParam(request.params.subRegionId);

    if (!areaId || !subRegionId || !isSafeQueryValue(subRegionId)) {
      response.status(400).json({
        ok: false,
        error: "areaId and subRegionId are required and must be supported.",
      });
      return;
    }

    try {
      const result =
        areaId === "leeds"
          ? await pool.query<SubregionTileRow>(
              `
                SELECT
                  tile_id,
                  source_tile_id,
                  sub_region_id,
                  model_type,
                  temporal_stack_id,
                  resolution_m,
                  dataset_count,
                  ST_AsGeoJSON(
                    ST_Transform(
                      ST_Multi(ST_CollectionExtract(geom, 3)),
                      4326
                    ),
                    6
                  ) AS geometry
                FROM (
                  SELECT
                    concat_ws(
                      '|',
                      l.tile_id,
                      coalesce(l.resolution_m::text, 'mixed'),
                      l.bbox_left::text,
                      l.bbox_bottom::text,
                      l.bbox_right::text,
                      l.bbox_top::text
                    ) AS tile_id,
                    l.tile_id AS source_tile_id,
                    s.sub_region_id,
                    s.model_type,
                    s.temporal_stack_id,
                    l.resolution_m,
                    count(DISTINCT l.odc_dataset_id)::integer AS dataset_count,
                    ST_UnaryUnion(ST_Collect(ST_Intersection(l.geom, s.geom))) AS geom
                  FROM eurodem.area_sub_region_geometry s
                  JOIN eurodem.coverage_dataset_link l
                    ON l.coverage_version = s.coverage_version
                   AND l.country_code = s.country_code
                   AND l.region_code = s.region_code
                   AND l.area_id = s.area_id
                   AND l.model_type = s.model_type
                   AND l.event_id = s.event_ids[cardinality(s.event_ids)]
                   AND l.resolution_m IS NOT DISTINCT FROM s.resolution_m
                   AND l.tile_id IN (
                      SELECT jsonb_array_elements_text(s.tile_ids)
                   )
                   AND ST_Intersects(l.geom, s.geom)
                  WHERE s.area_id = $1
                    AND s.sub_region_id = $2
                  GROUP BY
                    l.tile_id,
                    l.resolution_m,
                    l.bbox_left,
                    l.bbox_bottom,
                    l.bbox_right,
                    l.bbox_top,
                    s.sub_region_id,
                    s.model_type,
                    s.temporal_stack_id
                ) clipped_tiles
                WHERE NOT ST_IsEmpty(geom)
                  AND ST_Area(geom) > 0
                ORDER BY resolution_m NULLS LAST, source_tile_id
              `,
              [areaId, subRegionId]
            )
          : await pool.query<SubregionTileRow>(
              `
                SELECT
                  t.tile_id,
                  t.tile_id AS source_tile_id,
                  t.sub_region_id,
                  t.model_type,
                  t.temporal_stack_id,
                  NULL::double precision AS resolution_m,
                  count(DISTINCT d.odc_dataset_id)::integer AS dataset_count,
                  ST_AsGeoJSON(
                    ST_Transform(
                      ST_MakeEnvelope(
                        t.bbox_left,
                        t.bbox_bottom,
                        t.bbox_right,
                        t.bbox_top,
                        25832
                      ),
                      4326
                    ),
                    6
                  ) AS geometry
                FROM eurodem.state_tile_link t
                LEFT JOIN eurodem.state_dataset_link d
                  ON d.coverage_version = t.coverage_version
                 AND d.tile_id = t.tile_id
                 AND d.model_type = t.model_type
                 AND d.temporal_stack_id = t.temporal_stack_id
                 AND d.sub_region_id = t.sub_region_id
                WHERE t.sub_region_id = $1
                GROUP BY
                  t.tile_id,
                  t.sub_region_id,
                  t.model_type,
                  t.temporal_stack_id,
                  t.bbox_left,
                  t.bbox_bottom,
                  t.bbox_right,
                  t.bbox_top
                ORDER BY t.tile_id
              `,
              [subRegionId]
            );

      response.json({
        type: "FeatureCollection",
        features: result.rows.map((row) => ({
          type: "Feature",
          id: row.tile_id,
          properties: {
            tile_id: row.tile_id,
            source_tile_id: row.source_tile_id,
            sub_region_id: row.sub_region_id,
            model_type: row.model_type,
            temporal_stack_id: row.temporal_stack_id,
            resolution_m: row.resolution_m,
            dataset_count: row.dataset_count,
          },
          geometry: JSON.parse(row.geometry) as unknown,
        })),
      });
    } catch {
      sendServerError(response, "Sub-region tile query failed.");
    }
  }
);

app.get("/api/tile-events", async (request: Request, response: Response) => {
  const areaId = getAreaId(request.query.areaId);
  const modelType = getQueryString(request.query.modelType);
  const campaign = getQueryString(request.query.campaign);
  const coverageVersion = getQueryString(request.query.coverageVersion);
  const resolutionM = getQueryString(request.query.resolutionM);

  if (!areaId || !modelType || !campaign) {
    response.status(400).json({
      ok: false,
      error: "areaId, modelType and campaign are required.",
    });
    return;
  }

  const queryValues = [
    areaId,
    modelType,
    campaign,
    coverageVersion,
    resolutionM,
  ].filter((value): value is string => Boolean(value));

  if (!queryValues.every(isSafeQueryValue)) {
    response.status(400).json({
      ok: false,
      error: "Query parameters contain unsupported characters.",
    });
    return;
  }

  try {
    const result =
      areaId === "leeds"
        ? await pool.query<TileEventRow>(
            `
              WITH event_order AS (
                SELECT
                  e.coverage_version,
                  e.area_id,
                  e.model_type,
                  e.event_id,
                  e.event_label,
                  dense_rank() over (
                    ORDER BY e.start_datetime, e.end_datetime, e.event_id
                  ) - 1 AS campaign_index
                FROM eurodem.coverage_event e
                WHERE e.area_id = $1
                  AND e.model_type = $2
                  AND ($4::text IS NULL OR e.coverage_version = $4)
                  AND ($5::double precision IS NULL OR e.resolution_m = $5::double precision)
              )
              SELECT
                concat_ws(
                  '|',
                  l.tile_id,
                  coalesce(l.resolution_m::text, 'native'),
                  l.event_id,
                  l.bbox_left::text,
                  l.bbox_bottom::text,
                  l.bbox_right::text,
                  l.bbox_top::text
                ) AS tile_id,
                l.tile_id AS source_tile_id,
                l.model_type,
                l.event_label AS campaign,
                eo.campaign_index::integer,
                NULL::text AS sub_region_id,
                NULL::text AS temporal_stack_id,
                l.resolution_m,
                count(DISTINCT l.odc_dataset_id)::integer AS dataset_count,
                ST_AsGeoJSON(
                  ST_Transform(
                    ST_Multi(ST_CollectionExtract(ST_UnaryUnion(ST_Collect(l.geom)), 3)),
                    4326
                  ),
                  6
                ) AS geometry
              FROM eurodem.coverage_dataset_link l
              JOIN event_order eo
                ON eo.coverage_version = l.coverage_version
               AND eo.area_id = l.area_id
               AND eo.model_type = l.model_type
               AND eo.event_id = l.event_id
              WHERE l.area_id = $1
                AND l.model_type = $2
                AND l.event_label = $3
                AND ($4::text IS NULL OR l.coverage_version = $4)
                AND ($5::double precision IS NULL OR l.resolution_m = $5::double precision)
              GROUP BY
                l.tile_id,
                l.resolution_m,
                l.event_id,
                l.bbox_left,
                l.bbox_bottom,
                l.bbox_right,
                l.bbox_top,
                l.model_type,
                l.event_label,
                eo.campaign_index
              HAVING NOT ST_IsEmpty(
                ST_Multi(ST_CollectionExtract(ST_UnaryUnion(ST_Collect(l.geom)), 3))
              )
              ORDER BY l.resolution_m NULLS LAST, l.tile_id
            `,
            [areaId, modelType, campaign, coverageVersion, resolutionM]
          )
        : await pool.query<TileEventRow>(
            `
              SELECT
                d.tile_id,
                d.tile_id AS source_tile_id,
                d.model_type,
                d.campaign,
                CASE d.campaign
                  WHEN 'ALS1' THEN 0
                  WHEN 'ALS2' THEN 1
                  WHEN 'ALS3' THEN 2
                  ELSE 99
                END AS campaign_index,
                d.sub_region_id,
                d.temporal_stack_id,
                NULL::double precision AS resolution_m,
                count(DISTINCT d.odc_dataset_id)::integer AS dataset_count,
                ST_AsGeoJSON(
                  ST_Transform(
                    ST_MakeEnvelope(
                      t.bbox_left,
                      t.bbox_bottom,
                      t.bbox_right,
                      t.bbox_top,
                      25832
                    ),
                    4326
                  ),
                  6
                ) AS geometry
              FROM eurodem.state_dataset_link d
              JOIN eurodem.state_tile_link t
                ON t.coverage_version = d.coverage_version
               AND t.tile_id = d.tile_id
               AND t.model_type = d.model_type
               AND t.temporal_stack_id = d.temporal_stack_id
               AND t.sub_region_id = d.sub_region_id
              WHERE d.model_type = $1
                AND d.campaign = $2
                AND ($3::text IS NULL OR d.coverage_version = $3)
              GROUP BY
                d.tile_id,
                d.model_type,
                d.campaign,
                d.sub_region_id,
                d.temporal_stack_id,
                t.bbox_left,
                t.bbox_bottom,
                t.bbox_right,
                t.bbox_top
              ORDER BY d.tile_id
            `,
            [modelType, campaign, coverageVersion]
          );

    response.json({
      type: "FeatureCollection",
      features: result.rows.map((row) => ({
        type: "Feature",
        id: row.tile_id,
        properties: {
          tile_id: row.tile_id,
          source_tile_id: row.source_tile_id,
          model_type: row.model_type,
          campaign: row.campaign,
          campaign_index: row.campaign_index,
          sub_region_id: row.sub_region_id,
          temporal_stack_id: row.temporal_stack_id,
          resolution_m: row.resolution_m,
          dataset_count: row.dataset_count,
        },
        geometry: JSON.parse(row.geometry) as unknown,
      })),
    });
  } catch {
    sendServerError(response, "Tile event query failed.");
  }
});

app.get(
  "/api/subregions/:subRegionId/lineage",
  async (request: Request, response: Response) => {
    const areaId = getAreaId(request.query.areaId);
    const subRegionId = getRouteParam(request.params.subRegionId);

    if (!areaId || !subRegionId || !isSafeQueryValue(subRegionId)) {
      response.status(400).json({
        ok: false,
        error: "areaId and subRegionId are required and must be supported.",
      });
      return;
    }

    try {
      if (areaId === "leeds") {
        const selectedResult = await pool.query<LeedsSelectedSubregionRow>(
          `
            SELECT
              coverage_version,
              country_code,
              region_code,
              area_id,
              model_type,
              sub_region_id,
              temporal_stack_id,
              resolution_m,
              event_ids,
              event_labels,
              tile_ids
            FROM eurodem.area_sub_region_geometry
            WHERE area_id = $1
              AND sub_region_id = $2
          `,
          [areaId, subRegionId]
        );
        const selected = selectedResult.rows[0];

        if (!selected) {
          response.status(404).json({
            ok: false,
            error: "Sub-region not found.",
          });
          return;
        }

        const tileRows = await pool.query<CoverageTileEventRow>(
          `
            SELECT
              tile_id,
              event_id,
              event_label,
              bbox_left,
              bbox_bottom,
              bbox_right,
              bbox_top
            FROM eurodem.coverage_dataset_link
            WHERE coverage_version = $1
              AND country_code = $2
              AND region_code = $3
              AND area_id = $4
              AND model_type = $5
              AND event_id = ANY($6::text[])
          `,
          [
            selected.coverage_version,
            selected.country_code,
            selected.region_code,
            selected.area_id,
            selected.model_type,
            selected.event_ids,
          ]
        );

        response.json(
          buildLineageResponse({
            areaId,
            subRegionId,
            eventIds: selected.event_ids,
            eventLabels: selected.event_labels,
            selectedTileIds: new Set(selected.tile_ids),
            tileEventRows: tileRows.rows,
          })
        );
        return;
      }

      const selectedResult = await pool.query<BwSelectedSubregionRow>(
        `
          SELECT
            coverage_version,
            model_type,
            sub_region_id,
            temporal_stack_id,
            string_to_array(epoch_set, ',') AS event_labels
          FROM eurodem.sub_region_geometry
          WHERE sub_region_id = $1
        `,
        [subRegionId]
      );
      const selected = selectedResult.rows[0];

      if (!selected) {
        response.status(404).json({
          ok: false,
          error: "Sub-region not found.",
        });
        return;
      }

      const selectedTiles = await pool.query<{ tile_id: string }>(
        `
          SELECT tile_id
          FROM eurodem.state_tile_link
          WHERE coverage_version = $1
            AND model_type = $2
            AND sub_region_id = $3
        `,
        [selected.coverage_version, selected.model_type, subRegionId]
      );
      const tileRows = await pool.query<CoverageTileEventRow>(
        `
          SELECT
            d.tile_id,
            d.campaign AS event_id,
            d.campaign AS event_label,
            t.bbox_left,
            t.bbox_bottom,
            t.bbox_right,
            t.bbox_top
          FROM eurodem.state_dataset_link d
          JOIN eurodem.state_tile_link t
            ON t.coverage_version = d.coverage_version
           AND t.tile_id = d.tile_id
           AND t.model_type = d.model_type
           AND t.temporal_stack_id = d.temporal_stack_id
           AND t.sub_region_id = d.sub_region_id
          WHERE d.coverage_version = $1
            AND d.model_type = $2
            AND d.campaign = ANY($3::text[])
        `,
        [selected.coverage_version, selected.model_type, selected.event_labels]
      );

      response.json(
        buildLineageResponse({
          areaId,
          subRegionId,
          eventIds: selected.event_labels,
          eventLabels: selected.event_labels,
          selectedTileIds: new Set(selectedTiles.rows.map((row) => row.tile_id)),
          tileEventRows: tileRows.rows,
        })
      );
    } catch {
      sendServerError(response, "Sub-region lineage query failed.");
    }
  }
);

app.get("/api/sparse-cube", async (request: Request, response: Response) => {
  const areaId = getAreaId(request.query.areaId);
  const modelType = getQueryString(request.query.modelType);
  const coverageVersion = getQueryString(request.query.coverageVersion);
  const resolutionM = getQueryString(request.query.resolutionM);

  if (!areaId || !modelType) {
    response.status(400).json({
      ok: false,
      error: "areaId and modelType are required.",
    });
    return;
  }

  const queryValues = [areaId, modelType, coverageVersion, resolutionM].filter(
    (value): value is string => Boolean(value)
  );

  if (!queryValues.every(isSafeQueryValue)) {
    response.status(400).json({
      ok: false,
      error: "One or more query parameters contain unsupported characters.",
    });
    return;
  }

  try {
    const result =
      areaId === "leeds"
        ? await pool.query<SparseCubeVoxelRow>(
            `
              WITH subregion_tiles AS (
                SELECT
                  s.coverage_version,
                  s.country_code,
                  s.region_code,
                  s.area_id,
                  s.model_type,
                  s.sub_region_id,
                  s.temporal_stack_id,
                  s.resolution_m,
                  s.event_ids,
                  jsonb_array_elements_text(s.tile_ids) AS tile_id
                FROM eurodem.area_sub_region_geometry s
                WHERE s.area_id = $1
                  AND s.model_type = $2
                  AND ($3::text IS NULL OR s.coverage_version = $3)
                  AND ($4::double precision IS NULL OR s.resolution_m = $4::double precision)
              ),
              event_order AS (
                SELECT
                  e.coverage_version,
                  e.area_id,
                  e.model_type,
                  e.event_id,
                  dense_rank() over (
                    ORDER BY e.start_datetime, e.end_datetime, e.event_id
                  ) - 1 AS campaign_index
                FROM eurodem.coverage_event e
                WHERE e.area_id = $1
                  AND e.model_type = $2
                  AND ($3::text IS NULL OR e.coverage_version = $3)
                  AND ($4::double precision IS NULL OR e.resolution_m = $4::double precision)
              )
              SELECT
                l.area_id,
                l.coverage_version,
                l.tile_id,
                floor(l.bbox_left / 1000.0)::integer AS tile_x,
                floor(l.bbox_bottom / 1000.0)::integer AS tile_y,
                l.bbox_left,
                l.bbox_bottom,
                l.bbox_right,
                l.bbox_top,
                l.model_type,
                st.temporal_stack_id,
                st.sub_region_id,
                l.event_label AS campaign,
                eo.campaign_index::integer,
                l.odc_dataset_id::text AS odc_dataset_id,
                l.odc_product_name
              FROM subregion_tiles st
              JOIN eurodem.coverage_dataset_link l
                ON l.coverage_version = st.coverage_version
               AND l.country_code = st.country_code
               AND l.region_code = st.region_code
               AND l.area_id = st.area_id
               AND l.model_type = st.model_type
               AND l.tile_id = st.tile_id
               AND l.event_id = ANY(st.event_ids)
              JOIN event_order eo
                ON eo.coverage_version = l.coverage_version
               AND eo.area_id = l.area_id
               AND eo.model_type = l.model_type
               AND eo.event_id = l.event_id
              ORDER BY tile_y, tile_x, campaign_index, l.tile_id
            `,
            [areaId, modelType, coverageVersion, resolutionM]
          )
        : await pool.query<SparseCubeVoxelRow>(
            `
              SELECT
                'baden_wuerttemberg'::text AS area_id,
                d.coverage_version,
                d.tile_id,
                t.tile_x,
                t.tile_y,
                t.bbox_left,
                t.bbox_bottom,
                t.bbox_right,
                t.bbox_top,
                d.model_type,
                d.temporal_stack_id,
                d.sub_region_id,
                d.campaign,
                CASE d.campaign
                  WHEN 'ALS1' THEN 0
                  WHEN 'ALS2' THEN 1
                  WHEN 'ALS3' THEN 2
                  ELSE 99
                END AS campaign_index,
                d.odc_dataset_id::text AS odc_dataset_id,
                d.odc_product_name
              FROM eurodem.state_dataset_link d
              JOIN eurodem.state_tile_link t
                ON t.coverage_version = d.coverage_version
               AND t.tile_id = d.tile_id
               AND t.model_type = d.model_type
               AND t.temporal_stack_id = d.temporal_stack_id
               AND t.sub_region_id = d.sub_region_id
              WHERE d.model_type = $1
                AND ($2::text IS NULL OR d.coverage_version = $2)
              ORDER BY t.tile_y, t.tile_x, campaign_index, d.tile_id
            `,
            [modelType, coverageVersion]
          );
    const bounds = result.rows.reduce(
      (nextBounds, row) => ({
        minTileX: Math.min(nextBounds.minTileX, row.tile_x),
        minTileY: Math.min(nextBounds.minTileY, row.tile_y),
        maxTileX: Math.max(nextBounds.maxTileX, row.tile_x),
        maxTileY: Math.max(nextBounds.maxTileY, row.tile_y),
        minX: Math.min(nextBounds.minX, row.bbox_left),
        minY: Math.min(nextBounds.minY, row.bbox_bottom),
        maxX: Math.max(nextBounds.maxX, row.bbox_right),
        maxY: Math.max(nextBounds.maxY, row.bbox_top),
      }),
      {
        minTileX: Number.POSITIVE_INFINITY,
        minTileY: Number.POSITIVE_INFINITY,
        maxTileX: Number.NEGATIVE_INFINITY,
        maxTileY: Number.NEGATIVE_INFINITY,
        minX: Number.POSITIVE_INFINITY,
        minY: Number.POSITIVE_INFINITY,
        maxX: Number.NEGATIVE_INFINITY,
        maxY: Number.NEGATIVE_INFINITY,
      }
    );
    const subregionMap = new Map<
      string,
      {
        sub_region_id: string;
        temporal_stack_id: string;
        voxel_count: number;
        tile_ids: Set<string>;
      }
    >();
    const campaigns = new Set<string>();

    result.rows.forEach((row) => {
      campaigns.add(row.campaign);

      const existing = subregionMap.get(row.sub_region_id) ?? {
        sub_region_id: row.sub_region_id,
        temporal_stack_id: row.temporal_stack_id,
        voxel_count: 0,
        tile_ids: new Set<string>(),
      };

      existing.voxel_count += 1;
      existing.tile_ids.add(row.tile_id);
      subregionMap.set(row.sub_region_id, existing);
    });

    response.json({
      area_id: areaId,
      model_type: modelType,
      coverage_version: coverageVersion,
      campaigns: [...campaigns].sort(),
      bounds:
        result.rows.length > 0
          ? bounds
          : null,
      subregions: [...subregionMap.values()]
        .map((subregion) => ({
          sub_region_id: subregion.sub_region_id,
          temporal_stack_id: subregion.temporal_stack_id,
          tile_count: subregion.tile_ids.size,
          voxel_count: subregion.voxel_count,
        }))
        .sort((left, right) =>
          left.sub_region_id.localeCompare(right.sub_region_id)
        ),
      voxels: result.rows.map((row) => ({
        coverage_version: row.coverage_version,
        tile_id: row.tile_id,
        tile_x: row.tile_x,
        tile_y: row.tile_y,
        bbox_left: row.bbox_left,
        bbox_bottom: row.bbox_bottom,
        bbox_right: row.bbox_right,
        bbox_top: row.bbox_top,
        model_type: row.model_type,
        temporal_stack_id: row.temporal_stack_id,
        sub_region_id: row.sub_region_id,
        campaign: row.campaign,
        campaign_index: row.campaign_index,
        odc_dataset_id: row.odc_dataset_id,
        odc_product_name: row.odc_product_name,
      })),
    });
  } catch {
    sendServerError(response, "Sparse cube query failed.");
  }
});

async function startApi() {
  await registerGeographicRoutes(app);
  const host=process.env.HOST??"127.0.0.1";
  app.listen(port,host,() => console.log(`DEM API listening on ${host}:${port}`));
}

void startApi().catch(() => {
  console.error("Cannot initialize the local API. Check the geographic-analysis preset and output directory.");
  void pool.end();
  process.exitCode=1;
});
