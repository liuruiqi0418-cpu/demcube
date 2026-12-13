import {useEffect,useRef} from "react";
import maplibregl from "maplibre-gl";
import type {GeoJSONSource,MapLayerMouseEvent} from "maplibre-gl";
import type {FeatureCollection} from "geojson";
import {boundsOf,rectangle,type Aoi,type Subcube,type EventMapFocus} from "./types";
import {colorAtTime} from "./timeline";
import {inspectableChunkFeatures,queryGridFeatures,chunkDisplayAssessment,chunkDisplayCounts,chunkAssessmentLabel,changedChunkColor,binaryChunkFillOpacity,type HeightData,type ChunkDisplayAssessment} from "./heightTypes";

interface Props {
  aoi:Aoi|null;result:Pick<Subcube,"features"|"import_footprints"|"height">|null;drawing:boolean;focusChanges:boolean;
  colorMode:"time"|"change";timeDomain:[number,number];
  selectedAction:string|null;selectedComparison:string|null;focus:EventMapFocus|null;
  onAoi:(aoi:Aoi)=>void;onAction:(id:string,comparisonId?:string)=>void;onDrawEnd:()=>void;
}
const empty:FeatureCollection={type:"FeatureCollection",features:[]};

export default function DataEventMap(props:Props) {
  const container=useRef<HTMLDivElement>(null),mapRef=useRef<maplibregl.Map|null>(null);
  const latest=useRef(props),loaded=useRef(false),start=useRef<[number,number]|null>(null);
  const heightRef=useRef<HeightData|undefined>(undefined),rasterSelection=useRef<string|null>(null),rasterIds=useRef<string[]>([]);
  const overviewCamera=useRef<{center:[number,number];zoom:number;bearing:number;pitch:number}|null>(null);
  const ignoreClick=useRef(false);
  useEffect(()=>{latest.current=props;});
  function update() {
    const map=mapRef.current;if(!map||!loaded.current)return;
    const p=latest.current;
    const comparison=p.result?.height?.comparisons.find(c=>c.comparison_id===p.selectedComparison);
    if(comparison&&!rasterSelection.current)overviewCamera.current={center:map.getCenter().toArray(),zoom:map.getZoom(),bearing:map.getBearing(),pitch:map.getPitch()};
    const impacts=p.result?{type:"FeatureCollection" as const,features:p.result.features.filter(f=>f.properties.change_type!=="height_changed").map(feature=>({...feature,
      properties:{...feature.properties,_time_color:colorAtTime(Date.parse(feature.properties.event_time),p.timeDomain),
        _time_order:Date.parse(feature.properties.event_time)}}))}:empty;
    (map.getSource("impacts") as GeoJSONSource).setData(impacts);
    const rawChunks:HeightData["affected_chunks"]=p.result?.height?inspectableChunkFeatures(p.result.height):{type:"FeatureCollection",features:[]};
    const rawGrid:NonNullable<HeightData["query_grid"]>=p.result?.height?queryGridFeatures(p.result.height):{type:"FeatureCollection",features:[]};
    const queryGrid={...rawGrid,features:rawGrid.features.map(f=>({...f,properties:{...f.properties,display_assessment:chunkDisplayAssessment(f.properties)}}))};
    const chunks={...rawChunks,features:rawChunks.features.map(f=>({...f,properties:{...f.properties,display_assessment:queryGrid.features.find(g=>g.properties.chunk_id===f.properties.chunk_id)?.properties.display_assessment??"not_evaluated"}}))};
    (map.getSource("query-grid") as GeoJSONSource).setData(queryGrid);
    if(container.current){container.current.dataset.queryChunkCount=String(queryGrid.features.length);container.current.dataset.assessmentCounts=JSON.stringify(chunkDisplayCounts(rawGrid));container.current.dataset.overviewColorMode="binary";}
    (map.getSource("height-chunks") as GeoJSONSource).setData(comparison?{...chunks,features:chunks.features.filter(f=>f.properties?.chunk_id===comparison.chunk_id)}:chunks);
    map.setFilter("height-selected-chunk",["==",["get","chunk_id"],comparison?.chunk_id??""]);
    map.setPaintProperty("height-chunk-hit","fill-opacity",comparison?0:[...binaryChunkFillOpacity]);
    map.setPaintProperty("aoi-fill","fill-opacity",p.result?.height?0:.035);
    for(const id of ["aoi-fill","aoi-outline"])map.setLayoutProperty(id,"visibility","visible");
    if(heightRef.current!==p.result?.height||rasterSelection.current!==p.selectedComparison){
      for(const id of rasterIds.current){if(map.getLayer(id))map.removeLayer(id);if(map.getSource(id))map.removeSource(id);}
      rasterIds.current=[];
      for(const item of p.result?.height?.comparisons??[]){
        const preview=item.preview;if(!comparison||item.chunk_id!==comparison.chunk_id||item.import_event_id!==comparison.import_event_id||item.new_dataset_uuid!==comparison.new_dataset_uuid||item.parameters.comparison_resolution_m!==comparison.parameters.comparison_resolution_m||!preview||item.status!=="complete"||!preview.values.length)continue;
        const values=preview.chunk_values??preview.values;
        const columns=values[0].length,rows=values.length;
        // This installed renderer requests mipmaps for power-of-two ImageSource
        // textures without generating them. A transparent column avoids an
        // incomplete (black) texture; extend its geographic quad by one pixel so
        // all original pixels retain their exact image coordinates.
        const powerOfTwo=(value:number)=>value>0&&(value&(value-1))===0;
        const padding=powerOfTwo(columns)&&powerOfTwo(rows)?1:0;
        const canvas=document.createElement("canvas");canvas.height=rows;canvas.width=columns+padding;
        const context=canvas.getContext("2d");if(!context)continue;const pixels=context.createImageData(canvas.width,canvas.height);
        const threshold=p.result?.height?.analysis_options?.pixel_threshold_m??item.parameters.numerical_tolerance_m;
        values.forEach((row,y)=>row.forEach((value,x)=>{if(value===null||Math.abs(value)<=threshold)return;const offset=(y*canvas.width+x)*4;pixels.data.set([216,116,33,225],offset);}));
        context.putImageData(pixels,0,0);const id=`delta-${item.comparison_id}`;
        const coordinates=preview.coordinates.map(point=>maplibregl.MercatorCoordinate.fromLngLat(point));
        if(padding){
          for(const [right,left] of [[1,0],[2,3]]){
            coordinates[right]=new maplibregl.MercatorCoordinate(coordinates[right].x+(coordinates[right].x-coordinates[left].x)/columns,
              coordinates[right].y+(coordinates[right].y-coordinates[left].y)/columns,0);
          }
        }
        const imageCoordinates=coordinates.map(point=>point.toLngLat().toArray()) as [[number,number],[number,number],[number,number],[number,number]];
        map.addSource(id,{type:"image",url:canvas.toDataURL("image/png"),coordinates:imageCoordinates});
        map.addLayer({id,type:"raster",source:id,paint:{"raster-opacity":.85,"raster-resampling":"nearest","raster-fade-duration":0}},"impact-fill");rasterIds.current.push(id);
      }
      heightRef.current=p.result?.height;
      rasterSelection.current=p.selectedComparison;
      if(container.current)container.current.dataset.heightRasterCount=String(rasterIds.current.length);
    }
    (map.getSource("aoi") as GeoJSONSource).setData(p.aoi?{type:"Feature",properties:{},geometry:p.aoi}:empty);
    map.setFilter("selected-impact",["all",["==",["get","action_id"],p.selectedAction??""],["!=",["get","change_type"],"height_changed"]]);
    map.setPaintProperty("impact-fill","fill-color",p.colorMode==="time"?["get","_time_color"]:
      ["match",["get","change_type"],"new_coverage","#15996c","existing_coverage","#ce8842","height_changed","#a83e66","#397ac0"]);
    map.setPaintProperty("impact-line","line-color",["case",["==",["get","change_type"],"height_changed"],"#8c315d",p.colorMode==="time"?["get","_time_color"]:
      ["match",["get","change_type"],"new_coverage","#087349","existing_coverage","#9c561b","#235b9a"]]);
    if(p.drawing){map.stop();map.dragPan.disable();map.boxZoom.disable();map.doubleClickZoom.disable();map.touchZoomRotate.disable();}
    else {map.dragPan.enable();map.boxZoom.enable();map.doubleClickZoom.enable();map.touchZoomRotate.enable();start.current=null;(map.getSource("draw") as GeoJSONSource).setData(empty);}
    map.getCanvas().style.cursor=p.drawing?"crosshair":"";
    map.getCanvas().style.touchAction=p.drawing?"none":"";
  }
  useEffect(()=>{
    if(!container.current)return;
    const map=new maplibregl.Map({container:container.current,center:[-1.52,53.79],zoom:10.5,
      style:{version:8,sources:{osm:{type:"raster",tiles:["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],tileSize:256,attribution:"© OpenStreetMap contributors"}},layers:[{id:"base",type:"raster",source:"osm",paint:{"raster-saturation":-0.7,"raster-opacity":0.8}}]}});
    const chunkTooltip=new maplibregl.Popup({closeButton:false,closeOnClick:true});
    mapRef.current=map;map.addControl(new maplibregl.NavigationControl(),"top-right");
    const resize=new ResizeObserver(()=>map.resize());resize.observe(container.current);
    map.on("load",()=>{
      loaded.current=true;
      for(const id of ["aoi","impacts","draw","height-chunks","query-grid"]){map.addSource(id,{type:"geojson",data:empty});}
      map.addLayer({id:"aoi-fill",type:"fill",source:"aoi",paint:{"fill-color":"#41628c","fill-opacity":0.035}});
      map.addLayer({id:"query-grid-fill",type:"fill",source:"query-grid",paint:{"fill-opacity":0}});
      map.addLayer({id:"query-grid-line",type:"line",source:"query-grid",paint:{"line-color":"#83958f","line-width":1}});
      map.addLayer({id:"query-grid-unprocessed",type:"line",source:"query-grid",filter:["in",["get","display_assessment"],["literal",["unprocessed","not_comparable","not_evaluated"]]],paint:{"line-color":"#697e94","line-width":1.2,"line-dasharray":[3,3]}});
      map.addLayer({id:"height-chunk-hit",type:"fill",source:"height-chunks",paint:{"fill-color":changedChunkColor,"fill-opacity":[...binaryChunkFillOpacity]}});
      map.addLayer({id:"impact-fill",type:"fill",source:"impacts",layout:{"fill-sort-key":["coalesce",["get","_time_order"],0]},paint:{"fill-color":["match",["get","change_type"],"new_coverage","#15996c","existing_coverage","#ce8842","#397ac0"],"fill-opacity":["case",["==",["get","change_type"],"height_changed"],.06,.58]}});
      map.addLayer({id:"impact-line",type:"line",source:"impacts",layout:{"line-sort-key":["coalesce",["get","_time_order"],0]},paint:{"line-color":["match",["get","change_type"],"new_coverage","#087349","existing_coverage","#9c561b","#235b9a"],"line-width":["case",["==",["get","change_type"],"height_changed"],.5,2]}});
      map.addLayer({id:"selected-impact",type:"line",source:"impacts",filter:["==",["get","action_id"],""],paint:{"line-color":"#102a45","line-width":4}});
      map.addLayer({id:"height-chunk-outline",type:"line",source:"height-chunks",paint:{"line-color":"#83958f","line-width":1}});
      map.addLayer({id:"height-selected-chunk",type:"line",source:"height-chunks",filter:["==",["get","chunk_id"],""],paint:{"line-color":"#173a54","line-width":2}});
      map.addLayer({id:"aoi-outline",type:"line",source:"aoi",paint:{"line-color":"#4269a2","line-width":2,"line-dasharray":[2,2]}});
      map.addLayer({id:"draw-fill",type:"fill",source:"draw",paint:{"fill-color":"#416caa","fill-opacity":0.12}});
      map.addLayer({id:"draw-line",type:"line",source:"draw",paint:{"line-color":"#34568d","line-width":2}});
      update();
      const grid=latest.current.result?.height?queryGridFeatures(latest.current.result.height).features.map(f=>f.geometry):[];
      if(latest.current.focusChanges&&grid.length)fit(grid,0);
      else if(latest.current.aoi)map.fitBounds(boundsOf(latest.current.aoi),{padding:65,duration:0,maxZoom:14});
    });
    function fit(geometries:Aoi[],duration=500){
      const boxes=geometries.map(boundsOf);if(!boxes.length)return;
      map.fitBounds([Math.min(...boxes.map(b=>b[0])),Math.min(...boxes.map(b=>b[1])),Math.max(...boxes.map(b=>b[2])),Math.max(...boxes.map(b=>b[3]))],{padding:65,duration,maxZoom:18});
    }
    const canvas=map.getCanvas();
    const position=(event:PointerEvent):[number,number]=>{
      const rect=canvas.getBoundingClientRect();const ll=map.unproject([Math.max(0,Math.min(rect.width,event.clientX-rect.left)),Math.max(0,Math.min(rect.height,event.clientY-rect.top))]);return [ll.lng,ll.lat];
    };
    const down=(event:PointerEvent)=>{
      if(!latest.current.drawing){ignoreClick.current=false;return;}
      if(!loaded.current||event.button!==0)return;
      event.preventDefault();event.stopPropagation();ignoreClick.current=true;start.current=position(event);canvas.setPointerCapture(event.pointerId);
    };
    const move=(event:PointerEvent)=>{
      if(!start.current||!latest.current.drawing)return;
      event.preventDefault();const [x,y]=start.current,[lng,lat]=position(event);const polygon=rectangle([Math.min(x,lng),Math.min(y,lat),Math.max(x,lng),Math.max(y,lat)]);
      (map.getSource("draw") as GeoJSONSource).setData({type:"Feature",properties:{},geometry:polygon});
    };
    const up=(event:PointerEvent)=>{
      if(!start.current||!latest.current.drawing)return;
      event.preventDefault();event.stopPropagation();const [x,y]=start.current,[lng,lat]=position(event);start.current=null;
      if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);
      const bounds=[Math.min(x,lng),Math.min(y,lat),Math.max(x,lng),Math.max(y,lat)];
      if(bounds[2]-bounds[0]>0.000001&&bounds[3]-bounds[1]>0.000001)latest.current.onAoi(rectangle(bounds));
      (map.getSource("draw") as GeoJSONSource).setData(empty);latest.current.onDrawEnd();
    };
    const cancel=()=>{if(!latest.current.drawing)return;start.current=null;(map.getSource("draw") as GeoJSONSource|undefined)?.setData(empty);latest.current.onDrawEnd();};
    const escape=(event:KeyboardEvent)=>{if(event.key==="Escape")cancel();};
    canvas.addEventListener("pointerdown",down,true);canvas.addEventListener("pointermove",move,true);canvas.addEventListener("pointerup",up,true);canvas.addEventListener("pointercancel",cancel,true);window.addEventListener("keydown",escape);
    map.on("click","impact-fill",(event:MapLayerMouseEvent)=>{
      if(latest.current.drawing||ignoreClick.current)return;
      const id=event.features?.[0]?.properties?.action_id;
      const hit=map.queryRenderedFeatures(event.point,{layers:["height-chunk-hit"]}).find(f=>f.properties?.action_id===id);
      const comparison=latest.current.result?.height?.comparisons.find(c=>c.action_id===id&&c.chunk_id===hit?.properties?.chunk_id&&c.has_height_change_in_aoi);
      if(typeof id==="string")latest.current.onAction(id,comparison?.comparison_id);
    });
    map.on("click","height-chunk-hit",(event:MapLayerMouseEvent)=>{
      if(latest.current.drawing||ignoreClick.current||latest.current.selectedComparison)return;const p=event.features?.[0]?.properties;if(!p)return;
      chunkTooltip.remove();
      const data=latest.current.result?.height;
      const comparisonId=data?inspectableChunkFeatures(data).features.find(f=>f.properties.chunk_id===p.chunk_id)?.properties.comparison_ids[0]:null;
      const item=data?.comparisons.find(c=>c.comparison_id===comparisonId);
      if(item)latest.current.onAction(item.action_id,item.comparison_id);
    });
    map.on("click","query-grid-fill",(event:MapLayerMouseEvent)=>{
      if(latest.current.drawing||ignoreClick.current||latest.current.selectedComparison)return;
      const p=event.features?.[0]?.properties;if(!p||p.assessment_state==="changed")return;
      if(latest.current.result?.height?.comparisons.some(c=>c.chunk_id===p.chunk_id&&c.status==="complete"))return;
      const labels:Record<string,string>={unprocessed:"Not fully processed for this query",not_comparable:"No comparable DSM pair",no_detected_change:"No change detected in compared pixels"};
      new maplibregl.Popup().setLngLat(event.lngLat).setText(`${p.chunk_id} · ${labels[p.assessment_state]??"Not assessed"}`).addTo(map);
    });
    map.on("mouseenter","height-chunk-hit",()=>{if(!latest.current.drawing&&!latest.current.selectedComparison)map.getCanvas().style.cursor="pointer";});
    map.on("mousemove","height-chunk-hit",(event:MapLayerMouseEvent)=>{
      if(latest.current.drawing||latest.current.selectedComparison){chunkTooltip.remove();return;}
      const p=event.features?.[0]?.properties;if(!p)return;
      chunkTooltip.setLngLat(event.lngLat).setText(`${p.chunk_id} · ${chunkAssessmentLabel(p.display_assessment as ChunkDisplayAssessment)} · Click for pixels`).addTo(map);
    });
    map.on("mouseleave","height-chunk-hit",()=>{chunkTooltip.remove();map.getCanvas().style.cursor=latest.current.drawing?"crosshair":"";});
    map.on("mouseenter","impact-fill",()=>{if(!latest.current.drawing)map.getCanvas().style.cursor="pointer";});
    map.on("mouseleave","impact-fill",()=>{map.getCanvas().style.cursor=latest.current.drawing?"crosshair":"";});
    return()=>{canvas.removeEventListener("pointerdown",down,true);canvas.removeEventListener("pointermove",move,true);canvas.removeEventListener("pointerup",up,true);canvas.removeEventListener("pointercancel",cancel,true);window.removeEventListener("keydown",escape);resize.disconnect();loaded.current=false;map.remove();mapRef.current=null;heightRef.current=undefined;rasterIds.current=[];};
  },[]);
  useEffect(()=>{update();},[props.aoi,props.result,props.drawing,props.selectedAction,props.selectedComparison,props.colorMode,props.timeDomain[0],props.timeDomain[1]]);
  useEffect(()=>{
    const map=mapRef.current;if(!map||!loaded.current||!props.aoi||props.drawing)return;
    map.fitBounds(boundsOf(props.aoi),{padding:65,duration:600,maxZoom:16});
  },[props.aoi]);
  useEffect(()=>{
    const map=mapRef.current;if(!map||!loaded.current||!props.focus||props.drawing)return;
    if(props.focus.target==="aoi"&&props.aoi){map.fitBounds(boundsOf(props.aoi),{padding:65,duration:500,maxZoom:18});return;}
    if(props.focus.target==="query"&&props.result?.height){
      const features=queryGridFeatures(props.result.height).features;
      if(features.length){const b=features.map(f=>boundsOf(f.geometry));map.fitBounds([Math.min(...b.map(v=>v[0])),Math.min(...b.map(v=>v[1])),Math.max(...b.map(v=>v[2])),Math.max(...b.map(v=>v[3]))],{padding:65,duration:400,maxZoom:18});}
      return;
    }
    if(props.focus.target==="changes"&&overviewCamera.current){map.easeTo({...overviewCamera.current,duration:400});overviewCamera.current=null;return;}
    if(!props.result)return;
    const comparison=props.result.height?.comparisons.find(c=>c.comparison_id===props.focus?.comparisonId);
    const chunks=props.result.height?.affected_chunks.features.filter(f=>props.focus?.target==="changes"?f.properties.has_height_change_in_aoi:comparison&&f.properties.chunk_id===comparison.chunk_id&&f.properties.action_id===comparison.action_id)??[];
    if(chunks.length){const b=chunks.map(f=>boundsOf(f.geometry));map.fitBounds([Math.min(...b.map(v=>v[0])),Math.min(...b.map(v=>v[1])),Math.max(...b.map(v=>v[2])),Math.max(...b.map(v=>v[3]))],{padding:65,duration:500,maxZoom:18});return;}
    const features=props.result.features.filter(f=>f.properties.import_event_id===props.focus?.eventId);
    const geometries=features.length?features.map(f=>f.geometry):props.result.import_footprints.features.filter(f=>f.properties.import_event_id===props.focus?.eventId).map(f=>f.geometry);
    if(geometries.length){const bounds=geometries.map(boundsOf);map.fitBounds([Math.min(...bounds.map(b=>b[0])),Math.min(...bounds.map(b=>b[1])),Math.max(...bounds.map(b=>b[2])),Math.max(...bounds.map(b=>b[3]))],{padding:70,duration:600,maxZoom:17});}
  },[props.focus,props.result]);
  useEffect(()=>{
    const map=mapRef.current;if(!map||!loaded.current||!props.focusChanges||props.drawing)return;
    const chunks=props.result?.height?queryGridFeatures(props.result.height).features:[];
    const b=chunks.map(f=>boundsOf(f.geometry));
    if(b.length)map.fitBounds([Math.min(...b.map(v=>v[0])),Math.min(...b.map(v=>v[1])),Math.max(...b.map(v=>v[2])),Math.max(...b.map(v=>v[3]))],{padding:65,duration:500,maxZoom:18});
  },[props.result?.height,props.focusChanges]);
  return <div className="de-map" ref={container} data-drawing={props.drawing} data-height-level={props.selectedComparison?"pixels":"chunks"} data-chunk-count={props.result?.height?inspectableChunkFeatures(props.result.height).features.length:0} aria-label="Data Event Subcube map"/>;
}
