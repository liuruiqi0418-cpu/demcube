import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DEFAULT_DATABASE_MODEL_TYPE,
  fetchSparseCube,
  fetchModelSubregions,
  fetchSubregionDatasets,
  summarizeDatasetLinks,
} from "./api/subregions";
import AppHeader from "./components/AppHeader";
import InformationPanel from "./components/InformationPanel";
import MapView from "./components/MapView";
import NavigationBreadcrumb from "./components/NavigationBreadcrumb";
import SparseCubeView from "./components/SparseCubeView";
import BadenWuerttembergSubregionsView from "./views/BadenWuerttembergSubregionsView";
import CountryOverview from "./views/CountryOverview";
import GermanyStatesView from "./views/GermanyStatesView";
import type {
  AvailabilityFocus,
  DatabaseSubregionFeatureCollection,
  DatasetLoadStatus,
  DatasetSummary,
  DatabaseModelType,
  FederalStateHover,
  SparseCubeResponse,
  SparseCubeVoxel,
  SubregionViewMode,
  SubregionLoadStatus,
  ViewState,
} from "./types/dem";

const initialViewState: ViewState = {
  level: "country",
};

const emptySubregionCollection: DatabaseSubregionFeatureCollection = {
  type: "FeatureCollection",
  features: [],
};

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
    useState<SubregionViewMode>("map");
  const [modelType, setModelType] = useState<DatabaseModelType>(
    DEFAULT_DATABASE_MODEL_TYPE
  );
  const [availabilityFocus, setAvailabilityFocus] =
    useState<AvailabilityFocus>("all");
  const [datasetStatus, setDatasetStatus] =
    useState<DatasetLoadStatus>("idle");
  const [datasetError, setDatasetError] = useState<string | null>(null);
  const [datasetSummary, setDatasetSummary] = useState<DatasetSummary[]>([]);

  const selectedSubregionFeature = useMemo(
    () =>
      selectedSubRegionId
        ? modelSubregionsGeoJson.features.find(
            (feature) => feature.properties.sub_region_id === selectedSubRegionId
          ) ?? null
        : null,
    [modelSubregionsGeoJson, selectedSubRegionId]
  );

  const clearDatasetState = useCallback(() => {
    setDatasetStatus("idle");
    setDatasetError(null);
    setDatasetSummary([]);
  }, []);

  const prepareModelSubregionLoad = useCallback(() => {
    setGraphStatus("loading");
    setGraphError(null);
    setModelSubregionsGeoJson(emptySubregionCollection);
    setAvailabilityFocus("all");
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
      return;
    }

    setDatasetStatus("idle");
    setDatasetError(null);
    setDatasetSummary([]);
  }, []);

  const selectSparseCubeVoxel = useCallback((voxel: SparseCubeVoxel | null) => {
    setSelectedSparseCubeVoxel(voxel);

    if (!voxel) {
      return;
    }

    setSelectedSubRegionId(voxel.sub_region_id);
    setDatasetStatus("loading");
    setDatasetError(null);
    setDatasetSummary([]);
  }, []);

  const changeModelType = useCallback(
    (nextModelType: DatabaseModelType) => {
      if (nextModelType === modelType) {
        return;
      }

      if (viewState.level === "bw-subregions") {
        prepareModelSubregionLoad();
      }

      setModelType(nextModelType);
    },
    [modelType, prepareModelSubregionLoad, viewState.level]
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
    prepareModelSubregionLoad();
    setViewState({
      level: "bw-subregions",
      selectedCountryId: "DE",
      selectedStateId: "DE-BW",
    });
  }, [prepareModelSubregionLoad]);

  const returnToCountries = useCallback(() => {
    setHoveredState(null);
    setHoveredSubRegionId(null);
    setSelectedSubRegionId(null);
    clearDatasetState();
    setModelSubregionsGeoJson(emptySubregionCollection);
    setAvailabilityFocus("all");
    setGraphStatus("idle");
    setSparseCube(null);
    setSparseCubeStatus("idle");
    setSparseCubeError(null);
    setSubregionViewMode("map");
    setViewState(initialViewState);
  }, [clearDatasetState]);

  const returnToGermanyStates = useCallback(() => {
    setHoveredState(null);
    setHoveredSubRegionId(null);
    setSelectedSubRegionId(null);
    setSelectedSparseCubeVoxel(null);
    clearDatasetState();
    setModelSubregionsGeoJson(emptySubregionCollection);
    setAvailabilityFocus("all");
    setGraphStatus("idle");
    setSparseCube(null);
    setSparseCubeStatus("idle");
    setSparseCubeError(null);
    setSubregionViewMode("map");
    setViewState({
      level: "germany-states",
      selectedCountryId: "DE",
    });
  }, [clearDatasetState]);

  useEffect(() => {
    if (viewState.level !== "bw-subregions") {
      return;
    }

    const controller = new AbortController();

    fetchModelSubregions(modelType, controller.signal)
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
  }, [modelType, viewState.level]);

  useEffect(() => {
    if (viewState.level !== "bw-subregions") {
      return;
    }

    const controller = new AbortController();

    fetchSparseCube(modelType, controller.signal)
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
  }, [modelType, viewState.level]);

  useEffect(() => {
    if (viewState.level !== "bw-subregions" || !selectedSubRegionId) {
      return;
    }

    const controller = new AbortController();

    fetchSubregionDatasets(selectedSubRegionId, controller.signal)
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
  }, [selectedSubRegionId, viewState.level]);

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
              onSelectBadenWuerttemberg={openBadenWuerttemberg}
              onStateHover={setHoveredState}
              onSubRegionHover={setHoveredSubRegionId}
              selectedSubRegionId={selectedSubRegionId}
              onSelectSubRegion={selectSubRegion}
              subregionsGeoJson={modelSubregionsGeoJson}
              availabilityFocus={availabilityFocus}
              hoveredSubRegionId={hoveredSubRegionId}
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
            {viewState.level === "bw-subregions" &&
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
          </div>
        </section>
        <InformationPanel
          level={viewState.level}
          hoveredState={hoveredState}
          hoveredSubRegionId={hoveredSubRegionId}
          selectedSubRegionId={selectedSubRegionId}
          onSelectSubRegion={selectSubRegion}
          subregions={modelSubregionsGeoJson.features}
          subregionStatus={graphStatus}
          subregionError={graphError}
          graphSubregions={modelSubregionsGeoJson.features}
          graphStatus={graphStatus}
          graphError={graphError}
          modelType={modelType}
          subregionViewMode={subregionViewMode}
          onSubregionViewModeChange={setSubregionViewMode}
          availabilityFocus={availabilityFocus}
          onModelTypeChange={changeModelType}
          onAvailabilityFocusChange={setAvailabilityFocus}
          onHoverSubRegion={setHoveredSubRegionId}
          selectedSubregionFeature={selectedSubregionFeature}
          datasetStatus={datasetStatus}
          datasetError={datasetError}
          datasetSummary={datasetSummary}
          sparseCube={sparseCube}
          sparseCubeStatus={sparseCubeStatus}
          sparseCubeError={sparseCubeError}
          selectedSparseCubeVoxel={selectedSparseCubeVoxel}
        />
      </main>
    </div>
  );
}
