# Cesium Migration Notes

This branch introduces CesiumJS beside the existing MapLibre prototype. The
MapLibre implementation remains in place and can still be loaded with
`?map=maplibre`.

## Scope

- Cesium is enabled as the default map engine on the `cesium-migration` branch.
- The Cesium prototype currently implements country-to-Germany navigation and
  the first Germany federal-state milestone.
- The Europe view displays one small, equal-sized symbolic box for each country
  with mock high-resolution DEM availability: Germany, Netherlands, and Spain.
- The country boxes encode only `high-resolution DEM exists = true`.
- The country boxes do not encode ALS1, ALS2, ALS3, campaign counts, time,
  acquisition year, coverage, terrain elevation, pixel values, quality, or data
  volume.

## Vite And Assets

Cesium static assets are configured with `vite-plugin-cesium` in
`vite.config.ts`. The plugin handles the Cesium `Workers`, `Assets`, `Widgets`,
and `ThirdParty` paths during development and production builds.

The Cesium widgets stylesheet is imported by `CesiumMapView.tsx`.

## Imagery And Tokens

The Cesium viewer uses an OpenStreetMap imagery provider and does not require a
Cesium ion token. The default Cesium ion base layer is disabled when the viewer
is created.

## Viewer Lifecycle

`CesiumMapView.tsx` creates the Cesium `Viewer` exactly once with a persistent
React ref and an initialization effect with an empty dependency array.

Country box entities and the click handler are also created once. Hierarchy
changes toggle entity visibility and move the camera; they do not recreate the
viewer or rebuild entities.

German federal-state boundaries are loaded once from the local
`public/mock-data/germany-states.geojson` file. State boundary visibility,
state cube visibility, and highlight styling are updated without reloading the
GeoJSON or recreating the Cesium viewer.

## Current Navigation

- Initial level: Europe country view.
- Clicking the Germany box updates React hierarchy state to `germany-states`.
- The breadcrumb becomes `Europe > Germany`.
- The information panel title becomes `Germany -- Federal State Level`.
- Country boxes are hidden and the Cesium camera flies to Germany.
- At Germany level, all 16 federal-state polygons are shown as flat boundaries.
- Baden-Wuerttemberg, Bayern, and Berlin are shown with independent symbolic
  square state cubes above representative points.
- State cube layers are vertically contiguous and represent only mock ALS
  campaign count and order.
- Clicking Baden-Wuerttemberg enters the existing Baden-Wuerttemberg level,
  hides state cubes, keeps the Baden-Wuerttemberg boundary highlighted, and
  de-emphasizes unrelated state polygons.
- Back navigation returns to the Europe view, restores the Europe camera, and
  shows Germany, Netherlands, and Spain boxes again.

## Preserved Domain Definitions

The existing domain model is unchanged:

- German federal-state polygons remain flat administrative boundaries.
- ALS campaign cubes are independent square symbols placed above representative
  state points.
- State-level cube footprints do not follow administrative boundaries.
- Campaign layers are contiguous.
- Baden-Wuerttemberg sub-regions and relationship graph remain part of the
  MapLibre prototype and are not reimplemented in Cesium yet.
