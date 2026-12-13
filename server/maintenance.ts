import express,{type Express} from 'express';
import {spawn,type ChildProcess} from 'node:child_process';
import {existsSync,promises as fs} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {homedir} from 'node:os';
import {randomUUID} from 'node:crypto';

const workspace=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..');
const experiment=path.join(workspace,'Experiments/event_maintenance');
const output=path.join(experiment,'runs');
const validId=(id:string)=>/^[a-z0-9_-]{1,70}$/.test(id);
const permitted=/^(processing_manifest\.json|processing_results\.(json|csv)|summary\.json|status\.json|config\.json|initial_construction\.json|timings_raw\.csv|table_a\.csv|correctness\.json|source_protection\.json|source_datasets\.json|environment\.json|mask_references\.json|evidence_check\.json|reproducibility\.zip|report\.md|(S0|E0[1-3])_(srci\.geojson|manifest\.json|chunks\.geojson|tasks\.json)|figure_[abc]_[a-z_]+\.(png|svg|pdf))$/;
let child:ChildProcess|null=null;
async function read(file:string){return JSON.parse(await fs.readFile(file,'utf8'));}
const gisTasks=new Map<string,Promise<void>>();
function runGis(args:string[]):Promise<string>{
  return new Promise((resolve,reject)=>{
    const worker=spawn(process.env.ODC_PYTHON??path.join(homedir(),'.conda/envs/opendatacube/python.exe'),['-B',path.join(experiment,'gis_view.py'),...args],{cwd:workspace,windowsHide:true,shell:false,stdio:['ignore','pipe','ignore']});
    let result='';const timeout=setTimeout(()=>{worker.kill();reject(new Error('GIS read timed out'));},60000);
    worker.stdout.on('data',buffer=>{result+=buffer.toString();if(result.length>8_000_000)worker.kill();});
    worker.once('error',error=>{clearTimeout(timeout);reject(error);});
    worker.once('exit',code=>{clearTimeout(timeout);if(code===0)resolve(result);else reject(new Error('GIS read failed'));});
  });
}
async function ensureGis(id:string){
  const dir=path.join(output,id);const state=await read(path.join(dir,'status.json'));
  if(state.status!=='completed')throw new Error('A completed result is required');
  if(existsSync(path.join(dir,'gis/overview.json'))&&(await read(path.join(dir,'gis/overview.json'))).version===4)return;
  let task=gisTasks.get(id);
  if(!task){task=runGis(['--run',dir]).then(()=>{}).finally(()=>gisTasks.delete(id));gisTasks.set(id,task);}
  await task;
}

export function registerMaintenanceRoutes(app:Express){
  app.use('/api/maintenance-experiment',express.json({limit:'4kb'}));
  app.get('/api/maintenance-experiment/:id/gis',async(req,res)=>{
    if(!validId(req.params.id)){res.status(400).end();return;}
    try{await ensureGis(req.params.id);res.sendFile(path.join(output,req.params.id,'gis/overview.json'));}catch{res.status(500).json({error:'Cannot prepare the saved geographic state. No source data was modified.'});}
  });
  app.post('/api/maintenance-experiment/:id/query',async(req,res)=>{
    const body=req.body??{};
    if(!validId(req.params.id)||!['S0','E01','E02','E03'].includes(body.stage)||Object.keys(body).some(k=>!['stage','aoi','require_epochs'].includes(k))||!Array.isArray(body.require_epochs)||body.require_epochs.some((v:unknown)=>v!=='ALS2'&&v!=='ALS3')){res.status(400).json({error:'Invalid capability query'});return;}
    try{await ensureGis(req.params.id);const result=await runGis(['--run',path.join(output,req.params.id),'--query',JSON.stringify(body)]);res.json(JSON.parse(result));}catch{res.status(400).json({error:'Cannot query this AOI. Use a valid polygon inside the study area.'});}
  });
  app.get('/api/maintenance-experiment/:id/preview/:stage/:chunk/:layer',async(req,res)=>{
    const {id,stage,chunk,layer}=req.params;
    if(!validId(id)||!['S0','E01','E02','E03'].includes(stage)||!/^\d+:256:-?\d+:-?\d+$/.test(chunk)||!['ALS2','ALS3','delta','revision','mask','significant_mask'].includes(layer)||(layer==='revision'&&stage!=='E02')){res.status(400).json({error:'Invalid raster window request'});return;}
    const dir=path.join(output,id),file=path.join(dir,'gis/previews',`${stage}_${chunk.replaceAll(':','_')}_${layer}.json`);
    try{await ensureGis(id);if(!existsSync(file)||(layer==='revision'&&(await read(file)).display_mask!=='numerical_difference'))await runGis(['--run',dir,'--stage',stage,'--chunk',chunk,'--layer',layer]);res.json(await read(file));}catch{res.status(400).json({error:'This raster window is unavailable in the selected state.'});}
  });
  app.get('/api/maintenance-experiment/:id/gis/previews/:file',async(req,res)=>{
    if(!validId(req.params.id)||!/^(S0|E0[1-3])_\d+_256_-?\d+_-?\d+_(ALS2|ALS3|delta|revision|mask|significant_mask)\.png$/.test(req.params.file)){res.status(400).end();return;}
    const file=path.join(output,req.params.id,'gis/previews',req.params.file);if(!existsSync(file)){res.status(404).end();return;}res.sendFile(file);
  });
  app.get('/api/maintenance-experiment',async(_req,res)=>{
    try {
      const names=await fs.readdir(output);const runs=[];
      for(const id of names.filter(validId)){
        const dir=path.join(output,id);if(!existsSync(path.join(dir,'status.json')))continue;
        const status=await read(path.join(dir,'status.json'));
        runs.push({id,...status,summary:existsSync(path.join(dir,'summary.json'))?await read(path.join(dir,'summary.json')):null});
      }
      runs.sort((a,b)=>String(b.updated_at??b.id).localeCompare(String(a.updated_at??a.id)));res.json({runs,preset:await read(path.join(experiment,'config.json')),scope:'Scenario B: 49 km², existing ALS2/ALS3 DSM; separate experimental schema only'});
    }catch{res.status(500).json({error:'Cannot read local maintenance experiment results.'});}
  });
  app.get('/api/maintenance-experiment/:id/files/:file',async(req,res)=>{
    if(!validId(req.params.id)||!permitted.test(req.params.file)){res.status(400).json({error:'Invalid artifact'});return;}
    const file=path.join(output,req.params.id,req.params.file);
    if(!existsSync(file)){res.status(404).json({error:'Artifact is not available'});return;}
    res.setHeader('Cache-Control','no-store');res.sendFile(file);
  });
  app.get('/api/maintenance-experiment/:id/evidence/:file',async(req,res)=>{
    if(!validId(req.params.id)||!/^((mask|significant)_[a-f0-9]{64}\.npz|E0[12]_\d+_256_-?\d+_-?\d+_(revision|temporal)_delta\.tif)$/.test(req.params.file)){res.status(400).json({error:'Invalid evidence reference'});return;}
    const file=path.join(output,req.params.id,'evidence',req.params.file);if(!existsSync(file)){res.status(404).end();return;}res.sendFile(file);
  });
  app.post('/api/maintenance-experiment/jobs',async(req,res)=>{
    if(child){res.status(409).json({error:'A maintenance experiment is already running'});return;}
    const body=req.body??{};const rounds=body.measured_rounds??20;const warmups=body.warmup_rounds??2;
    if(Object.keys(body).some(k=>!['measured_rounds','warmup_rounds'].includes(k))||!Number.isInteger(rounds)||rounds<1||rounds>50||!Number.isInteger(warmups)||warmups<0||warmups>5){res.status(400).json({error:'Use measured_rounds 1–50 and warmup_rounds 0–5'});return;}
    try{
      const id='run_'+new Date().toISOString().replace(/[^0-9]/g,'').slice(0,14)+'_'+randomUUID().slice(0,8);
      const dir=path.join(output,id);await fs.mkdir(dir,{recursive:true});
      const cfg={...await read(path.join(experiment,'config.json')),measured_rounds:rounds,warmup_rounds:warmups};
      const config=path.join(dir,'config.json');await fs.writeFile(config,JSON.stringify(cfg,null,2));
      await fs.writeFile(path.join(dir,'status.json'),JSON.stringify({status:'queued',phase:'Waiting for source validation',run_id:id}));
      child=spawn(process.env.ODC_PYTHON??path.join(homedir(),'.conda/envs/opendatacube/python.exe'),['-B',path.join(experiment,'benchmark.py'),'--config',config,'--output',dir],{cwd:workspace,windowsHide:true,stdio:'ignore',shell:false});
      const fail=async()=>{child=null;const status=await read(path.join(dir,'status.json')).catch(()=>({status:'queued'}));if(['running','queued'].includes(status.status))await fs.writeFile(path.join(dir,'status.json'),JSON.stringify({status:'failed',phase:'Worker stopped; inspect local logs'}));};
      child.once('error',()=>{void fail();});child.once('exit',()=>{void fail();});res.status(202).json({id,status:'queued'});
    }catch{child=null;res.status(500).json({error:'Cannot start the isolated experiment worker'});}
  });
}
