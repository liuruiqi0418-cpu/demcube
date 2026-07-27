import { memo, useMemo, useState } from "react";
import type {
  AvailabilityFocus,
  DatabaseSubregionFeature,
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

interface Point {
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
  start: Point;
  end: Point;
}

interface RawNode {
  id: string;
  temporalStackId: string;
  tileCount: number;
  eventCount: number;
  eventLabels: string[];
  bbox: BoundingBox;
  segments: Segment[];
}

interface GraphNode extends RawNode {
  label: string;
  screen: Point;
}

interface GraphLayer {
  id: string;
  label: string;
  title: string;
  eventCount: number;
  top: number;
  height: number;
  className: string;
  nodes: GraphNode[];
}

interface GraphEdge {
  id: string;
  source: GraphNode;
  target: GraphNode;
  sameState: boolean;
  path: string;
}

interface GraphModel {
  width: number;
  height: number;
  layers: GraphLayer[];
  edges: GraphEdge[];
}

type RawEdge = {
  id: string;
  sourceId: string;
  targetId: string;
  sameState: boolean;
};

const adjacencyTolerance = 0.00018;
const nodeWidth = 64;
const nodeHeight = 30;
const nodesPerRow = 6;
const graphWidth = 520;
const graphLeft = 34;
const graphBandWidth = 452;

function isPoint(value: unknown): value is [number, number] {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    typeof value[0] === "number" &&
    typeof value[1] === "number"
  );
}

function collectPoints(value: unknown, points: Point[]) {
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

function getBoundingBox(points: Point[]): BoundingBox {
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

function bboxCenterX(node: RawNode) {
  return (node.bbox.minX + node.bbox.maxX) / 2;
}

function bboxCenterY(node: RawNode) {
  return (node.bbox.minY + node.bbox.maxY) / 2;
}

function bboxDistance(left: BoundingBox, right: BoundingBox) {
  const gapX = Math.max(0, right.minX - left.maxX, left.minX - right.maxX);
  const gapY = Math.max(0, right.minY - left.maxY, left.minY - right.maxY);

  return Math.hypot(gapX, gapY);
}

function squaredDistance(left: Point, right: Point) {
  return (left.x - right.x) ** 2 + (left.y - right.y) ** 2;
}

function pointToSegmentDistanceSquared(point: Point, segment: Segment) {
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

  return squaredDistance(point, {
    x: segment.start.x + projection * vectorX,
    y: segment.start.y + projection * vectorY,
  });
}

function orientation(a: Point, b: Point, c: Point) {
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

function nodesAreAdjacent(left: RawNode, right: RawNode) {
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
      const points: Point[] = [];
      const segments: Segment[] = [];

      collectPoints(feature.geometry.coordinates, points);
      collectRingSegments(feature.geometry.coordinates, segments);

      return {
        id: feature.properties.sub_region_id,
        temporalStackId: feature.properties.temporal_stack_id,
        tileCount: feature.properties.tile_count,
        eventCount:
          feature.properties.event_count ??
          feature.properties.event_labels?.length ??
          feature.properties.temporal_stack_id.split("_").length,
        eventLabels: feature.properties.event_labels ?? [],
        bbox: getBoundingBox(points),
        segments,
      };
    })
    .sort((left, right) => left.id.localeCompare(right.id));
}

function getRawEdges(nodes: RawNode[]) {
  const edges: RawEdge[] = [];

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

function formatLayerTitle(node: RawNode) {
  if (node.eventLabels.length === 0) {
    return node.temporalStackId.replaceAll("__", " + ").replaceAll("_", " + ");
  }

  if (node.eventLabels.length <= 3) {
    return node.eventLabels.join(" + ");
  }

  return `${node.eventLabels.length} coverage events`;
}

function getShortLabel(node: RawNode) {
  const srMatch = node.id.match(/SR0*(\d+)$/);
  const rMatch = node.id.match(/R0*(\d+)$/);
  const regionNumber = srMatch?.[1] ?? rMatch?.[1] ?? node.id.slice(-4);

  if (node.temporalStackId.startsWith("ALS")) {
    return `${node.temporalStackId === "ALS1_ALS2_ALS3" ? "S123" : "S12"}-R${regionNumber.padStart(3, "0")}`;
  }

  return `E${node.eventCount}-SR${regionNumber.padStart(3, "0")}`;
}

function nodeBoundaryPoint(source: Point, target: Point) {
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
  const curve = 16 + (edgeIndex % 3) * 4;
  const control = {
    x: (start.x + end.x) / 2 + direction * curve,
    y: (start.y + end.y) / 2,
  };

  return `M ${start.x} ${start.y} Q ${control.x} ${control.y} ${end.x} ${end.y}`;
}

function layerBandPath(layer: GraphLayer) {
  const left = graphLeft;
  const right = graphLeft + graphBandWidth;
  const top = layer.top;
  const bottom = layer.top + layer.height;

  return `M ${left} ${top} H ${right} L ${right + 12} ${bottom} H ${
    left + 12
  } Z`;
}

function buildGraphModel(subregions: DatabaseSubregionFeature[], expanded: boolean) {
  const rawNodes = getRawNodes(subregions);
  const rawEdges = getRawEdges(rawNodes);
  const layerIds = [...new Set(rawNodes.map((node) => node.temporalStackId))]
    .map((id) => ({
      id,
      sample: rawNodes.find((node) => node.temporalStackId === id),
    }))
    .sort((left, right) => {
      const eventDiff =
        (right.sample?.eventCount ?? 0) - (left.sample?.eventCount ?? 0);

      return eventDiff === 0 ? left.id.localeCompare(right.id) : eventDiff;
    });
  const nodesById = new Map<string, GraphNode>();
  const layers: GraphLayer[] = [];
  let cursorY = 36;

  layerIds.forEach((layerEntry, layerIndex) => {
    const layerRawNodes = rawNodes
      .filter((node) => node.temporalStackId === layerEntry.id)
      .sort((left, right) => {
        const yDiff = bboxCenterY(right) - bboxCenterY(left);
        return Math.abs(yDiff) > 0.000001
          ? yDiff
          : bboxCenterX(left) - bboxCenterX(right);
      });
    const rows = Math.max(1, Math.ceil(layerRawNodes.length / nodesPerRow));
    const rowHeight = expanded ? 46 : 40;
    const layerHeight = 58 + rows * rowHeight;
    const className =
      (layerEntry.sample?.eventCount ?? 0) >= 3
        ? "signature-111"
        : "signature-110";
    const layerNodes = layerRawNodes.map((node, index) => {
      const row = Math.floor(index / nodesPerRow);
      const col = index % nodesPerRow;
      const rowItems = Math.min(
        nodesPerRow,
        layerRawNodes.length - row * nodesPerRow
      );
      const availableWidth = graphBandWidth - 92;
      const step = rowItems > 1 ? availableWidth / (rowItems - 1) : 0;
      const soloOffset = rowItems === 1 ? availableWidth / 2 : 0;
      const graphNode = {
        ...node,
        label: getShortLabel(node),
        screen: {
          x: graphLeft + 46 + soloOffset + step * col,
          y: cursorY + 44 + row * rowHeight,
        },
      };

      nodesById.set(graphNode.id, graphNode);
      return graphNode;
    });

    layers.push({
      id: layerEntry.id,
      label: formatLayerTitle(layerEntry.sample ?? layerRawNodes[0]),
      title: layerEntry.id,
      eventCount: layerEntry.sample?.eventCount ?? 0,
      top: cursorY,
      height: layerHeight,
      className,
      nodes: layerNodes,
    });
    cursorY += layerHeight + (expanded ? 28 : 20);

    if (layerIndex === layerIds.length - 1) {
      cursorY += 46;
    }
  });

  const edges = rawEdges.flatMap((rawEdge, index) => {
    const source = nodesById.get(rawEdge.sourceId);
    const target = nodesById.get(rawEdge.targetId);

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

  return {
    width: graphWidth,
    height: Math.max(cursorY, 320),
    layers,
    edges,
  } satisfies GraphModel;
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

function GraphContent({
  status,
  error,
  model,
  selectedSubRegionId,
  hoveredSubRegionId,
  availabilityFocus,
  expanded,
  onSelectSubRegion,
  onHoverSubRegion,
}: {
  status: SubregionLoadStatus;
  error: string | null;
  model: GraphModel;
  selectedSubRegionId: string | null;
  hoveredSubRegionId: string | null;
  availabilityFocus: AvailabilityFocus;
  expanded: boolean;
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

  if (model.layers.length === 0) {
    return <div className="graph-empty-state">No graph nodes returned.</div>;
  }

  return (
    <svg
      className={`relationship-graph-topology${expanded ? " expanded" : ""}`}
      viewBox={`0 0 ${model.width} ${model.height}`}
      role="img"
      aria-label="Layered topological sub-region relationship graph"
    >
      {model.layers.map((layer) => {
        const hasSameStateEdges = model.edges.some(
          (edge) => edge.sameState && edge.source.temporalStackId === layer.id
        );
        const isDimmed = availabilityFocus !== "all" && availabilityFocus !== layer.id;

        return (
          <g
            key={layer.id}
            className={`graph-layer-band ${layer.className}${
              isDimmed ? " dimmed" : ""
            }`}
          >
            <path className="graph-layer-shelf" d={layerBandPath(layer)} />
            <text className="graph-layer-title" x={graphLeft + 16} y={layer.top + 23}>
              {layer.label}
            </text>
            {!hasSameStateEdges ? (
              <text
                className="graph-layer-note"
                x={graphLeft + 16}
                y={layer.top + layer.height - 12}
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
        {model.layers.flatMap((layer) =>
          layer.nodes.map((node) => {
            const isSelected = selectedSubRegionId === node.id;
            const isHovered = hoveredSubRegionId === node.id;
            const isDimmed = nodeIsDimmed(node, availabilityFocus);

            return (
              <g
                key={node.id}
                className={`graph-node-group graph-network-node ${
                  layer.className
                }${isSelected ? " selected" : ""}${
                  isHovered ? " hovered" : ""
                }${isDimmed ? " dimmed" : ""}`}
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
                  {node.id} | {layer.title} | {node.tileCount} tiles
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
          })
        )}
      </g>
      <g className="graph-legend-svg">
        <line className="graph-edge same-state legend-sample" x1={44} y1={model.height - 34} x2={78} y2={model.height - 34} />
        <text x={86} y={model.height - 30}>same-state</text>
        <line className="graph-edge cross-state legend-sample" x1={196} y1={model.height - 34} x2={230} y2={model.height - 34} />
        <text x={238} y={model.height - 30}>cross-state</text>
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
  const model = useMemo(
    () => buildGraphModel(subregions, expanded),
    [expanded, subregions]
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
      <GraphContent
        status={status}
        error={error}
        model={model}
        selectedSubRegionId={selectedSubRegionId}
        hoveredSubRegionId={hoveredSubRegionId}
        availabilityFocus={availabilityFocus}
        expanded={expanded}
        onSelectSubRegion={onSelectSubRegion}
        onHoverSubRegion={onHoverSubRegion}
      />
    </section>
  );
}

export default memo(SubregionRelationshipGraph);
