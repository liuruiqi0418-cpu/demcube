import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import type { ExtractionResult } from "./types";

export default function ExtractionMap({ result }: { result: ExtractionResult }) {
  const container=useRef<HTMLDivElement>(null);
  const mapRef=useRef<maplibregl.Map | null>(null);
  useEffect(() => {
    if (!container.current) return;
    const map = new maplibregl.Map({container:container.current,center:[-1.5,53.8],zoom:12,
      style:{version:8,sources:{osm:{type:"raster",tiles:["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],tileSize:256,attribution:"© OpenStreetMap contributors"}},
        layers:[{id:"base",type:"raster",source:"osm"}]}});
    mapRef.current=map;
    map.addControl(new maplibregl.NavigationControl(),"top-right");
    const resize=new ResizeObserver(()=>map.resize());resize.observe(container.current);
    map.on("load",()=>{
      map.addSource("footprints",{type:"geojson",data:result.footprints});
      map.addLayer({id:"dataset-fill",type:"fill",source:"footprints",paint:{"fill-color":"#19877b","fill-opacity":0.15}});
      map.addLayer({id:"dataset-line",type:"line",source:"footprints",paint:{"line-color":"#19877b","line-width":2}});
      map.addSource("aoi",{type:"geojson",data:result.aoi});
      map.addLayer({id:"aoi-fill",type:"fill",source:"aoi",paint:{"fill-color":"#edb15b","fill-opacity":0.25}});
      map.addLayer({id:"aoi-line",type:"line",source:"aoi",paint:{"line-color":"#a75a19","line-width":2.5,"line-dasharray":[3,2]}});
      if(result.aoi.geometry.type==="Polygon") {
        const bounds=new maplibregl.LngLatBounds();result.aoi.geometry.coordinates[0].forEach(p=>bounds.extend([p[0],p[1]]));
        map.fitBounds(bounds,{padding:75,maxZoom:17,duration:0});
      }
    });
    return ()=>{resize.disconnect();map.remove();mapRef.current=null;};
  },[result]);
  return <div className="odc-coverage-map" ref={container} aria-label="查询区域和源数据集覆盖地图" />;
}
