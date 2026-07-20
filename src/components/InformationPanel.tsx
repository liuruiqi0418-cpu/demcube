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
  SubRegion,
} from "../types/dem";

interface InformationPanelProps {
  level: HierarchyLevel;
  mapEngine: "cesium" | "maplibre";
  hoveredState: FederalStateHover | null;
  hoveredSubRegionId: string | null;
  selectedSubRegionId: string | null;
  onSelectSubRegion: (subRegionId: string | null) => void;
  onOpenSubregionTerrain: (subregion: SubRegion) => void;
}

const campaignIds = ["ALS1", "ALS2", "ALS3"] as const;

function formatBbox(bbox: [number, number, number, number]) {
  return bbox.map((value) => value.toFixed(2)).join(", ");
}

function renderCampaignAvailability(subregion: SubRegion) {
  return (
    <div className="campaign-availability" aria-label="Campaign availability">
      {campaignIds.map((campaignId) => {
        const isAvailable = subregion.campaignIds.includes(campaignId);

        return (
          <span
            key={campaignId}
            className={`campaign-chip ${isAvailable ? "available" : "missing"}`}
          >
            {campaignId} {isAvailable ? "available" : "unavailable"}
          </span>
        );
      })}
    </div>
  );
}

export default function InformationPanel({
  level,
  mapEngine,
  hoveredState,
  hoveredSubRegionId,
  selectedSubRegionId,
  onSelectSubRegion,
  onOpenSubregionTerrain,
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
        ) : level === "state" ? (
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
        ) : mapEngine === "cesium" ? (
          <div className="sidebar-mode subregion-sidebar">
            <h2>
              {level === "terrain"
                ? "Sub-region Terrain View"
                : "Baden-Wuerttemberg -- Sub-regions"}
            </h2>
            <p className="level-label">
              Connected DEM temporal availability areas
            </p>
            <p>
              Sub-regions represent spatially connected areas with consistent
              DEM epoch availability. They are not administrative districts.
            </p>
            {activeSubRegion ? (
              <section className="subregion-detail" aria-label="Selected sub-region">
                <div className="hover-readout">
                  <span>Selected sub-region</span>
                  <strong>{activeSubRegion.id}</strong>
                  <small>{activeSubRegion.name}</small>
                </div>
                {renderCampaignAvailability(activeSubRegion)}
                <dl className="metadata-grid">
                  <div>
                    <dt>Available campaigns</dt>
                    <dd>{activeSubRegion.campaignIds.join(", ")}</dd>
                  </div>
                  <div>
                    <dt>Missing campaigns</dt>
                    <dd>
                      {campaignIds
                        .filter(
                          (campaignId) =>
                            !activeSubRegion.campaignIds.includes(campaignId)
                        )
                        .join(", ") || "None"}
                    </dd>
                  </div>
                  <div>
                    <dt>Resolution</dt>
                    <dd>{activeSubRegion.resolutionMeters} m</dd>
                  </div>
                  <div>
                    <dt>Model types</dt>
                    <dd>{activeSubRegion.modelTypes.join(", ")}</dd>
                  </div>
                  <div>
                    <dt>Bounding box</dt>
                    <dd>{formatBbox(activeSubRegion.bbox)}</dd>
                  </div>
                  <div>
                    <dt>Dataset count</dt>
                    <dd>{activeSubRegion.datasetCount}</dd>
                  </div>
                </dl>
                <button
                  type="button"
                  className="terrain-button"
                  onClick={() => onOpenSubregionTerrain(activeSubRegion)}
                >
                  Open terrain view
                </button>
              </section>
            ) : (
              <div className="hover-readout">
                <span>Selected sub-region</span>
                <strong>None</strong>
                <small>Click a sub-region on the map or in the list.</small>
              </div>
            )}
            <ul className="country-list subregion-list">
              {bwSubregions.map((subregion) => (
                <li key={subregion.id}>
                  <button
                    type="button"
                    className={`subregion-list-button ${
                      selectedSubRegionId === subregion.id ? "selected" : ""
                    }`}
                    onClick={() => onSelectSubRegion(subregion.id)}
                  >
                    <span>
                      {subregion.id}
                      <small>{subregion.campaignIds.join(", ")}</small>
                    </span>
                    <strong>{subregion.temporalSignature}</strong>
                  </button>
                </li>
              ))}
            </ul>
          </div>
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
