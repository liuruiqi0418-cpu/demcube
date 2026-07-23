import type {
  DatabaseSubregionFeatureCollection,
  DatasetLinkResponse,
  DatasetSummary,
  DatabaseModelType,
  DatabaseTemporalStackId,
  SparseCubeResponse,
} from "../types/dem";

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

export async function fetchDatabaseSubregions(
  modelType: DatabaseModelType,
  temporalStackId: DatabaseTemporalStackId,
  signal?: AbortSignal
) {
  const params = new URLSearchParams({
    modelType,
    temporalStackId,
  });
  const response = await fetch(`/api/subregions?${params.toString()}`, {
    signal,
  });

  assertOk(response);

  return (await response.json()) as DatabaseSubregionFeatureCollection;
}

export async function fetchModelSubregions(
  modelType: DatabaseModelType,
  signal?: AbortSignal
) {
  const collections = await Promise.all(
    DATABASE_TEMPORAL_STACK_OPTIONS.map((temporalStackId) =>
      fetchDatabaseSubregions(modelType, temporalStackId, signal)
    )
  );

  return {
    type: "FeatureCollection",
    features: collections.flatMap((collection) => collection.features),
  } satisfies DatabaseSubregionFeatureCollection;
}

export async function fetchSubregionDatasets(
  subRegionId: string,
  signal?: AbortSignal
) {
  const response = await fetch(
    `/api/subregions/${encodeURIComponent(subRegionId)}/datasets`,
    { signal }
  );

  assertOk(response);

  return (await response.json()) as DatasetLinkResponse;
}

export async function fetchSparseCube(
  modelType: DatabaseModelType,
  signal?: AbortSignal
) {
  const params = new URLSearchParams({
    modelType,
  });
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
