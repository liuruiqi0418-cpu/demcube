import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DEFAULT_DATABASE_MODEL_TYPE,
  fetchSparseCube,
  fetchModelSubregions,
  fetchSubregionDatasets,
  fetchSubregionLineage,
  fetchSubregionTiles,
  fetchTileEvents,
  fetchImportEvents,
  fetchImportEventTiles,
  summarizeDatasetLinks,
} from "./api/subregions";
import AppHeader from "./components/AppHeader";
import InformationPanel from "./components/InformationPanel";
import MapView from "./components/MapView";
import MapTimeSlider from "./components/MapTimeSlider";
import NavigationBreadcrumb from "./components/NavigationBreadcrumb";
import SparseCubeView from "./components/SparseCubeView";
import { getAreaConfig } from "./data/areaConfig";
import BadenWuerttembergSubregionsView from "./views/BadenWuerttembergSubregionsView";
import CountryOverview from "./views/CountryOverview";
import GermanyStatesView from "./views/GermanyStatesView";
import type {
  AvailabilityFocus,
  AreaId,
  DatabaseSubregionFeatureCollection,
  DatasetLoadStatus,
  DatasetSummary,
  DatabaseModelType,
  FederalStateHover,
  SparseCubeResponse,
  SparseCubeVoxel,
  SubregionMapColorMode,
  SubregionTileFeatureCollection,
  TileEventFeatureCollection,
  SubregionLineageResponse,
  SubregionViewMode,
  SubregionLoadStatus,
  TimelineEvent,
  ImportEventsResponse,
  ViewState,
} from "./types/dem";

const startInLeeds = new URLSearchParams(window.location.search).get("area") === "leeds";
const initialViewState: ViewState = startInLeeds
  ? { level: "leeds-subregions", selectedCountryId: "GB", selectedAreaId: "leeds" }
  : { level: "country" };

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

function isSubregionLevel(level: ViewState["level"]) {
  return level === "bw-subregions" || level === "leeds-subregions";
}

function getTimelineEventSortKey(label: string) {
  const dates = [...label.matchAll(/(19|20)\d{6}/g)].map((match) => match[0]);

  if (dates.length > 0) {
    return dates.join("_");
  }

  const alsMatch = label.match(/ALS(\d+)/i);

  if (alsMatch) {
    return `ALS_${alsMatch[1].padStart(3, "0")}`;
  }

  return label;
}

function getTimelineEvents(
  collection: DatabaseSubregionFeatureCollection
): TimelineEvent[] {
  return [
    ...new Set(
      collection.features.flatMap(
        (feature) => feature.properties.event_labels?.filter(Boolean) ?? []
      )
    ),
  ]
    .sort((left, right) =>
      getTimelineEventSortKey(left).localeCompare(getTimelineEventSortKey(right))
    )
    .map((label, index) => ({
      id: label,
      label,
      order: index,
    }));
}

export default function App() {
  const [viewState, setViewState] = useState<ViewState>(initialViewState);
  const [hoveredState, setHoveredState] = useState<FederalStateHover | null>(
    null
  );
  const [hoveredSubRegionId, setHoveredSubRegionId] = useState<string | null>(
    null
  );
  const [selectedSubRegionId, setSelectedSubRegionId] = useState<string | null>(
    null
  );
  const [modelSubregionsGeoJson, setModelSubregionsGeoJson] =
    useState<DatabaseSubregionFeatureCollection>(emptySubregionCollection);
  const [graphStatus, setGraphStatus] = useState<SubregionLoadStatus>("idle");
  const [graphError, setGraphError] = useState<string | null>(null);
  const [sparseCube, setSparseCube] = useState<SparseCubeResponse | null>(null);
  const [sparseCubeStatus, setSparseCubeStatus] =
    useState<SubregionLoadStatus>("idle");
  const [sparseCubeError, setSparseCubeError] = useState<string | null>(null);
  const [selectedSparseCubeVoxel, setSelectedSparseCubeVoxel] =
    useState<SparseCubeVoxel | null>(null);
  const [subregionViewMode, setSubregionViewMode] =
    useState<SubregionViewMode>("tile-events");
  const [modelType, setModelType] = useState<DatabaseModelType>(
    startInLeeds ? "DSM" : DEFAULT_DATABASE_MODEL_TYPE
  );
  const [selectedAreaId, setSelectedAreaId] =
    useState<AreaId>(startInLeeds ? "leeds" : "baden_wuerttemberg");
  const [resolutionM, setResolutionM] = useState<number | undefined>(undefined);
  const [availabilityFocus, setAvailabilityFocus] =
    useState<AvailabilityFocus>("all");
  const [subregionColorMode, setSubregionColorMode] =
    useState<SubregionMapColorMode>("temporal_state");
  const [selectedTimelineEventIndex, setSelectedTimelineEventIndex] = useState<
    number | null
  >(null);
  const [importEvents, setImportEvents] = useState<ImportEventsResponse | null>(null);
  const [importEventsStatus, setImportEventsStatus] = useState<SubregionLoadStatus>("idle");
  const [importEventsError, setImportEventsError] = useState<string | null>(null);
  const [datasetStatus, setDatasetStatus] =
    useState<DatasetLoadStatus>("idle");
  const [datasetError, setDatasetError] = useState<string | null>(null);
  const [datasetSummary, setDatasetSummary] = useState<DatasetSummary[]>([]);
  const [selectedTileGeoJson, setSelectedTileGeoJson] =
    useState<SubregionTileFeatureCollection>(emptyTileCollection);
  const [tileEventGeoJson, setTileEventGeoJson] =
    useState<TileEventFeatureCollection>(emptyTileEventCollection);
  const [tileEventStatus, setTileEventStatus] =
    useState<SubregionLoadStatus>("idle");
  const [tileEventError, setTileEventError] = useState<string | null>(null);
  const [selectedTileStatus, setSelectedTileStatus] =
    useState<SubregionLoadStatus>("idle");
  const [selectedTileError, setSelectedTileError] = useState<string | null>(
    null
  );
  const [lineage, setLineage] = useState<SubregionLineageResponse | null>(null);
  const [lineageStatus, setLineageStatus] =
    useState<SubregionLoadStatus>("idle");
  const [lineageError, setLineageError] = useState<string | null>(null);

  const selectedSubregionFeature = useMemo(
    () =>
      selectedSubRegionId
        ? modelSubregionsGeoJson.features.find(
            (feature) => feature.properties.sub_region_id === selectedSubRegionId
          ) ?? null
        : null,
    [modelSubregionsGeoJson, selectedSubRegionId]
  );
  const selectedAreaConfig = getAreaConfig(selectedAreaId);
  const timelineEvents = useMemo(
    (): TimelineEvent[] => selectedAreaId === "leeds"
      ? (importEvents?.events ?? []).map((event, index) => ({
          id: event.import_event_id,
          label: event.batch_key,
          order: index,
          importedAt: event.imported_at,
          batchKey: event.batch_key,
        }))
      : getTimelineEvents(modelSubregionsGeoJson),
    [modelSubregionsGeoJson, importEvents, selectedAreaId]
  );
  const effectiveTimelineEventIndex =
    selectedTimelineEventIndex !== null &&
    selectedTimelineEventIndex < timelineEvents.length
      ? selectedTimelineEventIndex
      : null;
  const selectedTimelineEvent =
    effectiveTimelineEventIndex === null
      ? timelineEvents.at(-1) ?? null
      : timelineEvents[effectiveTimelineEventIndex] ??
        timelineEvents.at(-1) ??
        null;
  const selectedImportEvent = selectedAreaId === "leeds"
    ? importEvents?.events.find((event) => event.import_event_id === selectedTimelineEvent?.id) ?? null
    : null;

  const clearDatasetState = useCallback(() => {
    setDatasetStatus("idle");
    setDatasetError(null);
    setDatasetSummary([]);
    setSelectedTileGeoJson(emptyTileCollection);
    setSelectedTileStatus("idle");
    setSelectedTileError(null);
    setLineage(null);
    setLineageStatus("idle");
    setLineageError(null);
  }, []);

  const prepareModelSubregionLoad = useCallback((nextAreaId: AreaId) => {
    const areaConfig = getAreaConfig(nextAreaId);

    setSelectedAreaId(nextAreaId);
    setModelType(areaConfig.defaultModelType);
    setResolutionM(areaConfig.defaultResolutionM);
    setGraphStatus("loading");
    setGraphError(null);
    setModelSubregionsGeoJson(emptySubregionCollection);
    setAvailabilityFocus("all");
    setSelectedTimelineEventIndex(null);
    setImportEvents(null);
    setImportEventsStatus(nextAreaId === "leeds" ? "loading" : "idle");
    setImportEventsError(null);
    setTileEventGeoJson(emptyTileEventCollection);
    setTileEventStatus("idle");
    setTileEventError(null);
    setHoveredSubRegionId(null);
    setSelectedSubRegionId(null);
    setSelectedSparseCubeVoxel(null);
    setSparseCube(null);
    setSparseCubeStatus("loading");
    setSparseCubeError(null);
    clearDatasetState();
  }, [clearDatasetState]);

  const selectSubRegion = useCallback((subRegionId: string | null) => {
    setSelectedSparseCubeVoxel(null);
    setSelectedSubRegionId(subRegionId);

    if (subRegionId) {
      setDatasetStatus("loading");
      setDatasetError(null);
      setDatasetSummary([]);
      setSelectedTileStatus("loading");
      setSelectedTileError(null);
      setSelectedTileGeoJson(emptyTileCollection);
      setLineage(null);
      setLineageStatus("loading");
      setLineageError(null);
      return;
    }

    setDatasetStatus("idle");
    setDatasetError(null);
    setDatasetSummary([]);
    setSelectedTileStatus("idle");
    setSelectedTileError(null);
    setSelectedTileGeoJson(emptyTileCollection);
    setLineage(null);
    setLineageStatus("idle");
    setLineageError(null);
  }, []);

  const changeTimelineEventIndex = useCallback((eventIndex: number | null) => {
    setTileEventStatus("loading");
    setTileEventError(null);
    setSelectedTimelineEventIndex(eventIndex);
  }, []);

  const selectImportEvent = useCallback((eventId: string) => {
    const index = timelineEvents.findIndex((event) => event.id === eventId);
    if (index < 0) return;
    setSubregionViewMode("tile-events");
    setTileEventGeoJson(emptyTileEventCollection);
    changeTimelineEventIndex(index);
  }, [timelineEvents, changeTimelineEventIndex]);

  const selectSparseCubeVoxel = useCallback((voxel: SparseCubeVoxel | null) => {
    setSelectedSparseCubeVoxel(voxel);

    if (!voxel) {
      return;
    }

    setSelectedSubRegionId(voxel.sub_region_id);
    setDatasetStatus("loading");
    setDatasetError(null);
    setDatasetSummary([]);
    setSelectedTileStatus("loading");
    setSelectedTileError(null);
    setSelectedTileGeoJson(emptyTileCollection);
    setLineage(null);
    setLineageStatus("loading");
    setLineageError(null);
  }, []);

  const changeModelType = useCallback(
    (nextModelType: DatabaseModelType) => {
      if (nextModelType === modelType) {
        return;
      }

      if (isSubregionLevel(viewState.level)) {
        setGraphStatus("loading");
        setGraphError(null);
        setModelSubregionsGeoJson(emptySubregionCollection);
        setAvailabilityFocus("all");
        setSelectedTimelineEventIndex(null);
        setTileEventGeoJson(emptyTileEventCollection);
        setTileEventStatus("idle");
        setTileEventError(null);
        setHoveredSubRegionId(null);
        setSelectedSubRegionId(null);
        setSelectedSparseCubeVoxel(null);
        setSparseCube(null);
        setSparseCubeStatus("loading");
        setSparseCubeError(null);
        clearDatasetState();
      }

      setModelType(nextModelType);
    },
    [clearDatasetState, modelType, viewState.level]
  );

  const openGermanyStates = useCallback(() => {
    setHoveredState(null);
    setHoveredSubRegionId(null);
    setSelectedSubRegionId(null);
    setSelectedSparseCubeVoxel(null);
    clearDatasetState();
    setViewState({
      level: "germany-states",
      selectedCountryId: "DE",
    });
  }, [clearDatasetState]);

  const openBadenWuerttemberg = useCallback(() => {
    setHoveredState(null);
    prepareModelSubregionLoad("baden_wuerttemberg");
    setViewState({
      level: "bw-subregions",
      selectedCountryId: "DE",
      selectedStateId: "DE-BW",
      selectedAreaId: "baden_wuerttemberg",
    });
  }, [prepareModelSubregionLoad]);

  const openLeeds = useCallback(() => {
    setHoveredState(null);
    prepareModelSubregionLoad("leeds");
    setViewState({
      level: "leeds-subregions",
      selectedCountryId: "GB",
      selectedStateId: "GB-ENG-LEEDS",
      selectedAreaId: "leeds",
    });
  }, [prepareModelSubregionLoad]);

  const returnToCountries = useCallback(() => {
    setHoveredState(null);
    setHoveredSubRegionId(null);
    setSelectedSubRegionId(null);
    clearDatasetState();
    setModelSubregionsGeoJson(emptySubregionCollection);
    setAvailabilityFocus("all");
    setSelectedTimelineEventIndex(null);
    setTileEventGeoJson(emptyTileEventCollection);
    setTileEventStatus("idle");
    setTileEventError(null);
    setGraphStatus("idle");
    setSparseCube(null);
    setSparseCubeStatus("idle");
    setSparseCubeError(null);
    setSubregionViewMode("tile-events");
    setViewState({ level: "country" });
  }, [clearDatasetState]);

  const returnToGermanyStates = useCallback(() => {
    setHoveredState(null);
    setHoveredSubRegionId(null);
    setSelectedSubRegionId(null);
    setSelectedSparseCubeVoxel(null);
    clearDatasetState();
    setModelSubregionsGeoJson(emptySubregionCollection);
    setAvailabilityFocus("all");
    setSelectedTimelineEventIndex(null);
    setTileEventGeoJson(emptyTileEventCollection);
    setTileEventStatus("idle");
    setTileEventError(null);
    setGraphStatus("idle");
    setSparseCube(null);
    setSparseCubeStatus("idle");
    setSparseCubeError(null);
    setSubregionViewMode("tile-events");
    setViewState({
      level: "germany-states",
      selectedCountryId: "DE",
    });
  }, [clearDatasetState]);

  useEffect(() => {
    if (!isSubregionLevel(viewState.level)) {
      return;
    }

    const controller = new AbortController();

    fetchModelSubregions(
      selectedAreaId,
      modelType,
      resolutionM,
      controller.signal
    )
      .then((featureCollection) => {
        setModelSubregionsGeoJson(featureCollection);
        setGraphStatus(
          featureCollection.features.length > 0 ? "success" : "empty"
        );
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }

        setGraphStatus("error");
        setGraphError(
          error instanceof Error
            ? error.message
            : "Failed to load model-level sub-regions."
        );
      });

    return () => {
      controller.abort();
    };
  }, [modelType, resolutionM, selectedAreaId, viewState.level]);

  useEffect(() => {
    if (viewState.level !== "leeds-subregions") return;
    const controller = new AbortController();
    fetchImportEvents(controller.signal)
      .then((response) => {
        setImportEvents(response);
        setImportEventsStatus(response.events.length > 0 ? "success" : "empty");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setImportEventsStatus("error");
        setImportEventsError(error instanceof Error ? error.message : "Failed to load import events.");
      });
    return () => controller.abort();
  }, [viewState.level]);

  useEffect(() => {
    if (
      !isSubregionLevel(viewState.level) ||
      subregionViewMode !== "tile-events" ||
      !selectedTimelineEvent
    ) {
      return;
    }

    const controller = new AbortController();

    const request = selectedAreaId === "leeds"
      ? fetchImportEventTiles(selectedTimelineEvent.id, controller.signal)
      : fetchTileEvents(
      selectedAreaId,
      modelType,
      selectedTimelineEvent.label,
      resolutionM,
      controller.signal
    );
    request.then((featureCollection) => {
        setTileEventGeoJson(featureCollection);
        setTileEventStatus(
          featureCollection.features.length > 0 ? "success" : "empty"
        );
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }

        setTileEventGeoJson(emptyTileEventCollection);
        setTileEventStatus("error");
        setTileEventError(
          error instanceof Error
            ? error.message
            : "Failed to load raw tile event footprints."
        );
      });

    return () => {
      controller.abort();
    };
  }, [
    modelType,
    resolutionM,
    selectedAreaId,
    selectedTimelineEvent,
    subregionViewMode,
    viewState.level,
  ]);

  useEffect(() => {
    if (!isSubregionLevel(viewState.level)) {
      return;
    }

    const controller = new AbortController();

    fetchSparseCube(selectedAreaId, modelType, resolutionM, controller.signal)
      .then((response) => {
        setSparseCube(response);
        setSparseCubeStatus(response.voxels.length > 0 ? "success" : "empty");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }

        setSparseCubeStatus("error");
        setSparseCubeError(
          error instanceof Error
            ? error.message
            : "Failed to load sparse cube cells."
        );
      });

    return () => {
      controller.abort();
    };
  }, [modelType, resolutionM, selectedAreaId, viewState.level]);

  useEffect(() => {
    if (!isSubregionLevel(viewState.level) || !selectedSubRegionId) {
      return;
    }

    const controller = new AbortController();

    fetchSubregionDatasets(selectedAreaId, selectedSubRegionId, controller.signal)
      .then((response) => {
        const summary = summarizeDatasetLinks(response);
        setDatasetSummary(summary);
        setDatasetStatus(summary.length > 0 ? "success" : "empty");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }

        setDatasetStatus("error");
        setDatasetError(
          error instanceof Error
            ? error.message
            : "Failed to load dataset links."
        );
      });

    return () => {
      controller.abort();
    };
  }, [selectedAreaId, selectedSubRegionId, viewState.level]);

  useEffect(() => {
    if (!isSubregionLevel(viewState.level) || !selectedSubRegionId) {
      return;
    }

    const controller = new AbortController();

    fetchSubregionTiles(selectedAreaId, selectedSubRegionId, controller.signal)
      .then((featureCollection) => {
        setSelectedTileGeoJson(featureCollection);
        setSelectedTileStatus(
          featureCollection.features.length > 0 ? "success" : "empty"
        );
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }

        setSelectedTileStatus("error");
        setSelectedTileError(
          error instanceof Error
            ? error.message
            : "Failed to load selected sub-region tiles."
        );
      });

    return () => {
      controller.abort();
    };
  }, [selectedAreaId, selectedSubRegionId, viewState.level]);

  useEffect(() => {
    if (!isSubregionLevel(viewState.level) || !selectedSubRegionId) {
      return;
    }

    const controller = new AbortController();

    fetchSubregionLineage(selectedAreaId, selectedSubRegionId, controller.signal)
      .then((response) => {
        setLineage(response);
        setLineageStatus(response.nodes.length > 0 ? "success" : "empty");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }

        setLineageStatus("error");
        setLineageError(
          error instanceof Error
            ? error.message
            : "Failed to load selected sub-region lineage."
        );
      });

    return () => {
      controller.abort();
    };
  }, [selectedAreaId, selectedSubRegionId, viewState.level]);

  return (
    <div className="app-shell">
      <AppHeader />
      <main className="app-layout">
        <section className="workspace" aria-label="Map workspace">
          <NavigationBreadcrumb level={viewState.level} />
          <div className="map-stage">
            <MapView
              level={viewState.level}
              onSelectGermany={openGermanyStates}
              onSelectLeeds={openLeeds}
              onSelectBadenWuerttemberg={openBadenWuerttemberg}
              onStateHover={setHoveredState}
              onSubRegionHover={setHoveredSubRegionId}
              selectedSubRegionId={selectedSubRegionId}
              onSelectSubRegion={selectSubRegion}
              subregionsGeoJson={modelSubregionsGeoJson}
              selectedTilesGeoJson={selectedTileGeoJson}
              availabilityFocus={availabilityFocus}
              hoveredSubRegionId={hoveredSubRegionId}
              subregionColorMode={subregionColorMode}
              tileEventGeoJson={tileEventGeoJson}
              subregionViewMode={subregionViewMode}
            />
            {viewState.level === "country" && <CountryOverview />}
            {viewState.level === "germany-states" && (
              <GermanyStatesView onBack={returnToCountries} />
            )}
            {viewState.level === "bw-subregions" && (
              <BadenWuerttembergSubregionsView
                onBack={returnToGermanyStates}
              />
            )}
            {viewState.level === "leeds-subregions" && (
              <BadenWuerttembergSubregionsView
                onBack={returnToCountries}
              />
            )}
            {isSubregionLevel(viewState.level) &&
            subregionViewMode === "sparse-cube" ? (
              <SparseCubeView
                data={sparseCube}
                status={sparseCubeStatus}
                error={sparseCubeError}
                selectedSubRegionId={selectedSubRegionId}
                hoveredSubRegionId={hoveredSubRegionId}
                selectedVoxel={selectedSparseCubeVoxel}
                onSelectSubRegion={selectSubRegion}
                onHoverSubRegion={setHoveredSubRegionId}
                onSelectVoxel={selectSparseCubeVoxel}
              />
            ) : null}
            {isSubregionLevel(viewState.level) &&
            subregionViewMode === "tile-events" ? (
              <MapTimeSlider
                events={timelineEvents}
                selectedEventIndex={effectiveTimelineEventIndex}
                onSelectedEventIndexChange={changeTimelineEventIndex}
                tileCount={tileEventGeoJson.features.length}
                status={tileEventStatus}
                error={tileEventError}
              />
            ) : null}
          </div>
        </section>
        <InformationPanel
          importEvents={importEvents}
          importEventsStatus={importEventsStatus}
          importEventsError={importEventsError}
          selectedImportEvent={selectedImportEvent}
          onSelectImportEvent={selectImportEvent}
          level={viewState.level}
          hoveredState={hoveredState}
          hoveredSubRegionId={hoveredSubRegionId}
          selectedSubRegionId={selectedSubRegionId}
          onSelectSubRegion={selectSubRegion}
          subregions={modelSubregionsGeoJson.features}
          subregionStatus={graphStatus}
          subregionError={graphError}
          modelType={modelType}
          subregionViewMode={subregionViewMode}
          onSubregionViewModeChange={setSubregionViewMode}
          availabilityFocus={availabilityFocus}
          onModelTypeChange={changeModelType}
          onAvailabilityFocusChange={setAvailabilityFocus}
          subregionColorMode={subregionColorMode}
          onSubregionColorModeChange={setSubregionColorMode}
          selectedSubregionFeature={selectedSubregionFeature}
          datasetStatus={datasetStatus}
          datasetError={datasetError}
          datasetSummary={datasetSummary}
          selectedTileStatus={selectedTileStatus}
          selectedTileError={selectedTileError}
          selectedTileCount={selectedTileGeoJson.features.length}
          lineage={lineage}
          lineageStatus={lineageStatus}
          lineageError={lineageError}
          sparseCube={sparseCube}
          sparseCubeStatus={sparseCubeStatus}
          sparseCubeError={sparseCubeError}
          selectedSparseCubeVoxel={selectedSparseCubeVoxel}
          selectedAreaConfig={selectedAreaConfig}
          resolutionM={resolutionM}
        />
      </main>
    </div>
  );
}
