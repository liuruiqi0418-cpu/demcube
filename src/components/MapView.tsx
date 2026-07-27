import { useEffect, useRef } from "react";
import maplibregl, {
  type LngLatLike,
  type MapLayerMouseEvent,
  type StyleSpecification,
} from "maplibre-gl";
import { germanyFederalStates } from "../data/mockMetadata";
import { createStateCubeFootprints } from "../data/stateCubeMetadata";
import {
  getMaxStateOrder,
  getStateColor,
  getSubregionIdColor,
} from "../data/subregionColors";
import type {
  AvailabilityFocus,
  DatabaseSubregionFeatureCollection,
  FederalStateHover,
  HierarchyLevel,
  SubregionMapColorMode,
  SubregionTileFeatureCollection,
  SubregionViewMode,
  TileEventFeatureCollection,
} from "../types/dem";

const COUNTRY_SOURCE_ID = "country-dem-availability";
const COUNTRY_LAYER_ID = "country-dem-cubes";
const STATE_SOURCE_ID = "germany-states";
const STATE_FILL_LAYER_ID = "germany-state-fill";
const STATE_OUTLINE_LAYER_ID = "germany-state-boundaries";
const STATE_HOVER_LAYER_ID = "germany-state-hover";
const STATE_SELECTED_LAYER_ID = "germany-state-selected";
const STATE_CUBE_SOURCE_ID = "state-als-cube-footprints";
const STATE_CUBE_LAYER_IDS = [
  "state-als-cube-layer-1",
  "state-als-cube-layer-2",
  "state-als-cube-layer-3",
];
const SUBREGION_SOURCE_ID = "subregions";
const SUBREGION_FILL_LAYER_ID = "subregion-fill";
const SUBREGION_OUTLINE_LAYER_ID = "subregion-boundaries";
const SUBREGION_HOVER_LAYER_ID = "subregion-hover";
const SUBREGION_SELECTED_LAYER_ID = "subregion-selected";
const SUBREGION_LABEL_LAYER_ID = "subregion-labels";
const TILE_EVENT_SOURCE_ID = "tile-event-footprints";
const TILE_EVENT_FILL_LAYER_ID = "tile-event-fill";
const TILE_EVENT_OUTLINE_LAYER_ID = "tile-event-outline";
const SELECTED_TILE_SOURCE_ID = "selected-subregion-tiles";
const SELECTED_TILE_FILL_LAYER_ID = "selected-subregion-tile-fill";
const SELECTED_TILE_OUTLINE_LAYER_ID = "selected-subregion-tile-outline";

const BW_SOURCE_NAME = "Baden-W_rttemberg";
const europeCenter: LngLatLike = [9.5, 50.5];
const germanyBounds: maplibregl.LngLatBoundsLike = [
  [5.7, 47.1],
  [15.1, 55.2],
];
const badenWuerttembergBounds: maplibregl.LngLatBoundsLike = [
  [7.35, 47.45],
  [10.65, 49.9],
];
const leedsBounds: maplibregl.LngLatBoundsLike = [
  [-1.75, 53.65],
  [-1.25, 53.95],
];
const cubeLayerThickness = 52000;

const emptySubregionCollection: DatabaseSubregionFeatureCollection = {
  type: "FeatureCollection",
  features: [],
};

const emptyTileCollection: SubregionTileFeatureCollection = {
  type: "FeatureCollection",
  features: [],
};

const emptyTileEventCollection: TileEventFeatureCollection = {
  type: "FeatureCollection",
  features: [],
};

const stateBySourceName = new Map(
  germanyFederalStates.map((state) => [state.sourceName, state])
);

const mapStyle: StyleSpecification = {
  version: 8,
  glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "Â© OpenStreetMap contributors",
    },
  },
  layers: [
    {
      id: "osm",
      type: "raster",
      source: "osm",
    },
  ],
};

interface MapViewProps {
  level: HierarchyLevel;
  onSelectGermany: () => void;
  onSelectLeeds: () => void;
  onSelectBadenWuerttemberg: () => void;
  onStateHover: (state: FederalStateHover | null) => void;
  onSubRegionHover: (subRegionId: string | null) => void;
  selectedSubRegionId: string | null;
  onSelectSubRegion: (subRegionId: string | null) => void;
  subregionsGeoJson: DatabaseSubregionFeatureCollection;
  selectedTilesGeoJson: SubregionTileFeatureCollection;
  tileEventGeoJson: TileEventFeatureCollection;
  availabilityFocus: AvailabilityFocus;
  hoveredSubRegionId: string | null;
  subregionColorMode: SubregionMapColorMode;
  subregionViewMode: SubregionViewMode;
}

function setLayerVisibility(
  map: maplibregl.Map,
  layerId: string,
  visibility: "visible" | "none"
) {
  if (map.getLayer(layerId)) {
    map.setLayoutProperty(layerId, "visibility", visibility);
  }
}

function getSubregionSource(map: maplibregl.Map) {
  return map.getSource(SUBREGION_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
}

function getSelectedTileSource(map: maplibregl.Map) {
  return map.getSource(SELECTED_TILE_SOURCE_ID) as
    | maplibregl.GeoJSONSource
    | undefined;
}

function getTileEventSource(map: maplibregl.Map) {
  return map.getSource(TILE_EVENT_SOURCE_ID) as
    | maplibregl.GeoJSONSource
    | undefined;
}

function setSubregionSourceData(
  map: maplibregl.Map,
  data: DatabaseSubregionFeatureCollection
) {
  const source = getSubregionSource(map);

  if (!source) {
    return;
  }

  source.setData(
    data as unknown as Parameters<maplibregl.GeoJSONSource["setData"]>[0]
  );
}

function setSelectedTileSourceData(
  map: maplibregl.Map,
  data: SubregionTileFeatureCollection
) {
  const source = getSelectedTileSource(map);

  if (!source) {
    return;
  }

  source.setData(
    data as unknown as Parameters<maplibregl.GeoJSONSource["setData"]>[0]
  );
}

function setTileEventSourceData(
  map: maplibregl.Map,
  data: TileEventFeatureCollection
) {
  const source = getTileEventSource(map);

  if (!source) {
    return;
  }

  source.setData(
    data as unknown as Parameters<maplibregl.GeoJSONSource["setData"]>[0]
  );
}

function setSubregionAvailabilityFocus(
  map: maplibregl.Map,
  availabilityFocus: AvailabilityFocus,
  selectedSubRegionId: string | null = null
) {
  if (!map.getLayer(SUBREGION_FILL_LAYER_ID)) {
    return;
  }

  map.setPaintProperty(
    SUBREGION_FILL_LAYER_ID,
    "fill-opacity",
    selectedSubRegionId
      ? [
          "case",
          ["==", ["get", "sub_region_id"], selectedSubRegionId],
          0.08,
          0.035,
        ]
      : availabilityFocus === "all"
        ? 0.38
        : [
            "case",
            ["==", ["get", "temporal_stack_id"], availabilityFocus],
            0.66,
            0.16,
          ]
  );

  if (map.getLayer(SUBREGION_OUTLINE_LAYER_ID)) {
    map.setPaintProperty(
      SUBREGION_OUTLINE_LAYER_ID,
      "line-opacity",
      selectedSubRegionId
        ? [
            "case",
            ["==", ["get", "sub_region_id"], selectedSubRegionId],
            0.2,
            0.14,
          ]
        : 1
    );
  }

  if (map.getLayer(SELECTED_TILE_FILL_LAYER_ID)) {
    map.setPaintProperty(
      SELECTED_TILE_FILL_LAYER_ID,
      "fill-opacity",
      selectedSubRegionId ? 0.42 : 0
    );
  }

  if (map.getLayer(SELECTED_TILE_OUTLINE_LAYER_ID)) {
    map.setPaintProperty(
      SELECTED_TILE_OUTLINE_LAYER_ID,
      "line-opacity",
      selectedSubRegionId ? 1 : 0
    );
  }
}

function setSubregionHoverState(
  map: maplibregl.Map,
  previousSubRegionId: string | null,
  nextSubRegionId: string | null
) {
  if (previousSubRegionId) {
    map.setFeatureState(
      {
        source: SUBREGION_SOURCE_ID,
        id: previousSubRegionId,
      },
      { hover: false }
    );
  }

  if (nextSubRegionId) {
    map.setFeatureState(
      {
        source: SUBREGION_SOURCE_ID,
        id: nextSubRegionId,
      },
      { hover: true }
    );
  }
}

function extendBoundsWithCoordinates(
  bounds: maplibregl.LngLatBounds,
  coordinates: unknown
) {
  if (!Array.isArray(coordinates)) {
    return;
  }

  if (
    typeof coordinates[0] === "number" &&
    typeof coordinates[1] === "number"
  ) {
    bounds.extend([coordinates[0], coordinates[1]]);
    return;
  }

  coordinates.forEach((childCoordinates) => {
    extendBoundsWithCoordinates(bounds, childCoordinates);
  });
}

function getFeatureCollectionBounds(
  data: DatabaseSubregionFeatureCollection
) {
  const bounds = new maplibregl.LngLatBounds();

  data.features.forEach((feature) => {
    extendBoundsWithCoordinates(bounds, feature.geometry.coordinates);
  });

  return bounds.isEmpty() ? null : bounds;
}

function fitToSubregionData(
  map: maplibregl.Map,
  data: DatabaseSubregionFeatureCollection
) {
  const bounds = getFeatureCollectionBounds(data);

  if (!bounds) {
    return;
  }

  map.fitBounds(bounds, {
    padding: 78,
    pitch: 38,
    bearing: -8,
    duration: 900,
    essential: true,
  });
}

function fitToSelectedTileData(
  map: maplibregl.Map,
  data: SubregionTileFeatureCollection
) {
  const bounds = getFeatureCollectionBounds(
    data as unknown as DatabaseSubregionFeatureCollection
  );

  if (!bounds) {
    return;
  }

  map.fitBounds(bounds, {
    padding: 88,
    pitch: 34,
    bearing: -6,
    duration: 760,
    essential: true,
  });
}

function stateHoverFromEvent(
  event: MapLayerMouseEvent
): FederalStateHover | null {
  const sourceName = String(
    event.features?.[0]?.properties?.SHN1NAMN1 ??
      event.features?.[0]?.properties?.name ??
      ""
  );

  if (!sourceName) {
    return null;
  }

  const state = stateBySourceName.get(sourceName);

  return {
    id: state?.id ?? sourceName,
    name: state?.name ?? sourceName,
    mockCampaignCount: state?.mockCampaignCount ?? 0,
  };
}

function setStateEmphasis(map: maplibregl.Map, level: HierarchyLevel) {
  if (!map.getLayer(STATE_FILL_LAYER_ID)) {
    return;
  }

  map.setPaintProperty(
    STATE_FILL_LAYER_ID,
    "fill-opacity",
    level === "bw-subregions"
      ? ["case", ["==", ["get", "SHN1NAMN1"], BW_SOURCE_NAME], 0.34, 0.08]
      : 0.3
  );
}

function getSubregionFillColorExpression(
  data: DatabaseSubregionFeatureCollection,
  colorMode: SubregionMapColorMode
) {
  if (colorMode === "sub_region_id") {
    return [
      "match",
      ["get", "sub_region_id"],
      ...data.features.flatMap((feature, index) => [
        feature.properties.sub_region_id,
        getSubregionIdColor(feature.properties.color_index ?? index),
      ]),
      "#9aa8a0",
    ];
  }

  const maxStateOrder = getMaxStateOrder(data.features);

  if (maxStateOrder <= 0) {
    return [
      "case",
      ["==", ["get", "temporal_stack_id"], "ALS1_ALS2_ALS3"],
      "#237457",
      ["==", ["get", "temporal_stack_id"], "ALS1_ALS2"],
      "#b8dcc4",
      "#8fc79f",
    ];
  }

  return [
    "interpolate",
    ["linear"],
    ["coalesce", ["get", "state_order"], 0],
    0,
    getStateColor(0, maxStateOrder),
    maxStateOrder,
    getStateColor(maxStateOrder, maxStateOrder),
  ];
}

function setSubregionFillColor(
  map: maplibregl.Map,
  data: DatabaseSubregionFeatureCollection,
  colorMode: SubregionMapColorMode
) {
  if (!map.getLayer(SUBREGION_FILL_LAYER_ID)) {
    return;
  }

  map.setPaintProperty(
    SUBREGION_FILL_LAYER_ID,
    "fill-color",
    getSubregionFillColorExpression(data, colorMode)
  );
}

function isSubregionLevel(level: HierarchyLevel) {
  return level === "bw-subregions" || level === "leeds-subregions";
}

function getFeatureNumberProperty(
  feature: maplibregl.MapGeoJSONFeature,
  propertyName: string,
  fallback: number
) {
  const value = feature.properties?.[propertyName];

  if (typeof value === "number") {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number(value);

    return Number.isFinite(parsed) ? parsed : fallback;
  }

  return fallback;
}

function getFeatureStringProperty(
  feature: maplibregl.MapGeoJSONFeature,
  propertyName: string
) {
  const value = feature.properties?.[propertyName];

  return typeof value === "string" ? value : "";
}

function subRegionIdFromEvent(
  map: maplibregl.Map,
  event: MapLayerMouseEvent
): string | null {
  const renderedFeatures = map.queryRenderedFeatures(event.point, {
    layers: [SUBREGION_FILL_LAYER_ID],
  });
  const features =
    renderedFeatures.length > 0
      ? renderedFeatures
      : event.features ?? [];
  const selectedFeature = features
    .filter((feature) => getFeatureStringProperty(feature, "sub_region_id"))
    .slice()
    .sort((left, right) => {
      const areaDiff =
        getFeatureNumberProperty(
          left,
          "geometry_sort_area",
          Number.POSITIVE_INFINITY
        ) -
        getFeatureNumberProperty(
          right,
          "geometry_sort_area",
          Number.POSITIVE_INFINITY
        );

      if (Math.abs(areaDiff) > 1e-12) {
        return areaDiff;
      }

      const resolutionDiff =
        getFeatureNumberProperty(left, "resolution_m", Number.POSITIVE_INFINITY) -
        getFeatureNumberProperty(right, "resolution_m", Number.POSITIVE_INFINITY);

      if (Math.abs(resolutionDiff) > 1e-12) {
        return resolutionDiff;
      }

      return (
        getFeatureNumberProperty(left, "tile_count", Number.POSITIVE_INFINITY) -
        getFeatureNumberProperty(right, "tile_count", Number.POSITIVE_INFINITY)
      );
    })[0];
  const id = String(
    selectedFeature?.properties?.sub_region_id ?? selectedFeature?.id ?? ""
  );

  return id || null;
}

function setMapForLevel(
  map: maplibregl.Map,
  level: HierarchyLevel,
  subregionViewMode: SubregionViewMode
) {
  const countryVisibility = level === "country" ? "visible" : "none";
  const stateVisibility =
    level === "germany-states" || level === "bw-subregions"
      ? "visible"
      : "none";
  const cubeVisibility = level === "germany-states" ? "visible" : "none";
  const rawTileVisibility =
    isSubregionLevel(level) && subregionViewMode === "tile-events"
      ? "visible"
      : "none";
  const subRegionVisibility =
    isSubregionLevel(level) && subregionViewMode === "subregions"
      ? "visible"
      : "none";
  const selectedVisibility = level === "bw-subregions" ? "visible" : "none";
  const subRegionSelectedVisibility = subregionViewMode === "subregions"
    ? "visible"
    : "none";

  setLayerVisibility(map, COUNTRY_LAYER_ID, countryVisibility);
  setLayerVisibility(map, STATE_FILL_LAYER_ID, stateVisibility);
  setLayerVisibility(map, STATE_OUTLINE_LAYER_ID, stateVisibility);
  setLayerVisibility(map, STATE_HOVER_LAYER_ID, stateVisibility);
  setLayerVisibility(map, STATE_SELECTED_LAYER_ID, selectedVisibility);
  setLayerVisibility(map, SUBREGION_FILL_LAYER_ID, subRegionVisibility);
  setLayerVisibility(map, SUBREGION_OUTLINE_LAYER_ID, subRegionVisibility);
  setLayerVisibility(map, SUBREGION_HOVER_LAYER_ID, subRegionVisibility);
  setLayerVisibility(map, SUBREGION_SELECTED_LAYER_ID, subRegionSelectedVisibility);
  setLayerVisibility(map, SUBREGION_LABEL_LAYER_ID, "none");
  setLayerVisibility(map, TILE_EVENT_FILL_LAYER_ID, rawTileVisibility);
  setLayerVisibility(map, TILE_EVENT_OUTLINE_LAYER_ID, rawTileVisibility);
  setLayerVisibility(map, SELECTED_TILE_FILL_LAYER_ID, subRegionVisibility);
  setLayerVisibility(map, SELECTED_TILE_OUTLINE_LAYER_ID, subRegionVisibility);

  STATE_CUBE_LAYER_IDS.forEach((layerId) => {
    setLayerVisibility(map, layerId, cubeVisibility);
  });

  setStateEmphasis(map, level);

  if (level === "country") {
    map.flyTo({
      center: europeCenter,
      zoom: 4,
      pitch: 48,
      bearing: -12,
      duration: 900,
      essential: true,
    });
  } else if (level === "germany-states") {
    map.fitBounds(germanyBounds, {
      padding: 58,
      pitch: 50,
      bearing: -10,
      duration: 900,
      essential: true,
    });
  } else if (level === "bw-subregions") {
    map.fitBounds(badenWuerttembergBounds, {
      padding: 78,
      pitch: 38,
      bearing: -8,
      duration: 900,
      essential: true,
    });
  } else {
    map.fitBounds(leedsBounds, {
      padding: 78,
      pitch: 42,
      bearing: -14,
      duration: 900,
      essential: true,
    });
  }
}

export default function MapView({
  level,
  onSelectGermany,
  onSelectLeeds,
  onSelectBadenWuerttemberg,
  onStateHover,
  onSubRegionHover,
  selectedSubRegionId,
  onSelectSubRegion,
  subregionsGeoJson,
  selectedTilesGeoJson,
  tileEventGeoJson,
  availabilityFocus,
  hoveredSubRegionId,
  subregionColorMode,
  subregionViewMode,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const loadedRef = useRef(false);
  const levelRef = useRef(level);
  const subregionsGeoJsonRef = useRef(subregionsGeoJson);
  const selectedTilesGeoJsonRef = useRef(selectedTilesGeoJson);
  const tileEventGeoJsonRef = useRef(tileEventGeoJson);
  const availabilityFocusRef = useRef(availabilityFocus);
  const subregionColorModeRef = useRef(subregionColorMode);
  const subregionViewModeRef = useRef(subregionViewMode);
  const onSelectGermanyRef = useRef(onSelectGermany);
  const onSelectLeedsRef = useRef(onSelectLeeds);
  const onSelectBadenWuerttembergRef = useRef(onSelectBadenWuerttemberg);
  const onStateHoverRef = useRef(onStateHover);
  const onSubRegionHoverRef = useRef(onSubRegionHover);
  const onSelectSubRegionRef = useRef(onSelectSubRegion);
  const hoveredStateSourceNameRef = useRef<string | null>(null);
  const hoveredSubRegionIdRef = useRef<string | null>(null);
  const selectedSubRegionIdRef = useRef<string | null>(null);
  const resizeTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    levelRef.current = level;
    subregionsGeoJsonRef.current = subregionsGeoJson;
    selectedTilesGeoJsonRef.current = selectedTilesGeoJson;
    tileEventGeoJsonRef.current = tileEventGeoJson;
    availabilityFocusRef.current = availabilityFocus;
    subregionColorModeRef.current = subregionColorMode;
    subregionViewModeRef.current = subregionViewMode;
    onSelectGermanyRef.current = onSelectGermany;
    onSelectLeedsRef.current = onSelectLeeds;
    onSelectBadenWuerttembergRef.current = onSelectBadenWuerttemberg;
    onStateHoverRef.current = onStateHover;
    onSubRegionHoverRef.current = onSubRegionHover;
    onSelectSubRegionRef.current = onSelectSubRegion;
  }, [
    level,
    subregionsGeoJson,
    selectedTilesGeoJson,
    tileEventGeoJson,
    availabilityFocus,
    subregionColorMode,
    subregionViewMode,
    onSelectGermany,
    onSelectLeeds,
    onSelectBadenWuerttemberg,
    onStateHover,
    onSubRegionHover,
    onSelectSubRegion,
  ]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) {
      return;
    }

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: mapStyle,
      center: europeCenter,
      zoom: 4,
      pitch: 48,
      bearing: -12,
      attributionControl: false,
    });

    const handleCubeClick = (event: MapLayerMouseEvent) => {
      const countryId = event.features?.[0]?.properties?.id;

      if (countryId === "DE") {
        onSelectGermanyRef.current();
      } else if (countryId === "GB") {
        onSelectLeedsRef.current();
      }
    };

    const handleStateClick = (event: MapLayerMouseEvent) => {
      const sourceName = String(
        event.features?.[0]?.properties?.SHN1NAMN1 ?? ""
      );

      if (sourceName === BW_SOURCE_NAME) {
        onSelectBadenWuerttembergRef.current();
      }
    };

    const handleMouseEnter = () => {
      map.getCanvas().style.cursor = "pointer";
    };

    const handleMouseLeave = () => {
      map.getCanvas().style.cursor = "";
    };

    const handleStateMove = (event: MapLayerMouseEvent) => {
      const hoveredState = stateHoverFromEvent(event);
      const nextSourceName = hoveredState
        ? (germanyFederalStates.find((state) => state.id === hoveredState.id)
            ?.sourceName ?? null)
        : null;

      if (hoveredStateSourceNameRef.current === nextSourceName) {
        return;
      }

      hoveredStateSourceNameRef.current = nextSourceName;
      onStateHoverRef.current(hoveredState);
      map.setFilter(STATE_HOVER_LAYER_ID, [
        "==",
        ["get", "SHN1NAMN1"],
        nextSourceName ?? "",
      ]);
    };

    const handleStateLeave = () => {
      hoveredStateSourceNameRef.current = null;
      onStateHoverRef.current(null);
      map.setFilter(STATE_HOVER_LAYER_ID, ["==", ["get", "SHN1NAMN1"], ""]);
      map.getCanvas().style.cursor = "";
    };

    const handleSubRegionClick = (event: MapLayerMouseEvent) => {
      const subRegionId = subRegionIdFromEvent(map, event);

      onSelectSubRegionRef.current(subRegionId);
    };

    const handleSubRegionMove = (event: MapLayerMouseEvent) => {
      const nextSubRegionId = subRegionIdFromEvent(map, event);

      if (hoveredSubRegionIdRef.current === nextSubRegionId) {
        return;
      }

      if (hoveredSubRegionIdRef.current) {
        setSubregionHoverState(map, hoveredSubRegionIdRef.current, null);
      }

      hoveredSubRegionIdRef.current = nextSubRegionId;

      if (nextSubRegionId) {
        setSubregionHoverState(map, null, nextSubRegionId);
      }

      onSubRegionHoverRef.current(nextSubRegionId);
    };

    const handleSubRegionLeave = () => {
      if (hoveredSubRegionIdRef.current) {
        setSubregionHoverState(map, hoveredSubRegionIdRef.current, null);
      }

      hoveredSubRegionIdRef.current = null;
      onSubRegionHoverRef.current(null);
      map.getCanvas().style.cursor = "";
    };

    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }));
    map.addControl(
      new maplibregl.AttributionControl({
        compact: true,
      })
    );

    map.on("load", () => {
      map.addSource(COUNTRY_SOURCE_ID, {
        type: "geojson",
        data: "/mock-data/country-dem-availability.geojson",
      });

      map.addLayer({
        id: COUNTRY_LAYER_ID,
        type: "fill-extrusion",
        source: COUNTRY_SOURCE_ID,
        filter: ["==", ["get", "hasHighResolutionDEM"], true],
        paint: {
          "fill-extrusion-color": "#36b37e",
          "fill-extrusion-height": 220000,
          "fill-extrusion-base": 0,
          "fill-extrusion-opacity": 0.82,
        },
      });

      map.addSource(STATE_SOURCE_ID, {
        type: "geojson",
        data: "/mock-data/germany-states.geojson",
      });

      map.addLayer({
        id: STATE_FILL_LAYER_ID,
        type: "fill",
        source: STATE_SOURCE_ID,
        paint: {
          "fill-color": "#e6efeb",
          "fill-opacity": 0.3,
        },
        layout: {
          visibility: "none",
        },
      });

      map.addLayer({
        id: STATE_HOVER_LAYER_ID,
        type: "fill",
        source: STATE_SOURCE_ID,
        paint: {
          "fill-color": "#8fc7ae",
          "fill-opacity": 0.42,
        },
        filter: ["==", ["get", "SHN1NAMN1"], ""],
        layout: {
          visibility: "none",
        },
      });

      map.addLayer({
        id: STATE_SELECTED_LAYER_ID,
        type: "line",
        source: STATE_SOURCE_ID,
        paint: {
          "line-color": "#0b5f46",
          "line-width": 4,
        },
        filter: ["==", ["get", "SHN1NAMN1"], BW_SOURCE_NAME],
        layout: {
          visibility: "none",
        },
      });

      map.addLayer({
        id: STATE_OUTLINE_LAYER_ID,
        type: "line",
        source: STATE_SOURCE_ID,
        paint: {
          "line-color": "#31443b",
          "line-width": 1.4,
        },
        layout: {
          visibility: "none",
        },
      });

      map.addSource(STATE_CUBE_SOURCE_ID, {
        type: "geojson",
        data: createStateCubeFootprints(),
      });

      STATE_CUBE_LAYER_IDS.forEach((layerId, index) => {
        const campaignNumber = index + 1;
        const base = index * cubeLayerThickness;
        const height = (index + 1) * cubeLayerThickness;
        const layerColor = ["#8ad0ad", "#4da37f", "#21765d"][index];

        map.addLayer({
          id: layerId,
          type: "fill-extrusion",
          source: STATE_CUBE_SOURCE_ID,
          filter: [">=", ["get", "campaignCount"], campaignNumber],
          paint: {
            "fill-extrusion-color": layerColor,
            "fill-extrusion-base": base,
            "fill-extrusion-height": height,
            "fill-extrusion-opacity": 0.9,
          },
          layout: {
            visibility: "none",
          },
        });
      });

      map.addSource(SUBREGION_SOURCE_ID, {
        type: "geojson",
        data: emptySubregionCollection as unknown as Parameters<
          maplibregl.GeoJSONSource["setData"]
        >[0],
        promoteId: "sub_region_id",
      });

      map.addLayer({
        id: SUBREGION_FILL_LAYER_ID,
        type: "fill",
        source: SUBREGION_SOURCE_ID,
        paint: {
          "fill-color": "#8fc79f",
          "fill-opacity": 0.62,
        },
        layout: {
          visibility: "none",
        },
      });

      map.addLayer({
        id: SUBREGION_HOVER_LAYER_ID,
        type: "fill",
        source: SUBREGION_SOURCE_ID,
        paint: {
          "fill-color": "#f3c969",
          "fill-opacity": [
            "case",
            ["boolean", ["feature-state", "hover"], false],
            0.5,
            0,
          ],
        },
        layout: {
          visibility: "none",
        },
      });

      map.addLayer({
        id: SUBREGION_SELECTED_LAYER_ID,
        type: "line",
        source: SUBREGION_SOURCE_ID,
        paint: {
          "line-color": "#111f1a",
          "line-width": [
            "case",
            ["boolean", ["feature-state", "selected"], false],
            4,
            0,
          ],
          "line-opacity": [
            "case",
            ["boolean", ["feature-state", "selected"], false],
            1,
            0,
          ],
        },
        layout: {
          visibility: "none",
        },
      });

      map.addLayer({
        id: SUBREGION_OUTLINE_LAYER_ID,
        type: "line",
        source: SUBREGION_SOURCE_ID,
        paint: {
          "line-color": "#ffffff",
          "line-width": 1.6,
        },
        layout: {
          visibility: "none",
        },
      });

      map.addLayer({
        id: SUBREGION_LABEL_LAYER_ID,
        type: "symbol",
        source: SUBREGION_SOURCE_ID,
        layout: {
          "text-field": ["get", "sub_region_id"],
          "text-size": 12,
          "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
          "text-allow-overlap": false,
          "text-padding": 4,
          visibility: "none",
        },
        paint: {
          "text-color": "#10241c",
          "text-halo-color": "#ffffff",
          "text-halo-width": 1.4,
        },
      });

      map.addSource(TILE_EVENT_SOURCE_ID, {
        type: "geojson",
        data: emptyTileEventCollection as unknown as Parameters<
          maplibregl.GeoJSONSource["setData"]
        >[0],
        promoteId: "tile_id",
      });

      map.addLayer({
        id: TILE_EVENT_FILL_LAYER_ID,
        type: "fill",
        source: TILE_EVENT_SOURCE_ID,
        paint: {
          "fill-color": "#1f9ed7",
          "fill-opacity": 0.28,
        },
        layout: {
          visibility: "none",
        },
      });

      map.addLayer({
        id: TILE_EVENT_OUTLINE_LAYER_ID,
        type: "line",
        source: TILE_EVENT_SOURCE_ID,
        paint: {
          "line-color": "#0b5d7a",
          "line-width": 0.9,
          "line-opacity": 0.72,
        },
        layout: {
          visibility: "none",
        },
      });

      map.addSource(SELECTED_TILE_SOURCE_ID, {
        type: "geojson",
        data: emptyTileCollection as unknown as Parameters<
          maplibregl.GeoJSONSource["setData"]
        >[0],
        promoteId: "tile_id",
      });

      map.addLayer({
        id: SELECTED_TILE_FILL_LAYER_ID,
        type: "fill",
        source: SELECTED_TILE_SOURCE_ID,
        paint: {
          "fill-color": "#f3c969",
          "fill-opacity": 0.54,
        },
        layout: {
          visibility: "none",
        },
      });

      map.addLayer({
        id: SELECTED_TILE_OUTLINE_LAYER_ID,
        type: "line",
        source: SELECTED_TILE_SOURCE_ID,
        paint: {
          "line-color": "#111f1a",
          "line-width": 1.2,
          "line-opacity": 0.9,
        },
        layout: {
          visibility: "none",
        },
      });

      map.on("click", COUNTRY_LAYER_ID, handleCubeClick);
      map.on("mouseenter", COUNTRY_LAYER_ID, handleMouseEnter);
      map.on("mouseleave", COUNTRY_LAYER_ID, handleMouseLeave);
      map.on("click", STATE_FILL_LAYER_ID, handleStateClick);
      map.on("mousemove", STATE_FILL_LAYER_ID, handleStateMove);
      map.on("mouseenter", STATE_FILL_LAYER_ID, handleMouseEnter);
      map.on("mouseleave", STATE_FILL_LAYER_ID, handleStateLeave);
      map.on("click", SUBREGION_FILL_LAYER_ID, handleSubRegionClick);
      map.on("mousemove", SUBREGION_FILL_LAYER_ID, handleSubRegionMove);
      map.on("mouseenter", SUBREGION_FILL_LAYER_ID, handleMouseEnter);
      map.on("mouseleave", SUBREGION_FILL_LAYER_ID, handleSubRegionLeave);

      loadedRef.current = true;
      setSubregionSourceData(map, subregionsGeoJsonRef.current);
      setTileEventSourceData(map, tileEventGeoJsonRef.current);
      setSelectedTileSourceData(map, selectedTilesGeoJsonRef.current);
      setSubregionFillColor(
        map,
        subregionsGeoJsonRef.current,
        subregionColorModeRef.current
      );
      setSubregionAvailabilityFocus(
        map,
        availabilityFocusRef.current,
        selectedSubRegionIdRef.current
      );
      setMapForLevel(map, levelRef.current, subregionViewModeRef.current);
      resizeTimeoutRef.current = window.setTimeout(() => {
        map.resize();
        resizeTimeoutRef.current = null;
      }, 120);
    });

    return () => {
      if (resizeTimeoutRef.current !== null) {
        window.clearTimeout(resizeTimeoutRef.current);
      }
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;

    if (!map || !loadedRef.current) {
      return;
    }

    if (!isSubregionLevel(level)) {
      setSubregionSourceData(map, emptySubregionCollection);
      setTileEventSourceData(map, emptyTileEventCollection);
      setSelectedTileSourceData(map, emptyTileCollection);
      hoveredSubRegionIdRef.current = null;
      selectedSubRegionIdRef.current = null;
      onSubRegionHoverRef.current(null);
    }

    setMapForLevel(map, level, subregionViewModeRef.current);
  }, [level]);

  useEffect(() => {
    const map = mapRef.current;

    if (!map || !loadedRef.current) {
      return;
    }

    setMapForLevel(map, levelRef.current, subregionViewMode);
  }, [subregionViewMode]);

  useEffect(() => {
    const map = mapRef.current;

    if (!map || !loadedRef.current) {
      return;
    }

    setSubregionSourceData(map, subregionsGeoJson);
    setSubregionFillColor(map, subregionsGeoJson, subregionColorModeRef.current);
    setSubregionAvailabilityFocus(
      map,
      availabilityFocusRef.current,
      selectedSubRegionIdRef.current
    );

    if (isSubregionLevel(levelRef.current) && subregionsGeoJson.features.length > 0) {
      fitToSubregionData(map, subregionsGeoJson);
    }
  }, [subregionsGeoJson]);

  useEffect(() => {
    const map = mapRef.current;

    if (!map || !loadedRef.current) {
      return;
    }

    setSelectedTileSourceData(map, selectedTilesGeoJson);

    if (map.getLayer(SUBREGION_SELECTED_LAYER_ID)) {
      map.setLayoutProperty(
        SUBREGION_SELECTED_LAYER_ID,
        "visibility",
        selectedTilesGeoJson.features.length > 0 ? "none" : "visible"
      );
    }

    if (
      isSubregionLevel(levelRef.current) &&
      selectedTilesGeoJson.features.length > 0
    ) {
      fitToSelectedTileData(map, selectedTilesGeoJson);
    }
  }, [selectedTilesGeoJson]);

  useEffect(() => {
    const map = mapRef.current;

    if (!map || !loadedRef.current) {
      return;
    }

    setSubregionFillColor(map, subregionsGeoJsonRef.current, subregionColorMode);
  }, [subregionColorMode]);

  useEffect(() => {
    const map = mapRef.current;

    if (!map || !loadedRef.current) {
      return;
    }

    setSubregionAvailabilityFocus(
      map,
      availabilityFocus,
      selectedSubRegionIdRef.current
    );
  }, [availabilityFocus]);

  useEffect(() => {
    const map = mapRef.current;

    if (!map || !loadedRef.current) {
      return;
    }

    setTileEventSourceData(map, tileEventGeoJson);
  }, [tileEventGeoJson]);

  useEffect(() => {
    const map = mapRef.current;

    if (!map || !loadedRef.current) {
      return;
    }

    if (hoveredSubRegionIdRef.current === hoveredSubRegionId) {
      return;
    }

    setSubregionHoverState(
      map,
      hoveredSubRegionIdRef.current,
      hoveredSubRegionId
    );
    hoveredSubRegionIdRef.current = hoveredSubRegionId;
  }, [hoveredSubRegionId]);

  useEffect(() => {
    const map = mapRef.current;

    if (
      !map ||
      !loadedRef.current ||
      !map.getLayer(SUBREGION_SELECTED_LAYER_ID)
    ) {
      return;
    }

    if (selectedSubRegionIdRef.current === selectedSubRegionId) {
      return;
    }

    if (selectedSubRegionIdRef.current) {
      map.setFeatureState(
        {
          source: SUBREGION_SOURCE_ID,
          id: selectedSubRegionIdRef.current,
        },
        { selected: false }
      );
    }

    selectedSubRegionIdRef.current = selectedSubRegionId;

    if (selectedSubRegionId) {
      map.setFeatureState(
        {
          source: SUBREGION_SOURCE_ID,
          id: selectedSubRegionId,
        },
        { selected: true }
      );
    }

    setSubregionAvailabilityFocus(
      map,
      availabilityFocusRef.current,
      selectedSubRegionId
    );
  }, [selectedSubRegionId]);

  return <div ref={containerRef} className="map-container" />;
}
