import {useEffect,useRef} from 'react';
import maplibregl from 'maplibre-gl';
import type {FeatureCollection,Geometry,Position} from 'geojson';
import type {GeoJSONSource, ImageSourceSpecification} from 'maplibre-gl';
import type {AreaGeometry} from './types';
import {rectangle} from '../dataEvents/types';

export interface GeographicCameraLink {maps:Set<maplibregl.Map>;syncing:boolean}

interface Props {
  events:FeatureCollection<AreaGeometry,{event_id:string;event_type:string;area_m2?:number;display_color?:string}>;aoi:AreaGeometry|null;alphaearth:FeatureCollection;osm:FeatureCollection;
  selected:string|null;focus:{id:string;revision:number}|null;fit:number;
  basemap:boolean;showAlphaearth:boolean;showOsm:boolean;onSelect:(id:string)=>void;
  chunks?:FeatureCollection<AreaGeometry,{chunk_id:string}>;selectedChunk?:string|null;onSelectChunk?:(id:string)=>void;
  drawing?:boolean;onAoi?:(geometry:AreaGeometry)=>void;onDrawEnd?:()=>void;
  showChunks?:boolean;
  candidateStyle?:'solid'|'outline';
  overlays?:FeatureCollection<AreaGeometry,{kind:'update'|'dependency'}>;
  hillshade?:Omit<ImageSourceSpecification,'type'>;
  fitGeometry?:AreaGeometry;
  cameraLink?:GeographicCameraLink;
  label?:string;
  showScale?:boolean;
}
const empty:FeatureCollection={type:'FeatureCollection',features:[]};
function box(geometry:Geometry):[number,number,number,number]{
  const points:Position[]=[];
  function visit(value:unknown){if(!Array.isArray(value))return;if(typeof value[0]==='number')points.push(value as Position);else value.forEach(visit);}
  if(geometry.type==='GeometryCollection')geometry.geometries.forEach(g=>points.push(...[[box(g)[0],box(g)[1]],[box(g)[2],box(g)[3]]]));
  else visit(geometry.coordinates);
  return [Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1])),Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))];
}

export default function GeographicMap(props:Props){
  const element=useRef<HTMLDivElement>(null),mapRef=useRef<maplibregl.Map|null>(null);
  const current=useRef(props),loaded=useRef(false);
  const start=useRef<[number,number]|null>(null),ignoreClick=useRef(false);
  useEffect(()=>{current.current=props;});
  function update(){
    const map=mapRef.current,p=current.current;if(!map||!loaded.current)return;
    (map.getSource('geo-candidates') as GeoJSONSource).setData({type:'FeatureCollection',features:p.events.features.map(f=>({...f,properties:{event_id:f.properties.event_id,event_type:f.properties.event_type,area_m2:f.properties.area_m2,display_color:f.properties.display_color??null}}))});
    map.setPaintProperty('geo-candidate-fill','fill-opacity',p.candidateStyle==='outline'?.08:.72);
    (map.getSource('geo-aoi') as GeoJSONSource).setData(p.aoi?{type:'Feature',properties:{},geometry:p.aoi}:empty);
    (map.getSource('geo-alphaearth') as GeoJSONSource).setData(p.alphaearth);
    (map.getSource('geo-osm') as GeoJSONSource).setData(p.osm);
    (map.getSource('geo-chunks') as GeoJSONSource).setData(p.chunks??empty);
    (map.getSource('geo-overlays') as GeoJSONSource).setData(p.overlays??empty);
    map.setLayoutProperty('geo-chunk-edge','visibility',p.showChunks===false?'none':'visible');
    map.setPaintProperty('geo-chunk-fill','fill-opacity',p.showChunks===false ? 0.003 : 0.08);
    map.setFilter('geo-chunk-selection',['==',['get','chunk_id'],p.selectedChunk??'']);
    map.setFilter('geo-selection',['==',['get','event_id'],p.selected??'']);
    map.setFilter('geo-selection-edge',['==',['get','event_id'],p.selected??'']);
    map.setLayoutProperty('base','visibility',p.basemap?'visible':'none');
    for(const id of ['geo-alpha-fill','geo-alpha-line'])map.setLayoutProperty(id,'visibility',p.showAlphaearth?'visible':'none');
    for(const id of ['geo-osm-fill','geo-osm-line'])map.setLayoutProperty(id,'visibility',p.showOsm?'visible':'none');
    if(p.drawing){map.dragPan.disable();map.boxZoom.disable();map.doubleClickZoom.disable();map.touchZoomRotate.disable();}
    else{map.dragPan.enable();map.boxZoom.enable();map.doubleClickZoom.enable();map.touchZoomRotate.enable();start.current=null;(map.getSource('geo-draw') as GeoJSONSource).setData(empty);}
    map.getCanvas().style.cursor=p.drawing?'crosshair':'';map.getCanvas().style.touchAction=p.drawing?'none':'';
  }
  function fit(geometry:Geometry,duration=0){mapRef.current?.fitBounds(box(geometry),{padding:55,maxZoom:19,duration});}
  function fitView(){
    const p=current.current;if(p.fitGeometry)fit(p.fitGeometry);
    else if(p.chunks?.features.length)fit({type:'GeometryCollection',geometries:p.chunks.features.map(f=>f.geometry)});
    else if(p.aoi)fit(p.aoi);
    else if(p.events.features.length)fit({type:'GeometryCollection',geometries:p.events.features.map(f=>f.geometry)});
  }
  useEffect(()=>{
    if(!element.current)return;
    const map=new maplibregl.Map({container:element.current,center:[8.343,49.036],zoom:14,
      style:{version:8,sources:{osm:{type:'raster',tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],tileSize:256,attribution:'© OpenStreetMap contributors'}},
        layers:[{id:'background',type:'background',paint:{'background-color':'#eef2ed'}},{id:'base',type:'raster',source:'osm',layout:{visibility:current.current.basemap?'visible':'none'},paint:{'raster-saturation':-.85,'raster-opacity':.65}}]}});
    mapRef.current=map;map.addControl(new maplibregl.NavigationControl(),'top-right');
    const link=current.current.cameraLink;
    link?.maps.add(map);
    if(link||current.current.showScale)map.addControl(new maplibregl.ScaleControl({unit:'metric'}),'bottom-left');
    if(link){
      map.on('move',()=>{
        if(link.syncing)return;
        link.syncing=true;
        try{for(const peer of link.maps)if(peer!==map)peer.jumpTo({center:map.getCenter(),zoom:map.getZoom(),bearing:map.getBearing(),pitch:map.getPitch()});}
        finally{link.syncing=false;}
      });
    }
    const resize=new ResizeObserver(()=>map.resize());resize.observe(element.current);
    map.on('load',()=>{
      loaded.current=true;
      const hillshade=current.current.hillshade;
      if(hillshade){
        map.addSource('geo-hillshade',{type:'image',...hillshade});
        map.addLayer({id:'geo-hillshade',type:'raster',source:'geo-hillshade',paint:{'raster-opacity':.83,'raster-fade-duration':0}},'base');
      }
      for(const source of ['geo-candidates','geo-aoi','geo-alphaearth','geo-osm','geo-chunks','geo-draw','geo-overlays'])map.addSource(source,{type:'geojson',data:empty});
      map.addLayer({id:'geo-chunk-fill',type:'fill',source:'geo-chunks',paint:{'fill-color':'#486d89','fill-opacity':.08}});
      map.addLayer({id:'geo-aoi-line',type:'line',source:'geo-aoi',paint:{'line-color':'#425f73','line-width':1.5}});
      map.addLayer({id:'geo-alpha-fill',type:'fill',source:'geo-alphaearth',paint:{'fill-color':'#9071bf','fill-opacity':.13}});
      map.addLayer({id:'geo-alpha-line',type:'line',source:'geo-alphaearth',paint:{'line-color':'#785b9f','line-width':1.2}});
      map.addLayer({id:'geo-osm-fill',type:'fill',source:'geo-osm',paint:{'fill-color':['match',['get','hypothesis'],'possible_construction','#689c94','#d99f66'],'fill-opacity':.22}});
      map.addLayer({id:'geo-osm-line',type:'line',source:'geo-osm',paint:{'line-color':'#8a724a','line-width':.8}});
      map.addLayer({id:'geo-dependency-fill',type:'fill',source:'geo-overlays',filter:['==',['get','kind'],'dependency'],paint:{'fill-color':'#f0b454','fill-opacity':.45}});
      map.addLayer({id:'geo-dependency-line',type:'line',source:'geo-overlays',filter:['==',['get','kind'],'dependency'],paint:{'line-color':'#a26516','line-width':1.6}});
      map.addLayer({id:'geo-candidate-fill',type:'fill',source:'geo-candidates',paint:{'fill-color':['coalesce',['get','display_color'],['match',['get','event_type'],'construction','#09876d','#d1693e']],'fill-opacity':.72}});
      map.addLayer({id:'geo-candidate-line',type:'line',source:'geo-candidates',paint:{'line-color':['coalesce',['get','display_color'],['match',['get','event_type'],'construction','#075d4d','#8c3d20']],'line-width':1.5}});
      map.addLayer({id:'geo-selection',type:'line',source:'geo-candidates',filter:['==',['get','event_id'],''],paint:{'line-color':'#fff4bb','line-width':7}});
      map.addLayer({id:'geo-selection-edge',type:'line',source:'geo-candidates',filter:['==',['get','event_id'],''],paint:{'line-color':'#173f36','line-width':3}});
      map.addLayer({id:'geo-chunk-edge',type:'line',source:'geo-chunks',paint:{'line-color':'#42647d','line-width':1.7}});
      map.addLayer({id:'geo-chunk-selection',type:'line',source:'geo-chunks',filter:['==',['get','chunk_id'],''],paint:{'line-color':'#d18023','line-width':4}});
      map.addLayer({id:'geo-update-line',type:'line',source:'geo-overlays',filter:['==',['get','kind'],'update'],paint:{'line-color':'#92174a','line-width':2.8,'line-dasharray':[2,1]}});
      map.addLayer({id:'geo-draw-fill',type:'fill',source:'geo-draw',paint:{'fill-color':'#477fbd','fill-opacity':.14}});
      map.addLayer({id:'geo-draw-edge',type:'line',source:'geo-draw',paint:{'line-color':'#345b83','line-width':2}});
      update();fitView();element.current?.setAttribute('data-map-ready','true');
    });
    // Same pointer-capture rectangle interaction as the Data Event map.
    const canvas=map.getCanvas();
    const position=(event:PointerEvent):[number,number]=>{const rect=canvas.getBoundingClientRect();const p=map.unproject([Math.max(0,Math.min(rect.width,event.clientX-rect.left)),Math.max(0,Math.min(rect.height,event.clientY-rect.top))]);return[p.lng,p.lat];};
    const down=(event:PointerEvent)=>{if(!current.current.drawing){ignoreClick.current=false;return;}if(!loaded.current||event.button!==0)return;event.preventDefault();event.stopPropagation();ignoreClick.current=true;start.current=position(event);canvas.setPointerCapture(event.pointerId);};
    const move=(event:PointerEvent)=>{if(!start.current||!current.current.drawing)return;event.preventDefault();const[x,y]=start.current,[lng,lat]=position(event);(map.getSource('geo-draw') as GeoJSONSource).setData({type:'Feature',properties:{},geometry:rectangle([Math.min(x,lng),Math.min(y,lat),Math.max(x,lng),Math.max(y,lat)])});};
    const up=(event:PointerEvent)=>{if(!start.current||!current.current.drawing)return;event.preventDefault();event.stopPropagation();const[x,y]=start.current,[lng,lat]=position(event);start.current=null;if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);if(Math.abs(lng-x)>.000001&&Math.abs(lat-y)>.000001)current.current.onAoi?.(rectangle([Math.min(x,lng),Math.min(y,lat),Math.max(x,lng),Math.max(y,lat)]));(map.getSource('geo-draw') as GeoJSONSource).setData(empty);current.current.onDrawEnd?.();};
    const cancel=()=>{if(!current.current.drawing)return;start.current=null;(map.getSource('geo-draw') as GeoJSONSource|undefined)?.setData(empty);current.current.onDrawEnd?.();};
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')cancel();};
    canvas.addEventListener('pointerdown',down,true);canvas.addEventListener('pointermove',move,true);canvas.addEventListener('pointerup',up,true);canvas.addEventListener('pointercancel',cancel,true);window.addEventListener('keydown',escape);
    map.on('click','geo-candidate-fill',event=>{if(current.current.drawing||ignoreClick.current)return;const id=event.features?.[0]?.properties?.event_id;if(typeof id==='string')current.current.onSelect(id);});
    map.on('click','geo-chunk-fill',event=>{if(current.current.drawing||ignoreClick.current)return;if(map.queryRenderedFeatures(event.point,{layers:['geo-candidate-fill']}).length)return;const id=event.features?.[0]?.properties?.chunk_id;if(typeof id==='string')current.current.onSelectChunk?.(id);});
    map.on('mouseenter','geo-candidate-fill',()=>{if(!current.current.drawing)canvas.style.cursor='pointer';});
    map.on('mouseleave','geo-candidate-fill',()=>{canvas.style.cursor=current.current.drawing?'crosshair':'';});
    return()=>{canvas.removeEventListener('pointerdown',down,true);canvas.removeEventListener('pointermove',move,true);canvas.removeEventListener('pointerup',up,true);canvas.removeEventListener('pointercancel',cancel,true);window.removeEventListener('keydown',escape);resize.disconnect();link?.maps.delete(map);loaded.current=false;map.remove();mapRef.current=null;};
  },[]);
  useEffect(update,[props.events,props.aoi,props.alphaearth,props.osm,props.selected,props.basemap,props.showAlphaearth,props.showOsm,props.chunks,props.selectedChunk,props.drawing,props.showChunks,props.candidateStyle,props.overlays]);
  useEffect(()=>{if(loaded.current)fitView();},[props.fit,props.aoi,props.fitGeometry]);
  useEffect(()=>{if(!loaded.current||!props.focus)return;const feature=props.events.features.find(f=>f.properties.event_id===props.focus?.id);if(feature)fit(feature.geometry,450);},[props.focus]);
  return <div className="geo-map" ref={element} aria-label={props.label??'Geographic Event Candidate map'}/>;
}
