import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type {
  SparseCubeColorMode,
  SparseCubeLayerFilter,
  SparseCubeResponse,
  SparseCubeVoxel,
  SubregionLoadStatus,
} from "../types/dem";

interface SparseCubeViewProps {
  data: SparseCubeResponse | null;
  status: SubregionLoadStatus;
  error: string | null;
  selectedSubRegionId: string | null;
  hoveredSubRegionId: string | null;
  selectedVoxel: SparseCubeVoxel | null;
  onSelectSubRegion: (subRegionId: string | null) => void;
  onHoverSubRegion: (subRegionId: string | null) => void;
  onSelectVoxel: (voxel: SparseCubeVoxel | null) => void;
}

interface CubeTransform {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
}

const campaignColors: Record<string, string> = {
  ALS1: "#2f80ed",
  ALS2: "#27ae60",
  ALS3: "#d9822b",
};

const temporalStackColors: Record<string, string> = {
  ALS1_ALS2: "#5a9fd8",
  ALS1_ALS2_ALS3: "#2f9e78",
};

const subregionPalette = [
  "#237457",
  "#5a9fd8",
  "#d9822b",
  "#7d65b8",
  "#b85b75",
  "#5b7f3a",
  "#b38b2e",
  "#3f7d92",
];

function getVoxelKey(voxel: SparseCubeVoxel) {
  return `${voxel.tile_id}\u0000${voxel.campaign}`;
}

function mixWithWhite(color: THREE.Color, amount: number) {
  return color.clone().lerp(new THREE.Color("#ffffff"), amount);
}

function getCampaignLabel(layerFilter: SparseCubeLayerFilter) {
  return layerFilter === "all" ? "All layers" : layerFilter;
}

function getCampaignColor(campaign: string) {
  const palette = [
    "#2f80ed",
    "#27ae60",
    "#d9822b",
    "#7d65b8",
    "#b85b75",
    "#3f7d92",
    "#b38b2e",
    "#5b7f3a",
  ];
  let hash = 0;

  for (let index = 0; index < campaign.length; index += 1) {
    hash = (hash + campaign.charCodeAt(index) * (index + 1)) % palette.length;
  }

  return campaignColors[campaign] ?? palette[hash];
}

function getVoxelTransform(
  voxel: SparseCubeVoxel,
  data: SparseCubeResponse,
  exploded: boolean
): CubeTransform {
  const bounds = data.bounds;
  const rangeX = Math.max(1, (bounds?.maxTileX ?? 1) - (bounds?.minTileX ?? 0) + 1);
  const rangeY = Math.max(1, (bounds?.maxTileY ?? 1) - (bounds?.minTileY ?? 0) + 1);
  const centerX = ((bounds?.minTileX ?? 0) + (bounds?.maxTileX ?? 0)) / 2;
  const centerY = ((bounds?.minTileY ?? 0) + (bounds?.maxTileY ?? 0)) / 2;
  const horizontalScale = Math.min(54 / rangeX, 38 / rangeY);
  const tileSize = Math.max(0.04, horizontalScale * 0.76);
  const layerSpacing = exploded ? 1.32 : 0.42;

  return {
    x: (voxel.tile_x - centerX) * horizontalScale,
    y: voxel.campaign_index * layerSpacing,
    z: -(voxel.tile_y - centerY) * horizontalScale,
    scaleX: tileSize,
    scaleY: 0.32,
    scaleZ: tileSize,
  };
}

function getSubregionColors(data: SparseCubeResponse | null) {
  const colors = new Map<string, string>();

  data?.subregions.forEach((subregion, index) => {
    colors.set(
      subregion.sub_region_id,
      subregionPalette[index % subregionPalette.length]
    );
  });

  return colors;
}

function getVoxelColor(
  voxel: SparseCubeVoxel,
  colorMode: SparseCubeColorMode,
  subregionColors: Map<string, string>
) {
  if (colorMode === "campaign") {
    return getCampaignColor(voxel.campaign);
  }

  if (colorMode === "temporal_stack_id") {
    return temporalStackColors[voxel.temporal_stack_id] ?? "#6f8fb7";
  }

  return subregionColors.get(voxel.sub_region_id) ?? "#7b8a83";
}

export default function SparseCubeView({
  data,
  status,
  error,
  selectedSubRegionId,
  hoveredSubRegionId,
  selectedVoxel,
  onSelectSubRegion,
  onHoverSubRegion,
  onSelectVoxel,
}: SparseCubeViewProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const meshRef = useRef<THREE.InstancedMesh | null>(null);
  const hoverOutlineRef = useRef<THREE.Mesh | null>(null);
  const selectedOutlineRef = useRef<THREE.Mesh | null>(null);
  const raycasterRef = useRef(new THREE.Raycaster());
  const pointerRef = useRef(new THREE.Vector2());
  const instanceVoxelsRef = useRef<SparseCubeVoxel[]>([]);
  const [layerFilter, setLayerFilter] =
    useState<SparseCubeLayerFilter>("all");
  const [exploded, setExploded] = useState(true);
  const [opacity, setOpacity] = useState(0.78);
  const [colorMode, setColorMode] =
    useState<SparseCubeColorMode>("sub_region_id");
  const subregionColors = useMemo(() => getSubregionColors(data), [data]);
  const visibleVoxels = useMemo(
    () =>
      data
        ? data.voxels.filter(
            (voxel) => layerFilter === "all" || voxel.campaign === layerFilter
          )
        : [],
    [data, layerFilter]
  );
  const visibleVoxelKeys = useMemo(
    () => new Set(visibleVoxels.map(getVoxelKey)),
    [visibleVoxels]
  );

  useEffect(() => {
    const host = hostRef.current;

    if (!host || rendererRef.current) {
      return;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#f4f7f3");

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1000);
    camera.position.set(34, 34, 42);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    host.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 0.8, 0);
    controls.maxPolarAngle = Math.PI * 0.48;

    scene.add(new THREE.AmbientLight("#ffffff", 1.6));

    const directionalLight = new THREE.DirectionalLight("#ffffff", 2);
    directionalLight.position.set(24, 38, 18);
    scene.add(directionalLight);

    const grid = new THREE.GridHelper(64, 16, "#8da097", "#d3ded8");
    grid.position.y = -0.24;
    scene.add(grid);

    const hoverOutline = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({
        color: "#f3c969",
        wireframe: true,
        transparent: true,
        opacity: 0,
      })
    );
    const selectedOutline = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({
        color: "#111f1a",
        wireframe: true,
        transparent: true,
        opacity: 0,
      })
    );

    scene.add(hoverOutline);
    scene.add(selectedOutline);

    sceneRef.current = scene;
    cameraRef.current = camera;
    rendererRef.current = renderer;
    controlsRef.current = controls;
    hoverOutlineRef.current = hoverOutline;
    selectedOutlineRef.current = selectedOutline;

    const resize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;

      camera.aspect = Math.max(width / Math.max(height, 1), 0.1);
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };
    const observer = new ResizeObserver(resize);

    observer.observe(host);
    renderer.setAnimationLoop(() => {
      controls.update();
      renderer.render(scene, camera);
    });

    return () => {
      observer.disconnect();
      renderer.setAnimationLoop(null);
      controls.dispose();
      renderer.dispose();
      host.removeChild(renderer.domElement);
      scene.clear();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      meshRef.current = null;
      hoverOutlineRef.current = null;
      selectedOutlineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;

    if (!scene) {
      return;
    }

    if (meshRef.current) {
      scene.remove(meshRef.current);
      meshRef.current.geometry.dispose();
      const material = meshRef.current.material;

      if (Array.isArray(material)) {
        material.forEach((entry) => entry.dispose());
      } else {
        material.dispose();
      }
      meshRef.current = null;
    }

    if (!data || visibleVoxels.length === 0) {
      instanceVoxelsRef.current = [];
      return;
    }

    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshStandardMaterial({
      transparent: true,
      opacity,
      roughness: 0.72,
      metalness: 0.02,
      vertexColors: true,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, visibleVoxels.length);

    scene.add(mesh);
    meshRef.current = mesh;
    instanceVoxelsRef.current = visibleVoxels;
  }, [data, visibleVoxels, opacity]);

  useEffect(() => {
    const mesh = meshRef.current;

    if (!mesh || !data) {
      return;
    }

    const dummy = new THREE.Object3D();

    visibleVoxels.forEach((voxel, index) => {
      const transform = getVoxelTransform(voxel, data, exploded);
      const color = new THREE.Color(
        getVoxelColor(voxel, colorMode, subregionColors)
      );
      const highlighted =
        voxel.sub_region_id === selectedSubRegionId ||
        voxel.sub_region_id === hoveredSubRegionId;
      const displayColor = highlighted ? mixWithWhite(color, 0.34) : color;

      dummy.position.set(transform.x, transform.y, transform.z);
      dummy.scale.set(transform.scaleX, transform.scaleY, transform.scaleZ);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      mesh.setColorAt(index, displayColor);
    });

    mesh.count = visibleVoxels.length;
    mesh.instanceMatrix.needsUpdate = true;

    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }, [
    colorMode,
    data,
    exploded,
    hoveredSubRegionId,
    selectedSubRegionId,
    subregionColors,
    visibleVoxels,
  ]);

  useEffect(() => {
    const updateOutline = (
      outline: THREE.Mesh | null,
      voxel: SparseCubeVoxel | null,
      visible: boolean
    ) => {
      if (!outline || !data || !voxel || !visibleVoxelKeys.has(getVoxelKey(voxel))) {
        if (outline) {
          const material = outline.material as THREE.MeshBasicMaterial;
          material.opacity = 0;
        }
        return;
      }

      const transform = getVoxelTransform(voxel, data, exploded);
      const material = outline.material as THREE.MeshBasicMaterial;

      outline.position.set(transform.x, transform.y, transform.z);
      outline.scale.set(
        transform.scaleX * 1.36,
        transform.scaleY * 1.36,
        transform.scaleZ * 1.36
      );
      material.opacity = visible ? 1 : 0;
    };
    const hoveredVoxel =
      hoveredSubRegionId && hoveredSubRegionId !== selectedSubRegionId
        ? visibleVoxels.find(
            (voxel) => voxel.sub_region_id === hoveredSubRegionId
          ) ?? null
        : null;

    updateOutline(hoverOutlineRef.current, hoveredVoxel, Boolean(hoveredVoxel));
    updateOutline(
      selectedOutlineRef.current,
      selectedVoxel,
      Boolean(selectedVoxel)
    );
  }, [
    data,
    exploded,
    hoveredSubRegionId,
    selectedSubRegionId,
    selectedVoxel,
    visibleVoxelKeys,
    visibleVoxels,
  ]);

  const pickVoxel = (event: PointerEvent<HTMLDivElement>) => {
    const renderer = rendererRef.current;
    const camera = cameraRef.current;
    const mesh = meshRef.current;

    if (!renderer || !camera || !mesh) {
      return null;
    }

    const bounds = renderer.domElement.getBoundingClientRect();

    pointerRef.current.x =
      ((event.clientX - bounds.left) / Math.max(bounds.width, 1)) * 2 - 1;
    pointerRef.current.y =
      -((event.clientY - bounds.top) / Math.max(bounds.height, 1)) * 2 + 1;
    raycasterRef.current.setFromCamera(pointerRef.current, camera);

    const hit = raycasterRef.current.intersectObject(mesh)[0];

    return hit?.instanceId === undefined
      ? null
      : instanceVoxelsRef.current[hit.instanceId] ?? null;
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const voxel = pickVoxel(event);

    if (hostRef.current) {
      hostRef.current.style.cursor = voxel ? "pointer" : "";
    }

    onHoverSubRegion(voxel?.sub_region_id ?? null);
  };

  const handlePointerLeave = () => {
    if (hostRef.current) {
      hostRef.current.style.cursor = "";
    }

    onHoverSubRegion(null);
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const voxel = pickVoxel(event);

    if (!voxel) {
      onSelectVoxel(null);
      return;
    }

    onSelectSubRegion(voxel.sub_region_id);
    onSelectVoxel(voxel);
  };

  return (
    <section className="sparse-cube-workspace" aria-label="Sparse cube view">
      <div
        ref={hostRef}
        className="sparse-cube-canvas"
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onPointerDown={handlePointerDown}
      />
      <div className="sparse-cube-panel">
        <div>
          <p className="eyebrow">Sparse Cube View</p>
          <h2>{data?.model_type ?? "Selected model"} tile-campaign cells</h2>
          <p>
            X/Y use real tile positions. Z separates campaign/event order.
            Missing tile-campaign cells are left empty.
          </p>
        </div>

        {status === "loading" ? (
          <p className="status-message">Loading sparse cube cells...</p>
        ) : null}
        {status === "error" ? (
          <p className="status-message error">
            {error ?? "Sparse cube request failed."}
          </p>
        ) : null}
        {status === "empty" ? (
          <p className="status-message">No sparse cube cells returned.</p>
        ) : null}

        <div className="sparse-cube-controls">
          <label>
            <span>Layer</span>
            <select
              value={layerFilter}
              onChange={(event) =>
                setLayerFilter(event.target.value as SparseCubeLayerFilter)
              }
            >
              <option value="all">Show all layers</option>
              {data?.campaigns.map((campaign) => (
                <option key={campaign} value={campaign}>
                  {campaign}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Color mode</span>
            <select
              value={colorMode}
              onChange={(event) =>
                setColorMode(event.target.value as SparseCubeColorMode)
              }
            >
              <option value="sub_region_id">By sub-region</option>
              <option value="temporal_stack_id">By temporal stack</option>
              <option value="campaign">By campaign</option>
            </select>
          </label>
          <label className="sparse-cube-toggle">
            <input
              type="checkbox"
              checked={exploded}
              onChange={(event) => setExploded(event.target.checked)}
            />
            <span>Exploded layer spacing</span>
          </label>
          <label>
            <span>Opacity</span>
            <input
              type="range"
              min="0.25"
              max="1"
              step="0.05"
              value={opacity}
              onChange={(event) => setOpacity(Number(event.target.value))}
            />
          </label>
        </div>

        <div className="sparse-cube-stats">
          <div>
            <span>Visible voxels</span>
            <strong>{visibleVoxels.length.toLocaleString()}</strong>
          </div>
          <div>
            <span>Layer</span>
            <strong>{getCampaignLabel(layerFilter)}</strong>
          </div>
          <div>
            <span>Sub-regions</span>
            <strong>{data?.subregions.length ?? 0}</strong>
          </div>
          <div>
            <span>Unique tiles</span>
            <strong>
              {data
                ? new Set(data.voxels.map((voxel) => voxel.tile_id)).size.toLocaleString()
                : 0}
            </strong>
          </div>
        </div>

        {selectedVoxel ? (
          <div className="sparse-cube-selection">
            <span>Selected voxel</span>
            <strong>{selectedVoxel.tile_id}</strong>
            <small>
              {selectedVoxel.campaign} | {selectedVoxel.sub_region_id}
            </small>
            <small>
              {selectedVoxel.odc_product_name ?? "Unknown product"} |{" "}
              {selectedVoxel.odc_dataset_id}
            </small>
          </div>
        ) : (
          <p className="status-message">
            Select a voxel to inspect its tile, campaign, sub-region and
            dataset link.
          </p>
        )}

        <ul className="sparse-cube-legend">
          {data?.subregions.map((subregion) => (
            <li
              key={subregion.sub_region_id}
              className={
                selectedSubRegionId === subregion.sub_region_id
                  ? "selected"
                  : ""
              }
              onMouseEnter={() => onHoverSubRegion(subregion.sub_region_id)}
              onMouseLeave={() => onHoverSubRegion(null)}
              onClick={() => onSelectSubRegion(subregion.sub_region_id)}
            >
              <i
                style={{
                  background:
                    subregionColors.get(subregion.sub_region_id) ?? "#7b8a83",
                }}
              />
              <span>
                {subregion.sub_region_id}
                <small>
                  {subregion.temporal_stack_id} |{" "}
                  {subregion.voxel_count.toLocaleString()} voxels
                </small>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
