# Phase 1A Smoke Benchmark Report

## 1. Objective

Archive and interpret the revised Phase 1 metadata/index benchmark as
"Phase 1A - Revised AOI Design and Smoke Benchmark".

## 2. Architecture Being Evaluated

The native Open Data Cube index remains under `agdc.*`. EuroDEM-specific
coverage state, sub-regions, tile membership and dataset links remain under
`eurodem.*` as an extension to the ODC indexing layer.

## 3. Compared Strategies

- Strategy A: native ODC dataset metadata baseline using `agdc.dataset` and
  `agdc.dataset_type`.
- Strategy B: EuroDEM tile-level baseline using `eurodem.state_tile_link` and
  `eurodem.state_dataset_link`.
- Strategy C: EuroDEM sub-region coverage-index method using sub-region state
  and geometry before expanding to tile membership and dataset links.

## 4. AOI Experimental Design

| AOI | Category | Area km2 | ALS12 % | ALS123 % | Tiles | Sub-regions |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `small_als12_only` | ALS12-only | 100.0 | 100.0 | 0.0 | 121 | 1 |
| `medium_als12_only` | ALS12-only | 900.0 | 100.0 | 0.0 | 961 | 1 |
| `small_als123_only` | ALS123-only | 57.0 | 0.0 | 100.0 | 62 | 1 |
| `medium_als123_only` | ALS123-only | 304.0 | 0.0 | 100.0 | 304 | 1 |
| `small_mixed` | Mixed | 100.0 | 62.3 | 37.8 | 110 | 2 |
| `medium_mixed` | Mixed | 870.0 | 64.7 | 35.3 | 899 | 2 |
| `large_mixed` | Mixed | 10092.0 | 86.8 | 13.2 | 10092 | 4 |
| `medium_subregion_aligned_best_case` | ALS123-only | 1014.0 | 0.0 | 100.0 | 1014 | 1 |

`medium_subregion_aligned_best_case` is intentionally marked as a best-case
AOI for Strategy C and is not a representative medium AOI.

## 5. Temporal Query Conditions

Every AOI is queried with two temporal requirements:

- `ALS12`: ALS1 and ALS2.
- `ALS123`: ALS1, ALS2 and ALS3.

## 6. Correctness Validation

Strategies B and C returned identical tile and dataset IDs:

- Equivalent across all combinations: yes
- Missing tile count for B vs C: 0 for every AOI/requirement.
- Additional tile count for B vs C: 0 for every AOI/requirement.
- Missing dataset count for B vs C: 0 for every AOI/requirement.
- Additional dataset count for B vs C: 0 for every AOI/requirement.

## 7. Native ODC Baseline Limitations

Strategy A does not always reproduce the EuroDEM logical membership model.
Observed Strategy A differences against Strategy C:

| AOI | Required epochs | Missing tiles | Missing datasets | Status |
| --- | --- | ---: | ---: | --- |
| `small_als123_only` | `ALS12` | 25 | 50 | requires_follow_up |
| `small_als123_only` | `ALS123` | 14 | 42 | requires_follow_up |
| `medium_als123_only` | `ALS12` | 75 | 150 | requires_follow_up |
| `medium_als123_only` | `ALS123` | 11 | 33 | requires_follow_up |
| `small_mixed` | `ALS12` | 22 | 44 | requires_follow_up |
| `small_mixed` | `ALS123` | 8 | 24 | requires_follow_up |
| `medium_mixed` | `ALS12` | 31 | 62 | requires_follow_up |
| `medium_mixed` | `ALS123` | 4 | 12 | requires_follow_up |
| `medium_subregion_aligned_best_case` | `ALS12` | 162 | 324 | requires_follow_up |

These differences are not described as ODC errors. The likely reason is that
native ODC metadata extents and region-code inference do not fully encode the
EuroDEM event-aware tile membership model.

## 8. Preliminary Smoke Timing Results

These values are from a one-run smoke benchmark, not a final statistical
benchmark.

| AOI | Required epochs | Strategy | Execution ms | Result tiles | Result datasets |
| --- | --- | --- | ---: | ---: | ---: |
| `small_als12_only` | `ALS123` | `strategy_b_tile_level` | 69.627 | 0 | 0 |
| `small_als12_only` | `ALS123` | `strategy_c_subregion` | 4.772 | 0 | 0 |
| `small_als12_only` | `ALS123` | `strategy_a_native_odc` | 1635.279 | 0 | 0 |
| `medium_als12_only` | `ALS123` | `strategy_c_subregion` | 4.990 | 0 | 0 |
| `medium_als12_only` | `ALS123` | `strategy_a_native_odc` | 1823.486 | 0 | 0 |
| `medium_als12_only` | `ALS123` | `strategy_b_tile_level` | 153.610 | 0 | 0 |
| `small_mixed` | `ALS123` | `strategy_c_subregion` | 91.055 | 40 | 120 |
| `small_mixed` | `ALS123` | `strategy_a_native_odc` | 1648.999 | 48 | 144 |
| `small_mixed` | `ALS123` | `strategy_b_tile_level` | 146.526 | 40 | 120 |
| `medium_mixed` | `ALS123` | `strategy_a_native_odc` | 1865.002 | 324 | 972 |
| `medium_mixed` | `ALS123` | `strategy_b_tile_level` | 494.300 | 320 | 960 |
| `medium_mixed` | `ALS123` | `strategy_c_subregion` | 265.214 | 320 | 960 |
| `large_mixed` | `ALS123` | `strategy_b_tile_level` | 11813.514 | 1330 | 3990 |
| `large_mixed` | `ALS123` | `strategy_c_subregion` | 8876.508 | 1330 | 3990 |
| `large_mixed` | `ALS123` | `strategy_a_native_odc` | 11751.006 | 1330 | 3990 |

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
`results/phase1b_repeated/`.
