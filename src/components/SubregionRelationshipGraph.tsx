import { memo, useMemo, useState } from "react";
import type {
  AvailabilityFocus,
  DatabaseSubregionFeature,
  DatabaseTemporalStackId,
  SubregionLoadStatus,
} from "../types/dem";

interface SubregionRelationshipGraphProps {
  subregions: DatabaseSubregionFeature[];
  selectedSubRegionId: string | null;
  hoveredSubRegionId: string | null;
  availabilityFocus: AvailabilityFocus;
  status: SubregionLoadStatus;
  error: string | null;
  onSelectSubRegion: (subRegionId: string) => void;
  onHoverSubRegion: (subRegionId: string | null) => void;
}

interface GraphPoint {
  x: number;
  y: number;
}

interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface Segment {
  start: GraphPoint;
  end: GraphPoint;
}

interface LayerLayout {
  top: number;
  height: number;
  nodeY: number;
  className: string;
  label: string;
}

interface GraphConfig {
  width: number;
  height: number;
  left: number;
  bandWidth: number;
  layers: Record<DatabaseTemporalStackId, LayerLayout>;
}

interface GraphNode {
  id: string;
  label: string;
  temporalStackId: DatabaseTemporalStackId;
  tileCount: number;
  screen: GraphPoint;
  bbox: BoundingBox;
  segments: Segment[];
}

interface GraphEdge {
  id: string;
  source: GraphNode;
  target: GraphNode;
  sameState: boolean;
  path: string;
}

interface GraphModel {
  nodes: GraphNode[];
  edges: GraphEdge[];
  sameStateEdges: GraphEdge[];
  crossStateEdges: GraphEdge[];
  sameStateEdgesByLayer: Map<DatabaseTemporalStackId, GraphEdge[]>;
}

type RawGraphNode = Omit<GraphNode, "screen">;
type RawGraphEdge = Omit<GraphEdge, "source" | "target" | "path"> & {
  sourceId: string;
  targetId: string;
};

const graphLayerOrder: DatabaseTemporalStackId[] = [
  "ALS1_ALS2_ALS3",
  "ALS1_ALS2",
];
const adjacencyTolerance = 0.00018;
const nodeWidth = 76;
const nodeHeight = 30;

const compactConfig: GraphConfig = {
  width: 520,
  height: 340,
  left: 38,
  bandWidth: 444,
  layers: {
    ALS1_ALS2_ALS3: {
      top: 38,
      height: 106,
      nodeY: 104,
      className: "signature-111",
      label: "ALS1 + ALS2 + ALS3",
    },
    ALS1_ALS2: {
      top: 168,
      height: 106,
      nodeY: 234,
      className: "signature-110",
      label: "ALS1 + ALS2",
    },
  },
};

const expandedConfig: GraphConfig = {
  width: 520,
  height: 470,
  left: 34,
  bandWidth: 452,
  layers: {
    ALS1_ALS2_ALS3: {
      top: 52,
      height: 142,
      nodeY: 136,
      className: "signature-111",
      label: "ALS1 + ALS2 + ALS3",
    },
    ALS1_ALS2: {
      top: 226,
      height: 142,
      nodeY: 310,
      className: "signature-110",
      label: "ALS1 + ALS2",
    },
  },
};

function formatTemporalStack(temporalStackId: DatabaseTemporalStackId) {
  return temporalStackId.replaceAll("_", " + ");
}

function abbreviateTemporalStack(temporalStackId: DatabaseTemporalStackId) {
  return temporalStackId === "ALS1_ALS2_ALS3" ? "S123" : "S12";
}

function getShortSubregionLabel(
  subRegionId: string,
  temporalStackId: DatabaseTemporalStackId
) {
  const match = subRegionId.match(/R0*(\d+)$/);
  const regionNumber = match?.[1].padStart(3, "0") ?? subRegionId;

  return `${abbreviateTemporalStack(temporalStackId)}-R${regionNumber}`;
}

function isPoint(value: unknown): value is [number, number] {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    typeof value[0] === "number" &&
    typeof value[1] === "number"
  );
}

function collectPoints(value: unknown, points: GraphPoint[]) {
  if (!Array.isArray(value)) {
    return;
  }

  if (isPoint(value)) {
    points.push({ x: value[0], y: value[1] });
    return;
  }

  value.forEach((child) => collectPoints(child, points));
}

function collectRingSegments(value: unknown, segments: Segment[]) {
  if (!Array.isArray(value)) {
    return;
  }

  if (value.every(isPoint)) {
    const ring = value.map((point) => ({ x: point[0], y: point[1] }));

    for (let index = 1; index < ring.length; index += 1) {
      segments.push({
        start: ring[index - 1],
        end: ring[index],
      });
    }

    return;
  }

  value.forEach((child) => collectRingSegments(child, segments));
}

function getBoundingBox(points: GraphPoint[]): BoundingBox {
  return points.reduce(
    (bbox, point) => ({
      minX: Math.min(bbox.minX, point.x),
      minY: Math.min(bbox.minY, point.y),
      maxX: Math.max(bbox.maxX, point.x),
      maxY: Math.max(bbox.maxY, point.y),
    }),
    {
      minX: Number.POSITIVE_INFINITY,
      minY: Number.POSITIVE_INFINITY,
      maxX: Number.NEGATIVE_INFINITY,
      maxY: Number.NEGATIVE_INFINITY,
    }
  );
}

function bboxDistance(left: BoundingBox, right: BoundingBox) {
  const gapX = Math.max(0, right.minX - left.maxX, left.minX - right.maxX);
  const gapY = Math.max(0, right.minY - left.maxY, left.minY - right.maxY);

  return Math.hypot(gapX, gapY);
}

function squaredDistance(left: GraphPoint, right: GraphPoint) {
  return (left.x - right.x) ** 2 + (left.y - right.y) ** 2;
}

function pointToSegmentDistanceSquared(point: GraphPoint, segment: Segment) {
  const vectorX = segment.end.x - segment.start.x;
  const vectorY = segment.end.y - segment.start.y;
  const lengthSquared = vectorX ** 2 + vectorY ** 2;

  if (lengthSquared === 0) {
    return squaredDistance(point, segment.start);
  }

  const projection = Math.max(
    0,
    Math.min(
      1,
      ((point.x - segment.start.x) * vectorX +
        (point.y - segment.start.y) * vectorY) /
        lengthSquared
    )
  );
  const projectedPoint = {
    x: segment.start.x + projection * vectorX,
    y: segment.start.y + projection * vectorY,
  };

  return squaredDistance(point, projectedPoint);
}

function orientation(a: GraphPoint, b: GraphPoint, c: GraphPoint) {
  return (b.y - a.y) * (c.x - b.x) - (b.x - a.x) * (c.y - b.y);
}

function segmentsIntersect(left: Segment, right: Segment) {
  const o1 = orientation(left.start, left.end, right.start);
  const o2 = orientation(left.start, left.end, right.end);
  const o3 = orientation(right.start, right.end, left.start);
  const o4 = orientation(right.start, right.end, left.end);

  return o1 * o2 <= 0 && o3 * o4 <= 0;
}

function segmentDistanceSquared(left: Segment, right: Segment) {
  if (segmentsIntersect(left, right)) {
    return 0;
  }

  return Math.min(
    pointToSegmentDistanceSquared(left.start, right),
    pointToSegmentDistanceSquared(left.end, right),
    pointToSegmentDistanceSquared(right.start, left),
    pointToSegmentDistanceSquared(right.end, left)
  );
}

function nodesAreAdjacent(left: RawGraphNode, right: RawGraphNode) {
  if (bboxDistance(left.bbox, right.bbox) > adjacencyTolerance) {
    return false;
  }

  const toleranceSquared = adjacencyTolerance ** 2;

  return left.segments.some((leftSegment) =>
    right.segments.some(
      (rightSegment) =>
        segmentDistanceSquared(leftSegment, rightSegment) <= toleranceSquared
    )
  );
}

function getRawNodes(subregions: DatabaseSubregionFeature[]) {
  return subregions
    .map((feature) => {
      const points: GraphPoint[] = [];
      const segments: Segment[] = [];
      const temporalStackId = feature.properties
        .temporal_stack_id as DatabaseTemporalStackId;

      collectPoints(feature.geometry.coordinates, points);
      collectRingSegments(feature.geometry.coordinates, segments);

      return {
        id: feature.properties.sub_region_id,
        label: getShortSubregionLabel(
          feature.properties.sub_region_id,
          temporalStackId
        ),
        temporalStackId,
        tileCount: feature.properties.tile_count,
        bbox: getBoundingBox(points),
        segments,
      };
    })
    .sort((left, right) => left.id.localeCompare(right.id));
}

function getRawEdges(nodes: RawGraphNode[]) {
  const edges: RawGraphEdge[] = [];

  nodes.forEach((source, sourceIndex) => {
    nodes.slice(sourceIndex + 1).forEach((target) => {
      if (!nodesAreAdjacent(source, target)) {
        return;
      }

      edges.push({
        id: `${source.id}-${target.id}`,
        sourceId: source.id,
        targetId: target.id,
        sameState: source.temporalStackId === target.temporalStackId,
      });
    });
  });

  return edges;
}

function getLayerNodes(
  nodes: RawGraphNode[],
  temporalStackId: DatabaseTemporalStackId
) {
  return nodes.filter((node) => node.temporalStackId === temporalStackId);
}

function getSameStateNeighbors(
  node: RawGraphNode,
  layerNodes: RawGraphNode[],
  edges: RawGraphEdge[]
) {
  const layerNodeIds = new Set(layerNodes.map((layerNode) => layerNode.id));

  return edges
    .filter(
      (edge) =>
        edge.sameState &&
        (edge.sourceId === node.id || edge.targetId === node.id)
    )
    .map((edge) => (edge.sourceId === node.id ? edge.targetId : edge.sourceId))
    .filter((nodeId) => layerNodeIds.has(nodeId))
    .sort((left, right) => left.localeCompare(right));
}

function getLayerComponents(
  layerNodes: RawGraphNode[],
  edges: RawGraphEdge[]
) {
  const remaining = new Set(layerNodes.map((node) => node.id));
  const nodeById = new Map(layerNodes.map((node) => [node.id, node]));
  const components: RawGraphNode[][] = [];

  [...remaining].sort((left, right) => left.localeCompare(right)).forEach((id) => {
    if (!remaining.has(id)) {
      return;
    }

    const component: RawGraphNode[] = [];
    const queue = [id];

    remaining.delete(id);

    while (queue.length > 0) {
      const nextId = queue.shift();
      const node = nextId ? nodeById.get(nextId) : null;

      if (!node) {
        continue;
      }

      component.push(node);

      getSameStateNeighbors(node, layerNodes, edges).forEach((neighborId) => {
        if (!remaining.has(neighborId)) {
          return;
        }

        remaining.delete(neighborId);
        queue.push(neighborId);
      });
    }

    components.push(
      component.sort((left, right) => left.id.localeCompare(right.id))
    );
  });

  return components.sort((left, right) => left[0].id.localeCompare(right[0].id));
}

function orderLayerByComponents(
  layerNodes: RawGraphNode[],
  edges: RawGraphEdge[]
) {
  return getLayerComponents(layerNodes, edges).flat();
}

function getCrossNeighbors(nodeId: string, edges: RawGraphEdge[]) {
  return edges
    .filter(
      (edge) =>
        !edge.sameState && (edge.sourceId === nodeId || edge.targetId === nodeId)
    )
    .map((edge) => (edge.sourceId === nodeId ? edge.targetId : edge.sourceId));
}

function getCrossNeighborScore(
  component: RawGraphNode[],
  otherIndex: Map<string, number>,
  edges: RawGraphEdge[]
) {
  const neighborIndexes = component.flatMap((node) =>
    getCrossNeighbors(node.id, edges)
      .map((id) => otherIndex.get(id))
      .filter((index): index is number => index !== undefined)
  );

  return neighborIndexes.length > 0
    ? neighborIndexes.reduce((sum, index) => sum + index, 0) /
        neighborIndexes.length
    : Number.POSITIVE_INFINITY;
}

function sortLayerByBarycenter(
  layerNodes: RawGraphNode[],
  otherLayerOrder: RawGraphNode[],
  edges: RawGraphEdge[]
) {
  const otherIndex = new Map(
    otherLayerOrder.map((node, index) => [node.id, index])
  );
  const components = getLayerComponents(layerNodes, edges);

  return components
    .sort((left, right) => {
      const leftScore = getCrossNeighborScore(left, otherIndex, edges);
      const rightScore = getCrossNeighborScore(right, otherIndex, edges);

      return leftScore === rightScore
        ? left[0].id.localeCompare(right[0].id)
        : leftScore - rightScore;
    })
    .flat();
}

function getLayerOrders(nodes: RawGraphNode[], edges: RawGraphEdge[]) {
  const orders = new Map<DatabaseTemporalStackId, RawGraphNode[]>();

  graphLayerOrder.forEach((temporalStackId) => {
    orders.set(
      temporalStackId,
      orderLayerByComponents(getLayerNodes(nodes, temporalStackId), edges)
    );
  });

  for (let iteration = 0; iteration < 5; iteration += 1) {
    const topOrder = orders.get("ALS1_ALS2_ALS3") ?? [];
    const bottomOrder = orders.get("ALS1_ALS2") ?? [];

    orders.set(
      "ALS1_ALS2_ALS3",
      sortLayerByBarycenter(topOrder, bottomOrder, edges)
    );
    orders.set(
      "ALS1_ALS2",
      sortLayerByBarycenter(
        orders.get("ALS1_ALS2") ?? [],
        orders.get("ALS1_ALS2_ALS3") ?? [],
        edges
      )
    );
  }

  return orders;
}

function assignNodePositions(
  nodes: RawGraphNode[],
  edges: RawGraphEdge[],
  config: GraphConfig
) {
  const positionedNodes: GraphNode[] = [];
  const orders = getLayerOrders(nodes, edges);

  graphLayerOrder.forEach((temporalStackId) => {
    const layerNodes = orders.get(temporalStackId) ?? [];
    const layer = config.layers[temporalStackId];
    const availableWidth = config.bandWidth - 112;
    const startX = config.left + 56;
    const step =
      layerNodes.length > 1 ? availableWidth / (layerNodes.length - 1) : 0;
    const soloOffset = layerNodes.length === 1 ? availableWidth / 2 : 0;

    layerNodes.forEach((node, index) => {
      positionedNodes.push({
        ...node,
        screen: {
          x: startX + soloOffset + step * index,
          y: layer.nodeY,
        },
      });
    });
  });

  return positionedNodes;
}

function nodeBoundaryPoint(source: GraphPoint, target: GraphPoint) {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const length = Math.max(Math.hypot(dx, dy), 0.000001);
  const radiusX = nodeWidth / 2 + 6;
  const radiusY = nodeHeight / 2 + 5;
  const scale = 1 / Math.hypot(dx / length / radiusX, dy / length / radiusY);

  return {
    x: source.x + (dx / length) * scale,
    y: source.y + (dy / length) * scale,
  };
}

function edgePath(source: GraphNode, target: GraphNode, edgeIndex: number) {
  const start = nodeBoundaryPoint(source.screen, target.screen);
  const end = nodeBoundaryPoint(target.screen, source.screen);

  if (source.temporalStackId === target.temporalStackId) {
    return `M ${start.x} ${start.y} L ${end.x} ${end.y}`;
  }

  const direction = edgeIndex % 2 === 0 ? 1 : -1;
  const curve = 18 + (edgeIndex % 3) * 5;
  const control = {
    x: (start.x + end.x) / 2 + direction * curve,
    y: (start.y + end.y) / 2,
  };

  return `M ${start.x} ${start.y} Q ${control.x} ${control.y} ${end.x} ${end.y}`;
}

function buildGraphModel(
  subregions: DatabaseSubregionFeature[],
  config: GraphConfig
): GraphModel {
  const rawNodes = getRawNodes(subregions);
  const rawEdges = getRawEdges(rawNodes);
  const nodes = assignNodePositions(rawNodes, rawEdges, config);
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const edges = rawEdges.flatMap((rawEdge, index) => {
    const source = nodeById.get(rawEdge.sourceId);
    const target = nodeById.get(rawEdge.targetId);

    if (!source || !target) {
      return [];
    }

    return [
      {
        id: rawEdge.id,
        source,
        target,
        sameState: rawEdge.sameState,
        path: edgePath(source, target, index),
      },
    ];
  });
  const sameStateEdges = edges.filter((edge) => edge.sameState);
  const crossStateEdges = edges.filter((edge) => !edge.sameState);
  const sameStateEdgesByLayer = new Map<DatabaseTemporalStackId, GraphEdge[]>();

  graphLayerOrder.forEach((temporalStackId) => {
    sameStateEdgesByLayer.set(
      temporalStackId,
      sameStateEdges.filter(
        (edge) => edge.source.temporalStackId === temporalStackId
      )
    );
  });

  return {
    nodes,
    edges,
    sameStateEdges,
    crossStateEdges,
    sameStateEdgesByLayer,
  };
}

function nodeIsDimmed(node: GraphNode, availabilityFocus: AvailabilityFocus) {
  return availabilityFocus !== "all" && node.temporalStackId !== availabilityFocus;
}

function edgeIsDimmed(edge: GraphEdge, availabilityFocus: AvailabilityFocus) {
  return (
    nodeIsDimmed(edge.source, availabilityFocus) ||
    nodeIsDimmed(edge.target, availabilityFocus)
  );
}

function layerBandPath(layer: LayerLayout, config: GraphConfig) {
  const left = config.left;
  const right = config.left + config.bandWidth;
  const top = layer.top;
  const bottom = layer.top + layer.height;

  return `M ${left} ${top} H ${right} L ${right + 14} ${bottom} H ${
    left + 14
  } Z`;
}

function RelationshipGraphContent({
  status,
  error,
  model,
  config,
  expanded,
  selectedSubRegionId,
  hoveredSubRegionId,
  availabilityFocus,
  onSelectSubRegion,
  onHoverSubRegion,
}: {
  status: SubregionLoadStatus;
  error: string | null;
  model: GraphModel;
  config: GraphConfig;
  expanded: boolean;
  selectedSubRegionId: string | null;
  hoveredSubRegionId: string | null;
  availabilityFocus: AvailabilityFocus;
  onSelectSubRegion: (subRegionId: string) => void;
  onHoverSubRegion: (subRegionId: string | null) => void;
}) {
  if (status === "loading") {
    return <div className="graph-empty-state">Loading graph layers...</div>;
  }

  if (status === "error") {
    return (
      <div className="graph-empty-state error">
        {error ?? "The graph data request failed."}
      </div>
    );
  }

  if (model.nodes.length === 0) {
    return <div className="graph-empty-state">No graph nodes returned.</div>;
  }

  return (
    <svg
      className={`relationship-graph-topology${expanded ? " expanded" : ""}`}
      viewBox={`0 0 ${config.width} ${config.height}`}
      role="img"
      aria-label="Layered topological sub-region relationship graph"
    >
      {graphLayerOrder.map((temporalStackId) => {
        const layer = config.layers[temporalStackId];
        const isDimmed =
          availabilityFocus !== "all" && availabilityFocus !== temporalStackId;
        const hasSameStateEdges =
          (model.sameStateEdgesByLayer.get(temporalStackId)?.length ?? 0) > 0;

        return (
          <g
            key={temporalStackId}
            className={`graph-layer-band ${layer.className}${
              isDimmed ? " dimmed" : ""
            }`}
          >
            <path className="graph-layer-shelf" d={layerBandPath(layer, config)} />
            <text className="graph-layer-title" x={config.left + 18} y={layer.top + 24}>
              {layer.label}
            </text>
            {!hasSameStateEdges ? (
              <text
                className="graph-layer-note"
                x={config.left + 18}
                y={layer.top + layer.height - 14}
              >
                No same-state adjacency in this layer.
              </text>
            ) : null}
          </g>
        );
      })}
      <g className="graph-network-edges">
        {model.edges.map((edge) => (
          <path
            key={edge.id}
            className={`graph-edge ${
              edge.sameState ? "same-state" : "cross-state"
            }${edgeIsDimmed(edge, availabilityFocus) ? " dimmed" : ""}`}
            d={edge.path}
          />
        ))}
      </g>
      <g className="graph-network-nodes">
        {model.nodes.map((node) => {
          const layer = config.layers[node.temporalStackId];
          const isSelected = selectedSubRegionId === node.id;
          const isHovered = hoveredSubRegionId === node.id;
          const isDimmed = nodeIsDimmed(node, availabilityFocus);

          return (
            <g
              key={node.id}
              className={`graph-node-group graph-network-node ${layer.className}${
                isSelected ? " selected" : ""
              }${isHovered ? " hovered" : ""}${isDimmed ? " dimmed" : ""}`}
              role="button"
              tabIndex={0}
              onClick={() => onSelectSubRegion(node.id)}
              onMouseEnter={() => onHoverSubRegion(node.id)}
              onMouseLeave={() => onHoverSubRegion(null)}
              onFocus={() => onHoverSubRegion(node.id)}
              onBlur={() => onHoverSubRegion(null)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelectSubRegion(node.id);
                }
              }}
            >
              <title>
                {node.id} | {formatTemporalStack(node.temporalStackId)} |{" "}
                {node.tileCount} tiles
              </title>
              <rect
                className="graph-node-card"
                x={node.screen.x - nodeWidth / 2}
                y={node.screen.y - nodeHeight / 2}
                width={nodeWidth}
                height={nodeHeight}
                rx={8}
              />
              <text
                className="graph-node-label"
                x={node.screen.x}
                y={node.screen.y - 2}
                textAnchor="middle"
              >
                {node.label}
              </text>
              <text
                className="graph-node-meta"
                x={node.screen.x}
                y={node.screen.y + 11}
                textAnchor="middle"
              >
                {node.tileCount} tiles
              </text>
            </g>
          );
        })}
      </g>
      <g className="graph-legend-svg">
        <circle className="legend-dot signature-111" cx={44} cy={config.height - 34} r={5} />
        <text x={56} y={config.height - 30}>S123</text>
        <circle className="legend-dot signature-110" cx={104} cy={config.height - 34} r={5} />
        <text x={116} y={config.height - 30}>S12</text>
        <line className="graph-edge same-state legend-sample" x1={170} y1={config.height - 34} x2={204} y2={config.height - 34} />
        <text x={212} y={config.height - 30}>same-state</text>
        <line className="graph-edge cross-state legend-sample" x1={314} y1={config.height - 34} x2={348} y2={config.height - 34} />
        <text x={356} y={config.height - 30}>cross-state</text>
      </g>
    </svg>
  );
}

function SubregionRelationshipGraph({
  subregions,
  selectedSubRegionId,
  hoveredSubRegionId,
  availabilityFocus,
  status,
  error,
  onSelectSubRegion,
  onHoverSubRegion,
}: SubregionRelationshipGraphProps) {
  const [expanded, setExpanded] = useState(false);
  const config = expanded ? expandedConfig : compactConfig;
  const model = useMemo(
    () => buildGraphModel(subregions, config),
    [config, subregions]
  );
  const modelType = subregions[0]?.properties.model_type ?? "Selected model";

  return (
    <section
      className={`relationship-graph${expanded ? " expanded" : ""}`}
      aria-labelledby="relationship-title"
    >
      <div className="panel-section-heading graph-heading">
        <div>
          <h3 id="relationship-title">Layered Topology Graph</h3>
          <p>
            {modelType}. Topological layout - node position is optimized for
            adjacency readability, not geographic location.
          </p>
        </div>
        <button
          type="button"
          className="graph-expand-button"
          onClick={() => setExpanded((current) => !current)}
        >
          {expanded ? "Compact" : "Expand"}
        </button>
      </div>
      <RelationshipGraphContent
        status={status}
        error={error}
        model={model}
        config={config}
        expanded={expanded}
        selectedSubRegionId={selectedSubRegionId}
        hoveredSubRegionId={hoveredSubRegionId}
        availabilityFocus={availabilityFocus}
        onSelectSubRegion={onSelectSubRegion}
        onHoverSubRegion={onHoverSubRegion}
      />
    </section>
  );
}

export default memo(SubregionRelationshipGraph);
