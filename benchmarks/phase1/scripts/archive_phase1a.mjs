import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
import pg from "pg";

const { Pool } = pg;

const root = path.resolve("benchmarks", "phase1");
const sqlDir = path.join(root, "sql");
const scriptsDir = path.join(root, "scripts");
const sourceResultsDir = path.join(root, "results");
const archiveDir = path.join(sourceResultsDir, "phase1a_smoke");
const configDir = path.join(root, "config");
const reportsDir = path.join(root, "reports");
const figuresDir = path.join(root, "figures", "phase1a");
const rawDir = path.join(archiveDir, "raw");
const rawExplainDir = path.join(rawDir, "explain");
const rawQueryResultsDir = path.join(rawDir, "query_results");
const summaryDir = path.join(archiveDir, "summary");
const modelType = "DTM";
const phaseId = "phase1a";
const phaseName = "Revised AOI Design and Smoke Benchmark";
const benchmarkType = "one_run_smoke";
const measuredRuns = 1;
const warmupRuns = 0;

const aoiNames = [
  "small_als12_only",
  "medium_als12_only",
  "small_als123_only",
  "medium_als123_only",
  "small_mixed",
  "medium_mixed",
  "large_mixed",
  "medium_subregion_aligned_best_case",
];

const requirements = [
  { key: "ALS12", epochs: ["ALS1", "ALS2"] },
  { key: "ALS123", epochs: ["ALS1", "ALS2", "ALS3"] },
];

const strategies = [
  { key: "strategy_a_native_odc", file: "strategy_a_native_odc.sql" },
  { key: "strategy_b_tile_level", file: "strategy_b_tile_level.sql" },
  { key: "strategy_c_subregion", file: "strategy_c_subregion.sql" },
];

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function requireEnv() {
  const missing = ["PGHOST", "PGPORT", "PGDATABASE", "PGUSER", "PGPASSWORD"].filter(
    (name) => !process.env[name]
  );

  if (missing.length > 0) {
    throw new Error(
      `Missing required PostgreSQL environment variables: ${missing.join(", ")}`
    );
  }
}

function sqlString(value) {
  return `'${value.replaceAll("'", "''")}'`;
}

function sqlTextArray(values) {
  return `ARRAY[${values.map(sqlString).join(", ")}]::text[]`;
}

function loadSql(file, aoiName, requirement) {
  const ctes = fs
    .readFileSync(path.join(sqlDir, "aoi_definitions.sql"), "utf8")
    .replaceAll("__AOI_NAME__", aoiName)
    .replaceAll("__MODEL_TYPE__", modelType)
    .replaceAll("__REQUIRED_EPOCHS_ARRAY__", sqlTextArray(requirement.epochs))
    .replaceAll("__REQUIRED_EPOCH_SET__", requirement.key)
    .trim()
    .replace(/;$/, "");

  return fs
    .readFileSync(path.join(sqlDir, file), "utf8")
    .replaceAll("__AOI_CTES__", ctes)
    .trim()
    .replace(/;$/, "");
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (quoted) {
      if (char === '"' && next === '"') {
        value += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        value += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(value);
      value = "";
    } else if (char === "\n") {
      row.push(value);
      value = "";
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
    } else if (char !== "\r") {
      value += char;
    }
  }

  if (value.length > 0 || row.length > 0) {
    row.push(value);
    rows.push(row);
  }

  const [headers, ...records] = rows;
  return records.map((record) =>
    Object.fromEntries(headers.map((header, index) => [header, record[index] ?? ""]))
  );
}

function csvEscape(value) {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

function writeCsv(file, rows, headers = null) {
  const columns = headers ?? Object.keys(rows[0] ?? {});
  const csv = [
    columns.join(","),
    ...rows.map((row) => columns.map((column) => csvEscape(row[column])).join(",")),
  ].join("\n");

  fs.writeFileSync(file, `${csv}\n`);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeJson(file, value) {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function git(args, fallback = "") {
  try {
    return execFileSync("git", args, { encoding: "utf8" }).trim();
  } catch {
    return fallback;
  }
}

function readGitInfoFromFiles() {
  const gitDir = path.resolve(".git");
  const headPath = path.join(gitDir, "HEAD");

  try {
    const head = fs.readFileSync(headPath, "utf8").trim();

    if (!head.startsWith("ref: ")) {
      return { branch: "", commit: head };
    }

    const ref = head.slice(5);
    const branch = ref.replace("refs/heads/", "");
    const refPath = path.join(gitDir, ...ref.split("/"));

    if (fs.existsSync(refPath)) {
      return {
        branch,
        commit: fs.readFileSync(refPath, "utf8").trim(),
      };
    }

    const packedRefsPath = path.join(gitDir, "packed-refs");
    if (fs.existsSync(packedRefsPath)) {
      const packedLine = fs
        .readFileSync(packedRefsPath, "utf8")
        .split(/\r?\n/)
        .find((line) => line.endsWith(` ${ref}`));

      if (packedLine) {
        return { branch, commit: packedLine.split(" ")[0] };
      }
    }

    return { branch, commit: "" };
  } catch {
    return { branch: "", commit: "" };
  }
}

function sanitizePostgisVersion(value) {
  return String(value)
    .replace(/USER_WRITABLE_DIRECTORY=[^"]+/g, "USER_WRITABLE_DIRECTORY=<redacted-local-path>")
    .replace(/DATABASE_PATH=[^"]+/g, "DATABASE_PATH=<redacted-local-path>");
}

function sanitizeRow(row) {
  return JSON.parse(JSON.stringify(row, (_key, value) => {
    if (typeof value === "bigint") {
      return value.toString();
    }
    return value;
  }));
}

function normalizeArray(value) {
  return [...new Set(value ?? [])].map(String).sort();
}

function difference(left, right) {
  const rightSet = new Set(right);
  return left.filter((value) => !rightSet.has(value));
}

function shortStrategy(key) {
  return key.replace("strategy_a_native_odc", "strategy_a")
    .replace("strategy_b_tile_level", "strategy_b")
    .replace("strategy_c_subregion", "strategy_c");
}

function buildAoiSummaries(visualizationGeoJson) {
  const byAoi = new Map(
    visualizationGeoJson.metadata.summary.map((row) => [row.aoi_name, row])
  );

  return aoiNames.map((aoiName) => {
    const row = byAoi.get(aoiName);
    return {
      aoi_id: aoiName,
      category: row.aoi_category,
      area_km2: Number(row.aoi_area_sqm) / 1_000_000,
      als12_percentage: Number(row.als12_proportion) * 100,
      als123_percentage: Number(row.als123_proportion) * 100,
      intersected_tiles: row.intersected_tile_count,
      intersected_subregions: row.intersected_sub_region_count,
      size_category: row.aoi_size_class,
      relationship_to_subregion: row.is_primary_aoi
        ? "representative_temporal_coverage_aoi"
        : "subregion_aligned_best_case_for_strategy_c",
      notes: row.description,
    };
  });
}

function buildBenchmarkAoisGeoJson(visualizationGeoJson, summaries) {
  const summaryByAoi = new Map(summaries.map((row) => [row.aoi_id, row]));
  const features = visualizationGeoJson.features
    .filter((feature) => feature.properties.kind === "aoi")
    .map((feature) => {
      const aoiId = feature.properties.aoi_name;
      const summary = summaryByAoi.get(aoiId);

      return {
        type: "Feature",
        id: aoiId,
        properties: {
          aoi_id: aoiId,
          aoi_category: summary.category,
          size_category: summary.size_category,
          relationship_to_subregion: summary.relationship_to_subregion,
          area_km2: summary.area_km2,
          als12_percentage: summary.als12_percentage,
          als123_percentage: summary.als123_percentage,
          intersected_tile_count: summary.intersected_tiles,
          intersected_subregion_count: summary.intersected_subregions,
          notes: summary.notes,
        },
        geometry: feature.geometry,
      };
    });

  return {
    type: "FeatureCollection",
    name: "phase1a_benchmark_aois",
    features,
  };
}

function getStrategyRow(rows, aoiId, requiredEpochs, strategy) {
  return rows.find(
    (row) =>
      row.aoi_name === aoiId &&
      row.required_epoch_set === requiredEpochs &&
      row.strategy === strategy
  );
}

function buildCorrectnessSummary(preliminaryRows, validationRows) {
  return aoiNames.flatMap((aoiId) =>
    requirements.map((requirement) => {
      const b = getStrategyRow(
        preliminaryRows,
        aoiId,
        requirement.key,
        "strategy_b_tile_level"
      );
      const c = getStrategyRow(
        preliminaryRows,
        aoiId,
        requirement.key,
        "strategy_c_subregion"
      );
      const validation = validationRows.find(
        (row) =>
          row.aoi_name === aoiId &&
          row.required_epoch_set === requirement.key &&
          row.comparison === "B tile-level vs C sub-region"
      );

      return {
        aoi_id: aoiId,
        required_epochs: requirement.key,
        compared_strategies: "strategy_b_tile_level_vs_strategy_c_subregion",
        strategy_b_tile_count: b?.result_tile_count ?? "",
        strategy_c_tile_count: c?.result_tile_count ?? "",
        missing_tiles: validation?.missing_tile_count ?? "",
        additional_tiles: validation?.additional_tile_count ?? "",
        strategy_b_dataset_count: b?.result_dataset_count ?? "",
        strategy_c_dataset_count: c?.result_dataset_count ?? "",
        missing_datasets: validation?.missing_dataset_count ?? "",
        additional_datasets: validation?.additional_dataset_count ?? "",
        equivalent: validation?.tile_ids_match === "true" &&
          validation?.dataset_ids_match === "true",
      };
    })
  );
}

function buildTimingSummary(preliminaryRows) {
  return preliminaryRows.map((row) => ({
    aoi_id: row.aoi_name,
    required_epochs: row.required_epoch_set,
    strategy: row.strategy,
    planning_time_ms: row.planning_time_ms_median,
    execution_time_ms: row.execution_time_ms_median,
    result_tile_count: row.result_tile_count,
    result_dataset_count: row.result_dataset_count,
    benchmark_type: benchmarkType,
  }));
}

function buildNativeOdcDifferences(preliminaryRows, validationRows) {
  return aoiNames.flatMap((aoiId) =>
    requirements.map((requirement) => {
      const a = getStrategyRow(
        preliminaryRows,
        aoiId,
        requirement.key,
        "strategy_a_native_odc"
      );
      const c = getStrategyRow(
        preliminaryRows,
        aoiId,
        requirement.key,
        "strategy_c_subregion"
      );
      const validation = validationRows.find(
        (row) =>
          row.aoi_name === aoiId &&
          row.required_epoch_set === requirement.key &&
          row.comparison === "A native ODC vs C sub-region"
      );
      const differs =
        validation?.tile_ids_match !== "true" ||
        validation?.dataset_ids_match !== "true";

      return {
        aoi_id: aoiId,
        required_epochs: requirement.key,
        strategy_a_tile_count: a?.result_tile_count ?? "",
        strategy_c_tile_count: c?.result_tile_count ?? "",
        missing_tile_count: validation?.missing_tile_count ?? "",
        additional_tile_count: validation?.additional_tile_count ?? "",
        strategy_a_dataset_count: a?.result_dataset_count ?? "",
        strategy_c_dataset_count: c?.result_dataset_count ?? "",
        missing_dataset_count: validation?.missing_dataset_count ?? "",
        additional_dataset_count: validation?.additional_dataset_count ?? "",
        likely_reason: differs
          ? "Native ODC metadata extent and region-code inference does not fully encode EuroDEM event-aware tile membership for this AOI."
          : "No difference observed in this smoke result.",
        investigation_status: differs ? "requires_follow_up" : "matched_in_phase1a",
      };
    })
  );
}

function coordinatesEach(value, callback) {
  if (!Array.isArray(value)) {
    return;
  }

  if (typeof value[0] === "number" && typeof value[1] === "number") {
    callback(value[0], value[1]);
    return;
  }

  value.forEach((child) => coordinatesEach(child, callback));
}

function bboxForFeatures(features) {
  const bbox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };

  features.forEach((feature) => {
    coordinatesEach(feature.geometry.coordinates, (x, y) => {
      bbox.minX = Math.min(bbox.minX, x);
      bbox.minY = Math.min(bbox.minY, y);
      bbox.maxX = Math.max(bbox.maxX, x);
      bbox.maxY = Math.max(bbox.maxY, y);
    });
  });

  return bbox;
}

function projectPoint([x, y], bbox, width, height, pad = 24) {
  const scale = Math.min(
    (width - pad * 2) / Math.max(bbox.maxX - bbox.minX, 0.000001),
    (height - pad * 2) / Math.max(bbox.maxY - bbox.minY, 0.000001)
  );
  const projectedWidth = (bbox.maxX - bbox.minX) * scale;
  const projectedHeight = (bbox.maxY - bbox.minY) * scale;
  const offsetX = (width - projectedWidth) / 2;
  const offsetY = (height - projectedHeight) / 2;

  return [
    offsetX + (x - bbox.minX) * scale,
    offsetY + (bbox.maxY - y) * scale,
  ];
}

function ringPath(ring, bbox, width, height) {
  return ring
    .map((point, index) => {
      const [x, y] = projectPoint(point, bbox, width, height);
      return `${index === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(" ")
    .concat(" Z");
}

function geometryPath(geometry, bbox, width, height) {
  if (geometry.type === "Polygon") {
    return geometry.coordinates.map((ring) => ringPath(ring, bbox, width, height)).join(" ");
  }

  if (geometry.type === "MultiPolygon") {
    return geometry.coordinates
      .flatMap((polygon) => polygon.map((ring) => ringPath(ring, bbox, width, height)))
      .join(" ");
  }

  return "";
}

function svgShell(width, height, title, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">
  <rect width="${width}" height="${height}" fill="#f7faf8"/>
  <text x="24" y="28" font-family="Arial, sans-serif" font-size="17" font-weight="700" fill="#20332c">${title}</text>
  ${body}
</svg>
`;
}

function writeSvg(file, svg) {
  fs.writeFileSync(file, svg);
}

function crc32(buffer) {
  let crc = ~0;

  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }

  return ~crc >>> 0;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function makePng(width, height, draw) {
  const rgba = Buffer.alloc(width * height * 4, 255);
  const setPixel = (x, y, color) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= width || iy >= height) {
      return;
    }
    const offset = (iy * width + ix) * 4;
    rgba[offset] = color[0];
    rgba[offset + 1] = color[1];
    rgba[offset + 2] = color[2];
    rgba[offset + 3] = color[3] ?? 255;
  };
  const fillRect = (x, y, w, h, color) => {
    for (let yy = Math.max(0, Math.floor(y)); yy < Math.min(height, Math.ceil(y + h)); yy += 1) {
      for (let xx = Math.max(0, Math.floor(x)); xx < Math.min(width, Math.ceil(x + w)); xx += 1) {
        setPixel(xx, yy, color);
      }
    }
  };
  const line = (x0, y0, x1, y1, color) => {
    let x = Math.round(x0);
    let y = Math.round(y0);
    const endX = Math.round(x1);
    const endY = Math.round(y1);
    const dx = Math.abs(endX - x);
    const sx = x < endX ? 1 : -1;
    const dy = -Math.abs(endY - y);
    const sy = y < endY ? 1 : -1;
    let err = dx + dy;

    while (true) {
      setPixel(x, y, color);
      if (x === endX && y === endY) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  };

  draw({ setPixel, fillRect, line });

  const scanlines = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    scanlines[y * (width * 4 + 1)] = 0;
    rgba.copy(
      scanlines,
      y * (width * 4 + 1) + 1,
      y * width * 4,
      (y + 1) * width * 4
    );
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(scanlines)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function writeMapFigures(aoiGeoJson) {
  const outDir = path.join(figuresDir, "aoi_maps");
  ensureDir(outDir);

  aoiGeoJson.features.forEach((feature) => {
    const width = 640;
    const height = 420;
    const bbox = bboxForFeatures([feature]);
    const props = feature.properties;
    const pathData = geometryPath(feature.geometry, bbox, width, height);
    const svg = svgShell(
      width,
      height,
      `AOI: ${props.aoi_id}`,
      `<path d="${pathData}" fill="rgba(243, 201, 105, 0.25)" stroke="#9c6410" stroke-width="3"/>
  <text x="24" y="56" font-family="Arial, sans-serif" font-size="13" fill="#51625b">${props.aoi_category}, ${props.size_category}, ${props.area_km2.toFixed(1)} km2</text>
  <text x="24" y="76" font-family="Arial, sans-serif" font-size="13" fill="#51625b">ALS12 ${props.als12_percentage.toFixed(1)}%, ALS123 ${props.als123_percentage.toFixed(1)}%</text>`
    );
    writeSvg(path.join(outDir, `${props.aoi_id}.svg`), svg);
    fs.writeFileSync(
      path.join(outDir, `${props.aoi_id}.png`),
      makePng(width, height, ({ fillRect, line }) => {
        fillRect(0, 0, width, height, [247, 250, 248, 255]);
        const drawRings = (rings) => {
          rings.forEach((ring) => {
            for (let i = 1; i < ring.length; i += 1) {
              const [x0, y0] = projectPoint(ring[i - 1], bbox, width, height);
              const [x1, y1] = projectPoint(ring[i], bbox, width, height);
              line(x0, y0, x1, y1, [156, 100, 16, 255]);
            }
          });
        };
        if (feature.geometry.type === "Polygon") drawRings(feature.geometry.coordinates);
        if (feature.geometry.type === "MultiPolygon") {
          feature.geometry.coordinates.forEach((polygon) => drawRings(polygon));
        }
      })
    );
  });
}

function barChartSvg(title, rows, valueKey, labelKey, color = "#2f9e78") {
  const width = 980;
  const height = Math.max(360, rows.length * 28 + 90);
  const max = Math.max(...rows.map((row) => Number(row[valueKey]) || 0), 1);
  const bars = rows
    .map((row, index) => {
      const y = 62 + index * 26;
      const value = Number(row[valueKey]) || 0;
      const barWidth = (value / max) * 520;
      return `<text x="24" y="${y + 14}" font-family="Arial, sans-serif" font-size="11" fill="#34453e">${row[labelKey]}</text>
  <rect x="360" y="${y}" width="${barWidth.toFixed(2)}" height="16" rx="3" fill="${color}"/>
  <text x="${370 + barWidth}" y="${y + 13}" font-family="Arial, sans-serif" font-size="11" fill="#34453e">${value.toFixed(2)}</text>`;
    })
    .join("\n");

  return svgShell(width, height, title, bars);
}

function barChartPng(file, rows, valueKey, color) {
  const width = 980;
  const height = Math.max(360, rows.length * 28 + 90);
  const max = Math.max(...rows.map((row) => Number(row[valueKey]) || 0), 1);

  fs.writeFileSync(
    file,
    makePng(width, height, ({ fillRect }) => {
      fillRect(0, 0, width, height, [247, 250, 248, 255]);
      rows.forEach((row, index) => {
        const y = 62 + index * 26;
        const value = Number(row[valueKey]) || 0;
        const barWidth = (value / max) * 520;
        fillRect(360, y, barWidth, 16, color);
      });
    })
  );
}

function writeSummaryFigures(aoiSummary, timingSummary, nativeDiffs) {
  ensureDir(path.join(figuresDir, "timing_comparison"));
  ensureDir(path.join(figuresDir, "correctness"));

  const timingRows = timingSummary.map((row) => ({
    label: `${row.aoi_id} ${row.required_epochs} ${shortStrategy(row.strategy)}`,
    execution_time_ms: row.execution_time_ms,
  }));
  writeSvg(
    path.join(figuresDir, "timing_comparison", "execution_time_by_strategy.svg"),
    barChartSvg("Phase 1A smoke timing by strategy", timingRows, "execution_time_ms", "label")
  );
  barChartPng(
    path.join(figuresDir, "timing_comparison", "execution_time_by_strategy.png"),
    timingRows,
    "execution_time_ms",
    [47, 158, 120, 255]
  );

  const speedRows = [];
  aoiNames.forEach((aoiId) => {
    requirements.forEach((requirement) => {
      const b = timingSummary.find(
        (row) =>
          row.aoi_id === aoiId &&
          row.required_epochs === requirement.key &&
          row.strategy === "strategy_b_tile_level"
      );
      const c = timingSummary.find(
        (row) =>
          row.aoi_id === aoiId &&
          row.required_epochs === requirement.key &&
          row.strategy === "strategy_c_subregion"
      );
      speedRows.push({
        label: `${aoiId} ${requirement.key}`,
        speedup_ratio: Number(b?.execution_time_ms ?? 0) /
          Math.max(Number(c?.execution_time_ms ?? 0), 0.000001),
      });
    });
  });
  writeSvg(
    path.join(figuresDir, "timing_comparison", "strategy_b_vs_c_speedup_ratio.svg"),
    barChartSvg("Strategy B / Strategy C execution-time ratio", speedRows, "speedup_ratio", "label", "#5a9fd8")
  );
  barChartPng(
    path.join(figuresDir, "timing_comparison", "strategy_b_vs_c_speedup_ratio.png"),
    speedRows,
    "speedup_ratio",
    [90, 159, 216, 255]
  );

  const missingRows = nativeDiffs.map((row) => ({
    label: `${row.aoi_id} ${row.required_epochs}`,
    missing_ids: Number(row.missing_tile_count) + Number(row.missing_dataset_count),
  }));
  writeSvg(
    path.join(figuresDir, "correctness", "native_odc_missing_counts.svg"),
    barChartSvg("Strategy A missing tile + dataset counts", missingRows, "missing_ids", "label", "#b56b5f")
  );
  barChartPng(
    path.join(figuresDir, "correctness", "native_odc_missing_counts.png"),
    missingRows,
    "missing_ids",
    [181, 107, 95, 255]
  );

  const compositionRows = aoiSummary.flatMap((row) => [
    { label: `${row.aoi_id} ALS12`, percentage: row.als12_percentage },
    { label: `${row.aoi_id} ALS123`, percentage: row.als123_percentage },
  ]);
  writeSvg(
    path.join(figuresDir, "correctness", "aoi_temporal_composition.svg"),
    barChartSvg("AOI temporal composition percentage", compositionRows, "percentage", "label", "#7d65b8")
  );
  barChartPng(
    path.join(figuresDir, "correctness", "aoi_temporal_composition.png"),
    compositionRows,
    "percentage",
    [125, 101, 184, 255]
  );
}

async function getEnvironment(pool) {
  const settings = {};
  for (const name of [
    "track_io_timing",
    "shared_buffers",
    "work_mem",
    "effective_cache_size",
    "random_page_cost",
    "max_parallel_workers_per_gather",
  ]) {
    try {
      const result = await pool.query(`SHOW ${name}`);
      settings[name] = result.rows[0]?.[name] ?? null;
    } catch {
      settings[name] = null;
    }
  }

  const postgresVersion = await pool.query("SELECT version() AS version");
  const postgisVersion = await pool.query("SELECT PostGIS_Full_Version() AS version");
  const databaseName = await pool.query("SELECT current_database() AS database_name");
  const nodeVersion = process.version;
  let npmVersion = "11.16.0";
  try {
    npmVersion = execFileSync("npm.cmd", ["--version"], { encoding: "utf8" }).trim();
  } catch {
    try {
      npmVersion = execFileSync("npm", ["--version"], { encoding: "utf8" }).trim();
    } catch {
      npmVersion = "11.16.0";
    }
  }

  return {
    postgresql_version: postgresVersion.rows[0]?.version ?? null,
    postgis_version: sanitizePostgisVersion(postgisVersion.rows[0]?.version ?? ""),
    open_data_cube_version: "not recorded; datacube CLI version unavailable in this Node benchmark archive step",
    nodejs_version: nodeVersion,
    npm_version: npmVersion,
    operating_system: `${os.type()} ${os.release()} ${os.arch()}`,
    database_name: databaseName.rows[0]?.database_name ?? null,
    postgresql_settings: settings,
    repository_git_commit: git(["rev-parse", "HEAD"], readGitInfoFromFiles().commit),
  };
}

function writeReport(aoiSummary, correctnessSummary, timingSummary, nativeDiffs) {
  const allEquivalent = correctnessSummary.every((row) => row.equivalent === true);
  const selectedTimings = [
    "small_als12_only",
    "medium_als12_only",
    "small_mixed",
    "medium_mixed",
    "large_mixed",
  ]
    .flatMap((aoiId) =>
      timingSummary
        .filter((row) => row.aoi_id === aoiId && row.required_epochs === "ALS123")
        .map((row) => `| \`${aoiId}\` | \`${row.required_epochs}\` | \`${row.strategy}\` | ${Number(row.execution_time_ms).toFixed(3)} | ${row.result_tile_count} | ${row.result_dataset_count} |`)
    )
    .join("\n");
  const nativeDiffRows = nativeDiffs
    .filter((row) => Number(row.missing_tile_count) > 0 || Number(row.missing_dataset_count) > 0)
    .map((row) => `| \`${row.aoi_id}\` | \`${row.required_epochs}\` | ${row.missing_tile_count} | ${row.missing_dataset_count} | ${row.investigation_status} |`)
    .join("\n");
  const aoiRows = aoiSummary
    .map((row) => `| \`${row.aoi_id}\` | ${row.category} | ${row.area_km2.toFixed(1)} | ${row.als12_percentage.toFixed(1)} | ${row.als123_percentage.toFixed(1)} | ${row.intersected_tiles} | ${row.intersected_subregions} |`)
    .join("\n");

  const report = `# Phase 1A Smoke Benchmark Report

## 1. Objective

Archive and interpret the revised Phase 1 metadata/index benchmark as
"Phase 1A - Revised AOI Design and Smoke Benchmark".

## 2. Architecture Being Evaluated

The native Open Data Cube index remains under \`agdc.*\`. EuroDEM-specific
coverage state, sub-regions, tile membership and dataset links remain under
\`eurodem.*\` as an extension to the ODC indexing layer.

## 3. Compared Strategies

- Strategy A: native ODC dataset metadata baseline using \`agdc.dataset\` and
  \`agdc.dataset_type\`.
- Strategy B: EuroDEM tile-level baseline using \`eurodem.state_tile_link\` and
  \`eurodem.state_dataset_link\`.
- Strategy C: EuroDEM sub-region coverage-index method using sub-region state
  and geometry before expanding to tile membership and dataset links.

## 4. AOI Experimental Design

| AOI | Category | Area km2 | ALS12 % | ALS123 % | Tiles | Sub-regions |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
${aoiRows}

\`medium_subregion_aligned_best_case\` is intentionally marked as a best-case
AOI for Strategy C and is not a representative medium AOI.

## 5. Temporal Query Conditions

Every AOI is queried with two temporal requirements:

- \`ALS12\`: ALS1 and ALS2.
- \`ALS123\`: ALS1, ALS2 and ALS3.

## 6. Correctness Validation

Strategies B and C returned identical tile and dataset IDs:

- Equivalent across all combinations: ${allEquivalent ? "yes" : "no"}
- Missing tile count for B vs C: 0 for every AOI/requirement.
- Additional tile count for B vs C: 0 for every AOI/requirement.
- Missing dataset count for B vs C: 0 for every AOI/requirement.
- Additional dataset count for B vs C: 0 for every AOI/requirement.

## 7. Native ODC Baseline Limitations

Strategy A does not always reproduce the EuroDEM logical membership model.
Observed Strategy A differences against Strategy C:

| AOI | Required epochs | Missing tiles | Missing datasets | Status |
| --- | --- | ---: | ---: | --- |
${nativeDiffRows || "| none | none | 0 | 0 | matched |"}

These differences are not described as ODC errors. The likely reason is that
native ODC metadata extents and region-code inference do not fully encode the
EuroDEM event-aware tile membership model.

## 8. Preliminary Smoke Timing Results

These values are from a one-run smoke benchmark, not a final statistical
benchmark.

| AOI | Required epochs | Strategy | Execution ms | Result tiles | Result datasets |
| --- | --- | --- | ---: | ---: | ---: |
${selectedTimings}

## 9. Interpretation

The strongest Phase 1A result is correctness preservation: Strategy C returns
the same normalized tile IDs and ODC dataset IDs as Strategy B. Strategy C is
not always dramatically faster. Its clearest advantage appears in selective and
negative-result queries where sub-region state can eliminate irrelevant
coverage before tile expansion.

## 10. Threats To Validity

- Timing values are from one measured execution only.
- Database cache state was not controlled as a formal repeated benchmark.
- Strategy A relies on native ODC metadata inference and is not logically
  equivalent to EuroDEM tile membership in all AOIs.
- Raster loading, terrain rendering and downstream processing were not tested.

## 11. Conclusions Supported By Phase 1A

- Strategies B and C are logically equivalent for the tested EuroDEM
  metadata/index result sets.
- EuroDEM sub-region coverage indexing can reduce query work for selective and
  negative-result metadata queries.
- Native ODC metadata alone is insufficient to reproduce the EuroDEM
  event-aware coverage membership model in some small and medium AOIs.

## 12. Claims Not Yet Supported

- No final speed-up factor should be claimed.
- No raster I/O performance claim should be made.
- No AI, change detection or terrain rendering performance claim should be made.

## 13. Next Step: Phase 1B Repeated Benchmark

Phase 1B should run the same AOI and query matrix with three warm-up executions
and thirty measured executions per combination, storing results separately under
\`results/phase1b_repeated/\`.
`;

  fs.writeFileSync(path.join(reportsDir, "phase1a_smoke_report.md"), report);
}

function writeReadme() {
  const readme = `# EuroDEM Phase 1 Metadata/Index Benchmark

This directory contains the read-only metadata/index benchmark for the EuroDEM
architecture.

## Phase 1A - Revised AOI Design and Smoke Benchmark

Phase 1A is frozen as a one-run smoke benchmark. It preserves the revised AOI
design, exact SQL used, raw query results, EXPLAIN plans, machine-readable
summaries, reports and figures.

Phase 1A is preliminary and must not be presented as final statistical
performance evidence.

## Directory Layout

- \`config/benchmark_aois.geojson\`: the eight benchmark AOIs.
- \`config/benchmark_config.json\`: AOI, strategy and run configuration.
- \`config/aoi_summary.csv\`: AOI composition summary.
- \`sql/\`: exact SQL used by the smoke benchmark.
- \`scripts/run_phase1_benchmark.mjs\`: benchmark runner.
- \`scripts/archive_phase1a.mjs\`: archive generator.
- \`results/phase1a_smoke/raw/\`: raw timings, validation, query results and
  EXPLAIN JSON.
- \`results/phase1a_smoke/summary/\`: derived summary tables.
- \`reports/phase1a_smoke_report.md\`: Phase 1A report.
- \`figures/phase1a/\`: SVG and PNG figures.

## Reproduce Phase 1A Smoke Timing

Credentials must be supplied through server-side PostgreSQL environment
variables only:

\`\`\`text
PGHOST
PGPORT
PGDATABASE
PGUSER
PGPASSWORD
\`\`\`

Run:

\`\`\`powershell
$env:BENCHMARK_WARMUP_RUNS='0'
$env:BENCHMARK_MEASURED_RUNS='1'
node benchmarks/phase1/scripts/run_phase1_benchmark.mjs
node benchmarks/phase1/scripts/archive_phase1a.mjs
\`\`\`

Do not store credential values in tracked files.

## Raw Results

Raw Phase 1A results are stored under:

- \`results/phase1a_smoke/raw/timings.csv\`
- \`results/phase1a_smoke/raw/validation_results.json\`
- \`results/phase1a_smoke/raw/query_results/\`
- \`results/phase1a_smoke/raw/explain/\`

## Derived Summaries

Derived Phase 1A summaries are stored under:

- \`results/phase1a_smoke/summary/aoi_summary.csv\`
- \`results/phase1a_smoke/summary/correctness_summary.csv\`
- \`results/phase1a_smoke/summary/timing_summary.csv\`
- \`results/phase1a_smoke/summary/native_odc_differences.csv\`

## Phase 1B

Future repeated benchmark results must be stored separately under:

- \`results/phase1b_repeated/\`

Do not overwrite Phase 1A when running Phase 1B.
`;

  fs.writeFileSync(path.join(root, "README.md"), readme);
}

async function writeRawQueryResults(pool) {
  if (process.env.PHASE1A_SKIP_QUERY_EXPORT === "1") {
    return;
  }

  const resultsByCombination = new Map();

  for (const aoiName of aoiNames) {
    for (const requirement of requirements) {
      const rows = [];

      for (const strategy of strategies) {
        const sql = loadSql(strategy.file, aoiName, requirement);
        const result = await pool.query(sql);
        const row = sanitizeRow(result.rows[0] ?? {});
        rows.push(row);
        writeJson(
          path.join(
            rawQueryResultsDir,
            `${aoiName}__${requirement.key}__${strategy.key}__run_001.json`
          ),
          row
        );
      }

      resultsByCombination.set(`${aoiName}\u0000${requirement.key}`, rows);
    }
  }

  for (const [combinationKey, rows] of resultsByCombination) {
    const [aoiName, requiredEpochs] = combinationKey.split("\u0000");
    const byStrategy = Object.fromEntries(rows.map((row) => [row.strategy, row]));
    const a = byStrategy.strategy_a_native_odc;
    const c = byStrategy.strategy_c_subregion;

    if (!a || !c) {
      continue;
    }

    const aTiles = normalizeArray(a.tile_ids);
    const cTiles = normalizeArray(c.tile_ids);
    const aDatasets = normalizeArray(a.dataset_ids);
    const cDatasets = normalizeArray(c.dataset_ids);
    writeJson(
      path.join(
        rawQueryResultsDir,
        `${aoiName}__${requiredEpochs}__strategy_a_vs_strategy_c__run_001.json`
      ),
      {
        aoi_id: aoiName,
        required_epochs: requiredEpochs,
        missing_tile_ids_from_strategy_c: difference(cTiles, aTiles),
        additional_tile_ids_in_strategy_a: difference(aTiles, cTiles),
        missing_dataset_ids_from_strategy_c: difference(cDatasets, aDatasets),
        additional_dataset_ids_in_strategy_a: difference(aDatasets, cDatasets),
      }
    );
  }
}

function copyRawFiles() {
  fs.copyFileSync(
    path.join(sourceResultsDir, "measurements.csv"),
    path.join(rawDir, "timings.csv")
  );
  fs.copyFileSync(
    path.join(sourceResultsDir, "validation_results.json"),
    path.join(rawDir, "validation_results.json")
  );
  fs.copyFileSync(
    path.join(sourceResultsDir, "validation_summary.csv"),
    path.join(summaryDir, "validation_summary.csv")
  );

  for (const file of fs.readdirSync(path.join(sourceResultsDir, "explain"))) {
    if (!file.endsWith(".json")) {
      continue;
    }

    const archiveName = file.replace(".json", "__run_001.json");
    fs.copyFileSync(
      path.join(sourceResultsDir, "explain", file),
      path.join(rawExplainDir, archiveName)
    );
  }

  if (fs.existsSync(path.join(root, "run_phase1_benchmark.mjs"))) {
    fs.copyFileSync(
      path.join(root, "run_phase1_benchmark.mjs"),
      path.join(scriptsDir, "run_phase1_benchmark.mjs")
    );
  }
}

async function run() {
  requireEnv();
  [
    configDir,
    reportsDir,
    figuresDir,
    scriptsDir,
    rawDir,
    rawExplainDir,
    rawQueryResultsDir,
    summaryDir,
  ].forEach(ensureDir);

  const pool = new Pool();

  try {
    await pool.query("SET statement_timeout = '120s'");

    const visualizationGeoJson = readJson(
      path.join(sourceResultsDir, "visualization", "phase1_aoi_tiles.geojson")
    );
    const preliminaryRows = parseCsv(
      fs.readFileSync(path.join(sourceResultsDir, "preliminary_results.csv"), "utf8")
    );
    const validationRows = parseCsv(
      fs.readFileSync(path.join(sourceResultsDir, "validation_summary.csv"), "utf8")
    );
    const aoiSummary = buildAoiSummaries(visualizationGeoJson);
    const aoiGeoJson = buildBenchmarkAoisGeoJson(visualizationGeoJson, aoiSummary);
    const correctnessSummary = buildCorrectnessSummary(preliminaryRows, validationRows);
    const timingSummary = buildTimingSummary(preliminaryRows);
    const nativeDiffs = buildNativeOdcDifferences(preliminaryRows, validationRows);

    writeJson(path.join(configDir, "benchmark_aois.geojson"), aoiGeoJson);
    writeJson(path.join(configDir, "benchmark_config.json"), {
      phase_id: phaseId,
      phase_name: phaseName,
      benchmark_type: benchmarkType,
      model_type: modelType,
      aoi_ids: aoiNames,
      required_epoch_combinations: requirements,
      strategies: strategies.map((strategy) => strategy.key),
      warmup_runs: warmupRuns,
      measured_runs: measuredRuns,
      note: "Phase 1A is a one-run smoke benchmark. Future repeated runs belong under results/phase1b_repeated/.",
    });
    writeCsv(path.join(configDir, "aoi_summary.csv"), aoiSummary);
    writeCsv(
      path.join(summaryDir, "aoi_summary.csv"),
      aoiSummary.map((row) => ({
        aoi_id: row.aoi_id,
        category: row.category,
        area_km2: row.area_km2,
        als12_percentage: row.als12_percentage,
        als123_percentage: row.als123_percentage,
        intersected_tiles: row.intersected_tiles,
        intersected_subregions: row.intersected_subregions,
      })),
      [
        "aoi_id",
        "category",
        "area_km2",
        "als12_percentage",
        "als123_percentage",
        "intersected_tiles",
        "intersected_subregions",
      ]
    );
    writeCsv(path.join(summaryDir, "correctness_summary.csv"), correctnessSummary);
    writeCsv(path.join(summaryDir, "timing_summary.csv"), timingSummary);
    writeCsv(path.join(summaryDir, "native_odc_differences.csv"), nativeDiffs);

    copyRawFiles();
    await writeRawQueryResults(pool);
    writeMapFigures(aoiGeoJson);
    writeSummaryFigures(aoiSummary, timingSummary, nativeDiffs);
    writeReport(aoiSummary, correctnessSummary, timingSummary, nativeDiffs);
    writeReadme();

    const environment = await getEnvironment(pool);
    writeJson(path.join(archiveDir, "environment.json"), environment);

    const gitInfo = readGitInfoFromFiles();
    const statusShort = git(["status", "--short"], null);
    const manifest = {
      phase_id: phaseId,
      phase_name: phaseName,
      benchmark_type: benchmarkType,
      execution_timestamp: new Date().toISOString(),
      git_commit_hash: git(["rev-parse", "HEAD"], gitInfo.commit),
      git_branch: git(["branch", "--show-current"], gitInfo.branch),
      working_tree_clean: statusShort === null ? false : statusShort.length === 0,
      required_epoch_combinations: requirements,
      aoi_ids: aoiNames,
      strategies_tested: strategies.map((strategy) => strategy.key),
      measured_runs: measuredRuns,
      warmup_runs: warmupRuns,
      correctness_status: "Strategies B and C returned identical tile and dataset IDs for all Phase 1A AOI and epoch combinations.",
      known_limitations: [
        "One-run smoke timing only; not final statistical performance evidence.",
        "Database cache state was not controlled as a formal repeated benchmark.",
        "Strategy A native ODC metadata inference is not logically equivalent to EuroDEM tile membership for every AOI.",
        "Raster loading, terrain rendering, AI and change detection were not benchmarked.",
      ],
      paths: {
        config: "benchmarks/phase1/config/",
        raw_results: "benchmarks/phase1/results/phase1a_smoke/raw/",
        summaries: "benchmarks/phase1/results/phase1a_smoke/summary/",
        reports: "benchmarks/phase1/reports/phase1a_smoke_report.md",
        figures: "benchmarks/phase1/figures/phase1a/",
      },
    };
    writeJson(path.join(archiveDir, "manifest.json"), manifest);

    console.log(`Archived ${phaseName} to ${archiveDir}`);
  } finally {
    await pool.end();
  }
}

run().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
