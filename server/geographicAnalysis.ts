import express, {type Express} from "express";
import {existsSync} from "node:fs";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {homedir} from "node:os";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

const runFile=promisify(execFile);
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

interface GeographicAnalysisWorker {
  registerGeographicAnalysisRoutes(app: Express, options: {
    python: string;
    config: string;
    notificationOutput: string;
    output: string;
  }): Promise<void>;
}

// The bundle remains together so its worker, evidence and .mjs runtime are
// resolved consistently from compiled build/server, without copying Python into it.
export async function registerGeographicRoutes(app: Express) {
  const repository=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");
  const workspace=path.resolve(repository,"../..");
  const history=path.resolve(process.env.GEO_REVALIDATION_OUTPUT??path.join(workspace,
    "Experiments/cross_layer_revalidation/runs/karlsruhe-workflow-final"));
  const impact=path.resolve(process.env.GEO_IMPACT_OUTPUT??path.join(workspace,
    "Experiments/cross_layer_revalidation/runs/karlsruhe-notification-3.4.4"));
  const python=process.env.ODC_PYTHON??path.join(homedir(),".conda/envs/opendatacube/python.exe");
  async function crossLayer(module:string,operation:string,directory:string,id:string,options:string[],res:express.Response){
    if(!uuid.test(id)){res.status(400).json({error:"Expected a UUID."});return;}
    try{
      const {stdout}=await runFile(python,["-B","-m",`Experiments.cross_layer_revalidation.${module}`,operation,directory,id,...options],
        {cwd:workspace,windowsHide:true,timeout:120_000,maxBuffer:2_000_000});
      const result=JSON.parse(stdout);
      res.set("Cache-Control","no-store").status(result.status===404?404:200).json(result);
    }catch(error){
      console.error("Karlsruhe cross-layer worker failed",operation,id,error instanceof Error?error.name:"Unknown error");
      res.status(500).json({error:"The Karlsruhe workflow could not complete this request."});
    }
  }
  app.get("/api/data-events/:eventId/cross-layer-impact",(req,res)=>
    crossLayer("impact_propagation","query",impact,req.params.eventId,[],res));
  app.post("/api/data-events/:eventId/propagate-impact",(req,res)=>
    crossLayer("impact_propagation","propagate",impact,req.params.eventId,[],res));
  app.get("/api/geographic-events/:eventId/provenance",(req,res)=>{
    const update=req.query.data_event_id;
    if(update!==undefined&&(typeof update!=="string"||!uuid.test(update))){res.status(400).json({error:"Expected a Data Event UUID."});return;}
    return crossLayer("service","provenance",history,req.params.eventId,typeof update==="string"?["--update",update]:[],res);
  });
  const impactFiles=new Set([
    "impact-experiment.json", "web-hillshade.png", "impact-results.csv", "A-impact.json", "B-impact.json", "C-impact.json",
    "listing-3x.md", "table-3x.md", "figure-3xx-notification.pdf",
  ]);
  app.get("/api/geographic-analysis/cross-layer-impact/:file",(req,res)=>{
    const file=req.params.file;
    if(!impactFiles.has(file)){res.status(404).json({error:"Unknown impact experiment artifact."});return;}
    res.sendFile(file,{root:impact,dotfiles:"deny"},error=>{
      if(error&&!res.headersSent)res.status(404).json({error:"The verified impact experiment export is unavailable."});
    });
  });
  const pilot=path.join(workspace,"Real/geographic_event_pilot");
  const config=process.env.GEO_ANALYSIS_CONFIG??path.join(pilot,"config.local.json");
  if (!existsSync(config)) throw new Error("The reviewed geographic-analysis preset is missing.");
  const {registerGeographicAnalysisRoutes}=await import(
    pathToFileURL(path.join(pilot,"geographicAnalysis.mjs")).href
  ) as GeographicAnalysisWorker;
  app.use("/api/geographic-analysis",express.json({limit:"24kb"}));
  await registerGeographicAnalysisRoutes(app,{
    python,
    config,
    notificationOutput:impact,
    output:process.env.GEO_ANALYSIS_OUTPUT??path.join(workspace,"Real/outputs/geographic_analysis/jobs"),
  });
}
