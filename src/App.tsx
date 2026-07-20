import { useCallback, useState } from "react";
import AppHeader from "./components/AppHeader";
import CesiumMapView from "./components/CesiumMapView";
import InformationPanel from "./components/InformationPanel";
import MapView from "./components/MapView";
import NavigationBreadcrumb from "./components/NavigationBreadcrumb";
import BadenWuerttembergSubregionsView from "./views/BadenWuerttembergSubregionsView";
import CountryOverview from "./views/CountryOverview";
import GermanyStatesView from "./views/GermanyStatesView";
import type { FederalStateHover, SubRegion, ViewState } from "./types/dem";

const initialViewState: ViewState = {
  level: "country",
};

type MapEngine = "cesium" | "maplibre";

function getActiveMapEngine(): MapEngine {
  const mapParam = new URLSearchParams(window.location.search).get("map");
  return mapParam === "maplibre" ? "maplibre" : "cesium";
}

export default function App() {
  const activeMapEngine = getActiveMapEngine();
  const [viewState, setViewState] = useState<ViewState>(initialViewState);
  const [hoveredState, setHoveredState] = useState<FederalStateHover | null>(
    null
  );
  const [hoveredSubRegionId, setHoveredSubRegionId] = useState<string | null>(
    null
  );
  const selectedSubregionId = viewState.selectedSubregionId ?? null;

  const openGermanyStates = useCallback(() => {
    setHoveredState(null);
    setHoveredSubRegionId(null);
    setViewState({
      level: "state",
      selectedCountry: "DE",
    });
  }, []);

  const openBadenWuerttemberg = useCallback(() => {
    setHoveredState(null);
    setHoveredSubRegionId(null);
    setViewState({
      level: "subregion",
      selectedCountry: "DE",
      selectedState: "DE-BW",
    });
  }, []);

  const returnToCountries = useCallback(() => {
    setHoveredState(null);
    setHoveredSubRegionId(null);
    setViewState(initialViewState);
  }, []);

  const returnToGermanyStates = useCallback(() => {
    setHoveredState(null);
    setHoveredSubRegionId(null);
    setViewState({
      level: "state",
      selectedCountry: "DE",
    });
  }, []);

  const setSelectedSubregion = useCallback((subregionId: string | null) => {
    setViewState((currentViewState) => ({
      ...currentViewState,
      selectedSubregionId: subregionId ?? undefined,
      selectedDatasetId: undefined,
    }));
  }, []);

  const openSubregionTerrain = useCallback((subregion: SubRegion) => {
    setHoveredSubRegionId(null);
    setViewState({
      level: "terrain",
      selectedCountry: "DE",
      selectedState: "DE-BW",
      selectedSubregionId: subregion.id,
    });
  }, []);

  const returnToSubregions = useCallback(() => {
    setHoveredSubRegionId(null);
    setViewState((currentViewState) => ({
      level: "subregion",
      selectedCountry: "DE",
      selectedState: "DE-BW",
      selectedSubregionId: currentViewState.selectedSubregionId,
    }));
  }, []);

  return (
    <div className="app-shell">
      <AppHeader />
      <main className="app-layout">
        <section className="workspace" aria-label="Map workspace">
          <NavigationBreadcrumb level={viewState.level} />
          <div className="map-stage">
            {activeMapEngine === "cesium" ? (
              <CesiumMapView
                level={viewState.level}
                onSelectGermany={openGermanyStates}
                onSelectBadenWuerttemberg={openBadenWuerttemberg}
                onStateHover={setHoveredState}
                hoveredSubregionId={hoveredSubRegionId}
                selectedSubregionId={selectedSubregionId}
                onSubRegionHover={setHoveredSubRegionId}
                onSelectSubRegion={setSelectedSubregion}
              />
            ) : (
              <MapView
                level={viewState.level}
                onSelectGermany={openGermanyStates}
                onSelectBadenWuerttemberg={openBadenWuerttemberg}
                onStateHover={setHoveredState}
                onSubRegionHover={setHoveredSubRegionId}
                selectedSubRegionId={selectedSubregionId}
                onSelectSubRegion={setSelectedSubregion}
              />
            )}
            {viewState.level === "country" && <CountryOverview />}
            {viewState.level === "state" && (
              <GermanyStatesView onBack={returnToCountries} />
            )}
            {viewState.level === "subregion" && (
              <BadenWuerttembergSubregionsView
                onBack={returnToGermanyStates}
              />
            )}
            {viewState.level === "terrain" && (
              <BadenWuerttembergSubregionsView onBack={returnToSubregions} />
            )}
          </div>
        </section>
        <InformationPanel
          level={viewState.level}
          mapEngine={activeMapEngine}
          hoveredState={hoveredState}
          hoveredSubRegionId={hoveredSubRegionId}
          selectedSubRegionId={selectedSubregionId}
          onSelectSubRegion={setSelectedSubregion}
          onOpenSubregionTerrain={openSubregionTerrain}
        />
      </main>
    </div>
  );
}
