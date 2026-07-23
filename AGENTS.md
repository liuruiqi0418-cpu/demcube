# AGENTS.md

## Project-Wide Rules

- MapLibre GL JS is the main frontend engine on the `main` branch.
- Cesium prototypes must remain on separate branches unless explicitly requested.
- The frontend must never connect directly to PostgreSQL.
- PostgreSQL access must go through a server-side API.
- Never hard-code, print, expose, or commit database credentials.
- Never use `VITE_*` variables for database credentials.
- Use parameterized SQL queries.
- Inspect the actual database schema before assuming table columns.
- Source coordinates are expected to be EPSG:25832, but this must be verified.
- GeoJSON returned to MapLibre must use EPSG:4326.
- Clearly distinguish bbox previews from exact sub-region polygon geometry.
- Preserve the existing hierarchy navigation, breadcrumb, Back button, hover, selection, and metadata-panel behavior.
- Run `npm run build` after implementation.
