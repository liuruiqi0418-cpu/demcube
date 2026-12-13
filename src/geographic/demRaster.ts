import type {ChunkRead,SparseGeographicSubcube} from './subcubeTypes';

export type DemSurface='elevation'|'hillshade';
export type Domain=[number,number];
export interface RasterTexture {url:string;width:number;height:number;coordinates:number[][];}
const palette=[[49,64,183],[35,116,210],[30,190,197],[99,212,114],[225,227,70],[250,159,45],[197,45,43]];
export const elevationGradient=`linear-gradient(90deg,${palette.map(c=>`rgb(${c.join(',')})`).join(',')})`;
export const differenceGradient='linear-gradient(90deg,#2a5ba4,#f5f6f8,#c22e35)';

export function elevationColor(value:number,domain:Domain):number[]{
  const t=Math.max(0,Math.min(1,(value-domain[0])/Math.max(.001,domain[1]-domain[0])))*(palette.length-1);
  const index=Math.min(palette.length-2,Math.floor(t)),fraction=t-index;
  return palette[index].map((v,i)=>Math.round(v+(palette[index+1][i]-v)*fraction));
}
export function differenceColor(value:number,limit:number):number[]{
  const t=Math.min(1,Math.abs(value)/Math.max(.001,limit)),target=value<0?[42,91,164]:[194,46,53];
  return [245,246,248].map((v,i)=>Math.round(v+(target[i]-v)*t));
}
export function domainOf(rasters:Iterable<ChunkRead>):Domain|null{
  let low=Infinity,high=-Infinity;
  for(const raster of rasters)for(const row of raster.values)for(const value of row){if(value!==null&&Number.isFinite(value)){low=Math.min(low,value);high=Math.max(high,value);}}
  return Number.isFinite(low)?[low,high]:null;
}
export function hillshade(data:ChunkRead,x:number,y:number):number{
  const center=data.values[y][x]??0;
  const sample=(col:number,row:number)=>data.values[Math.max(0,Math.min(data.grid.height-1,row))]?.[Math.max(0,Math.min(data.grid.width-1,col))]??center;
  const dx=(sample(x+1,y)-sample(x-1,y))/(2*data.grid.resolution_m);
  const north=(sample(x,y-1)-sample(x,y+1))/(2*data.grid.resolution_m);
  // Same illumination for both epochs: azimuth 315°, altitude 45°, z factor 1.
  return Math.max(0,(-dx*-.5-north*.5+Math.SQRT1_2)/Math.hypot(dx,north,1));
}
export function paintRaster(canvas:HTMLCanvasElement,data:ChunkRead,domain:Domain,surface:DemSurface='elevation',deltaLimit=10){
  canvas.width=data.grid.width;canvas.height=data.grid.height;
  const ctx=canvas.getContext('2d');if(!ctx)return;
  const pixels=ctx.createImageData(canvas.width,canvas.height);
  data.values.forEach((row,y)=>row.forEach((v,x)=>{
    if(v===null||!Number.isFinite(v))return;
    let color:number[];
    if(data.kind==='delta_h')color=differenceColor(v,deltaLimit);
    else if(data.kind==='mask')color=v?[16,132,99]:[238,243,236];
    else if(surface==='hillshade'){const shade=Math.round(35+220*hillshade(data,x,y));color=[shade,shade,shade];}
    else color=elevationColor(v,domain);
    pixels.data.set([...color,255],(y*canvas.width+x)*4);
  }));ctx.putImageData(pixels,0,0);
}
export function rasterTexture(data:ChunkRead,domain:Domain,surface:DemSurface):RasterTexture{
  const canvas=document.createElement('canvas');paintRaster(canvas,data,domain,surface);
  return {url:canvas.toDataURL('image/png'),width:canvas.width,height:canvas.height,coordinates:data.grid.coordinates};
}
export function observationLabel(manifest:SparseGeographicSubcube,time:string):string{
  const roles=new Set(manifest.events.features.flatMap(e=>(e.properties.observation_links??[]).filter(o=>o.observation_start===time).map(o=>o.role)));
  const products=manifest.chunk_observations.filter(o=>o.observation_time===time).map(o=>o.product.toLowerCase());
  const type=products.length&&products.every(p=>p.includes('dsm'))?'DSM':products.length&&products.every(p=>p.includes('dtm')||p.includes('dgm'))?'DTM':'DEM';
  const role=[roles.has('before')?'Before':'',roles.has('after')?'After':''].filter(Boolean).join(' / ');
  return `${type} ${time.slice(0,10)}${role?` · ${role}`:''}`;
}
