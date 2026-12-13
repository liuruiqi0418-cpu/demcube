# demcube

Test repository setup for local Git and GitHub sync.

## Build and runtime requirements

Run `npm ci` and `npm run build` from the repository root. The frontend and
Express API can be compiled with the files in this repository.

The data-backed workflows use the wider DEM Datacube workspace. For the
default runtime paths, place this repository at `Github/demcube` in a
workspace that also contains `Real/` and `Experiments/`:

- `Real/scripts/` contains the Python workers for the ODC and height-change APIs.
- `Real/geographic_event_pilot/` supplies the Geographic Analysis routes and
  their runtime preset. Set `GEO_ANALYSIS_CONFIG` to the preset for your host.
- `Experiments/event_maintenance/` and `Experiments/cross_layer_revalidation/`
  supply the maintenance and cross-layer impact workflows and their evidence.

Configure the backend database connection using a local `.env`, starting from
`.env.example`. Set `ODC_PYTHON` to the Python interpreter with the ODC worker
dependencies. Reproducing the data-backed examples requires the corresponding
database schemas, indexed DEM inputs, and experiment artifacts.

## Data Event Subcube — Import Example 1

Open `http://127.0.0.1:5173/data-events` or double-click
`Start-Data-Event-Subcube.cmd`. Select/draw an AOI and set simulated event dates
to discover all DSM Imports and their impacts in that spatiotemporal window.
There is no preselected event or frontend event-ID filter. The historical
coverage baseline always includes earlier events outside the query window.
The English query page displays actual impact areas without Import footprint
outlines and traces actions to existing ODC observation UUIDs. Import context
remains available in the event lists and query data. The first/overlap/partial examples
come from real Leeds events. Existing map and raster extraction pages remain.

After querying, use the time slider to browse all periods, one period, or
cumulative impacts through a period, with previous/next and playback controls.
The map defaults to an earlier-green/later-indigo simulated-import time scale and
can switch to Change Type colors. Same-time events remain separate; map, list,
counts, exact PostGIS union area and downloads follow the chosen time view.
The slider retains the original query dates and the complete historical baseline.
Verify this interaction with `node scripts/verify-data-event-timeline.mjs`.

The Data Event Subcube view above the map defaults to a compact cube with thick
AOI cells, shaded impact blocks and strong outer edges at each distinct simulated
Import time. Choose Exploded layers or adjust Thickness and Separation to inspect
individual layers. Drag to rotate, zoom, or
click a slice/event to select its period and trace its Actions and ODC UUIDs on
the 2D map. Equal-time events remain separate; zero-impact imports keep real
event layers, and empty queries create no layers. Heights are equally spaced
event steps, not DEM elevation or proportional calendar-time distances. Cell
thickness is a display setting and does not add coverage or change the query. Verify
the real geometry, event linkage and mobile view with
`node scripts/verify-data-event-stack.mjs`.

Process impacts with `Real/scripts/process_import_impacts.py --apply` from the
workspace root. Both the Python API and HTTP endpoint use the same dynamic
PostGIS extraction function. See
[Example 1 implementation and validation](../../Real/docs/dissertation_3_3_6_import_subcube.md).

## Data Event Subcube — Import Example 2

The same `/data-events` page supports `height_changed`. Click **Load small Leeds
height example** to query the processed 384 m AOI, inspect 256 m affected chunks,
exact changed-pixel footprints, red/blue Δh and reference/new observation UUIDs.
Draw AOI moves directly to the map and accepts a custom mouse/touch rectangle.
For a new region, **Compare and extract drawn AOI** discovers Imports in that
polygon/date window and processes their cells (at most 16 cells, 4 Imports and
32 event–cell combinations). The sample is optional. The height 3D view fits
only confirmed changed cells, with local Δh textures and shallow block thickness;
full-AOI slabs, unchanged chunks and empty periods are hidden. Viewport fitting
does not change the query AOI. Verify with `node scripts/verify-height-interaction.mjs`.
The content comparison is linked to existing Import Actions; Example 1's SQL and
management-impact records remain unchanged. Missing comparisons do not mean no
change, and numerical DSM differences do not identify geographic events.

Run `Real/scripts/process_height_imports.py --demo`, then
`Real/scripts/run_height_example.py` using the existing ODC Python environment.
Results, GeoTIFFs and the real four-panel figure are in
`Real/outputs/height_changes/`. Browser verification is
`node scripts/verify-height-events.mjs`. See the
[Example 2 implementation report](../../Real/docs/dissertation_3_3_6_height_changes.md)
for source data, tolerance, vertical-reference limitations and validation.

## ODC extraction workbench

Open `http://127.0.0.1:5173/extract`, or double-click `Start-ODC-Extraction.cmd`.
This separate Chinese-language page queries real Leeds ODC datasets by acquisition
time or explicit simulated import event ID, loads DSM pixels, displays raster
previews/statistics/footprints/source UUIDs and Python code, and exports verified
EPSG:27700 GeoTIFFs. The existing hierarchy map is retained.

The Node API starts the existing `opendatacube` Python environment for extraction.
Set server-side `ODC_PYTHON` if that environment is elsewhere. The worker is
`../../Real/scripts/odc_web_worker.py`; artifacts are stored under
`../../Real/outputs/odc_web/<job UUID>/`. Requests are read-only against ODC.
Jobs are bounded to about one million output pixels per slice and eight time
slices, and execute sequentially. Source files and credentials stay local.

API routes: `GET /api/odc/catalog`, `POST /api/odc/jobs`,
`GET /api/odc/jobs/:id`, `GET /api/odc/jobs/:id/files/:filename`.

## Leeds simulated imports

Double-click `Start-Visualization.cmd` to start the local API and map and open
Leeds in your browser. Alternatively, run `npm run start:local`.
The launcher checks both services and the import-event API before reporting
success. Background logs are `.tmp-local-api.log` and `.tmp-local-ui.log`.

Open `http://127.0.0.1:5173/?area=leeds` to see the Leeds map directly. The right
sidebar lists simulated import batches with their event UUIDs, measurement
intervals, imported times (UTC) and dataset counts. Selecting a batch, or moving
the map slider, shows only the explicit ODC members of that event. The 27 current
events occupy 26 times; the two batches at 2011-01-17 remain separate.

The API reads `eurodem.import_event` and `eurodem.import_event_dataset`, populated
by `../../Real/scripts/build_leeds_import_events.py`. Database access stays on the
server. From this directory, build with `npm run build`, start the API with
`node --env-file=.env build/server/index.js`, and run `npm run dev` for the UI.

## Geographic Event Subcube

Open `http://127.0.0.1:5173/data-events?view=geographic&mode=subcube`.
The **Geographic Subcube** tab registers completed detection Candidates in GEI,
then retrieves their shared 256 m Chunks at actual ODC observation times.
Draw an AOI, choose an event interval/type and extract a normalized Manifest.
The map and 3D volumes share selection; DSM, recorded Δh and exact masks can be
read on demand. Registration retains Candidate status and does not rerun detection.
The existing **Discovery Code** tab and Data Event workflows are preserved.
See [the implementation and real-data Summary](../../geographic_subcube_implementation.md).

The Subcube now displays actual ODC elevation or Hillshade textures. Select an
Event on the map or in **Subcube scope** for its aligned Before/After DSM and
recorded Δh comparison, or return to **All matching events**. Elevation scales
are shared across epochs; footprints and optional Chunk boundaries are separate.
See [real DEM visualization and the verified example](../../geographic_dem_visualization.md).
# DEM Spatial Capability Explorer

Open `http://127.0.0.1:5173/data-events?view=maintenance` for the map-first
Section 3.4.2.1 workspace. Explore real SRCI regions, draw AOIs to query comparable
DSM availability, inspect Dataset/Chunk references and versions, and load native
DEM windows and revision differences on the geographic basemap. Saved Import,
Update and Delete states can be inspected without modifying the original ODC.
The performance chart and statistics table have been removed from this page;
archived measured results remain available on disk.
See `../../Experiments/event_maintenance/GIS_VIEW.md` for the GIS workflow and
`../../Experiments/event_maintenance/README.md` for benchmark reproducibility.
