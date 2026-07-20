import { useCallback, useEffect, useRef } from "react";
import {
  Cartesian3,
  Color,
  ColorMaterialProperty,
  ConstantProperty,
  defined,
  Entity,
  GeoJsonDataSource,
  Ion,
  JulianDate,
  Math as CesiumMath,
  OpenStreetMapImageryProvider,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
  Viewer,
} from "cesium";
import "cesium/Build/Cesium/Widgets/widgets.css";
import { stateCubeMetadata } from "../data/stateCubeMetadata";
import type { HierarchyLevel } from "../types/dem";
import type { FederalStateHover } from "../types/dem";

interface CesiumMapViewProps {
  level: HierarchyLevel;
  onSelectGermany: () => void;
  onSelectBadenWuerttemberg: () => void;
  onStateHover: (state: FederalStateHover | null) => void;
}

interface CountryBoxDefinition {
  id: string;
  name: string;
  center: [number, number];
}

const europeCamera = Cartesian3.fromDegrees(8.5, 49.5, 4_600_000);
const germanyCamera = Cartesian3.fromDegrees(10.4, 51.1, 1_650_000);
const badenWuerttembergCamera = Cartesian3.fromDegrees(9.05, 48.62, 520_000);
const countryBoxDimensions = new Cartesian3(180_000, 180_000, 180_000);
const countryBoxCenterHeight = 120_000;
const STATE_CUBE_WIDTH_METERS = 55_000;
const STATE_CUBE_DEPTH_METERS = 55_000;
const STATE_LAYER_HEIGHT_METERS = 32_000;
const STATE_CUBE_BASE_HEIGHT_METERS = 15_000;
const BADEN_WUERTTEMBERG_SOURCE_NAME = "Baden-W_rttemberg";
const stateFillColor = Color.fromCssColorString("#3c7f74").withAlpha(0.16);
const stateHoverColor = Color.fromCssColorString("#79b99c").withAlpha(0.34);
const stateSelectedColor = Color.fromCssColorString("#37a278").withAlpha(0.44);
const stateDimmedColor = Color.fromCssColorString("#80908a").withAlpha(0.08);
const stateOutlineColor = Color.fromCssColorString("#1d3c35").withAlpha(0.72);
const stateDimmedOutlineColor = Color.fromCssColorString("#5c6a65").withAlpha(0.28);
const campaignLayerColors = [
  Color.fromCssColorString("#7fd3aa").withAlpha(0.86),
  Color.fromCssColorString("#40ad84").withAlpha(0.86),
  Color.fromCssColorString("#1f7f63").withAlpha(0.86),
];

const countryBoxes: CountryBoxDefinition[] = [
  {
    id: "DE",
    name: "Germany",
    center: [10.4515, 51.1657],
  },
  {
    id: "NL",
    name: "Netherlands",
    center: [5.2913, 52.1326],
  },
  {
    id: "ES",
    name: "Spain",
    center: [-3.7492, 40.4637],
  },
];

const stateCubeBySourceName = new Map(
  stateCubeMetadata.map((stateCube) => [stateCube.sourceName, stateCube])
);

const stateDisplayNameBySourceName = new Map<string, string>([
  ["Baden-W_rttemberg", "Baden-Wuerttemberg"],
  ["Rheinland - Pfalz", "Rheinland-Pfalz"],
  ["Thhringen", "Thueringen"],
]);

function flyToEurope(viewer: Viewer, duration = 1.1) {
  viewer.camera.flyTo({
    destination: europeCamera,
    orientation: {
      heading: 0,
      pitch: CesiumMath.toRadians(-72),
      roll: 0,
    },
    duration,
  });
}

function flyToGermany(viewer: Viewer, duration = 1) {
  viewer.camera.flyTo({
    destination: germanyCamera,
    orientation: {
      heading: 0,
      pitch: CesiumMath.toRadians(-68),
      roll: 0,
    },
    duration,
  });
}

function flyToBadenWuerttemberg(viewer: Viewer, duration = 1) {
  viewer.camera.flyTo({
    destination: badenWuerttembergCamera,
    orientation: {
      heading: 0,
      pitch: CesiumMath.toRadians(-67),
      roll: 0,
    },
    duration,
  });
}

function getEntityProperties(entity: Entity) {
  return entity.properties?.getValue(JulianDate.now()) as
    | Record<string, unknown>
    | undefined;
}

function getEntityStringProperty(entity: Entity, propertyName: string) {
  const value = getEntityProperties(entity)?.[propertyName];
  return typeof value === "string" ? value : null;
}

function getStateSourceName(entity: Entity) {
  return (
    getEntityStringProperty(entity, "stateSourceName") ??
    getEntityStringProperty(entity, "SHN1NAMN1")
  );
}

function getStateHover(sourceName: string): FederalStateHover {
  const stateCube = stateCubeBySourceName.get(sourceName);

  return {
    id: stateCube?.stateId ?? sourceName,
    name: stateCube?.stateName ?? stateDisplayNameBySourceName.get(sourceName) ?? sourceName,
    mockCampaignCount: stateCube?.layerCount ?? 0,
  };
}

export default function CesiumMapView({
  level,
  onSelectGermany,
  onSelectBadenWuerttemberg,
  onStateHover,
}: CesiumMapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<Viewer | null>(null);
  const handlerRef = useRef<ScreenSpaceEventHandler | null>(null);
  const germanyStatesDataSourceRef = useRef<GeoJsonDataSource | null>(null);
  const countryEntityRefs = useRef<Entity[]>([]);
  const stateCubeEntityRefs = useRef<Entity[]>([]);
  const stateEntityRefs = useRef<Entity[]>([]);
  const onSelectGermanyRef = useRef(onSelectGermany);
  const onSelectBadenWuerttembergRef = useRef(onSelectBadenWuerttemberg);
  const onStateHoverRef = useRef(onStateHover);
  const levelRef = useRef(level);
  const hoveredStateSourceNameRef = useRef<string | null>(null);
  const selectedStateSourceNameRef = useRef<string | null>(null);

  useEffect(() => {
    onSelectGermanyRef.current = onSelectGermany;
    onSelectBadenWuerttembergRef.current = onSelectBadenWuerttemberg;
    onStateHoverRef.current = onStateHover;
  }, [onSelectGermany, onSelectBadenWuerttemberg, onStateHover]);

  const styleStateEntities = useCallback(() => {
    stateEntityRefs.current.forEach((entity) => {
      if (!entity.polygon) {
        return;
      }

      const sourceName = getStateSourceName(entity);
      const isBadenWuerttemberg = sourceName === BADEN_WUERTTEMBERG_SOURCE_NAME;
      const isSubRegionLevel = levelRef.current === "bw-subregions";
      const isSelected = sourceName === selectedStateSourceNameRef.current;
      const isHovered = sourceName === hoveredStateSourceNameRef.current;
      const materialColor =
        isSubRegionLevel && !isBadenWuerttemberg
          ? stateDimmedColor
          : isSubRegionLevel && isBadenWuerttemberg
            ? stateSelectedColor
            : isSelected
              ? stateSelectedColor
              : isHovered
                ? stateHoverColor
                : stateFillColor;
      const outlineColor =
        isSubRegionLevel && !isBadenWuerttemberg
          ? stateDimmedOutlineColor
          : stateOutlineColor;

      entity.polygon.outline = new ConstantProperty(true);
      entity.polygon.material = new ColorMaterialProperty(materialColor);
      entity.polygon.outlineColor = new ConstantProperty(outlineColor);
    });
  }, []);

  const syncSceneToLevel = useCallback((viewer: Viewer, nextLevel: HierarchyLevel) => {
    const showCountryBoxes = nextLevel === "country";
    const showStateBoundaries = nextLevel !== "country";
    const showStateCubes = nextLevel === "germany-states";

    countryEntityRefs.current.forEach((entity) => {
      entity.show = showCountryBoxes;
    });

    if (germanyStatesDataSourceRef.current) {
      germanyStatesDataSourceRef.current.show = showStateBoundaries;
    }

    stateCubeEntityRefs.current.forEach((entity) => {
      entity.show = showStateCubes;
    });

    if (nextLevel === "country") {
      selectedStateSourceNameRef.current = null;
      hoveredStateSourceNameRef.current = null;
      onStateHoverRef.current(null);
      flyToEurope(viewer);
    } else if (nextLevel === "germany-states") {
      selectedStateSourceNameRef.current = null;
      flyToGermany(viewer);
    } else {
      selectedStateSourceNameRef.current = BADEN_WUERTTEMBERG_SOURCE_NAME;
      hoveredStateSourceNameRef.current = null;
      onStateHoverRef.current(getStateHover(BADEN_WUERTTEMBERG_SOURCE_NAME));
      flyToBadenWuerttemberg(viewer);
    }

    styleStateEntities();
  }, [styleStateEntities]);

  useEffect(() => {
    if (!containerRef.current || viewerRef.current) {
      return;
    }

    Ion.defaultAccessToken = "";

    const viewer = new Viewer(containerRef.current, {
      animation: false,
      baseLayer: false,
      baseLayerPicker: false,
      fullscreenButton: false,
      geocoder: false,
      homeButton: false,
      infoBox: false,
      navigationHelpButton: false,
      sceneModePicker: false,
      selectionIndicator: false,
      timeline: false,
    });

    viewerRef.current = viewer;
    viewer.scene.globe.depthTestAgainstTerrain = false;
    viewer.imageryLayers.addImageryProvider(
      new OpenStreetMapImageryProvider({
        url: "https://tile.openstreetmap.org/",
      })
    );

    countryEntityRefs.current = countryBoxes.map((country) =>
      viewer.entities.add({
        id: `country-dem-box-${country.id}`,
        name: country.name,
        position: Cartesian3.fromDegrees(
          country.center[0],
          country.center[1],
          countryBoxCenterHeight
        ),
        properties: {
          countryId: country.id,
          symbolRole: "binary_dem_availability",
        },
        box: {
          dimensions: countryBoxDimensions,
          material: Color.fromCssColorString("#2f9e78").withAlpha(0.78),
          outline: true,
          outlineColor: Color.WHITE.withAlpha(0.9),
        },
      })
    );

    stateCubeEntityRefs.current = stateCubeMetadata.flatMap((stateCube) =>
      stateCube.campaignIds.map((campaignId, layerIndex) =>
        viewer.entities.add({
          id: `state-dem-cube-${stateCube.stateId}-${campaignId}`,
          name: `${stateCube.stateName} ${campaignId}`,
          position: Cartesian3.fromDegrees(
            stateCube.center[0],
            stateCube.center[1],
            STATE_CUBE_BASE_HEIGHT_METERS +
              layerIndex * STATE_LAYER_HEIGHT_METERS +
              STATE_LAYER_HEIGHT_METERS / 2
          ),
          properties: {
            stateId: stateCube.stateId,
            stateSourceName: stateCube.sourceName,
            stateName: stateCube.stateName,
            campaignId,
            layerIndex,
            symbolRole: "state_campaign_layer",
          },
          box: {
            dimensions: new Cartesian3(
              STATE_CUBE_WIDTH_METERS,
              STATE_CUBE_DEPTH_METERS,
              STATE_LAYER_HEIGHT_METERS
            ),
            material:
              campaignLayerColors[layerIndex] ??
              campaignLayerColors[campaignLayerColors.length - 1],
            outline: true,
            outlineColor: Color.WHITE.withAlpha(0.88),
          },
          show: false,
        })
      )
    );

    let isDisposed = false;
    GeoJsonDataSource.load("/mock-data/germany-states.geojson", {
      clampToGround: false,
      fill: stateFillColor,
      stroke: stateOutlineColor,
      strokeWidth: 2,
    }).then((dataSource) => {
      if (isDisposed) {
        dataSource.entities.removeAll();
        return;
      }

      dataSource.show = false;
      germanyStatesDataSourceRef.current = dataSource;
      viewer.dataSources.add(dataSource);
      stateEntityRefs.current = dataSource.entities.values;

      stateEntityRefs.current.forEach((entity) => {
        if (entity.polygon) {
          entity.polygon.height = new ConstantProperty(0);
          entity.polygon.extrudedHeight = undefined;
          entity.polygon.outline = new ConstantProperty(true);
        }
      });

      syncSceneToLevel(viewer, levelRef.current);
    });

    const handler = new ScreenSpaceEventHandler(viewer.scene.canvas);
    handler.setInputAction((movement: ScreenSpaceEventHandler.PositionedEvent) => {
      const picked = viewer.scene.pick(movement.position);

      if (!defined(picked) || !(picked.id instanceof Entity)) {
        return;
      }

      const countryId = getEntityStringProperty(picked.id, "countryId");
      if (countryId === "DE") {
        onSelectGermanyRef.current();
        return;
      }

      const sourceName = getStateSourceName(picked.id);
      if (!sourceName || levelRef.current === "country") {
        return;
      }

      if (sourceName === BADEN_WUERTTEMBERG_SOURCE_NAME) {
        onSelectBadenWuerttembergRef.current();
        return;
      }

      selectedStateSourceNameRef.current = sourceName;
      onStateHoverRef.current(getStateHover(sourceName));
      styleStateEntities();
    }, ScreenSpaceEventType.LEFT_CLICK);

    handler.setInputAction((movement: ScreenSpaceEventHandler.MotionEvent) => {
      const picked = viewer.scene.pick(movement.endPosition);
      const pickedEntity = defined(picked) && picked.id instanceof Entity
        ? picked.id
        : null;
      const sourceName = pickedEntity ? getStateSourceName(pickedEntity) : null;
      const hoverableState =
        levelRef.current !== "country" && sourceName ? sourceName : null;

      if (hoverableState === hoveredStateSourceNameRef.current) {
        return;
      }

      hoveredStateSourceNameRef.current = hoverableState;
      viewer.scene.canvas.style.cursor = hoverableState ? "pointer" : "";
      onStateHoverRef.current(hoverableState ? getStateHover(hoverableState) : null);
      styleStateEntities();
    }, ScreenSpaceEventType.MOUSE_MOVE);

    handlerRef.current = handler;

    flyToEurope(viewer, 0);

    const resizeTimer = window.setTimeout(() => {
      viewer.resize();
    }, 100);

    return () => {
      isDisposed = true;
      window.clearTimeout(resizeTimer);
      handler.destroy();
      handlerRef.current = null;
      countryEntityRefs.current = [];
      stateCubeEntityRefs.current = [];
      stateEntityRefs.current = [];
      germanyStatesDataSourceRef.current = null;
      viewer.destroy();
      viewerRef.current = null;
    };
  }, [syncSceneToLevel, styleStateEntities]);

  useEffect(() => {
    const viewer = viewerRef.current;
    levelRef.current = level;
    if (!viewer) {
      return;
    }

    syncSceneToLevel(viewer, level);
  }, [level, syncSceneToLevel]);

  return (
    <div
      ref={containerRef}
      className="map-container cesium-map-container"
      aria-label="Cesium globe showing symbolic DEM availability cubes"
    />
  );
}
