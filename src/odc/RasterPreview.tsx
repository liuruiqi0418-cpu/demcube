import { useEffect, useRef, useState } from "react";
import type { ExtractionResult, RasterSlice } from "./types";

const stops = [[24,47,87],[34,102,135],[42,159,149],[135,193,126],[239,220,126],[249,245,212]];
function color(value: number) {
  const point = Math.max(0, Math.min(1, value)) * (stops.length - 1);
  const index = Math.min(stops.length-2, Math.floor(point)), fraction = point-index;
  return stops[index].map((channel, n) => Math.round(channel+(stops[index+1][n]-channel)*fraction));
}

export default function RasterPreview({ result, slice }: { result: ExtractionResult; slice: RasterSlice }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<{ value: number | null; x: number; y: number } | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !slice.preview.length) return;
    const height = slice.preview.length, width = slice.preview[0].length;
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return;
    const image = context.createImageData(width, height);
    const range = result.color_max-result.color_min || 1;
    slice.preview.forEach((row,y) => row.forEach((value,x) => {
      const offset = (y*width+x)*4;
      const channels = value === null ? [225,230,233] : color((value-result.color_min)/range);
      image.data.set([...channels,255],offset);
    }));
    context.putImageData(image,0,0);
  }, [result, slice]);

  return (
    <div className="odc-raster-view">
      <div className="odc-raster-toolbar"><span><i />真实 DSM 像元</span><span>EPSG:27700 · {slice.width} × {slice.height}</span></div>
      <div className="odc-raster-surface">
        <canvas ref={canvasRef} aria-label="提取后的 DSM 高程栅格"
          onMouseLeave={() => setHover(null)} onMouseMove={(event) => {
            const rect=event.currentTarget.getBoundingClientRect();
            const scale=Math.min(rect.width/event.currentTarget.width,rect.height/event.currentTarget.height);
            const drawWidth=event.currentTarget.width*scale,drawHeight=event.currentTarget.height*scale;
            const x=event.clientX-rect.left-(rect.width-drawWidth)/2;
            const y=event.clientY-rect.top-(rect.height-drawHeight)/2;
            if(x<0||y<0||x>=drawWidth||y>=drawHeight){setHover(null);return;}
            const col=Math.min(slice.preview[0].length-1,Math.floor(x/drawWidth*slice.preview[0].length));
            const row=Math.min(slice.preview.length-1,Math.floor(y/drawHeight*slice.preview.length));
            setHover({value:slice.preview[row][col],x:result.transform[2]+(col*slice.preview_stride+0.5)*result.transform[0],
              y:result.transform[5]+(row*slice.preview_stride+0.5)*result.transform[4]});
          }} />
        <span className="odc-north">N ↑</span>
        {slice.valid_pixels===0?<div className="odc-nodata-overlay"><b>这个区域没有有效高程像元</b><span>已找到源数据，但当前时相全部为 NoData。</span></div>:null}
        <div className="odc-pixel-readout">{hover ? <><b>{hover.value === null ? "NoData" : `${hover.value.toFixed(2)} m`}</b><span>E {hover.x.toFixed(2)} · N {hover.y.toFixed(2)}</span></> : <><b>移动鼠标查看高程</b><span>数值来自实际 DSM 栅格</span></>}</div>
      </div>
      {result.valid_pixels>0?<div className="odc-color-legend"><span>{result.color_min.toFixed(2)} m</span><i /><span>{result.color_max.toFixed(2)} m</span></div>:null}
      <p className="odc-caption">灰色表示 NoData。预览按原始数值抽样显示，下载文件保留完整输出网格。</p>
    </div>
  );
}
