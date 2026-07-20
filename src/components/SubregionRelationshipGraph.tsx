import { memo, useMemo } from "react";
import {
  bwSubregionById,
  signatureLayers,
  spatialRelationships,
} from "../data/bwSubregions";
import type { SpatialRelationship } from "../types/dem";

interface SubregionRelationshipGraphProps {
  selectedSubRegionId: string | null;
  onSelectSubRegion: (subRegionId: string) => void;
}

interface GraphPoint {
  x: number;
  y: number;
}

const subregionNodePositions: Record<string, GraphPoint> = {
  "BW-SR-01": { x: 150, y: 105 },
  "BW-SR-02": { x: 330, y: 105 },
  "BW-SR-05": { x: 330, y: 205 },
  "BW-SR-04": { x: 150, y: 385 },
  "BW-SR-03": { x: 330, y: 335 },
  "BW-SR-06": { x: 330, y: 435 },
};

function edgeConnectsSameSignature(edge: SpatialRelationship) {
  const source = bwSubregionById.get(edge.sourceSubRegionId);
  const target = bwSubregionById.get(edge.targetSubRegionId);

  return source?.temporalSignature === target?.temporalSignature;
}

function SubregionRelationshipGraph({
  selectedSubRegionId,
  onSelectSubRegion,
}: SubregionRelationshipGraphProps) {
  const sameLayerEdges = useMemo(
    () => spatialRelationships.filter(edgeConnectsSameSignature),
    []
  );
  const crossLayerEdges = useMemo(
    () => spatialRelationships.filter((edge) => !edgeConnectsSameSignature(edge)),
    []
  );

  return (
    <section className="relationship-graph" aria-labelledby="relationship-title">
      <div className="panel-section-heading">
        <h3 id="relationship-title">Layered State Graph</h3>
        <p>
          Each sub-region appears once, in its final availability state layer.
        </p>
      </div>
      <svg
        viewBox="0 0 480 540"
        role="img"
        aria-label="Layered sub-region state relationship graph"
      >
        <rect className="graph-layer-band signature-111" x={28} y={44} width={424} height={210} rx={14} />
        <rect className="graph-layer-band signature-110" x={28} y={286} width={424} height={182} rx={14} />
        <text className="graph-layer-title" x={48} y={76}>
          Layer 111
        </text>
        <text className="graph-layer-title" x={48} y={318}>
          Layer 110
        </text>
        <line
          className="graph-layer-divider"
          x1={42}
          y1={270}
          x2={438}
          y2={270}
        />
        {sameLayerEdges.map((edge) => {
          const source = subregionNodePositions[edge.sourceSubRegionId];
          const target = subregionNodePositions[edge.targetSubRegionId];

          return (
            <line
              key={`${edge.sourceSubRegionId}-${edge.targetSubRegionId}`}
              className="graph-edge spatial"
              x1={source.x}
              y1={source.y}
              x2={target.x}
              y2={target.y}
            />
          );
        })}
        {crossLayerEdges.map((edge) => {
          const source = subregionNodePositions[edge.sourceSubRegionId];
          const target = subregionNodePositions[edge.targetSubRegionId];

          return (
            <line
              key={`${edge.sourceSubRegionId}-${edge.targetSubRegionId}`}
              className="graph-edge cross-layer"
              x1={source.x}
              y1={source.y}
              x2={target.x}
              y2={target.y}
            />
          );
        })}
        {signatureLayers.flatMap((layer) =>
          layer.subRegionIds.map((subRegionId) => {
            const subregion = bwSubregionById.get(subRegionId);
            const position = subregionNodePositions[subRegionId];
            const isSelected = selectedSubRegionId === subRegionId;

            if (!subregion) {
              return null;
            }

            return (
              <g
                key={subregion.id}
                className="graph-node-group"
                role="button"
                tabIndex={0}
                onClick={() => onSelectSubRegion(subregion.id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelectSubRegion(subregion.id);
                  }
                }}
              >
                <circle
                  className={`graph-node subregion signature-${subregion.temporalSignature}${
                    isSelected ? " selected" : ""
                  }`}
                  cx={position.x}
                  cy={position.y}
                  r={16}
                />
                <text
                  className="graph-node-label"
                  x={position.x}
                  y={position.y + 4}
                  textAnchor="middle"
                >
                  {subregion.id.replace("BW-SR-", "SR")}
                </text>
              </g>
            );
          })
        )}
        <g className="graph-legend-svg">
          <circle className="legend-dot signature-111" cx={54} cy={502} r={6} />
          <text x={66} y={506}>111</text>
          <circle className="legend-dot signature-110" cx={112} cy={502} r={6} />
          <text x={124} y={506}>110</text>
          <line className="graph-edge spatial legend-sample" x1={180} y1={502} x2={214} y2={502} />
          <text x={222} y={506}>same-state</text>
          <line className="graph-edge cross-layer legend-sample" x1={320} y1={502} x2={354} y2={502} />
          <text x={362} y={506}>cross-state</text>
        </g>
      </svg>
    </section>
  );
}

export default memo(SubregionRelationshipGraph);
