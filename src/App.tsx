import { useCallback, useState } from "react";
import AppHeader from "./components/AppHeader";
import CesiumMapView from "./components/CesiumMapView";
import InformationPanel from "./components/InformationPanel";
import MapView from "./components/MapView";
import NavigationBreadcrumb from "./components/NavigationBreadcrumb";
import BadenWuerttembergSubregionsView from "./views/BadenWuerttembergSubregionsView";
import CountryOverview from "./views/CountryOverview";
import GermanyStatesView from "./views/GermanyStatesView";
import type { FederalStateHover, ViewState } from "./types/dem";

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
  const [selectedSubRegionId, setSelectedSubRegionId] = useState<string | null>(
    null
  );

  const openGermanyStates = useCallback(() => {
    setHoveredState(null);
    setHoveredSubRegionId(null);
    setSelectedSubRegionId(null);
    setViewState({
      level: "germany-states",
      selectedCountryId: "DE",
    });
  }, []);

  const openBadenWuerttemberg = useCallback(() => {
    setHoveredState(null);
    setHoveredSubRegionId(null);
    setSelectedSubRegionId(null);
    setViewState({
      level: "bw-subregions",
      selectedCountryId: "DE",
      selectedStateId: "DE-BW",
    });
  }, []);

  const returnToCountries = useCallback(() => {
    setHoveredState(null);
    setHoveredSubRegionId(null);
    setSelectedSubRegionId(null);
    setViewState(initialViewState);
  }, []);

  const returnToGermanyStates = useCallback(() => {
    setHoveredState(null);
    setHoveredSubRegionId(null);
    setSelectedSubRegionId(null);
    setViewState({
      level: "germany-states",
      selectedCountryId: "DE",
    });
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
              />
            ) : (
              <MapView
                level={viewState.level}
                onSelectGermany={openGermanyStates}
                onSelectBadenWuerttemberg={openBadenWuerttemberg}
                onStateHover={setHoveredState}
                onSubRegionHover={setHoveredSubRegionId}
                selectedSubRegionId={selectedSubRegionId}
                onSelectSubRegion={setSelectedSubRegionId}
              />
            )}
            {viewState.level === "country" && <CountryOverview />}
            {viewState.level === "germany-states" && (
              <GermanyStatesView onBack={returnToCountries} />
            )}
            {viewState.level === "bw-subregions" && (
              <BadenWuerttembergSubregionsView
                onBack={returnToGermanyStates}
              />
            )}
          </div>
        </section>
        <InformationPanel
          level={viewState.level}
          mapEngine={activeMapEngine}
          hoveredState={hoveredState}
          hoveredSubRegionId={hoveredSubRegionId}
          selectedSubRegionId={selectedSubRegionId}
          onSelectSubRegion={setSelectedSubRegionId}
        />
      </main>
    </div>
  );
}
