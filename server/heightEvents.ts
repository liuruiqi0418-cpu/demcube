import express,{type Express,type Request,type Response} from "express";
import {spawn} from "node:child_process";
import {readFile,access} from "node:fs/promises";
import {createHash} from "node:crypto";
import {homedir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {pool} from "./db.js";
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");
const output=path.resolve(repo,"../../Real/outputs/height_changes");
const worker=path.resolve(repo,"../../Real/scripts/height_subcube.py");
const python=process.env.ODC_PYTHON??path.join(homedir(),".conda/envs/opendatacube/python.exe");
let running=0;
let processing=false;
export async function extractHeight(request:Request,response:Response){
  if(running>=3){response.status(429).json({error:"Height queries are busy. Retry shortly."});return;}
  running++;
  try{
    const result=await new Promise<Record<string,unknown>>((resolve,reject)=>{
      const child=spawn(python,[worker],{cwd:repo,windowsHide:true,env:{...process.env,PYTHONIOENCODING:"utf-8"},stdio:["pipe","pipe","pipe"]});
      let stdout="";const timer=setTimeout(()=>{child.kill();reject(new Error("Height query timed out. Narrow the AOI."));},60000);
      child.stdout.setEncoding("utf8");child.stdout.on("data",(chunk:string)=>{stdout+=chunk;if(stdout.length>24_000_000)child.kill();});
      child.stderr.on("data",()=>{});
      child.on("error",()=>{clearTimeout(timer);reject(new Error("Cannot start the height-query worker."));});
      child.on("close",code=>{clearTimeout(timer);try{const value=JSON.parse(stdout);if(code||value.error)reject(new Error(value.error??"Height extraction failed."));else resolve(value);}catch{reject(new Error("Height extraction failed. Check local processing artifacts."));}});
      response.on("close",()=>{if(!response.writableEnded)child.kill();});
      child.stdin.end(JSON.stringify(request.body));
    });
    response.json(result);
  }catch(error){if(!response.headersSent&&!response.destroyed)response.status(400).json({error:error instanceof Error?error.message:"Height extraction failed."});}
  finally{running--;}
}
export function registerHeightRoutes(app:Express){
  app.post("/api/data-events/heights/process",express.json({limit:"128kb"}),async(request,response)=>{
    if(processing){response.status(409).json({error:"An AOI comparison is already running. Retry shortly."});return;}
    processing=true;
    try{
      const result=await new Promise<Record<string,unknown>>((resolve,reject)=>{
        const child=spawn(python,[path.resolve(repo,"../../Real/scripts/process_height_aoi.py")],{cwd:repo,windowsHide:true,env:{...process.env,PYTHONIOENCODING:"utf-8"},stdio:["pipe","pipe","pipe"]});
        let stdout="";const timer=setTimeout(()=>{child.kill();reject(new Error("AOI comparison timed out. Narrow the AOI or time range."));},60000);
        child.stdout.setEncoding("utf8");child.stdout.on("data",(chunk:string)=>{stdout+=chunk;});child.stderr.on("data",()=>{});
        child.on("error",()=>{clearTimeout(timer);reject(new Error("Cannot start the AOI comparison worker."));});
        child.on("close",code=>{clearTimeout(timer);try{const value=JSON.parse(stdout);if(code||value.error)reject(new Error(value.error??"AOI comparison failed."));else resolve(value);}catch{reject(new Error("AOI comparison failed. Check local processing inputs."));}});
        response.on("close",()=>{if(!response.writableEnded)child.kill();});child.stdin.end(JSON.stringify(request.body??{}));
      });response.json(result);
    }catch(error){if(!response.headersSent&&!response.destroyed)response.status(400).json({error:error instanceof Error?error.message:"AOI comparison failed."});}
    finally{processing=false;}
  });
  app.get("/api/data-events/heights/catalog",async(_request,response)=>{
    try{
      const experiment=JSON.parse(await readFile(path.join(output,"experiment.json"),"utf8"));
      const mapExample=await readFile(path.join(output,"map-example.json"),"utf8").then(value=>JSON.parse(value)).catch(()=>null);
      const counts=await pool.query("SELECT status,count(*)::integer count FROM eurodem.height_comparison WHERE active GROUP BY status");
      response.json({example:experiment.example,map_example:mapExample,policy:experiment.policy,statuses:counts.rows,figure:"/api/data-events/heights/figure"});
    }catch{response.status(503).json({error:"Height comparisons have not been processed. Run process_height_imports.py --demo."});}
  });
  app.get("/api/data-events/heights/figure",(_request,response)=>{response.sendFile(path.join(output,"example2-real-result.png"));});
  app.get("/api/data-events/heights/files/:id/:file",async(request,response)=>{
    const {id,file}=request.params;
    if(typeof id!=="string"||!(/^[0-9a-f-]{36}$/i).test(id)||!["delta.tif","change-mask.tif","coverage-mask.tif"].includes(String(file))){response.status(400).json({error:"Invalid comparison artifact."});return;}
    const threshold=request.query.pixel_threshold_m;
    if(threshold!==undefined&&(file!=="change-mask.tif"||typeof threshold!=="string"||!threshold.trim()||!Number.isFinite(Number(threshold))||Number(threshold)<0)){response.status(400).json({error:"Invalid pixel threshold."});return;}
    try{
      const result=await pool.query("SELECT delta_file,mask_file,result_signature FROM eurodem.height_comparison WHERE comparison_id=$1 AND active",[id]);
      let relative=result.rows[0]?.[file==="delta.tif"?"delta_file":"mask_file"];
      if(file==="coverage-mask.tif"||threshold!==undefined){
        const delta=result.rows[0]?.delta_file;
        const signature=result.rows[0]?.result_signature;
        if(typeof delta!=="string"&&!(file==="coverage-mask.tif"&&typeof signature==="string"&&/^[0-9a-f]{64}$/.test(signature))){response.status(404).json({error:"No raster artifact for this comparison."});return;}
        const bytes=Buffer.alloc(8);bytes.writeDoubleBE(Number(threshold??0));
        relative=path.join(typeof delta==="string"?path.dirname(delta):path.join("comparisons",id,signature),file==="coverage-mask.tif"?"coverage-mask.tif":`change-mask-${createHash("sha256").update(bytes).digest("hex").slice(0,16)}.tif`);
      }
      if(typeof relative!=="string"){response.status(404).json({error:"No raster artifact for this comparison."});return;}
      const absolute=path.resolve(output,relative);
      if(!absolute.startsWith(output+path.sep)){response.status(400).json({error:"Invalid artifact path."});return;}
      try{await access(absolute);}catch{response.status(404).json({error:"Extract this comparison with the requested threshold before downloading its mask."});return;}
      response.download(absolute,String(file));
    }catch{response.status(503).json({error:"Comparison artifact service unavailable."});}
  });
}
