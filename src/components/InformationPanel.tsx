import {
  countryAvailability,
  countryLevelDefinition,
  germanyFederalStates,
  stateLevelDefinition,
} from "../data/mockMetadata";
import {
  DATABASE_MODEL_OPTIONS,
} from "../api/subregions";
import ImportEventsPanel from "./ImportEventsPanel";
import {
  getMaxStateOrder,
  getStateColor,
  getSubregionIdColor,
} from "../data/subregionColors";
import type {
  AvailabilityFocus,
  AreaConfig,
  DatabaseSubregionFeature,
  DatasetLoadStatus,
  DatasetSummary,
  DatabaseModelType,
  FederalStateHover,
  HierarchyLevel,
  SubregionLineageResponse,
  SparseCubeResponse,
  SparseCubeVoxel,
  SubregionMapColorMode,
  SubregionViewMode,
  SubregionLoadStatus,
  ImportEvent,
  ImportEventsResponse,
} from "../types/dem";

interface InformationPanelProps {
  importEvents: ImportEventsResponse | null;
  importEventsStatus: SubregionLoadStatus;
  importEventsError: string | null;
  selectedImportEvent: ImportEvent | null;
  onSelectImportEvent: (eventId: string) => void;
  level: HierarchyLevel;
  hoveredState: FederalStateHover | null;
  hoveredSubRegionId: string | null;
  selectedSubRegionId: string | null;
  onSelectSubRegion: (subRegionId: string | null) => void;
  subregions: DatabaseSubregionFeature[];
  subregionStatus: SubregionLoadStatus;
  subregionError: string | null;
  modelType: DatabaseModelType;
  subregionViewMode: SubregionViewMode;
  onSubregionViewModeChange: (viewMode: SubregionViewMode) => void;
  availabilityFocus: AvailabilityFocus;
  onModelTypeChange: (modelType: DatabaseModelType) => void;
  onAvailabilityFocusChange: (availabilityFocus: AvailabilityFocus) => void;
  selectedSubregionFeature: DatabaseSubregionFeature | null;
  datasetStatus: DatasetLoadStatus;
  datasetError: string | null;
  datasetSummary: DatasetSummary[];
  selectedTileStatus: SubregionLoadStatus;
  selectedTileError: string | null;
  selectedTileCount: number;
  lineage: SubregionLineageResponse | null;
  lineageStatus: SubregionLoadStatus;
  lineageError: string | null;
  sparseCube: SparseCubeResponse | null;
  sparseCubeStatus: SubregionLoadStatus;
  sparseCubeError: string | null;
  selectedSparseCubeVoxel: SparseCubeVoxel | null;
  selectedAreaConfig: AreaConfig;
  resolutionM: number | undefined;
  subregionColorMode: SubregionMapColorMode;
  onSubregionColorModeChange: (colorMode: SubregionMapColorMode) => void;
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

function getColorLegendItems(
  subregions: DatabaseSubregionFeature[],
  colorMode: SubregionMapColorMode
) {
  if (colorMode === "sub_region_id") {
    return subregions.map((feature, index) => ({
      key: feature.properties.sub_region_id,
      label: getShortSubregionLabel(feature.properties.sub_region_id),
      detail: feature.properties.sub_region_id,
      color: getSubregionIdColor(feature.properties.color_index ?? index),
    }));
  }

  const maxStateOrder = getMaxStateOrder(subregions);

  return [
    ...new Map(
      subregions.map((feature) => [
        feature.properties.temporal_stack_id,
        feature,
      ])
    ).values(),
  ]
    .sort(
      (left, right) =>
        (left.properties.state_order ?? 0) - (right.properties.state_order ?? 0)
    )
    .map((feature) => ({
      key: feature.properties.temporal_stack_id,
      label:
        feature.properties.state_label ??
        feature.properties.temporal_stack_id.replaceAll("_", " + "),
      detail:
        (feature.properties.state_order ?? 0) === maxStateOrder
          ? "newest / highest availability"
          : "older / lower availability",
      color: getStateColor(feature.properties.state_order ?? 0, maxStateOrder),
    }));
}

function getShortSubregionLabel(subRegionId: string) {
  const match = subRegionId.match(/(SR\d+)$/i);

  return match?.[1] ?? subRegionId;
}

function formatEventLabel(label: string) {
  const dates = [...label.matchAll(/(19|20)\d{6}/g)].map((match) => match[0]);

  if (dates.length >= 2 && dates[0] !== dates[1]) {
    return `${dates[0].slice(0, 4)}-${dates[1].slice(0, 4)}`;
  }

  if (dates.length >= 1) {
    return dates[0].slice(0, 4);
  }

  return label.replace(/^EV_/, "");
}

function getFeatureStateLabel(feature: DatabaseSubregionFeature) {
  return (
    feature.properties.state_label ??
    feature.properties.temporal_stack_id.replaceAll("__", " + ").replaceAll("_", " + ")
  );
}

function getDatasetRollup(datasetSummary: DatasetSummary[]) {
  const totalLinks = datasetSummary.reduce(
    (sum, summary) => sum + summary.count,
    0
  );
  const productCount = new Set(
    datasetSummary.map((summary) => summary.productName)
  ).size;
  const campaignCount = new Set(
    datasetSummary.map((summary) => summary.campaign)
  ).size;
  const latestCampaign =
    datasetSummary
      .map((summary) => summary.campaign)
      .sort((left, right) => left.localeCompare(right))
      .at(-1) ?? "None";

  return {
    totalLinks,
    productCount,
    campaignCount,
    latestCampaign,
  };
}

function SelectedSubregionLineageGraph({
  feature,
  lineage,
  status,
  error,
}: {
  feature: DatabaseSubregionFeature | null;
  lineage: SubregionLineageResponse | null;
  status: SubregionLoadStatus;
  error: string | null;
}) {
  if (!feature) {
    return (
      <section className="lineage-graph compact-empty">
        <div className="panel-section-heading">
          <h3>Lineage graph</h3>
          <p>Select a sub-region to see its state history.</p>
        </div>
      </section>
    );
  }

  if (status === "loading") {
    return (
      <section className="lineage-graph compact-empty">
        <div className="panel-section-heading">
          <h3>Lineage graph</h3>
          <p>Loading historical components...</p>
        </div>
      </section>
    );
  }

  if (status === "error") {
    return (
      <section className="lineage-graph compact-empty">
        <div className="panel-section-heading">
          <h3>Lineage graph</h3>
          <p>{error ?? "Lineage request failed."}</p>
        </div>
      </section>
    );
  }

  const nodes = lineage?.nodes ?? [];
  const edges = lineage?.edges ?? [];
  const nodesByStep = new Map<number, typeof nodes>();

  nodes.forEach((node) => {
    nodesByStep.set(node.step_index, [
      ...(nodesByStep.get(node.step_index) ?? []),
      node,
    ]);
  });
  const stepEntries = [...nodesByStep.entries()].sort(
    ([leftStep], [rightStep]) => leftStep - rightStep
  );

  return (
    <section className="lineage-graph">
      <div className="panel-section-heading">
        <h3>Lineage graph</h3>
        <p>
          State history for {getShortSubregionLabel(feature.properties.sub_region_id)}.
        </p>
      </div>
      <div className="lineage-family-tree">
        {stepEntries.map(([stepIndex, stepNodes], stepEntryIndex) => (
          <div className="lineage-column" key={stepIndex}>
            <span className="lineage-column-title">
              {stepIndex === 0 ? "Selected tiles" : `T${stepIndex}`}
            </span>
            {stepNodes.map((node) => (
              <div
                className={`lineage-node${node.is_current ? " current" : ""}`}
                key={node.id}
              >
                <strong>{node.label}</strong>
                <small title={node.event_label}>
                  {node.step_index === 0
                    ? "Current selected tile set"
                    : formatEventLabel(node.event_label)}
                </small>
                <span>
                  {node.tile_count} tiles
                  {node.selected_tile_count !== node.tile_count
                    ? `, ${node.selected_tile_count} selected`
                    : ""}
                </span>
              </div>
            ))}
            {stepEntryIndex < stepEntries.length - 1 ? (
              <i className="lineage-column-edge">
                {edges.filter((edge) =>
                  stepNodes.some((node) => node.id === edge.source)
                ).length}
              </i>
            ) : null}
          </div>
        ))}
      </div>
      <p className="lineage-current">
        Current state: <strong>{getFeatureStateLabel(feature)}</strong>
      </p>
    </section>
  );
}

export default function InformationPanel({
  importEvents,
  importEventsStatus,
  importEventsError,
  selectedImportEvent,
  onSelectImportEvent,
  level,
  hoveredState,
  hoveredSubRegionId,
  selectedSubRegionId,
  onSelectSubRegion,
  subregions,
  subregionStatus,
  subregionError,
  modelType,
  subregionViewMode,
  onSubregionViewModeChange,
  availabilityFocus,
  onModelTypeChange,
  onAvailabilityFocusChange,
  selectedSubregionFeature,
  datasetStatus,
  datasetError,
  datasetSummary,
  selectedTileStatus,
  selectedTileError,
  selectedTileCount,
  lineage,
  lineageStatus,
  lineageError,
  sparseCube,
  sparseCubeStatus,
  sparseCubeError,
  selectedSparseCubeVoxel,
  selectedAreaConfig,
  resolutionM,
  subregionColorMode,
  onSubregionColorModeChange,
}: InformationPanelProps) {
  const hoveredSubRegion = findSubregion(subregions, hoveredSubRegionId);
  const activeSubRegion =
    hoveredSubRegion ?? selectedSubregionFeature ?? findSubregion(subregions, selectedSubRegionId);
  const activeProperties = activeSubRegion?.properties ?? null;
  const activeStateLabel = activeSubRegion
    ? getFeatureStateLabel(activeSubRegion)
    : null;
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
  const modelOptions =
    selectedAreaConfig.modelOptions.length > 0
      ? selectedAreaConfig.modelOptions
      : DATABASE_MODEL_OPTIONS;
  const colorLegendItems = getColorLegendItems(
    focusedSubregions,
    subregionColorMode
  );
  const datasetRollup = getDatasetRollup(datasetSummary);
  const stateLegendItems =
    subregionColorMode === "temporal_state"
      ? colorLegendItems
      : [];
  const oldestState = stateLegendItems[0];
  const newestState = stateLegendItems.at(-1);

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
            <h2>{selectedAreaConfig.title}</h2>
            <p className="level-label">{selectedAreaConfig.levelLabel}</p>
            <p className="sidebar-description">{selectedAreaConfig.description}</p>

            {selectedAreaConfig.id === "leeds" ? (
              <ImportEventsPanel data={importEvents} status={importEventsStatus}
                error={importEventsError} selectedEvent={selectedImportEvent}
                onSelectEvent={onSelectImportEvent} />
            ) : null}

            <div className="filter-panel" aria-label="Sub-region filters">
              <div className="filter-group">
                <span>View</span>
                <div className="segmented-control">
                  <button
                    type="button"
                    className={
                      subregionViewMode === "tile-events" ? "active" : ""
                    }
                    onClick={() => onSubregionViewModeChange("tile-events")}
                  >
                    Raw Tiles
                  </button>
                  <button
                    type="button"
                    className={
                      subregionViewMode === "subregions" ? "active" : ""
                    }
                    onClick={() => onSubregionViewModeChange("subregions")}
                  >
                    Sub-region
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
                  Raw Tiles follows the selected event. Sub-region shows the
                  derived connected coverage areas.
                </small>
              </div>
              <div className="filter-group">
                <span>DEM model</span>
                <div className="segmented-control">
                  {modelOptions.map((option) => (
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
                <span>Map color</span>
                <div className="segmented-control">
                  <button
                    type="button"
                    className={
                      subregionColorMode === "temporal_state" ? "active" : ""
                    }
                    onClick={() => onSubregionColorModeChange("temporal_state")}
                  >
                    By state
                  </button>
                  <button
                    type="button"
                    className={
                      subregionColorMode === "sub_region_id" ? "active" : ""
                    }
                    onClick={() => onSubregionColorModeChange("sub_region_id")}
                  >
                    By ID
                  </button>
                </div>
                <small>
                  State colors run from older/lower availability in light green
                  to newer/higher availability in dark green.
                </small>
              </div>
              <div className="filter-group">
                <span>Availability focus</span>
                <div className="segmented-control">
                  <button
                    type="button"
                    className={availabilityFocus === "all" ? "active" : ""}
                    onClick={() => onAvailabilityFocusChange("all")}
                  >
                    All states
                  </button>
                </div>
                <small>
                  Individual event states are summarized instead of listed as
                  separate controls.
                </small>
              </div>
            </div>

            <section className="map-legend" aria-label="Sub-region map legend">
              <div className="panel-section-heading">
                <h3>Map legend</h3>
                <p>
                  {subregionColorMode === "sub_region_id"
                    ? "Each visible sub-region is assigned an individual color."
                    : "Temporal states are ordered from older/lower availability in lighter green to newer/higher availability in darker green."}
                </p>
              </div>
              {subregionColorMode === "temporal_state" ? (
                <div className="state-gradient-legend">
                  <div
                    className="state-gradient-bar"
                    style={{
                      background: `linear-gradient(90deg, ${
                        oldestState?.color ?? "#dceee2"
                      }, ${newestState?.color ?? "#0f4f3a"})`,
                    }}
                  />
                  <div className="state-gradient-labels">
                    <span>
                      Older / lower
                      <small>{oldestState?.label ?? "No state"}</small>
                    </span>
                    <span>
                      Newer / higher
                      <small>{newestState?.label ?? "No state"}</small>
                    </span>
                  </div>
                  <small>{availabilityStateCount} availability states shown.</small>
                </div>
              ) : (
                <div className="id-swatch-legend">
                  {colorLegendItems.map((item) => (
                    <i
                      key={item.key}
                      style={{ background: item.color }}
                      title={`${item.label}: ${item.detail}`}
                    />
                  ))}
                  <small>
                    Each swatch is one visible sub-region. Hover or select a
                    polygon for the exact ID.
                  </small>
                </div>
              )}
            </section>

            <SelectedSubregionLineageGraph
              feature={selectedSubregionFeature}
              lineage={lineage}
              status={lineageStatus}
              error={lineageError}
            />

            <StatusMessage status={subregionStatus} error={subregionError} />
            {subregionViewMode === "sparse-cube" ? (
              <StatusMessage status={sparseCubeStatus} error={sparseCubeError} />
            ) : null}

            <div className="metadata-grid">
              <div>
                <span>Area</span>
                <strong>{selectedAreaConfig.shortTitle}</strong>
              </div>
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
                <span>Source CRS</span>
                <strong>{selectedAreaConfig.sourceCrs}</strong>
              </div>
              {resolutionM !== undefined ? (
                <div>
                  <span>Resolution</span>
                  <strong>{resolutionM}m</strong>
                </div>
              ) : selectedAreaConfig.id === "leeds" ? (
                <div>
                  <span>Resolution</span>
                  <strong>All native</strong>
                </div>
              ) : null}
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
                  ? `${activeProperties.model_type}, ${activeProperties.tile_count} tiles, ${activeStateLabel}`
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
                    <dt>Current state</dt>
                    <dd>
                      {getFeatureStateLabel(selectedSubregionFeature)}
                    </dd>
                  </div>
                  <div>
                    <dt>State steps</dt>
                    <dd>
                      {selectedSubregionFeature.properties.event_count ??
                        selectedSubregionFeature.properties.event_labels
                          ?.length ??
                        1}
                    </dd>
                  </div>
                  {selectedSubregionFeature.properties.resolution_m ? (
                    <div>
                      <dt>Resolution</dt>
                      <dd>
                        {selectedSubregionFeature.properties.resolution_m}m
                      </dd>
                    </div>
                  ) : null}
                  <div>
                    <dt>Tile count</dt>
                    <dd>{selectedSubregionFeature.properties.tile_count}</dd>
                  </div>
                  <div>
                    <dt>Visible tiles</dt>
                    <dd>
                      {selectedTileStatus === "loading"
                        ? "Loading..."
                        : `${selectedTileCount} clipped tile footprint${
                            selectedTileCount === 1 ? "" : "s"
                          }`}
                    </dd>
                  </div>
                  <div>
                    <dt>Coverage version</dt>
                    <dd>
                      {formatCoverageVersion(
                        selectedSubregionFeature.properties.coverage_version
                      )}
                    </dd>
                  </div>
                </dl>
                <StatusMessage
                  status={selectedTileStatus}
                  error={selectedTileError}
                />

                <div className="panel-section-heading">
                  <h3>Dataset link summary</h3>
                </div>
                <StatusMessage status={datasetStatus} error={datasetError} />
                {datasetStatus === "success" ? (
                  <div className="metadata-grid compact">
                    <div>
                      <span>Dataset links</span>
                      <strong>{datasetRollup.totalLinks}</strong>
                    </div>
                    <div>
                      <span>Events</span>
                      <strong>{datasetRollup.campaignCount}</strong>
                    </div>
                    <div>
                      <span>Products</span>
                      <strong>{datasetRollup.productCount}</strong>
                    </div>
                    <div>
                      <span>Latest event</span>
                      <strong>{formatEventLabel(datasetRollup.latestCampaign)}</strong>
                    </div>
                  </div>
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
