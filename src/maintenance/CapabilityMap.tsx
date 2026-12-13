import {useEffect,useRef,useState} from 'react';
import maplibregl,{type GeoJSONSource,type ImageSource} from 'maplibre-gl';
import type {FeatureCollection,Geometry,Polygon} from 'geojson';
import {rectangle} from '../dataEvents/types';
import {empty,bounds,allGeometry,collection,type Overview,type Stage,type Selection,type Kind,type Preview,type ProcessingView} from './gisTypes';

export interface Layers {capabilities:boolean;als2:boolean;als3:boolean;chunks:boolean;effects:boolean;basemap:boolean;changes:boolean;processing:boolean;}
export interface CameraLink {maps:Set<maplibregl.Map>;syncing:boolean}
interface Props {data:Overview;stage:Stage;layers:Layers;selection:Selection|null;inspect:Kind;processingView:ProcessingView;chunkColor:'coverage'|'content';focus:{geometry:Geometry;revision:number}|null;aoi:Polygon|null;drawing:boolean;query:FeatureCollection|null;preview:(Preview&{url:string})|null;link?:CameraLink;readOnly?:boolean;onSelect:(s:Selection)=>void;onAoi:(g:Polygon)=>void;onDrawEnd:()=>void;}

export default function CapabilityMap(props:Props){
  const element=useRef<HTMLDivElement>(null),mapRef=useRef<maplibregl.Map|null>(null),current=useRef(props),ready=useRef(false),start=useRef<[number,number]|null>(null),ignoreClick=useRef(false);
  const [coordinates,setCoordinates]=useState(''),[baseError,setBaseError]=useState(false);
  const rasterUrl=useRef('');
  const labels=useRef<maplibregl.Marker[]>([]),labelKey=useRef('');
  function fit(g:Geometry,duration=400){const map=mapRef.current;map?.resize();map?.fitBounds(bounds(g),{padding:{top:50,bottom:65,left:45,right:60},duration,maxZoom:18});}
  function update(){
    const map=mapRef.current,p=current.current;if(!map||!ready.current)return;
    const state=p.data.states[p.stage];
    const selectedPixels=p.stage==='E02'?p.data.update_pixels.features.filter(f=>p.selection?.kind==='chunk'&&f.properties?.chunk_id===p.selection.id):[];
    const updateOverview=p.stage==='E02'&&p.processingView==='chunks'&&selectedPixels.length===0;
    const active={type:'FeatureCollection',features:p.data.sources.features.filter(f=>state.versions[String(f.properties?.dataset_id)])} as FeatureCollection;
    const datasets:Record<string,FeatureCollection>={regions:state.regions,sources:active,grid:p.data.chunks,study:p.data.study_area,effects:state.effect,pixels:p.stage==='E02'?(p.processingView==='chunks'?{type:'FeatureCollection',features:selectedPixels}:p.data.update_pixels):empty,transitions:p.readOnly?empty:state.transition.geometry,aoi:p.aoi?{type:'FeatureCollection',features:[{type:'Feature',geometry:p.aoi,properties:{}}]}:empty,query:p.query??empty};
    for(const [id,fc] of Object.entries(datasets))(map.getSource(id) as GeoJSONSource).setData(fc);
    const source=p.selection?.kind==='region'?state.regions:p.selection?.kind==='dataset'?p.data.sources:p.data.chunks;
    const key=p.selection?.kind==='region'?'region_id':p.selection?.kind==='dataset'?'dataset_id':'chunk_id';
    (map.getSource('selection') as GeoJSONSource).setData(collection(source.features.find(f=>String(f.properties?.[key])===p.selection?.id)));
    map.setPaintProperty('capability-fill','fill-opacity',p.layers.capabilities?(p.preview ? .12 : .43):.001);
    map.setLayoutProperty('capability-line','visibility',p.layers.capabilities?'visible':'none');
    for(const id of ['transition-halo','transition-line'])map.setLayoutProperty(id,'visibility',p.layers.changes?'visible':'none');
    const keyForLabels=`${p.data.run_id}:${p.stage}:${p.layers.capabilities}`;
    if(labelKey.current!==keyForLabels){
      labels.current.forEach(marker=>marker.remove());labels.current=[];labelKey.current=keyForLabels;
      if(p.layers.capabilities)for(const f of state.regions.features){
        const props=f.properties;if(!props?.label_point)continue;
        const tag=document.createElement('div');tag.className='cap-region-label';tag.textContent=`${props.region_label} · ${props.capability_code}`;tag.style.borderColor=String(props.capability_color);
        tag.title=(props.capability_signature as [string,unknown][]).map(([time])=>time.slice(0,10)).join(' + ');
        labels.current.push(new maplibregl.Marker({element:tag,anchor:'center'}).setLngLat(props.label_point as [number,number]).addTo(map));
      }
    }
    for(const e of ['ALS2','ALS3'])map.setLayoutProperty('source-'+e,'visibility',(e==='ALS2'?p.layers.als2:p.layers.als3)?'visible':'none');
    map.setLayoutProperty('chunk-lines','visibility',p.layers.chunks?'visible':'none');
    map.setLayoutProperty('processing-fill','visibility',p.layers.processing?'visible':'none');
    // Import preserves the original yellow class; the original red class is unfilled.
    // This is a display filter, not a reclassification of threshold-qualified results.
    const highlightedChunk=p.stage==='E01'?['==',['get','content_status'],'numerical_difference']:['in',['get','content_status'],['literal',['significant_numerical_difference','numerical_difference','availability_withdrawn']]];
    map.setPaintProperty('processing-fill','fill-opacity',p.processingView==='chunks'?['case',highlightedChunk,.52,0]:p.processingView==='organization'?.08:.26);
    map.setPaintProperty('processing-fill','fill-color',p.processingView==='chunks'?'#ffd429':p.chunkColor==='coverage'?['match',['get','coverage_status'],'new_coverage','#238b64','mixed_coverage','#379e8a','availability_withdrawn','#9568b2','overlap','#4682b4','#9baca6']:['match',['get','content_status'],'significant_numerical_difference','#c43c39','numerical_difference','#e2a13b','availability_withdrawn','#9568b2','unchanged','#9baca6','#c8d1cc']);
    map.setPaintProperty('effect-fill','fill-opacity',p.processingView==='chunks'?0:.04);
    map.setPaintProperty('processed-lines','line-color',p.processingView==='chunks'?'#526574':'#9d6b2b');
    map.setPaintProperty('processed-lines','line-width',p.processingView==='chunks'?.65:1.5);
    map.setPaintProperty('processed-lines','line-opacity',p.processingView==='chunks'?.45:1);
    for(const id of ['effect-fill','effect-line','processed-lines','pixel-fill','pixel-line'])map.setLayoutProperty(id,'visibility',p.layers.effects?'visible':'none');
    if(updateOverview)for(const id of ['effect-fill','effect-line'])map.setLayoutProperty(id,'visibility','none');
    // Keep the precise correction outline readable without obscuring its Δh pixels.
    map.setPaintProperty('pixel-fill','fill-opacity',p.preview?.layer==='revision'?.04:.7);
    map.setPaintProperty('processing-fill','fill-opacity',p.preview?.layer==='revision'&&p.processingView==='chunks'?['case',['==',['get','chunk_id'],p.preview.chunk_id],.10,['case',highlightedChunk,.52,0]]:p.processingView==='chunks'?['case',highlightedChunk,.52,0]:p.processingView==='organization'?.08:.26);
    map.setLayoutProperty('processed-lines','visibility',p.layers.processing||(p.layers.effects&&p.layers.chunks)?'visible':'none');
    map.setLayoutProperty('street','visibility',p.layers.basemap?'visible':'none');
    if(p.preview){
      const image={url:p.preview.url,coordinates:p.preview.coordinates as [[number,number],[number,number],[number,number],[number,number]]};
      if(map.getSource('dem')){
        // Unchanged UI updates must not abort/reload a pending raster image.
        if(rasterUrl.current!==image.url)(map.getSource('dem') as ImageSource).updateImage(image);
      }else{map.addSource('dem',{type:'image',...image});map.addLayer({id:'dem-image',type:'raster',source:'dem',paint:{'raster-opacity':.94,'raster-resampling':'linear','raster-fade-duration':0}},'capability-fill');}
      rasterUrl.current=image.url;
      map.setLayoutProperty('dem-image','visibility','visible');
    }else if(map.getLayer('dem-image'))map.setLayoutProperty('dem-image','visibility','none');
    if(p.drawing){map.dragPan.disable();map.boxZoom.disable();map.doubleClickZoom.disable();}else{map.dragPan.enable();map.boxZoom.enable();map.doubleClickZoom.enable();}
    map.getCanvas().style.cursor=p.drawing?'crosshair':p.readOnly?'grab':'crosshair';
  }
  useEffect(()=>{current.current=props;update();},[props]);
  useEffect(()=>{
    if(!element.current)return;
    const map=new maplibregl.Map({container:element.current,canvasContextAttributes:{preserveDrawingBuffer:true},style:{version:8,sources:{osm:{type:'raster',tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],tileSize:256,attribution:'© OpenStreetMap contributors'}},layers:[{id:'background',type:'background',paint:{'background-color':'#e9ede7'}},{id:'street',type:'raster',source:'osm',paint:{'raster-saturation':-.55,'raster-opacity':.86}}]},center:[8.5,48],zoom:10});
    mapRef.current=map;map.addControl(new maplibregl.NavigationControl(),'top-right');map.addControl(new maplibregl.ScaleControl({unit:'metric'}),'bottom-left');
    const link=current.current.link;link?.maps.add(map);
    const syncView=()=>{if(!link||link.syncing)return;link.syncing=true;try{for(const peer of link.maps)if(peer!==map)peer.jumpTo({center:map.getCenter(),zoom:map.getZoom(),bearing:map.getBearing(),pitch:map.getPitch()});}finally{link.syncing=false;}};
    map.on('move',syncView);
    const resize=new ResizeObserver(()=>map.resize());resize.observe(element.current);
    map.on('error',e=>{if('sourceId' in e&&e.sourceId==='osm')setBaseError(true);});
    map.on('style.load',()=>{
      for(const id of ['regions','sources','grid','study','effects','pixels','transitions','selection','aoi','query','draw'])map.addSource(id,{type:'geojson',data:empty});
      map.addLayer({id:'capability-fill',type:'fill',source:'regions',paint:{'fill-color':['coalesce',['get','capability_color'],'#4477aa'],'fill-opacity':.43}});
      map.addLayer({id:'capability-line',type:'line',source:'regions',paint:{'line-color':['coalesce',['get','capability_color'],'#315b7e'],'line-width':2}});
      map.addLayer({id:'source-pick',type:'fill',source:'sources',paint:{'fill-color':'#fff','fill-opacity':.001}});
      for(const epoch of ['ALS2','ALS3'])map.addLayer({id:'source-'+epoch,type:'line',source:'sources',filter:['==',['get','epoch'],epoch],paint:{'line-color':epoch==='ALS2'?'#4274a4':'#ad6832','line-width':1.1,'line-dasharray':epoch==='ALS2'?[4,2]:[1,0]}});
      map.addLayer({id:'chunk-pick',type:'fill',source:'grid',paint:{'fill-color':'#fff','fill-opacity':.001}});
      map.addLayer({id:'chunk-lines',type:'line',source:'grid',paint:{'line-color':'#526574','line-width':.7,'line-opacity':.55}});
      map.addLayer({id:'effect-fill',type:'fill',source:'effects',filter:['==',['get','kind'],'event_footprint'],paint:{'fill-color':'#a65d94','fill-opacity':.04}});
      map.addLayer({id:'effect-line',type:'line',source:'effects',filter:['==',['get','kind'],'event_footprint'],paint:{'line-color':'#8b3478','line-width':2.8}});
      map.addLayer({id:'processing-fill',type:'fill',source:'effects',filter:['==',['get','kind'],'chunk'],paint:{'fill-color':'#4682b4','fill-opacity':.26}});
      map.addLayer({id:'processed-lines',type:'line',source:'effects',filter:['==',['get','kind'],'chunk'],paint:{'line-color':'#9d6b2b','line-width':1.5}});
      map.addLayer({id:'pixel-fill',type:'fill',source:'pixels',paint:{'fill-color':'#d92d20','fill-opacity':.7}});
      map.addLayer({id:'pixel-line',type:'line',source:'pixels',paint:{'line-color':'#701a13','line-width':2}});
      map.addLayer({id:'study-line',type:'line',source:'study',paint:{'line-color':'#273e46','line-width':2,'line-dasharray':[5,2]}});
      map.addLayer({id:'transition-halo',type:'line',source:'transitions',paint:{'line-color':'#fffdf1','line-width':6}});
      map.addLayer({id:'transition-line',type:'line',source:'transitions',paint:{'line-color':'#243e36','line-width':2.8,'line-dasharray':[3,2]}});
      map.addLayer({id:'aoi-fill',type:'fill',source:'aoi',paint:{'fill-color':'#417fcc','fill-opacity':.06}});
      map.addLayer({id:'aoi-line',type:'line',source:'aoi',paint:{'line-color':'#2764ac','line-width':2.5}});
      map.addLayer({id:'query-fill',type:'fill',source:'query',paint:{'fill-color':'#f6d55b','fill-opacity':.06}});
      map.addLayer({id:'query-line',type:'line',source:'query',paint:{'line-color':'#aa7710','line-width':3}});
      map.addLayer({id:'selection-line',type:'line',source:'selection',paint:{'line-color':'#fff6b2','line-width':6}});
      map.addLayer({id:'selection-edge',type:'line',source:'selection',paint:{'line-color':'#b77a00','line-width':2.5}});
      map.addLayer({id:'draw-fill',type:'fill',source:'draw',paint:{'fill-color':'#417fcc','fill-opacity':.12}});
      map.addLayer({id:'draw-line',type:'line',source:'draw',paint:{'line-color':'#2764ac','line-width':2}});
      ready.current=true;update();
      const peer=link&&[...link.maps].find(p=>p!==map&&p.getSource('regions'));
      if(peer)map.jumpTo({center:peer.getCenter(),zoom:peer.getZoom(),bearing:peer.getBearing(),pitch:peer.getPitch()});else fit(allGeometry(current.current.data.study_area),0);
    });
    map.on('mousemove',e=>setCoordinates(`${e.lngLat.lng.toFixed(5)}° E, ${e.lngLat.lat.toFixed(5)}° N`));
    map.on('click',e=>{
      const p=current.current;if(p.readOnly||p.drawing||ignoreClick.current||!ready.current)return;
      const layer={region:'capability-fill',dataset:'source-pick',chunk:'chunk-pick'}[p.inspect];
      const found=map.queryRenderedFeatures(e.point,{layers:[layer]})[0];if(!found)return;
      const key={region:'region_id',dataset:'dataset_id',chunk:'chunk_id'}[p.inspect];
      const datasetIds=[...new Set(map.queryRenderedFeatures(e.point,{layers:['source-pick']}).map(f=>String(f.properties?.dataset_id)))];
      p.onSelect({kind:p.inspect,id:String(found.properties?.[key]),location:[e.lngLat.lng,e.lngLat.lat],datasetIds});
    });
    // Reuse the same pointer-capture rectangle interaction as the existing geographic map.
    const canvas=map.getCanvas();
    const position=(e:PointerEvent):[number,number]=>{const r=canvas.getBoundingClientRect(),p=map.unproject([e.clientX-r.left,e.clientY-r.top]);return [p.lng,p.lat];};
    const down=(e:PointerEvent)=>{if(!current.current.drawing){ignoreClick.current=false;return;}if(e.button!==0||!ready.current)return;e.preventDefault();e.stopPropagation();ignoreClick.current=true;start.current=position(e);canvas.setPointerCapture(e.pointerId);};
    const move=(e:PointerEvent)=>{if(!start.current)return;const a=start.current,b=position(e);(map.getSource('draw') as GeoJSONSource).setData({type:'Feature',properties:{},geometry:rectangle([Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])])});};
    const up=(e:PointerEvent)=>{if(!start.current)return;e.preventDefault();e.stopPropagation();const a=start.current,b=position(e);start.current=null;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);if(Math.abs(a[0]-b[0])>1e-6&&Math.abs(a[1]-b[1])>1e-6)current.current.onAoi(rectangle([Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])]));(map.getSource('draw') as GeoJSONSource).setData(empty);current.current.onDrawEnd();};
    const cancel=()=>{start.current=null;(map.getSource('draw') as GeoJSONSource|undefined)?.setData(empty);current.current.onDrawEnd();};
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')cancel();};
    canvas.addEventListener('pointerdown',down,true);canvas.addEventListener('pointermove',move,true);canvas.addEventListener('pointerup',up,true);canvas.addEventListener('pointercancel',cancel,true);window.addEventListener('keydown',escape);
    return()=>{ready.current=false;labels.current.forEach(marker=>marker.remove());labels.current=[];labelKey.current='';link?.maps.delete(map);map.off('move',syncView);resize.disconnect();window.removeEventListener('keydown',escape);canvas.removeEventListener('pointerdown',down,true);canvas.removeEventListener('pointermove',move,true);canvas.removeEventListener('pointerup',up,true);canvas.removeEventListener('pointercancel',cancel,true);map.remove();mapRef.current=null;};
  },[]);
  useEffect(()=>{if(!props.readOnly&&props.focus&&ready.current)fit(props.focus.geometry);},[props.focus]);
  return <div className="cap-map-shell"><div className="cap-map" ref={element} aria-label="Georeferenced DEM capability map"/>{props.drawing?<div className="cap-map-hint">Drag a rectangle to define your AOI · Esc to cancel</div>:null}{baseError&&props.layers.basemap?<div className="cap-basemap-error">Street tiles unavailable. Referenced data layers remain active.</div>:null}<div className="cap-coordinate">{coordinates||'Move the pointer to inspect coordinates'} · WGS84</div></div>;
}
