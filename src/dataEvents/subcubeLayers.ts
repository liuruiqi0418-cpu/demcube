import type {Aoi,Subcube} from "./types";
import {boundsOf} from "./types";

export type SubcubeLayer={time:number;iso:string;index:number;events:Subcube["import_footprints"]["features"];actions:Subcube["features"]};
export type SlabFace={path:string;shade:number;depth:number};
export function shadeColor(color:string,factor:number):string{
  const channels=color.startsWith("#")?[1,3,5].map(index=>parseInt(color.slice(index,index+2),16)):
    (color.match(/[\d.]+/g)??[]).slice(0,3).map(Number);
  return `rgb(${channels.map(value=>Math.max(0,Math.min(255,Math.round(value*factor)))).join(",")})`;
}
export function layersOf(result:Subcube):SubcubeLayer[]{
  const times=[...new Set(result.import_footprints.features.map(f=>Date.parse(f.properties.event_time)))].sort((a,b)=>a-b);
  return times.map((time,index)=>({time,index,iso:new Date(time).toISOString(),
    events:result.import_footprints.features.filter(f=>Date.parse(f.properties.event_time)===time),
    actions:result.features.filter(f=>Date.parse(f.properties.event_time)===time)}));
}

// Local tangent-plane display coordinates keep east/north aspect ratios near the
// AOI centre. All analytical geometry and area still come from the PostGIS API.
export function layerProjection(aoi:Aoi,angle:number,tilt:number,base:number,displayWidth=410,centreX=345){
  const [w,s,e,n]=boundsOf(aoi),cx=(w+e)/2,cy=(s+n)/2;
  const longitudeScale=Math.max(.00001,Math.cos(cy*Math.PI/180));
  const scale=displayWidth/Math.max((e-w)*longitudeScale,n-s,.000001);
  const a=angle*Math.PI/180,t=tilt*Math.PI/180;
  const local=(position:number[])=>[(position[0]-cx)*longitudeScale*scale,(position[1]-cy)*scale];
  const point=(position:number[],height:number):[number,number]=>{
    const [x,y]=local(position);
    return [centreX+x*Math.cos(a)-y*Math.sin(a),base-(x*Math.sin(a)+y*Math.cos(a))*Math.sin(t)-height];
  };
  const path=(geometry:Aoi,height:number)=>{
    const polygons=geometry.type==="Polygon"?[geometry.coordinates]:geometry.coordinates;
    return polygons.flatMap(polygon=>polygon.map(ring=>ring.map((position,index)=>{
      const [x,y]=point(position,height);return `${index?"L":"M"}${x.toFixed(2)},${y.toFixed(2)}`;
    }).join(" ")+" Z")).join(" ");
  };
  const sides=(geometry:Aoi,bottom:number,top:number):SlabFace[]=>{
    const polygons=geometry.type==="Polygon"?[geometry.coordinates]:geometry.coordinates;
    const faces:SlabFace[]=[];
    for(const polygon of polygons)polygon.forEach((ring,ringIndex)=>{
      const signedArea=ring.slice(0,-1).reduce((sum,p,index)=>sum+p[0]*ring[index+1][1]-ring[index+1][0]*p[1],0);
      // Outer walls face away from the polygon; hole walls face into the hole.
      const orientation=(signedArea>=0?1:-1)*(ringIndex===0?1:-1);
      for(let index=0;index<ring.length-1;index++){
        const start=ring[index],end=ring[index+1],[x0,y0]=local(start),[x1,y1]=local(end);
        const nx=(y1-y0)*orientation,ny=-(x1-x0)*orientation,length=Math.hypot(nx,ny);
        if(length<1e-9)continue;
        const normalX=(nx*Math.cos(a)-ny*Math.sin(a))/length,normalY=(nx*Math.sin(a)+ny*Math.cos(a))/length;
        if(normalY>=-1e-8)continue;
        const quad=[point(start,bottom),point(end,bottom),point(end,top),point(start,top)];
        faces.push({path:quad.map(([x,y],i)=>`${i?"L":"M"}${x.toFixed(2)},${y.toFixed(2)}`).join(" ")+" Z",
          shade:.58+.25*Math.max(0,-normalX*.65-normalY*.76),
          depth:((x0+x1)*Math.sin(a)+(y0+y1)*Math.cos(a))/2});
      }
    });
    return faces.sort((left,right)=>right.depth-left.depth);
  };
  return {point,path,sides,corners:[[w,s],[e,s],[e,n],[w,n]]};
}
