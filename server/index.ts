import express, { type Request, type Response } from "express";
import { pool } from "./db.js";

interface SubregionRow {
  coverage_version: string;
  sub_region_id: string;
  model_type: string;
  epoch_set: string;
  temporal_stack_id: string;
  tile_count: number;
  geometry: string;
}

interface DatasetRow {
  tile_id: string;
  campaign: string;
  odc_dataset_id: string;
  odc_product_name: string | null;
  measurement_paths: unknown;
}

interface SparseCubeVoxelRow {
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
const port = Number(process.env.PORT ?? 3001);
const safeIdentifierPattern = /^[A-Za-z0-9_,.-]+$/;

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

function sendServerError(response: Response, message: string) {
  response.status(500).json({
    ok: false,
    error: message,
  });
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

app.get("/api/subregions", async (request: Request, response: Response) => {
  const modelType = getQueryString(request.query.modelType);
  const temporalStackId = getQueryString(request.query.temporalStackId);
  const coverageVersion = getQueryString(request.query.coverageVersion);

  if (!modelType || !temporalStackId) {
    response.status(400).json({
      ok: false,
      error: "modelType and temporalStackId are required.",
    });
    return;
  }

  const queryValues = [modelType, temporalStackId, coverageVersion].filter(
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
    const result = await pool.query<SubregionRow>(
      `
        SELECT
          coverage_version,
          sub_region_id,
          model_type,
          epoch_set,
          temporal_stack_id,
          tile_count,
          ST_AsGeoJSON(ST_Transform(geom, 4326), 6) AS geometry
        FROM eurodem.sub_region_geometry
        WHERE model_type = $1
          AND temporal_stack_id = $2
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
          model_type: row.model_type,
          epoch_set: row.epoch_set,
          temporal_stack_id: row.temporal_stack_id,
          tile_count: row.tile_count,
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
    const subRegionId = getRouteParam(request.params.subRegionId);

    if (!subRegionId || !isSafeQueryValue(subRegionId)) {
      response.status(400).json({
        ok: false,
        error: "subRegionId is required and contains unsupported characters.",
      });
      return;
    }

    try {
      const result = await pool.query<DatasetRow>(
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

app.get("/api/sparse-cube", async (request: Request, response: Response) => {
  const modelType = getQueryString(request.query.modelType);
  const coverageVersion = getQueryString(request.query.coverageVersion);

  if (!modelType) {
    response.status(400).json({
      ok: false,
      error: "modelType is required.",
    });
    return;
  }

  const queryValues = [modelType, coverageVersion].filter(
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
    const result = await pool.query<SparseCubeVoxelRow>(
      `
        SELECT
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

app.listen(port, () => {
  console.log(`DEM API listening on port ${port}`);
});
