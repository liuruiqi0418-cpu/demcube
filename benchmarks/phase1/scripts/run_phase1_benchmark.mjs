import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Pool } = pg;

const root = path.resolve("benchmarks", "phase1");
const sqlDir = path.join(root, "sql");
const resultsDir = path.join(root, "results");
const explainDir = path.join(resultsDir, "explain");
const modelType = "DTM";
const warmupRuns = Number(process.env.BENCHMARK_WARMUP_RUNS ?? 3);
const measuredRuns = Number(process.env.BENCHMARK_MEASURED_RUNS ?? 30);
const aoiFilter = process.env.BENCHMARK_AOI_FILTER ?? null;
const requirementFilter = process.env.BENCHMARK_REQUIREMENT_FILTER ?? null;
const strategyFilter = process.env.BENCHMARK_STRATEGY_FILTER ?? null;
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
  {
    key: "ALS12",
    epochs: ["ALS1", "ALS2"],
  },
  {
    key: "ALS123",
    epochs: ["ALS1", "ALS2", "ALS3"],
  },
];
const allStrategies = [
  {
    key: "strategy_a_native_odc",
    file: "strategy_a_native_odc.sql",
  },
  {
    key: "strategy_b_tile_level",
    file: "strategy_b_tile_level.sql",
  },
  {
    key: "strategy_c_subregion",
    file: "strategy_c_subregion.sql",
  },
];
const selectedAoiNames = aoiFilter
  ? aoiNames.filter((aoiName) => aoiName === aoiFilter)
  : aoiNames;
const selectedRequirements = requirementFilter
  ? requirements.filter((requirement) => requirement.key === requirementFilter)
  : requirements;
const strategies = strategyFilter
  ? allStrategies.filter((strategy) => strategy.key === strategyFilter)
  : allStrategies;

function requireEnv() {
  const missing = ["PGHOST", "PGPORT", "PGDATABASE", "PGUSER", "PGPASSWORD"]
    .filter((name) => !process.env[name]);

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
  if (!aoiNames.includes(aoiName)) {
    throw new Error(`Unsupported AOI: ${aoiName}`);
  }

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

function collectPlanMetrics(node) {
  const childMetrics = (node.Plans ?? []).map(collectPlanMetrics);

  return childMetrics.reduce(
    (metrics, child) => ({
      actualRows: metrics.actualRows + child.actualRows,
      sharedHitBlocks: metrics.sharedHitBlocks + child.sharedHitBlocks,
      sharedReadBlocks: metrics.sharedReadBlocks + child.sharedReadBlocks,
    }),
    {
      actualRows: Number(node["Actual Rows"] ?? 0),
      sharedHitBlocks: Number(node["Shared Hit Blocks"] ?? 0),
      sharedReadBlocks: Number(node["Shared Read Blocks"] ?? 0),
    }
  );
}

function normalizeArray(value) {
  return [...new Set(value ?? [])].map(String).sort();
}

function difference(left, right) {
  const rightSet = new Set(right);
  return left.filter((value) => !rightSet.has(value));
}

function compareResults(left, right) {
  const leftTiles = normalizeArray(left.tile_ids);
  const rightTiles = normalizeArray(right.tile_ids);
  const leftDatasets = normalizeArray(left.dataset_ids);
  const rightDatasets = normalizeArray(right.dataset_ids);

  return {
    left_strategy: left.strategy,
    right_strategy: right.strategy,
    missing_tile_ids_from_right: difference(leftTiles, rightTiles),
    additional_tile_ids_in_right: difference(rightTiles, leftTiles),
    missing_dataset_ids_from_right: difference(leftDatasets, rightDatasets),
    additional_dataset_ids_in_right: difference(rightDatasets, leftDatasets),
    coverage_area_difference_sqm:
      Number(right.coverage_area_sqm ?? 0) - Number(left.coverage_area_sqm ?? 0),
  };
}

function csvEscape(value) {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

function rotateStrategies(aoiIndex, requirementIndex, runIndex) {
  const offset = (aoiIndex + requirementIndex + runIndex) % strategies.length;
  return [...strategies.slice(offset), ...strategies.slice(0, offset)];
}

function median(values) {
  if (values.length === 0) {
    return 0;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

function mean(values) {
  return values.length === 0
    ? 0
    : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function aggregateRows(measurements) {
  const groups = new Map();

  measurements.forEach((row) => {
    const key = [
      row.aoi_name,
      row.required_epoch_set,
      row.strategy,
    ].join("\u0000");
    const existing = groups.get(key) ?? [];

    existing.push(row);
    groups.set(key, existing);
  });

  return [...groups.values()].map((rows) => {
    const first = rows[0];

    return {
      aoi_name: first.aoi_name,
      aoi_category: first.aoi_category,
      aoi_size_class: first.aoi_size_class,
      is_primary_aoi: first.is_primary_aoi,
      required_epoch_set: first.required_epoch_set,
      strategy: first.strategy,
      measured_runs: rows.length,
      planning_time_ms_median: median(rows.map((row) => row.planning_time_ms)),
      execution_time_ms_median: median(rows.map((row) => row.execution_time_ms)),
      execution_time_ms_mean: mean(rows.map((row) => row.execution_time_ms)),
      rows_processed_median: median(rows.map((row) => row.rows_processed)),
      shared_buffer_hits_median: median(rows.map((row) => row.shared_buffer_hits)),
      shared_buffer_reads_median: median(rows.map((row) => row.shared_buffer_reads)),
      aoi_area_sqm: first.aoi_area_sqm,
      als12_proportion: first.als12_proportion,
      als123_proportion: first.als123_proportion,
      intersected_tile_count: first.intersected_tile_count,
      result_tile_count: first.result_tile_count,
      result_dataset_count: first.result_dataset_count,
      coverage_area_sqm: first.coverage_area_sqm,
      intersected_sub_region_count: first.intersected_sub_region_count,
    };
  });
}

function writeCsv(file, rows) {
  if (rows.length === 0) {
    fs.writeFileSync(file, "\n");
    return;
  }

  const headers = Object.keys(rows[0]);
  const csv = [
    headers.join(","),
    ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(",")),
  ].join("\n");

  fs.writeFileSync(file, `${csv}\n`);
}

function summarizeComparison(aoiName, requiredEpochSet, label, comparison) {
  if (!comparison) {
    return {
      aoi_name: aoiName,
      required_epoch_set: requiredEpochSet,
      comparison: label,
      missing_tile_count: "",
      additional_tile_count: "",
      missing_dataset_count: "",
      additional_dataset_count: "",
      coverage_area_difference_sqm: "",
      tile_ids_match: "",
      dataset_ids_match: "",
    };
  }

  const missingTileCount = comparison.missing_tile_ids_from_right.length;
  const additionalTileCount = comparison.additional_tile_ids_in_right.length;
  const missingDatasetCount = comparison.missing_dataset_ids_from_right.length;
  const additionalDatasetCount = comparison.additional_dataset_ids_in_right.length;

  return {
    aoi_name: aoiName,
    required_epoch_set: requiredEpochSet,
    comparison: label,
    missing_tile_count: missingTileCount,
    additional_tile_count: additionalTileCount,
    missing_dataset_count: missingDatasetCount,
    additional_dataset_count: additionalDatasetCount,
    coverage_area_difference_sqm: comparison.coverage_area_difference_sqm,
    tile_ids_match: missingTileCount === 0 && additionalTileCount === 0,
    dataset_ids_match: missingDatasetCount === 0 && additionalDatasetCount === 0,
  };
}

async function runStrategy(pool, sql) {
  const explainResult = await pool.query(
    `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)\n${sql}`
  );
  const explainJson = explainResult.rows[0]["QUERY PLAN"][0];
  const planMetrics = collectPlanMetrics(explainJson.Plan);

  return {
    explainJson,
    planning_time_ms: explainJson["Planning Time"],
    execution_time_ms: explainJson["Execution Time"],
    rows_processed: planMetrics.actualRows,
    shared_buffer_hits: planMetrics.sharedHitBlocks,
    shared_buffer_reads: planMetrics.sharedReadBlocks,
  };
}

async function run() {
  requireEnv();
  fs.mkdirSync(explainDir, { recursive: true });

  const pool = new Pool();
  const measurements = [];
  const resultsByCombination = new Map();

  try {
    await pool.query("SET statement_timeout = '120s'");

    for (let aoiIndex = 0; aoiIndex < selectedAoiNames.length; aoiIndex += 1) {
      const aoiName = selectedAoiNames[aoiIndex];

      for (
        let requirementIndex = 0;
        requirementIndex < selectedRequirements.length;
        requirementIndex += 1
      ) {
        const requirement = selectedRequirements[requirementIndex];
        const resultRows = [];

        for (const strategy of strategies) {
          const sql = loadSql(strategy.file, aoiName, requirement);

          for (let warmup = 0; warmup < warmupRuns; warmup += 1) {
            console.error(
              `Warm-up ${warmup + 1}/${warmupRuns}: ${aoiName}, ${requirement.key}, ${strategy.key}`
            );
            await pool.query(sql);
          }

          console.error(
            `Result query: ${aoiName}, ${requirement.key}, ${strategy.key}`
          );
          const result = await pool.query(sql);
          resultRows.push(result.rows[0] ?? {});
        }

        resultsByCombination.set(`${aoiName}\u0000${requirement.key}`, resultRows);

        for (let runIndex = 0; runIndex < measuredRuns; runIndex += 1) {
          const orderedStrategies = rotateStrategies(
            aoiIndex,
            requirementIndex,
            runIndex
          );

          for (const strategy of orderedStrategies) {
            const sql = loadSql(strategy.file, aoiName, requirement);

            console.error(
              `Measured ${runIndex + 1}/${measuredRuns}: ${aoiName}, ${requirement.key}, ${strategy.key}`
            );

            const metrics = await runStrategy(pool, sql);
            const resultRow = resultRows.find(
              (row) => row.strategy === strategy.key
            ) ?? {};

            if (runIndex === 0) {
              fs.writeFileSync(
                path.join(
                  explainDir,
                  `${aoiName}_${requirement.key}_${strategy.key}.json`
                ),
                `${JSON.stringify(metrics.explainJson, null, 2)}\n`
              );
            }

            measurements.push({
              aoi_name: resultRow.aoi_name ?? aoiName,
              aoi_category: resultRow.aoi_category ?? "",
              aoi_size_class: resultRow.aoi_size_class ?? "",
              is_primary_aoi: resultRow.is_primary_aoi ?? "",
              required_epoch_set: resultRow.required_epoch_set ?? requirement.key,
              strategy: strategy.key,
              run_index: runIndex + 1,
              planning_time_ms: metrics.planning_time_ms,
              execution_time_ms: metrics.execution_time_ms,
              rows_processed: metrics.rows_processed,
              shared_buffer_hits: metrics.shared_buffer_hits,
              shared_buffer_reads: metrics.shared_buffer_reads,
              aoi_area_sqm: resultRow.aoi_area_sqm ?? 0,
              als12_proportion: resultRow.als12_proportion ?? 0,
              als123_proportion: resultRow.als123_proportion ?? 0,
              intersected_tile_count: resultRow.intersected_tile_count ?? "",
              result_tile_count: resultRow.result_tile_count ?? 0,
              result_dataset_count: resultRow.result_dataset_count ?? 0,
              coverage_area_sqm: resultRow.coverage_area_sqm ?? 0,
              intersected_sub_region_count:
                resultRow.intersected_sub_region_count ?? "",
            });
          }
        }
      }
    }

    writeCsv(path.join(resultsDir, "measurements.csv"), measurements);
    writeCsv(
      path.join(resultsDir, "preliminary_results.csv"),
      aggregateRows(measurements)
    );

    const validation = {};
    const validationSummary = [];

    for (const [combinationKey, strategyResults] of resultsByCombination) {
      const [aoiName, requiredEpochSet] = combinationKey.split("\u0000");
      const byStrategy = Object.fromEntries(
        strategyResults.map((result) => [result.strategy, result])
      );
      const bVsC =
        byStrategy.strategy_b_tile_level && byStrategy.strategy_c_subregion
          ? compareResults(
              byStrategy.strategy_b_tile_level,
              byStrategy.strategy_c_subregion
            )
          : null;
      const aVsC =
        byStrategy.strategy_a_native_odc && byStrategy.strategy_c_subregion
          ? compareResults(
              byStrategy.strategy_a_native_odc,
              byStrategy.strategy_c_subregion
            )
          : null;

      validation[combinationKey] = {
        aoi_name: aoiName,
        required_epoch_set: requiredEpochSet,
        b_vs_c: bVsC,
        a_vs_c: aVsC,
      };

      validationSummary.push(
        summarizeComparison(aoiName, requiredEpochSet, "B tile-level vs C sub-region", bVsC),
        summarizeComparison(aoiName, requiredEpochSet, "A native ODC vs C sub-region", aVsC)
      );
    }

    fs.writeFileSync(
      path.join(resultsDir, "validation_results.json"),
      `${JSON.stringify(validation, null, 2)}\n`
    );
    writeCsv(path.join(resultsDir, "validation_summary.csv"), validationSummary);
    console.log(
      fs.readFileSync(path.join(resultsDir, "preliminary_results.csv"), "utf8")
    );
  } finally {
    await pool.end();
  }
}

run().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
