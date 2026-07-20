import {
  countryAvailability,
  countryLevelDefinition,
  germanyFederalStates,
  stateLevelDefinition,
} from "../data/mockMetadata";
import { bwSubregionById, bwSubregions } from "../data/bwSubregions";
import SubregionRelationshipGraph from "./SubregionRelationshipGraph";
import type {
  FederalStateHover,
  HierarchyLevel,
} from "../types/dem";

interface InformationPanelProps {
  level: HierarchyLevel;
  mapEngine: "cesium" | "maplibre";
  hoveredState: FederalStateHover | null;
  hoveredSubRegionId: string | null;
  selectedSubRegionId: string | null;
  onSelectSubRegion: (subRegionId: string) => void;
}

export default function InformationPanel({
  level,
  mapEngine,
  hoveredState,
  hoveredSubRegionId,
  selectedSubRegionId,
  onSelectSubRegion,
}: InformationPanelProps) {
  const hoveredSubRegion = hoveredSubRegionId
    ? bwSubregionById.get(hoveredSubRegionId)
    : null;
  const selectedSubRegion = selectedSubRegionId
    ? bwSubregionById.get(selectedSubRegionId)
    : null;
  const activeSubRegion = hoveredSubRegion ?? selectedSubRegion ?? null;

  return (
    <aside className="information-panel">
      <div className="sidebar-scroll-content">
        {level === "country" ? (
          <>
            <h2>European Country Level</h2>
            <p className="level-label">European country overview</p>
            <p>{countryLevelDefinition}</p>
            <ul className="country-list">
              {countryAvailability.map((country) => (
                <li key={country.id}>
                  <span>{country.name}</span>
                  <strong>DEM available</strong>
                </li>
              ))}
            </ul>
          </>
        ) : level === "germany-states" ? (
          <>
            <h2>Germany — Federal State Level</h2>
            <p className="level-label">German state overview</p>
            <p>{stateLevelDefinition}</p>
            <div className="hover-readout">
              <span>Hovered state</span>
              <strong>{hoveredState?.name ?? "None"}</strong>
              <small>
                {hoveredState
                  ? `${hoveredState.mockCampaignCount} mock ALS campaign${
                      hoveredState.mockCampaignCount === 1 ? "" : "s"
                    }`
                  : "Move over a state boundary"}
              </small>
            </div>
            <ul className="country-list">
              {germanyFederalStates.map((state) => (
                <li key={state.id}>
                  <span>{state.name}</span>
                  <strong>{state.mockCampaignCount} layers</strong>
                </li>
              ))}
            </ul>
          </>
        ) : level === "bw-subregions" && mapEngine === "cesium" ? (
          <>
            <h2>Baden-Wuerttemberg -- Sub-region Level</h2>
            <p className="level-label">Cesium migration placeholder</p>
            <p>
              The Cesium state milestone stops at the selected
              Baden-Wuerttemberg boundary. Mock sub-regions and the layered
              relationship graph remain in the MapLibre prototype and will be
              migrated in a later milestone.
            </p>
          </>
        ) : (
          <div className="sidebar-mode subregion-sidebar">
            <h2>Baden-Württemberg — Sub-region Level</h2>
            <p className="level-label">Mock sub-region overview</p>
            <p className="sidebar-description">
              Six mock sub-regions are colored by final ALS availability state.
            </p>
            <div className="hover-readout">
              <span>Active sub-region</span>
              <strong>{activeSubRegion?.id ?? "None"}</strong>
              <small>
                {activeSubRegion
                  ? `${activeSubRegion.name}: ${activeSubRegion.temporalSignature} (${activeSubRegion.campaignIds.join(
                      ", "
                    )})`
                  : "Hover or select a sub-region"}
              </small>
            </div>
            <SubregionRelationshipGraph
              selectedSubRegionId={selectedSubRegionId}
              onSelectSubRegion={onSelectSubRegion}
            />
            <ul className="country-list subregion-list">
              {bwSubregions.map((subregion) => (
                <li key={subregion.id}>
                  <button
                    type="button"
                    className="subregion-list-button"
                    onClick={() => onSelectSubRegion(subregion.id)}
                  >
                    <span>{subregion.id}</span>
                    <strong>{subregion.temporalSignature}</strong>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </aside>
  );
}
