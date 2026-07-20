import { useCallback, useEffect, useRef } from "react";
import {
  Cartesian3,
  Color,
  ColorMaterialProperty,
  ConstantProperty,
  defined,
  Entity,
  GeoJsonDataSource,
  HorizontalOrigin,
  Ion,
  JulianDate,
  LabelStyle,
  Math as CesiumMath,
  NearFarScalar,
  OpenStreetMapImageryProvider,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
  VerticalOrigin,
  Viewer,
} from "cesium";
import "cesium/Build/Cesium/Widgets/widgets.css";
import { bwSubregionById, bwSubregions } from "../data/bwSubregions";
import { stateCubeMetadata } from "../data/stateCubeMetadata";
import type { FederalStateHover, HierarchyLevel } from "../types/dem";

interface CesiumMapViewProps {
  level: HierarchyLevel;
  onSelectGermany: () => void;
  onSelectBadenWuerttemberg: () => void;
  onStateHover: (state: FederalStateHover | null) => void;
  hoveredSubregionId: string | null;
  selectedSubregionId: string | null;
  onSubRegionHover: (subregionId: string | null) => void;
  onSelectSubRegion: (subregionId: string | null) => void;
}

interface CountryBoxDefinition {
  id: string;
  name: string;
  center: [number, number];
}

const europeCamera = Cartesian3.fromDegrees(8.5, 49.5, 4_600_000);
const germanyCamera = Cartesian3.fromDegrees(10.4, 51.1, 1_650_000);
const badenWuerttembergCamera = Cartesian3.fromDegrees(9.05, 48.62, 560_000);
const countryBoxDimensions = new Cartesian3(180_000, 180_000, 180_000);
const countryBoxCenterHeight = 120_000;
const STATE_CUBE_WIDTH_METERS = 55_000;
const STATE_CUBE_DEPTH_METERS = 55_000;
const STATE_LAYER_HEIGHT_METERS = 32_000;
const STATE_CUBE_BASE_HEIGHT_METERS = 15_000;
const SUBREGION_POLYGON_HEIGHT_METERS = 2_200;
const SUBREGION_LABEL_HEIGHT_METERS = 42_000;
const BADEN_WUERTTEMBERG_SOURCE_NAME = "Baden_W_rttemberg".replace(
  "_",
  "-"
);
const stateFillColor = Color.fromCssColorString("#3c7f74").withAlpha(0.16);
const stateHoverColor = Color.fromCssColorString("#79b99c").withAlpha(0.34);
const stateSelectedColor = Color.fromCssColorString("#37a278").withAlpha(0.44);
const stateDimmedColor = Color.fromCssColorString("#80908a").withAlpha(0.08);
const stateOutlineColor = Color.fromCssColorString("#1d3c35").withAlpha(0.72);
const stateDimmedOutlineColor =
  Color.fromCssColorString("#5c6a65").withAlpha(0.28);
const subregionSignatureColors = new Map([
  ["111", Color.fromCssColorString("#2f9e78").withAlpha(0.58)],
  ["110", Color.fromCssColorString("#5a9fd8").withAlpha(0.58)],
]);
const subregionHoverColor = Color.fromCssColorString("#f3c969").withAlpha(0.5);
const subregionSelectedColor =
  Color.fromCssColorString("#20332c").withAlpha(0.72);
const subregionOutlineColor = Color.WHITE.withAlpha(0.9);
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
      heading: CesiumMath.toRadians(-8),
      pitch: CesiumMath.toRadians(-63),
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

function getSubregionId(entity: Entity) {
  const id =
    getEntityStringProperty(entity, "subregionId") ??
    getEntityStringProperty(entity, "id");

  return id && bwSubregionById.has(id) ? id : null;
}

function getStateHover(sourceName: string): FederalStateHover {
  const stateCube = stateCubeBySourceName.get(sourceName);

  return {
    id: stateCube?.stateId ?? sourceName,
    name:
      stateCube?.stateName ??
      stateDisplayNameBySourceName.get(sourceName) ??
      sourceName,
    mockCampaignCount: stateCube?.layerCount ?? 0,
  };
}

function getSubregionColor(subregionId: string | null) {
  const subregion = subregionId ? bwSubregionById.get(subregionId) : null;

  return (
    subregionSignatureColors.get(subregion?.temporalSignature ?? "") ??
    Color.fromCssColorString("#9aa8a0").withAlpha(0.54)
  );
}

function isSubregionSceneLevel(level: HierarchyLevel) {
  return level === "subregion" || level === "terrain";
}

function createSubregionLabels(viewer: Viewer) {
  return bwSubregions.map((subregion) =>
    viewer.entities.add({
      id: `subregion-label-${subregion.id}`,
      name: `${subregion.id} label`,
      position: Cartesian3.fromDegrees(
        subregion.labelCenter[0],
        subregion.labelCenter[1],
        SUBREGION_LABEL_HEIGHT_METERS
      ),
      properties: {
        subregionId: subregion.id,
        symbolRole: "subregion_label",
      },
      label: {
        text: subregion.id.replace("BW-SR-", "SR"),
        font: "700 15px Inter, sans-serif",
        fillColor: Color.WHITE,
        outlineColor: Color.fromCssColorString("#12231d"),
        outlineWidth: 3,
        style: LabelStyle.FILL_AND_OUTLINE,
        horizontalOrigin: HorizontalOrigin.CENTER,
        verticalOrigin: VerticalOrigin.CENTER,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        distanceDisplayCondition: undefined,
        scaleByDistance: new NearFarScalar(400_000, 1.1, 1_200_000, 0.72),
      },
      show: false,
    })
  );
}

function loadStateBoundary() {
  return GeoJsonDataSource.load("/mock-data/germany-states.geojson", {
    clampToGround: false,
    fill: stateFillColor,
    stroke: stateOutlineColor,
    strokeWidth: 2,
  });
}

function loadSubregions() {
  return GeoJsonDataSource.load("/mock-data/bw-subregions.geojson", {
    clampToGround: false,
    fill: Color.fromCssColorString("#9aa8a0").withAlpha(0.54),
    stroke: subregionOutlineColor,
    strokeWidth: 2,
  });
}

export default function CesiumMapView({
  level,
  onSelectGermany,
  onSelectBadenWuerttemberg,
  onStateHover,
  hoveredSubregionId,
  selectedSubregionId,
  onSubRegionHover,
  onSelectSubRegion,
}: CesiumMapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<Viewer | null>(null);
  const handlerRef = useRef<ScreenSpaceEventHandler | null>(null);
  const germanyStatesDataSourceRef = useRef<GeoJsonDataSource | null>(null);
  const bwSubregionsDataSourceRef = useRef<GeoJsonDataSource | null>(null);
  const countryEntityRefs = useRef<Entity[]>([]);
  const stateCubeEntityRefs = useRef<Entity[]>([]);
  const stateEntityRefs = useRef<Entity[]>([]);
  const subregionEntityRefs = useRef<Entity[]>([]);
  const subregionLabelRefs = useRef<Entity[]>([]);
  const onSelectGermanyRef = useRef(onSelectGermany);
  const onSelectBadenWuerttembergRef = useRef(onSelectBadenWuerttemberg);
  const onStateHoverRef = useRef(onStateHover);
  const onSubRegionHoverRef = useRef(onSubRegionHover);
  const onSelectSubRegionRef = useRef(onSelectSubRegion);
  const levelRef = useRef(level);
  const hoveredStateSourceNameRef = useRef<string | null>(null);
  const selectedStateSourceNameRef = useRef<string | null>(null);
  const hoveredSubregionIdRef = useRef<string | null>(hoveredSubregionId);
  const selectedSubregionIdRef = useRef<string | null>(selectedSubregionId);

  useEffect(() => {
    onSelectGermanyRef.current = onSelectGermany;
    onSelectBadenWuerttembergRef.current = onSelectBadenWuerttemberg;
    onStateHoverRef.current = onStateHover;
    onSubRegionHoverRef.current = onSubRegionHover;
    onSelectSubRegionRef.current = onSelectSubRegion;
  }, [
    onSelectGermany,
    onSelectBadenWuerttemberg,
    onStateHover,
    onSubRegionHover,
    onSelectSubRegion,
  ]);

  const styleStateEntities = useCallback(() => {
    stateEntityRefs.current.forEach((entity) => {
      if (!entity.polygon) {
        return;
      }

      const sourceName = getStateSourceName(entity);
      const isBadenWuerttemberg = sourceName === BADEN_WUERTTEMBERG_SOURCE_NAME;
      const isSubRegionLevel = isSubregionSceneLevel(levelRef.current);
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

  const styleSubregion = useCallback((entity: Entity) => {
    if (!entity.polygon) {
      return;
    }

    const subregionId = getSubregionId(entity);
    const isSelected = subregionId === selectedSubregionIdRef.current;
    const isHovered = subregionId === hoveredSubregionIdRef.current;

    entity.polygon.height = new ConstantProperty(SUBREGION_POLYGON_HEIGHT_METERS);
    entity.polygon.extrudedHeight = undefined;
    entity.polygon.outline = new ConstantProperty(true);
    entity.polygon.material = new ColorMaterialProperty(
      isSelected
        ? subregionSelectedColor
        : isHovered
          ? subregionHoverColor
          : getSubregionColor(subregionId)
    );
    entity.polygon.outlineColor = new ConstantProperty(
      isSelected ? Color.fromCssColorString("#111f1a") : subregionOutlineColor
    );
  }, []);

  const styleSubregionEntities = useCallback(() => {
    subregionEntityRefs.current.forEach(styleSubregion);
    subregionLabelRefs.current.forEach((entity) => {
      if (!entity.label) {
        return;
      }

      const subregionId = getSubregionId(entity);
      const isSelected = subregionId === selectedSubregionIdRef.current;

      entity.label.fillColor = new ConstantProperty(
        isSelected ? Color.fromCssColorString("#f5d26d") : Color.WHITE
      );
    });
  }, [styleSubregion]);

  const selectSubregion = useCallback(
    (subregionId: string | null) => {
      selectedSubregionIdRef.current = subregionId;
      onSelectSubRegionRef.current(subregionId);
      styleSubregionEntities();
    },
    [styleSubregionEntities]
  );

  const clearSubregionSelection = useCallback(() => {
    selectSubregion(null);
  }, [selectSubregion]);

  const cleanupSubregionLayer = useCallback(() => {
    hoveredSubregionIdRef.current = null;
    selectedSubregionIdRef.current = null;
    onSubRegionHoverRef.current(null);
    subregionEntityRefs.current.forEach((entity) => {
      entity.show = false;
    });
    subregionLabelRefs.current.forEach((entity) => {
      entity.show = false;
    });
    if (bwSubregionsDataSourceRef.current) {
      bwSubregionsDataSourceRef.current.show = false;
    }
  }, []);

  const syncSceneToLevel = useCallback(
    (viewer: Viewer, nextLevel: HierarchyLevel) => {
      const showCountryBoxes = nextLevel === "country";
      const showStateBoundaries = nextLevel !== "country";
      const showStateCubes = nextLevel === "state";
      const showSubregions = isSubregionSceneLevel(nextLevel);

      countryEntityRefs.current.forEach((entity) => {
        entity.show = showCountryBoxes;
      });

      if (germanyStatesDataSourceRef.current) {
        germanyStatesDataSourceRef.current.show = showStateBoundaries;
      }

      if (bwSubregionsDataSourceRef.current) {
        bwSubregionsDataSourceRef.current.show = showSubregions;
      }

      stateCubeEntityRefs.current.forEach((entity) => {
        entity.show = showStateCubes;
      });

      subregionEntityRefs.current.forEach((entity) => {
        entity.show = showSubregions;
      });

      subregionLabelRefs.current.forEach((entity) => {
        entity.show = showSubregions;
      });

      if (!showSubregions) {
        cleanupSubregionLayer();
      }

      if (nextLevel === "country") {
        selectedStateSourceNameRef.current = null;
        hoveredStateSourceNameRef.current = null;
        onStateHoverRef.current(null);
        flyToEurope(viewer);
      } else if (nextLevel === "state") {
        selectedStateSourceNameRef.current = null;
        flyToGermany(viewer);
      } else {
        selectedStateSourceNameRef.current = BADEN_WUERTTEMBERG_SOURCE_NAME;
        hoveredStateSourceNameRef.current = null;
        onStateHoverRef.current(getStateHover(BADEN_WUERTTEMBERG_SOURCE_NAME));
        flyToBadenWuerttemberg(viewer);
      }

      styleStateEntities();
      styleSubregionEntities();
    },
    [cleanupSubregionLayer, styleStateEntities, styleSubregionEntities]
  );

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

    subregionLabelRefs.current = createSubregionLabels(viewer);

    let isDisposed = false;
    loadStateBoundary().then((dataSource) => {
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

    loadSubregions().then((dataSource) => {
      if (isDisposed) {
        dataSource.entities.removeAll();
        return;
      }

      dataSource.show = false;
      bwSubregionsDataSourceRef.current = dataSource;
      viewer.dataSources.add(dataSource);
      subregionEntityRefs.current = dataSource.entities.values;
      subregionEntityRefs.current.forEach((entity) => {
        const subregionId = getSubregionId(entity);
        if (subregionId) {
          entity.properties?.addProperty?.("subregionId", subregionId);
        }
        styleSubregion(entity);
      });

      syncSceneToLevel(viewer, levelRef.current);
    });

    const handler = new ScreenSpaceEventHandler(viewer.scene.canvas);
    handler.setInputAction((movement: ScreenSpaceEventHandler.PositionedEvent) => {
      const picked = viewer.scene.pick(movement.position);
      const pickedEntity =
        defined(picked) && picked.id instanceof Entity ? picked.id : null;

      if (!pickedEntity) {
        if (isSubregionSceneLevel(levelRef.current)) {
          clearSubregionSelection();
        }
        return;
      }

      const countryId = getEntityStringProperty(pickedEntity, "countryId");
      if (countryId === "DE") {
        onSelectGermanyRef.current();
        return;
      }

      const subregionId = getSubregionId(pickedEntity);
      if (isSubregionSceneLevel(levelRef.current) && subregionId) {
        selectSubregion(subregionId);
        return;
      }

      const sourceName = getStateSourceName(pickedEntity);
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
      const pickedEntity =
        defined(picked) && picked.id instanceof Entity ? picked.id : null;
      const subregionId = pickedEntity ? getSubregionId(pickedEntity) : null;
      const sourceName = pickedEntity ? getStateSourceName(pickedEntity) : null;
      const hoverableSubregion =
        isSubregionSceneLevel(levelRef.current) && subregionId
          ? subregionId
          : null;
      const hoverableState =
        levelRef.current !== "country" && !hoverableSubregion && sourceName
          ? sourceName
          : null;

      if (hoverableSubregion !== hoveredSubregionIdRef.current) {
        hoveredSubregionIdRef.current = hoverableSubregion;
        onSubRegionHoverRef.current(hoverableSubregion);
        styleSubregionEntities();
      }

      if (hoverableState !== hoveredStateSourceNameRef.current) {
        hoveredStateSourceNameRef.current = hoverableState;
        onStateHoverRef.current(
          hoverableState ? getStateHover(hoverableState) : null
        );
        styleStateEntities();
      }

      viewer.scene.canvas.style.cursor =
        hoverableSubregion || hoverableState ? "pointer" : "";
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
      subregionEntityRefs.current = [];
      subregionLabelRefs.current = [];
      germanyStatesDataSourceRef.current = null;
      bwSubregionsDataSourceRef.current = null;
      viewer.destroy();
      viewerRef.current = null;
    };
  }, [
    clearSubregionSelection,
    selectSubregion,
    styleStateEntities,
    styleSubregion,
    styleSubregionEntities,
    syncSceneToLevel,
  ]);

  useEffect(() => {
    const viewer = viewerRef.current;
    levelRef.current = level;
    if (!viewer) {
      return;
    }

    syncSceneToLevel(viewer, level);
  }, [level, syncSceneToLevel]);

  useEffect(() => {
    hoveredSubregionIdRef.current = hoveredSubregionId;
    styleSubregionEntities();
  }, [hoveredSubregionId, styleSubregionEntities]);

  useEffect(() => {
    selectedSubregionIdRef.current = selectedSubregionId;
    styleSubregionEntities();
  }, [selectedSubregionId, styleSubregionEntities]);

  return (
    <div
      ref={containerRef}
      className="map-container cesium-map-container"
      aria-label="Cesium globe showing hierarchical DEM availability"
    />
  );
}
