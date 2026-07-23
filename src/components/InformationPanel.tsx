import {
  countryAvailability,
  countryLevelDefinition,
  germanyFederalStates,
  stateLevelDefinition,
} from "../data/mockMetadata";
import {
  DATABASE_MODEL_OPTIONS,
  DATABASE_TEMPORAL_STACK_OPTIONS,
} from "../api/subregions";
import SubregionRelationshipGraph from "./SubregionRelationshipGraph";
import type {
  AvailabilityFocus,
  DatabaseSubregionFeature,
  DatasetLoadStatus,
  DatasetSummary,
  DatabaseModelType,
  FederalStateHover,
  HierarchyLevel,
  SparseCubeResponse,
  SparseCubeVoxel,
  SubregionViewMode,
  SubregionLoadStatus,
} from "../types/dem";

interface InformationPanelProps {
  level: HierarchyLevel;
  hoveredState: FederalStateHover | null;
  hoveredSubRegionId: string | null;
  selectedSubRegionId: string | null;
  onSelectSubRegion: (subRegionId: string | null) => void;
  subregions: DatabaseSubregionFeature[];
  subregionStatus: SubregionLoadStatus;
  subregionError: string | null;
  graphSubregions: DatabaseSubregionFeature[];
  graphStatus: SubregionLoadStatus;
  graphError: string | null;
  modelType: DatabaseModelType;
  subregionViewMode: SubregionViewMode;
  onSubregionViewModeChange: (viewMode: SubregionViewMode) => void;
  availabilityFocus: AvailabilityFocus;
  onModelTypeChange: (modelType: DatabaseModelType) => void;
  onAvailabilityFocusChange: (availabilityFocus: AvailabilityFocus) => void;
  onHoverSubRegion: (subRegionId: string | null) => void;
  selectedSubregionFeature: DatabaseSubregionFeature | null;
  datasetStatus: DatasetLoadStatus;
  datasetError: string | null;
  datasetSummary: DatasetSummary[];
  sparseCube: SparseCubeResponse | null;
  sparseCubeStatus: SubregionLoadStatus;
  sparseCubeError: string | null;
  selectedSparseCubeVoxel: SparseCubeVoxel | null;
}

function findSubregion(
  subregions: DatabaseSubregionFeature[],
  subRegionId: string | null
) {
  if (!subRegionId) {
    return null;
  }

  return (
    subregions.find(
      (feature) => feature.properties.sub_region_id === subRegionId
    ) ?? null
  );
}

function formatCoverageVersion(value: string) {
  return value || "Current";
}

function formatTemporalStack(temporalStackId: string) {
  return temporalStackId.replaceAll("_", " + ");
}

function StatusMessage({
  status,
  error,
}: {
  status: SubregionLoadStatus | DatasetLoadStatus;
  error: string | null;
}) {
  if (status === "loading") {
    return <p className="status-message">Loading database records...</p>;
  }

  if (status === "error") {
    return (
      <p className="status-message error">
        {error ?? "The database request failed."}
      </p>
    );
  }

  if (status === "empty") {
    return <p className="status-message">No matching records returned.</p>;
  }

  return null;
}

export default function InformationPanel({
  level,
  hoveredState,
  hoveredSubRegionId,
  selectedSubRegionId,
  onSelectSubRegion,
  subregions,
  subregionStatus,
  subregionError,
  graphSubregions,
  graphStatus,
  graphError,
  modelType,
  subregionViewMode,
  onSubregionViewModeChange,
  availabilityFocus,
  onModelTypeChange,
  onAvailabilityFocusChange,
  onHoverSubRegion,
  selectedSubregionFeature,
  datasetStatus,
  datasetError,
  datasetSummary,
  sparseCube,
  sparseCubeStatus,
  sparseCubeError,
  selectedSparseCubeVoxel,
}: InformationPanelProps) {
  const hoveredSubRegion = findSubregion(subregions, hoveredSubRegionId);
  const activeSubRegion =
    hoveredSubRegion ?? selectedSubregionFeature ?? findSubregion(subregions, selectedSubRegionId);
  const activeProperties = activeSubRegion?.properties ?? null;
  const focusedSubregions =
    availabilityFocus === "all"
      ? subregions
      : subregions.filter(
          (feature) => feature.properties.temporal_stack_id === availabilityFocus
        );
  const totalTileCount = focusedSubregions.reduce(
    (sum, feature) => sum + feature.properties.tile_count,
    0
  );
  const availabilityStateCount = new Set(
    subregions.map((feature) => feature.properties.temporal_stack_id)
  ).size;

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
            <h2>Germany - Federal State Level</h2>
            <p className="level-label">German state overview</p>
            <p>{stateLevelDefinition}</p>
            <div className="hover-readout">
              <span>Hovered state</span>
              <strong>{hoveredState?.name ?? "None"}</strong>
              <small>
                {hoveredState
                  ? `${hoveredState.mockCampaignCount} ALS campaign layer${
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
        ) : (
          <div className="sidebar-mode subregion-sidebar">
            <h2>Baden-Wuerttemberg - Sub-region Level</h2>
            <p className="level-label">Database Sub-region Overview</p>
            <p className="sidebar-description">
              Sub-regions are loaded from the server-side PostgreSQL API and
              represent connected areas with consistent DEM epoch availability.
            </p>

            <div className="filter-panel" aria-label="Sub-region filters">
              <div className="filter-group">
                <span>View</span>
                <div className="segmented-control">
                  <button
                    type="button"
                    className={subregionViewMode === "map" ? "active" : ""}
                    onClick={() => onSubregionViewModeChange("map")}
                  >
                    Sub-region Map
                  </button>
                  <button
                    type="button"
                    className={
                      subregionViewMode === "sparse-cube" ? "active" : ""
                    }
                    onClick={() => onSubregionViewModeChange("sparse-cube")}
                  >
                    Sparse Cube
                  </button>
                </div>
                <small>
                  The cube view adds tile-campaign availability voxels without
                  replacing the MapLibre sub-region source.
                </small>
              </div>
              <div className="filter-group">
                <span>DEM model</span>
                <div className="segmented-control">
                  {DATABASE_MODEL_OPTIONS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={option === modelType ? "active" : ""}
                      onClick={() => onModelTypeChange(option)}
                    >
                      {option}
                    </button>
                  ))}
                </div>
                <small>
                  All availability states for the selected model are shown
                  together.
                </small>
              </div>
              <div className="filter-group">
                <span>Availability focus</span>
                <div className="segmented-control temporal-stack-control">
                  <button
                    type="button"
                    className={availabilityFocus === "all" ? "active" : ""}
                    onClick={() => onAvailabilityFocusChange("all")}
                  >
                    All states
                  </button>
                  {DATABASE_TEMPORAL_STACK_OPTIONS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={option === availabilityFocus ? "active" : ""}
                      onClick={() => onAvailabilityFocusChange(option)}
                    >
                      {formatTemporalStack(option)}
                    </button>
                  ))}
                </div>
                <small>
                  The 3D graph keeps all state layers; the map dims
                  non-focused states.
                </small>
              </div>
            </div>

            <SubregionRelationshipGraph
              subregions={graphSubregions}
              selectedSubRegionId={selectedSubRegionId}
              hoveredSubRegionId={hoveredSubRegionId}
              availabilityFocus={availabilityFocus}
              status={graphStatus}
              error={graphError}
              onSelectSubRegion={onSelectSubRegion}
              onHoverSubRegion={onHoverSubRegion}
            />

            <StatusMessage status={subregionStatus} error={subregionError} />
            {subregionViewMode === "sparse-cube" ? (
              <StatusMessage status={sparseCubeStatus} error={sparseCubeError} />
            ) : null}

            <div className="metadata-grid">
              <div>
                <span>Returned sub-regions</span>
                <strong>{focusedSubregions.length}</strong>
              </div>
              <div>
                <span>Model type</span>
                <strong>{modelType}</strong>
              </div>
              <div>
                <span>Availability states</span>
                <strong>{availabilityStateCount}</strong>
              </div>
              <div>
                <span>Total tiles</span>
                <strong>{totalTileCount}</strong>
              </div>
              {subregionViewMode === "sparse-cube" ? (
                <>
                  <div>
                    <span>Cube voxels</span>
                    <strong>
                      {sparseCube?.voxels.length.toLocaleString() ?? 0}
                    </strong>
                  </div>
                  <div>
                    <span>Cube campaigns</span>
                    <strong>{sparseCube?.campaigns.join(", ") ?? "None"}</strong>
                  </div>
                </>
              ) : null}
            </div>

            <div className="hover-readout">
              <span>Active sub-region</span>
              <strong>{activeProperties?.sub_region_id ?? "None"}</strong>
              <small>
                {activeProperties
                  ? `${activeProperties.model_type} ${activeProperties.temporal_stack_id}, ${activeProperties.tile_count} tiles`
                  : "Hover or select a database sub-region"}
              </small>
            </div>

            {selectedSubregionFeature ? (
              <section className="database-detail">
                <div className="panel-section-heading">
                  <h3>Selected metadata</h3>
                </div>
                <dl className="detail-list">
                  <div>
                    <dt>Sub-region ID</dt>
                    <dd>{selectedSubregionFeature.properties.sub_region_id}</dd>
                  </div>
                  <div>
                    <dt>Coverage version</dt>
                    <dd>
                      {formatCoverageVersion(
                        selectedSubregionFeature.properties.coverage_version
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Epoch set</dt>
                    <dd>{selectedSubregionFeature.properties.epoch_set}</dd>
                  </div>
                  <div>
                    <dt>Tile count</dt>
                    <dd>{selectedSubregionFeature.properties.tile_count}</dd>
                  </div>
                </dl>

                <div className="panel-section-heading">
                  <h3>Dataset link summary</h3>
                </div>
                <StatusMessage status={datasetStatus} error={datasetError} />
                {datasetStatus === "success" ? (
                  <ul className="dataset-summary-list">
                    {datasetSummary.map((summary) => (
                      <li
                        key={`${summary.campaign}-${summary.productName}`}
                      >
                        <span>
                          {summary.campaign}
                          <small>{summary.productName}</small>
                        </span>
                        <strong>{summary.count} links</strong>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {selectedSparseCubeVoxel ? (
                  <>
                    <div className="panel-section-heading">
                      <h3>Selected voxel</h3>
                    </div>
                    <dl className="detail-list">
                      <div>
                        <dt>Tile ID</dt>
                        <dd>{selectedSparseCubeVoxel.tile_id}</dd>
                      </div>
                      <div>
                        <dt>Campaign</dt>
                        <dd>{selectedSparseCubeVoxel.campaign}</dd>
                      </div>
                      <div>
                        <dt>Dataset</dt>
                        <dd>{selectedSparseCubeVoxel.odc_dataset_id}</dd>
                      </div>
                      <div>
                        <dt>Product</dt>
                        <dd>
                          {selectedSparseCubeVoxel.odc_product_name ??
                            "Unknown product"}
                        </dd>
                      </div>
                    </dl>
                  </>
                ) : null}
              </section>
            ) : (
              <p className="status-message">
                Select a sub-region to load its dataset link summary.
              </p>
            )}

            <ul className="country-list subregion-list">
              {focusedSubregions.map((feature) => {
                const properties = feature.properties;
                const isSelected =
                  selectedSubRegionId === properties.sub_region_id;

                return (
                  <li key={properties.sub_region_id}>
                    <button
                      type="button"
                      className={`subregion-list-button${
                        isSelected ? " selected" : ""
                      }`}
                      onClick={() => onSelectSubRegion(properties.sub_region_id)}
                    >
                      <span>
                        {properties.sub_region_id}
                        <small>
                          {properties.model_type} {properties.temporal_stack_id}
                        </small>
                      </span>
                      <strong>{properties.tile_count} tiles</strong>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </aside>
  );
}
