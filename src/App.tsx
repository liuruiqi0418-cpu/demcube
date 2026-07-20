import { useCallback, useState } from "react";
import AppHeader from "./components/AppHeader";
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
            <MapView
              level={viewState.level}
              onSelectGermany={openGermanyStates}
              onSelectBadenWuerttemberg={openBadenWuerttemberg}
              onStateHover={setHoveredState}
              onSubRegionHover={setHoveredSubRegionId}
              selectedSubRegionId={selectedSubRegionId}
              onSelectSubRegion={setSelectedSubRegionId}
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
          </div>
        </section>
        <InformationPanel
          level={viewState.level}
          hoveredState={hoveredState}
          hoveredSubRegionId={hoveredSubRegionId}
          selectedSubRegionId={selectedSubRegionId}
          onSelectSubRegion={setSelectedSubRegionId}
        />
      </main>
    </div>
  );
}
