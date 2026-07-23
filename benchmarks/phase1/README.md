# EuroDEM Phase 1 Metadata/Index Benchmark

This directory contains the read-only metadata/index benchmark for the EuroDEM
architecture.

## Phase 1A - Revised AOI Design and Smoke Benchmark

Phase 1A is frozen as a one-run smoke benchmark. It preserves the revised AOI
design, exact SQL used, raw query results, EXPLAIN plans, machine-readable
summaries, reports and figures.

Phase 1A is preliminary and must not be presented as final statistical
performance evidence.

## Directory Layout

- `config/benchmark_aois.geojson`: the eight benchmark AOIs.
- `config/benchmark_config.json`: AOI, strategy and run configuration.
- `config/aoi_summary.csv`: AOI composition summary.
- `sql/`: exact SQL used by the smoke benchmark.
- `scripts/run_phase1_benchmark.mjs`: benchmark runner.
- `scripts/archive_phase1a.mjs`: archive generator.
- `results/phase1a_smoke/raw/`: raw timings, validation, query results and
  EXPLAIN JSON.
- `results/phase1a_smoke/summary/`: derived summary tables.
- `reports/phase1a_smoke_report.md`: Phase 1A report.
- `figures/phase1a/`: SVG and PNG figures.

## Reproduce Phase 1A Smoke Timing

Credentials must be supplied through server-side PostgreSQL environment
variables only:

```text
PGHOST
PGPORT
PGDATABASE
PGUSER
PGPASSWORD
```

Run:

```powershell
$env:BENCHMARK_WARMUP_RUNS='0'
$env:BENCHMARK_MEASURED_RUNS='1'
node benchmarks/phase1/scripts/run_phase1_benchmark.mjs
node benchmarks/phase1/scripts/archive_phase1a.mjs
```

Do not store credential values in tracked files.

## Raw Results

Raw Phase 1A results are stored under:

- `results/phase1a_smoke/raw/timings.csv`
- `results/phase1a_smoke/raw/validation_results.json`
- `results/phase1a_smoke/raw/query_results/`
- `results/phase1a_smoke/raw/explain/`

## Derived Summaries

Derived Phase 1A summaries are stored under:

- `results/phase1a_smoke/summary/aoi_summary.csv`
- `results/phase1a_smoke/summary/correctness_summary.csv`
- `results/phase1a_smoke/summary/timing_summary.csv`
- `results/phase1a_smoke/summary/native_odc_differences.csv`

## Phase 1B

Future repeated benchmark results must be stored separately under:

- `results/phase1b_repeated/`

Do not overwrite Phase 1A when running Phase 1B.
