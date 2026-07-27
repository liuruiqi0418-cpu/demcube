import type { DatabaseSubregionFeature } from "../types/dem";

const stateGradient = [
  "#dceee2",
  "#b8dcc4",
  "#8fc79f",
  "#5fae78",
  "#237457",
  "#0f4f3a",
];

function componentToHex(value: number) {
  return value.toString(16).padStart(2, "0");
}

function hslToHex(hue: number, saturation: number, lightness: number) {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const segment = hue / 60;
  const x = chroma * (1 - Math.abs((segment % 2) - 1));
  const match = lightness - chroma / 2;
  const [red, green, blue] =
    segment < 1
      ? [chroma, x, 0]
      : segment < 2
        ? [x, chroma, 0]
        : segment < 3
          ? [0, chroma, x]
          : segment < 4
            ? [0, x, chroma]
            : segment < 5
              ? [x, 0, chroma]
              : [chroma, 0, x];

  return `#${componentToHex(Math.round((red + match) * 255))}${componentToHex(
    Math.round((green + match) * 255)
  )}${componentToHex(Math.round((blue + match) * 255))}`;
}

export function getSubregionIdColor(index: number) {
  const hue = (index * 137.508 + 148) % 360;
  const lightness = 0.42 + (index % 3) * 0.07;

  return hslToHex(hue, 0.58, lightness);
}

export function getStateColor(order: number, maxOrder: number) {
  if (maxOrder <= 0) {
    return stateGradient[stateGradient.length - 1];
  }

  const scaledIndex = Math.round(
    (order / maxOrder) * (stateGradient.length - 1)
  );

  return stateGradient[
    Math.max(0, Math.min(stateGradient.length - 1, scaledIndex))
  ];
}

export function getStateDisplayLabel(feature: DatabaseSubregionFeature) {
  const eventLabels = feature.properties.event_labels?.filter(Boolean) ?? [];

  if (eventLabels.length > 0) {
    if (eventLabels.length <= 3) {
      return eventLabels.join(" + ");
    }

    return `${eventLabels.length} events, latest ${getLatestEventYear(feature) ?? "unknown"}`;
  }

  return feature.properties.temporal_stack_id
    .replaceAll("__", " + ")
    .replaceAll("_", " + ");
}

export function getLatestEventYear(feature: DatabaseSubregionFeature) {
  const eventLabels = feature.properties.event_labels ?? [];
  const years = eventLabels.flatMap((label) =>
    [...label.matchAll(/(19|20)\d{2}/g)].map((match) => Number(match[0]))
  );

  if (years.length > 0) {
    return Math.max(...years);
  }

  if (feature.properties.temporal_stack_id === "ALS1_ALS2_ALS3") {
    return 3;
  }

  if (feature.properties.temporal_stack_id === "ALS1_ALS2") {
    return 2;
  }

  return feature.properties.event_count ?? 0;
}

export function getTemporalStateSortKey(feature: DatabaseSubregionFeature) {
  return [
    getLatestEventYear(feature) ?? 0,
    feature.properties.event_count ?? 0,
    feature.properties.temporal_stack_id,
  ] as const;
}

export function getMaxStateOrder(features: DatabaseSubregionFeature[]) {
  return Math.max(
    0,
    ...features.map((feature) => feature.properties.state_order ?? 0)
  );
}
