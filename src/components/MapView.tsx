import { useEffect, useRef } from "react";
import maplibregl, {
  type LngLatLike,
  type MapLayerMouseEvent,
  type StyleSpecification,
} from "maplibre-gl";

const DEM_SOURCE_ID = "country-dem-availability";
const DEM_LAYER_ID = "country-dem-cubes";

const europeCenter: LngLatLike = [9.5, 50.5];

const mapStyle: StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors",
    },
  },
  layers: [
    {
      id: "osm",
      type: "raster",
      source: "osm",
    },
  ],
};

interface MapViewProps {
  onSelectGermany: () => void;
}

export default function MapView({ onSelectGermany }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) {
      return;
    }

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: mapStyle,
      center: europeCenter,
      zoom: 4,
      pitch: 48,
      bearing: -12,
      attributionControl: false,
    });

    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }));
    map.addControl(
      new maplibregl.AttributionControl({
        compact: true,
      })
    );

    map.on("load", () => {
      map.addSource(DEM_SOURCE_ID, {
        type: "geojson",
        data: "/mock-data/country-dem-availability.geojson",
      });

      map.addLayer({
        id: DEM_LAYER_ID,
        type: "fill-extrusion",
        source: DEM_SOURCE_ID,
        filter: ["==", ["get", "hasHighResolutionDEM"], true],
        paint: {
          "fill-extrusion-color": "#36b37e",
          "fill-extrusion-height": 220000,
          "fill-extrusion-base": 0,
          "fill-extrusion-opacity": 0.82,
        },
      });
    });

    const handleCubeClick = (event: MapLayerMouseEvent) => {
      const feature = event.features?.[0];
      const countryId = feature?.properties?.id;

      if (countryId === "DE") {
        onSelectGermany();
      }
    };

    const handleMouseEnter = () => {
      map.getCanvas().style.cursor = "pointer";
    };

    const handleMouseLeave = () => {
      map.getCanvas().style.cursor = "";
    };

    map.on("click", DEM_LAYER_ID, handleCubeClick);
    map.on("mouseenter", DEM_LAYER_ID, handleMouseEnter);
    map.on("mouseleave", DEM_LAYER_ID, handleMouseLeave);

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [onSelectGermany]);

  return <div ref={containerRef} className="map-container" />;
}
