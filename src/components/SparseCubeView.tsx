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
  ALS1: "#4aa3ff",
  ALS2: "#3fc77f",
  ALS3: "#ffb347",
};

const temporalStackColors: Record<string, string> = {
  ALS1_ALS2: "#64a9ff",
  ALS1_ALS2_ALS3: "#3fc77f",
};

const subregionPalette = [
  "#45b8ac",
  "#64a9ff",
  "#ffb347",
  "#b99cff",
  "#ff8fb1",
  "#9dd866",
  "#ffd166",
  "#5ed6e3",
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
    "#4aa3ff",
    "#3fc77f",
    "#ffb347",
    "#b99cff",
    "#ff8fb1",
    "#5ed6e3",
    "#ffd166",
    "#9dd866",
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
  const horizontalScale = Math.min(44 / rangeX, 34 / rangeY);
  const cubeSize = Math.max(0.18, horizontalScale);
  const layerSpacing = exploded ? cubeSize * 1.9 : cubeSize;

  return {
    x: (voxel.tile_x - centerX) * horizontalScale,
    y: voxel.campaign_index * layerSpacing + cubeSize / 2,
    z: -(voxel.tile_y - centerY) * horizontalScale,
    scaleX: cubeSize,
    scaleY: cubeSize,
    scaleZ: cubeSize,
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

function makeTextSprite(
  text: string,
  options: {
    color: string;
    background: string;
    fontSize: number;
  }
) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  const padding = 18;

  canvas.width = 512;
  canvas.height = 128;

  if (context) {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = options.background;
    context.roundRect(8, 20, canvas.width - 16, 72, 18);
    context.fill();
    context.font = `800 ${options.fontSize}px Inter, Arial, sans-serif`;
    context.textAlign = "left";
    context.textBaseline = "middle";
    context.fillStyle = options.color;
    context.fillText(text, padding + 8, 56);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  return new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
    })
  );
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
  const edgeMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const guideGroupRef = useRef<THREE.Group | null>(null);
  const hoverOutlineRef = useRef<THREE.Mesh | null>(null);
  const selectedOutlineRef = useRef<THREE.Mesh | null>(null);
  const raycasterRef = useRef(new THREE.Raycaster());
  const pointerRef = useRef(new THREE.Vector2());
  const instanceVoxelsRef = useRef<SparseCubeVoxel[]>([]);
  const [layerFilter, setLayerFilter] =
    useState<SparseCubeLayerFilter>("all");
  const [exploded, setExploded] = useState(false);
  const [opacity, setOpacity] = useState(0.92);
  const [colorMode, setColorMode] =
    useState<SparseCubeColorMode>("campaign");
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
    scene.background = new THREE.Color("#fbfdfc");
    scene.fog = new THREE.Fog("#fbfdfc", 86, 150);

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 1000);
    camera.position.set(32, 22, 34);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor("#fbfdfc", 1);
    host.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 2.4, 0);
    controls.minDistance = 12;
    controls.maxDistance = 96;
    controls.maxPolarAngle = Math.PI * 0.5;

    scene.add(new THREE.HemisphereLight("#ffffff", "#e4f1eb", 2.8));
    scene.add(new THREE.AmbientLight("#ffffff", 1.25));

    const directionalLight = new THREE.DirectionalLight("#ffffff", 3.2);
    directionalLight.position.set(26, 48, 24);
    scene.add(directionalLight);

    const grid = new THREE.GridHelper(64, 32, "#bed4cb", "#e3eee9");
    grid.position.y = -0.42;
    scene.add(grid);

    const guideGroup = new THREE.Group();
    scene.add(guideGroup);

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
    guideGroupRef.current = guideGroup;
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
      edgeMeshRef.current = null;
      guideGroupRef.current = null;
      hoverOutlineRef.current = null;
      selectedOutlineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    const guideGroup = guideGroupRef.current;

    if (!scene || !guideGroup || !data?.bounds || data.campaigns.length === 0) {
      return;
    }

    guideGroup.clear();

    const bounds = data.bounds;
    const rangeX = Math.max(1, bounds.maxTileX - bounds.minTileX + 1);
    const rangeY = Math.max(1, bounds.maxTileY - bounds.minTileY + 1);
    const horizontalScale = Math.min(44 / rangeX, 34 / rangeY);
    const cubeSize = Math.max(0.18, horizontalScale);
    const cubeWidth = rangeX * horizontalScale;
    const cubeDepth = rangeY * horizontalScale;
    const layerSpacing = exploded ? cubeSize * 1.9 : cubeSize;
    const maxLayerY =
      data.campaigns.length <= 0
        ? cubeSize
        : (data.campaigns.length - 1) * layerSpacing + cubeSize;

    const cubeFrame = new THREE.LineSegments(
      new THREE.EdgesGeometry(
        new THREE.BoxGeometry(cubeWidth, maxLayerY, cubeDepth)
      ),
      new THREE.LineBasicMaterial({
        color: "#4f6f62",
        transparent: true,
        opacity: 0.5,
      })
    );
    cubeFrame.position.y = maxLayerY / 2;
    guideGroup.add(cubeFrame);

    const gridMaterial = new THREE.LineBasicMaterial({
      color: "#c7d8d0",
      transparent: true,
      opacity: 0.68,
    });
    const gridGeometry = new THREE.BufferGeometry();
    const points: THREE.Vector3[] = [];
    const minX = -cubeWidth / 2;
    const maxX = cubeWidth / 2;
    const minZ = -cubeDepth / 2;
    const maxZ = cubeDepth / 2;

    for (let index = 0; index <= rangeX; index += 1) {
      const x = minX + index * horizontalScale;
      points.push(new THREE.Vector3(x, 0, minZ), new THREE.Vector3(x, 0, maxZ));
    }

    for (let index = 0; index <= rangeY; index += 1) {
      const z = minZ + index * horizontalScale;
      points.push(new THREE.Vector3(minX, 0, z), new THREE.Vector3(maxX, 0, z));
    }

    gridGeometry.setFromPoints(points);
    guideGroup.add(new THREE.LineSegments(gridGeometry, gridMaterial));

    const axisMaterial = new THREE.LineBasicMaterial({ color: "#237457" });
    const axis = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(cubeWidth / 2 + 1.2, 0, cubeDepth / 2),
        new THREE.Vector3(cubeWidth / 2 + 1.2, maxLayerY, cubeDepth / 2),
      ]),
      axisMaterial
    );
    guideGroup.add(axis);

    const axisLabel = makeTextSprite("Z = event order", {
      color: "#237457",
      background: "rgba(255,255,255,0.78)",
      fontSize: 38,
    });
    axisLabel.position.set(cubeWidth / 2 + 2.5, maxLayerY + 0.24, cubeDepth / 2);
    axisLabel.scale.set(3.4, 0.72, 1);
    guideGroup.add(axisLabel);

    return () => {
      guideGroup.clear();
    };
  }, [data, exploded]);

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

    if (edgeMeshRef.current) {
      scene.remove(edgeMeshRef.current);
      edgeMeshRef.current.geometry.dispose();
      const material = edgeMeshRef.current.material;

      if (Array.isArray(material)) {
        material.forEach((entry) => entry.dispose());
      } else {
        material.dispose();
      }
      edgeMeshRef.current = null;
    }

    if (!data || visibleVoxels.length === 0) {
      instanceVoxelsRef.current = [];
      return;
    }

    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshLambertMaterial({
      transparent: true,
      opacity,
      vertexColors: true,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, visibleVoxels.length);
    const edgeGeometry = new THREE.BoxGeometry(1.012, 1.012, 1.012);
    const edgeMaterial = new THREE.MeshBasicMaterial({
      color: "#ffffff",
      wireframe: true,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    const edgeMesh = new THREE.InstancedMesh(
      edgeGeometry,
      edgeMaterial,
      visibleVoxels.length
    );

    scene.add(mesh);
    scene.add(edgeMesh);
    meshRef.current = mesh;
    edgeMeshRef.current = edgeMesh;
    instanceVoxelsRef.current = visibleVoxels;
  }, [data, visibleVoxels, opacity]);

  useEffect(() => {
    const mesh = meshRef.current;
    const edgeMesh = edgeMeshRef.current;

    if (!mesh || !edgeMesh || !data) {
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
      edgeMesh.setMatrixAt(index, dummy.matrix);
      mesh.setColorAt(index, displayColor);
    });

    mesh.count = visibleVoxels.length;
    edgeMesh.count = visibleVoxels.length;
    mesh.instanceMatrix.needsUpdate = true;
    edgeMesh.instanceMatrix.needsUpdate = true;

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
            Compact voxel datacube: X/Y are source tile positions and Z is
            event order. Adjacent cubes touch; empty positions mean missing
            tile-event cells.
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
            <span>Explode Z layers</span>
          </label>
          <label>
            <span>Opacity</span>
            <input
              type="range"
              min="0.7"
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
