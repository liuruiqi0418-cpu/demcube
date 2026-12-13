import { useEffect, useState } from "react";
import type { Catalog, CatalogEvent, ExtractionJob, QueryForm } from "./types";
import RasterPreview from "./RasterPreview";
import ExtractionMap from "./ExtractionMap";
import "./workbench.css";

const initialForm: QueryForm = {product:"ea_lidar_dsm_native_025m",mode:"time",
  bounds:[441650,433150,441850,433350],resolution_m:0.25,start_date:"2012-02-15",end_date:"2012-02-16",
  event_id:"40e6dd31-f0d5-5988-b191-ae9c77a87e16"};
const number=(value:number|null|undefined,digits=0)=>value==null?"—":value.toLocaleString("zh-CN",{maximumFractionDigits:digits});
const date=(value:string)=>value.slice(0,10);
const shortBatch=(value:string)=>value.replace("leeds-initial-","");

async function api<T>(url:string,options?:RequestInit):Promise<T> {
  const response=await fetch(url,options);
  const value=await response.json();
  if(!response.ok)throw new Error(value.error??"本地服务暂时不可用，请重新启动服务。");
  return value as T;
}

function Icon({name,size=18}:{name:string;size?:number}) {
  const paths:Record<string,string>={play:"m9 5 10 7-10 7Z",download:"M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",layers:"m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5",arrow:"M5 12h14m-5-5 5 5-5 5",check:"m5 12 4 4L19 6",code:"m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18",search:"M21 21l-6-6M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z",area:"M4 8V4h4m8 0h4v4m0 8v4h-4M8 20H4v-4M8 8h8v8H8Z",clock:"M12 8v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z"};
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]??paths.layers}/></svg>;
}

function codeFor(query:QueryForm) {
  const [xmin,ymin,xmax,ymax]=query.bounds;
  return `from Real.scripts.leeds_odc_examples import CONFIG${query.mode==="event"?", event_dataset_ids":""}\nfrom datacube import Datacube\nfrom shapely.geometry import box, shape\n\nwith Datacube(config=str(CONFIG), app="leeds-extract") as dc:\n    datasets = dc.find_datasets(\n        product="${query.product}",\n        x=(${xmin}, ${xmax}), y=(${ymin}, ${ymax}),\n        crs="EPSG:27700",${query.mode==="time"?`\n        time=("${query.start_date}", "${query.end_date}"),`:""}\n    )\n${query.mode==="event"?`    members = event_dataset_ids("${query.event_id}")\n    datasets = [d for d in datasets if str(d.id) in members]\n`:""}    datasets = [d for d in datasets\n        if shape(d.metadata_doc["geometry"]).intersection(\n            box(${xmin}, ${ymin}, ${xmax}, ${ymax})\n        ).area > 0]\n    if not datasets:\n        raise ValueError("No matching datasets")\n    data = dc.load(\n        datasets=datasets, measurements=["dsm"],\n        x=(${xmin}, ${xmax}), y=(${ymin}, ${ymax}),\n        crs="EPSG:27700", output_crs="EPSG:27700",\n        resolution=(-${query.resolution_m}, ${query.resolution_m}),\n    )\n    print(data.dsm)\n`;
}

export default function OdcWorkbench() {
  const [catalog,setCatalog]=useState<Catalog|null>(null);
  const [form,setForm]=useState<QueryForm>(initialForm);
  const [job,setJob]=useState<ExtractionJob|null>(null);
  const [submitting,setSubmitting]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const [tab,setTab]=useState<"raster"|"map"|"datasets"|"code">("raster");
  const [sliceIndex,setSliceIndex]=useState(0);
  const [copied,setCopied]=useState(false);
  useEffect(()=>{
    const title=document.title;document.title="ODC 数据提取 · DEMCUBE";
    return ()=>{document.title=title;};
  },[]);
  useEffect(()=>{
    const controller=new AbortController();
    api<Catalog>("/api/odc/catalog",{signal:controller.signal}).then(setCatalog).catch((e:unknown)=>{
      if(!controller.signal.aborted)setError(e instanceof Error?e.message:"产品目录读取失败。");
    });
    return ()=>controller.abort();
  },[]);
  const active=job?.status==="queued"||job?.status==="running";
  const jobId=job?.id;
  useEffect(()=>{
    if(!active||!jobId)return;
    const controller=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    const poll=async()=>{
      try {
        const current=await api<ExtractionJob>(`/api/odc/jobs/${jobId}`,{signal:controller.signal});
        if(controller.signal.aborted)return;
        setJob(current);
        if(current.status==="error")setError(current.error??"提取失败。");
        if(current.status==="running"||current.status==="queued")timer=setTimeout(poll,800);
      }catch(e){if(!controller.signal.aborted){
        const message=e instanceof Error?e.message:"任务状态读取失败。";
        setError(message);setJob(previous=>previous?{...previous,status:"error",error:message}:null);
      }}
    };
    timer=setTimeout(poll,500);
    return ()=>{controller.abort();clearTimeout(timer);};
  },[active,jobId]);

  const patch=(value:Partial<QueryForm>)=>setForm(previous=>({...previous,...value}));
  const currentProduct=catalog?.products.find(p=>p.name===form.product);
  const events=catalog?.events.filter(e=>e.product===form.product)??[];
  const selectedEvent=catalog?.events.find(e=>e.import_event_id===form.event_id);
  const width=Math.ceil((form.bounds[2]-form.bounds[0])/form.resolution_m);
  const height=Math.ceil((form.bounds[3]-form.bounds[1])/form.resolution_m);
  const result=job?.status==="completed"?job.result:undefined;
  const slice=result?.slices[sliceIndex]??result?.slices[0];
  const displayQuery=result?.request??form;
  const busy=active||submitting;

  function useSample(event?:CatalogEvent) {
    const target=event??events.find(e=>e.import_event_id===form.event_id)??events[0];
    if(!target)return;
    const centerX=(target.bbox_left+target.bbox_right)/2,centerY=(target.bbox_bottom+target.bbox_top)/2;
    const halfX=Math.min(100,(target.bbox_right-target.bbox_left)/4),halfY=Math.min(100,(target.bbox_top-target.bbox_bottom)/4);
    patch({product:target.product,bounds:[centerX-halfX,centerY-halfY,centerX+halfX,centerY+halfY],
      resolution_m:target.resolution_m,event_id:target.import_event_id,
      start_date:date(target.acquisition_start),end_date:date(target.acquisition_end)});
  }
  async function run(query=form) {
    setSubmitting(true);setError(null);setSliceIndex(0);setTab("raster");setJob(null);
    try {
      const value=await api<ExtractionJob>("/api/odc/jobs",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(query)});
      setJob(value);
    }catch(e){setError(e instanceof Error?e.message:"无法提交提取任务。");}
    finally{setSubmitting(false);}
  }
  function changeProduct(product:string) {
    const selected=catalog?.products.find(p=>p.name===product);
    const first=catalog?.events.find(e=>e.product===product);
    patch({product,resolution_m:selected?.resolution_m??1,event_id:first?.import_event_id??""});
  }

  return <div className="odc-workbench">
    <header className="odc-header">
      <a className="odc-brand" href="/?area=leeds"><span><Icon name="layers" size={24}/></span><div><strong>DEMCUBE</strong><small>LOCAL DATA WORKSPACE</small></div></a>
      <nav><a href="/?area=leeds">覆盖与事件地图</a><a className="current" href="/extract">ODC 数据提取</a><a href="/data-events">Data Event Subcube</a></nav>
      <span className={`odc-connection ${catalog?"online":""}`}><i/>{catalog?"本地 ODC 已连接":"连接本地 ODC…"}</span>
    </header>
    <main className="odc-main">
      <div className="odc-page-heading"><div><p className="odc-eyebrow">LEEDS · ENVIRONMENT AGENCY LIDAR</p><h1>从索引，到真实高程。</h1><p>选择时空范围，提取 DSM 像元，查看结果与调用过程。</p></div><a className="odc-text-link" href="/?area=leeds">返回覆盖地图 <Icon name="arrow"/></a></div>
      <div className="odc-layout">
        <aside className="odc-query-panel" aria-label="数据提取条件">
          <div className="odc-panel-title"><Icon name="search"/><h2>提取条件</h2><span>只读查询</span></div>
          <form onSubmit={event=>{event.preventDefault();void run();}}>
            <fieldset disabled={busy||!catalog}>
              <section className="odc-form-section"><h3><b>01</b> 数据来源</h3>
                <label>DSM 产品<select aria-label="DSM 产品" value={form.product} onChange={e=>changeProduct(e.target.value)}>
                  {catalog?.products.map(p=><option key={p.name} value={p.name}>DSM · {p.resolution_m} m 原始分辨率</option>)}
                </select></label>
                <div className="odc-source-note"><Icon name="layers"/><span>{number(currentProduct?.dataset_count)} 个数据集 <i>·</i> dsm <i>·</i> float32</span></div>
                <label className="odc-label">筛选方式</label>
                <div className="odc-mode-switch"><button type="button" aria-pressed={form.mode==="time"} onClick={()=>patch({mode:"time"})}>测量时间</button><button type="button" aria-pressed={form.mode==="event"} onClick={()=>patch({mode:"event"})}>导入事件</button></div>
                {form.mode==="time"?<div className="odc-input-pair"><label>开始日期<input aria-label="开始日期" type="date" required value={form.start_date} onChange={e=>patch({start_date:e.target.value})}/></label><label>结束日期<input aria-label="结束日期" type="date" required value={form.end_date} onChange={e=>patch({end_date:e.target.value})}/></label></div>:<>
                  <label>独立导入批次<select aria-label="独立导入批次" value={form.event_id} onChange={e=>patch({event_id:e.target.value})}>{events.map(e=><option key={e.import_event_id} value={e.import_event_id}>{date(e.imported_at)} · {shortBatch(e.batch_key)} · {e.dataset_count} 个</option>)}</select></label>
                  {selectedEvent?<div className="odc-event-note"><span>模拟导入时间：{date(selectedEvent.imported_at)} UTC</span><code>{selectedEvent.import_event_id}</code><small>通过事件 ID 选择成员，时间相同的批次仍独立。</small></div>:null}
                </>}
              </section>
              <section className="odc-form-section"><h3><b>02</b> 提取区域 <span>EPSG:27700 · 米</span></h3>
                <div className="odc-coordinate-grid">{["X 最小值","Y 最小值","X 最大值","Y 最大值"].map((label,index)=><label key={label}>{label}<input type="number" step="any" required aria-label={label} value={form.bounds[index]} onChange={e=>{const bounds=[...form.bounds];bounds[index]=e.target.valueAsNumber;patch({bounds});}}/></label>)}</div>
                <button type="button" className="odc-sample-button" onClick={()=>useSample()}><Icon name="area" size={16}/>使用{form.mode==="event"?"该批次":"产品"}的样本区域</button>
              </section>
              <section className="odc-form-section"><h3><b>03</b> 输出设置</h3><label>输出像元尺寸（米）<select aria-label="输出像元尺寸" value={form.resolution_m} onChange={e=>patch({resolution_m:Number(e.target.value)})}>{[0.25,0.5,1,2,5,10,25,50].filter(n=>n>=(currentProduct?.resolution_m??0.25)).map(n=><option key={n} value={n}>{n} m{n===currentProduct?.resolution_m?" · 原始分辨率":""}</option>)}</select></label>
                <div className="odc-grid-estimate"><span>预计每个时相</span><strong>{width>0&&height>0?`${number(width)} × ${number(height)} 像元`:"请检查区域坐标"}</strong></div>
              </section>
              <button className="odc-run-button" type="submit"><Icon name={busy?"clock":"play"}/>{busy?"正在提取…":"查询并提取数据"}<Icon name="arrow"/></button>
              <p className="odc-form-footnote">读取现有数据。输出保存在本机，不修改 ODC 索引。</p>
            </fieldset>
          </form>
        </aside>
        <div className="odc-results-column">
          <div className="odc-stat-grid">
            <div><span>匹配数据集</span><strong>{number(result?.dataset_count)}<small>个</small></strong><p>独立 ODC UUID</p></div>
            <div><span>有效像元</span><strong>{number(slice?.valid_pixels)}<small>个</small></strong><p>{slice?`${(100*slice.valid_pixels/slice.total_pixels).toFixed(1)}% 有效覆盖`:"排除 NoData"}</p></div>
            <div><span>平均高程</span><strong>{number(slice?.mean_m,2)}<small>m</small></strong><p>{slice?`${number(slice.min_m,2)} – ${number(slice.max_m,2)} m`:"根据实际像元计算"}</p></div>
            <div><span>时间切片</span><strong>{result?result.slices.length:"—"}<small>个</small></strong><p>{result?`ODC 处理 ${result.elapsed_seconds.toFixed(2)} 秒`:"测量时间维度"}</p></div>
          </div>
          {error?<div className="odc-error" role="alert"><b>操作未完成</b><span>{error}</span><button type="button" onClick={()=>setError(null)} aria-label="关闭错误提示">×</button></div>:null}
          <section className="odc-result-card" aria-label="提取结果">
            <div className="odc-result-heading"><div><span className="odc-eyebrow">EXTRACTION RESULT</span><h2>提取结果</h2></div><span className={`odc-result-state ${result?"ready":""}`}>{busy?<><i className="odc-spinner"/>读取中</>:result?<><Icon name="check" size={14}/>已完成</>:"等待查询"}</span></div>
            <div className="odc-result-tabs" role="tablist" aria-label="结果视图">{([["raster","高程预览"],["map","覆盖范围"],["datasets","数据集"],["code","调用代码"]] as const).map(([key,label])=><button type="button" key={key} role="tab" aria-selected={tab===key} onClick={()=>setTab(key)}>{label}{key==="datasets"&&result?<small>{result.dataset_count}</small>:null}</button>)}</div>
            {busy?<div className="odc-loading-area"><div className="odc-loading-symbol"><Icon name="layers" size={38}/></div><h3>正在读取你的 DSM 数据</h3><p>连接 ODC → 查询数据集 → 读取像元 → 生成结果</p><div className="odc-progress-track"><i/></div><span>{job?.logs.at(-1)?.message??"正在提交提取条件…"}</span></div>:
            tab==="code"?<div className="odc-code-view"><div><span>Python · ODC 原生接口</span><button type="button" onClick={()=>{void navigator.clipboard.writeText(codeFor(displayQuery)).then(()=>setCopied(true)).catch(()=>setError("??????????????????????"));}}><Icon name="code" size={15}/>{copied?"已复制":"复制代码"}</button></div><pre><code>{codeFor(displayQuery)}</code></pre><p>在工作区根目录的 opendatacube Python 环境中运行。配置与凭据在本机读取。</p></div>:
            result?.kind==="empty"?<div className="odc-empty-result"><Icon name="search" size={38}/><h3>没有匹配的数据</h3><p>{result.message}</p><button className="odc-secondary" type="button" onClick={()=>{setForm(initialForm);void run(initialForm);}}>运行已验证样本</button></div>:
            result&&tab==="datasets"?<div className="odc-dataset-table"><table><thead><tr><th>数据集 UUID</th><th>测量区间（UTC）</th><th>原始像元</th></tr></thead><tbody>{result.datasets.map(d=><tr key={d.id}><td><code>{d.id}</code><small>{d.product}</small></td><td>{date(d.acquisition_start)}<br/>→ {date(d.acquisition_end)}</td><td>{d.resolution_m} m</td></tr>)}</tbody></table><p>这是此次提取选择的源数据集；同一时刻的重叠数据可在加载时拼接。</p></div>:
            result&&tab==="map"?<><ExtractionMap result={result}/><div className="odc-map-legend"><span><i/>源数据集覆盖</span><span><i/>提取区域</span><small>元数据覆盖与有效像元覆盖分别统计。</small></div></>:
            result&&slice?<RasterPreview result={result} slice={slice}/>:
            <div className="odc-empty-result"><div className="odc-empty-grid"><Icon name="layers" size={45}/></div><span className="odc-eyebrow">READY WHEN YOU ARE</span><h3>从一次真实查询开始</h3><p>已为你填好一个 2012 年 Leeds 样本。<br/>点击运行，即可查看高程与真实数据集。</p><button className="odc-secondary" disabled={!catalog||busy} type="button" onClick={()=>{setForm(initialForm);void run(initialForm);}}><Icon name="play" size={16}/>运行已验证样本</button><small>{catalog?`${catalog.products.length} 个 DSM 产品 · ${number(catalog.products.reduce((sum,p)=>sum+p.dataset_count,0))} 个已注册数据集`:"正在读取本地产品目录"}</small></div>}
            {result?.kind==="raster"&&slice?<div className="odc-result-footer"><label>测量时相<select aria-label="结果测量时相" value={sliceIndex} onChange={e=>setSliceIndex(Number(e.target.value))}>{result.slices.map((s,index)=><option key={s.time} value={index}>{s.time.replace("T"," ").slice(0,19)} UTC</option>)}</select></label><a className="odc-download" href={`/api/odc/jobs/${job?.id}/files/${slice.file}`} download><Icon name="download"/>下载 GeoTIFF</a><a className="odc-json-download" href={`/api/odc/jobs/${job?.id}/files/result.json`} download>结果 JSON</a></div>:null}
          </section>
          <div className="odc-bottom-grid">
            <section className="odc-operation-log"><div className="odc-small-heading"><Icon name="clock" size={16}/><h3>操作过程</h3><span>{job?job.id.slice(0,8):"等待任务"}</span></div>{job?<ol>{job.logs.map((entry,index)=><li key={index}><i className={entry.stage==="error"?"error":""}/><time>{entry.at.slice(11,19)} UTC</time><span>{entry.message}</span></li>)}</ol>:<p>提交后，这里会记录实际执行步骤与任务状态。</p>}</section>
            <section className="odc-data-note"><div className="odc-small-heading"><Icon name="layers" size={16}/><h3>{slice?"高程分布":"这里读取的是什么？"}</h3></div>{slice?.valid_pixels===0?<p>??????? NoData????????????</p>:slice?<><div className="odc-histogram" aria-label="有效像元高程分布">{slice.histogram.map((count,index)=><i key={index} title={`${count} 个像元`} style={{height:`${Math.max(1,100*count/Math.max(...slice.histogram,1))}%`}}/>)}</div><div className="odc-histogram-labels"><span>{number(result?.color_min,2)} m</span><span>{number(result?.color_max,2)} m</span></div><p>基于当前时相全部有效像元，排除 NoData。</p></>:<p><b>真实高程像元</b>来自原始 GeoTIFF。ODC 负责查找、加载并组织为 time × y × x 数组。<br/><br/>覆盖边界用于定位，栅格数值用于分析。</p>}</section>
          </div>
        </div>
      </div>
      <footer className="odc-page-footer"><span>DEMCUBE / ODC EXTRACTION WORKBENCH</span><span>数据：Environment Agency · 坐标：British National Grid</span></footer>
    </main>
  </div>;
}
