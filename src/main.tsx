import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "maplibre-gl/dist/maplibre-gl.css";
import "./styles.css";
import App from "./App";
import OdcWorkbench from "./odc/OdcWorkbench";
import DataEventsPage from "./dataEvents/DataEventsPage";
import GeographicAnalysisPage from "./geographic/GeographicAnalysisPage";
import MaintenancePage from "./maintenance/MaintenancePage";

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    {window.location.pathname === "/data-events" ? new URLSearchParams(window.location.search).get("view")==="maintenance"?<MaintenancePage/>:new URLSearchParams(window.location.search).get("view")==="geographic"?<GeographicAnalysisPage/>:<DataEventsPage /> : window.location.pathname === "/extract" ? <OdcWorkbench /> : <App />}
  </StrictMode>
);
