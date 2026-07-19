import { useState } from "react";
import AppHeader from "./components/AppHeader";
import InformationPanel from "./components/InformationPanel";
import NavigationBreadcrumb from "./components/NavigationBreadcrumb";
import CountryOverview from "./views/CountryOverview";
import GermanyStatesPlaceholder from "./views/GermanyStatesPlaceholder";
import type { ViewState } from "./types/dem";

const initialViewState: ViewState = {
  level: "country",
};

export default function App() {
  const [viewState, setViewState] = useState<ViewState>(initialViewState);

  const openGermanyStates = () => {
    setViewState({
      level: "germany-states",
      selectedCountryId: "DE",
    });
  };

  const returnToCountries = () => {
    setViewState(initialViewState);
  };

  return (
    <div className="app-shell">
      <AppHeader />
      <main className="app-layout">
        <section className="workspace" aria-label="Map workspace">
          <NavigationBreadcrumb level={viewState.level} />
          {viewState.level === "country" ? (
            <CountryOverview onSelectGermany={openGermanyStates} />
          ) : (
            <GermanyStatesPlaceholder onBack={returnToCountries} />
          )}
        </section>
        <InformationPanel level={viewState.level} />
      </main>
    </div>
  );
}
