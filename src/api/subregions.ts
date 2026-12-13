import type {
  DatabaseSubregionFeatureCollection,
  DatasetLinkResponse,
  DatasetSummary,
  DatabaseModelType,
  DatabaseTemporalStackId,
  SparseCubeResponse,
  AreaId,
  SubregionTileFeatureCollection,
  TileEventFeatureCollection,
  SubregionLineageResponse,
  ImportEventsResponse,
} from "../types/dem";
import {
  getStateDisplayLabel,
  getTemporalStateSortKey,
} from "../data/subregionColors";

export const DATABASE_MODEL_OPTIONS: DatabaseModelType[] = ["DTM", "DSM"];
export const DATABASE_TEMPORAL_STACK_OPTIONS: DatabaseTemporalStackId[] = [
  "ALS1_ALS2",
  "ALS1_ALS2_ALS3",
];
export const DEFAULT_DATABASE_MODEL_TYPE: DatabaseModelType = "DTM";
export const DEFAULT_DATABASE_TEMPORAL_STACK_ID: DatabaseTemporalStackId =
  "ALS1_ALS2_ALS3";

function assertOk(response: Response) {
  if (!response.ok) {
    throw new Error(`API request failed with status ${response.status}`);
  }
}

export async function fetchImportEvents(signal?: AbortSignal) {
  const response = await fetch("/api/import-events?areaId=leeds", { signal });
  assertOk(response);
  return (await response.json()) as ImportEventsResponse;
}

export async function fetchImportEventTiles(importEventId: string, signal?: AbortSignal) {
  const response = await fetch(
    `/api/import-events/${encodeURIComponent(importEventId)}/tiles`,
    { signal }
  );
  assertOk(response);
  return (await response.json()) as TileEventFeatureCollection;
}

function enrichSubregionCollection(
  collection: DatabaseSubregionFeatureCollection
): DatabaseSubregionFeatureCollection {
  const eventOrderById = getEventOrderById(collection);
  const stateEntries = [
    ...new Map(
      collection.features.map((feature) => [
        feature.properties.temporal_stack_id,
        feature,
      ])
    ).values(),
  ].sort((left, right) => {
    const leftKey = getTemporalStateSortKey(left);
    const rightKey = getTemporalStateSortKey(right);

    return (
      leftKey[0] - rightKey[0] ||
      leftKey[1] - rightKey[1] ||
      leftKey[2].localeCompare(rightKey[2])
    );
  });
  const stateOrderById = new Map(
    stateEntries.map((feature, index) => [
      feature.properties.temporal_stack_id,
      index,
    ])
  );
  const stateLabelById = new Map(
    stateEntries.map((feature) => [
      feature.properties.temporal_stack_id,
      getStateDisplayLabel(feature),
    ])
  );

  return {
    ...collection,
    features: collection.features
      .slice()
      .sort((left, right) =>
        left.properties.sub_region_id.localeCompare(
          right.properties.sub_region_id
        )
      )
      .map((feature, index) => {
        const eventOrders =
          feature.properties.event_labels
            ?.map((label) => eventOrderById.get(label))
            .filter((order): order is number => typeof order === "number") ??
          [];

        return {
          ...feature,
          properties: {
            ...feature.properties,
            color_index: index,
            event_orders: eventOrders,
            first_event_order:
              eventOrders.length > 0 ? Math.min(...eventOrders) : undefined,
            latest_event_order:
              eventOrders.length > 0 ? Math.max(...eventOrders) : undefined,
            geometry_sort_area: getGeometrySortArea(feature.geometry.coordinates),
            state_order:
              stateOrderById.get(feature.properties.temporal_stack_id) ?? 0,
            state_label:
              stateLabelById.get(feature.properties.temporal_stack_id) ??
              feature.properties.temporal_stack_id,
          },
        };
      }),
  };
}

function getEventSortKey(label: string) {
  const dates = [...label.matchAll(/(19|20)\d{6}/g)].map((match) => match[0]);

  if (dates.length > 0) {
    return dates.join("_");
  }

  const alsMatch = label.match(/ALS(\d+)/i);

  if (alsMatch) {
    return `ALS_${alsMatch[1].padStart(3, "0")}`;
  }

  return label;
}

function getEventOrderById(collection: DatabaseSubregionFeatureCollection) {
  const labels = [
    ...new Set(
      collection.features.flatMap(
        (feature) => feature.properties.event_labels?.filter(Boolean) ?? []
      )
    ),
  ].sort((left, right) =>
    getEventSortKey(left).localeCompare(getEventSortKey(right))
  );

  return new Map(labels.map((label, index) => [label, index]));
}

function collectGeometryPoints(value: unknown, points: Array<[number, number]>) {
  if (!Array.isArray(value)) {
    return;
  }

  if (
    value.length >= 2 &&
    typeof value[0] === "number" &&
    typeof value[1] === "number"
  ) {
    points.push([value[0], value[1]]);
    return;
  }

  value.forEach((child) => collectGeometryPoints(child, points));
}

function getGeometrySortArea(coordinates: unknown) {
  const points: Array<[number, number]> = [];

  collectGeometryPoints(coordinates, points);

  if (points.length === 0) {
    return Number.POSITIVE_INFINITY;
  }

  const bounds = points.reduce(
    (nextBounds, [x, y]) => ({
      minX: Math.min(nextBounds.minX, x),
      minY: Math.min(nextBounds.minY, y),
      maxX: Math.max(nextBounds.maxX, x),
      maxY: Math.max(nextBounds.maxY, y),
    }),
    {
      minX: Number.POSITIVE_INFINITY,
      minY: Number.POSITIVE_INFINITY,
      maxX: Number.NEGATIVE_INFINITY,
      maxY: Number.NEGATIVE_INFINITY,
    }
  );

  return (bounds.maxX - bounds.minX) * (bounds.maxY - bounds.minY);
}

export async function fetchDatabaseSubregions(
  areaId: AreaId,
  modelType: DatabaseModelType,
  temporalStackId?: DatabaseTemporalStackId,
  resolutionM?: number,
  signal?: AbortSignal
) {
  const params = new URLSearchParams({
    areaId,
    modelType,
  });

  if (temporalStackId) {
    params.set("temporalStackId", temporalStackId);
  }

  if (resolutionM !== undefined) {
    params.set("resolutionM", String(resolutionM));
  }

  const response = await fetch(`/api/subregions?${params.toString()}`, {
    signal,
  });

  assertOk(response);

  return enrichSubregionCollection(
    (await response.json()) as DatabaseSubregionFeatureCollection
  );
}

export async function fetchModelSubregions(
  areaId: AreaId,
  modelType: DatabaseModelType,
  resolutionM?: number,
  signal?: AbortSignal
) {
  return fetchDatabaseSubregions(
    areaId,
    modelType,
    undefined,
    resolutionM,
    signal
  );
}

export async function fetchSubregionDatasets(
  areaId: AreaId,
  subRegionId: string,
  signal?: AbortSignal
) {
  const params = new URLSearchParams({
    areaId,
  });
  const response = await fetch(
    `/api/subregions/${encodeURIComponent(
      subRegionId
    )}/datasets?${params.toString()}`,
    { signal }
  );

  assertOk(response);

  return (await response.json()) as DatasetLinkResponse;
}

export async function fetchSubregionTiles(
  areaId: AreaId,
  subRegionId: string,
  signal?: AbortSignal
) {
  const params = new URLSearchParams({
    areaId,
  });
  const response = await fetch(
    `/api/subregions/${encodeURIComponent(
      subRegionId
    )}/tiles?${params.toString()}`,
    { signal }
  );

  assertOk(response);

  return (await response.json()) as SubregionTileFeatureCollection;
}

export async function fetchTileEvents(
  areaId: AreaId,
  modelType: DatabaseModelType,
  campaign: string,
  resolutionM?: number,
  signal?: AbortSignal
) {
  const params = new URLSearchParams({
    areaId,
    modelType,
    campaign,
  });

  if (resolutionM !== undefined) {
    params.set("resolutionM", String(resolutionM));
  }

  const response = await fetch(`/api/tile-events?${params.toString()}`, {
    signal,
  });

  assertOk(response);

  return (await response.json()) as TileEventFeatureCollection;
}

export async function fetchSubregionLineage(
  areaId: AreaId,
  subRegionId: string,
  signal?: AbortSignal
) {
  const params = new URLSearchParams({
    areaId,
  });
  const response = await fetch(
    `/api/subregions/${encodeURIComponent(
      subRegionId
    )}/lineage?${params.toString()}`,
    { signal }
  );

  assertOk(response);

  return (await response.json()) as SubregionLineageResponse;
}

export async function fetchSparseCube(
  areaId: AreaId,
  modelType: DatabaseModelType,
  resolutionM?: number,
  signal?: AbortSignal
) {
  const params = new URLSearchParams({
    areaId,
    modelType,
  });

  if (resolutionM !== undefined) {
    params.set("resolutionM", String(resolutionM));
  }

  const response = await fetch(`/api/sparse-cube?${params.toString()}`, {
    signal,
  });

  assertOk(response);

  return (await response.json()) as SparseCubeResponse;
}

export function summarizeDatasetLinks(
  response: DatasetLinkResponse
): DatasetSummary[] {
  const summaryByKey = new Map<string, DatasetSummary>();

  response.datasets.forEach((dataset) => {
    const productName = dataset.odc_product_name ?? "Unknown product";
    const key = `${dataset.campaign}\u0000${productName}`;
    const existing = summaryByKey.get(key);

    if (existing) {
      existing.count += 1;
      return;
    }

    summaryByKey.set(key, {
      campaign: dataset.campaign,
      productName,
      count: 1,
    });
  });

  return [...summaryByKey.values()].sort((left, right) => {
    const campaignOrder = left.campaign.localeCompare(right.campaign);
    return campaignOrder === 0
      ? left.productName.localeCompare(right.productName)
      : campaignOrder;
  });
}
