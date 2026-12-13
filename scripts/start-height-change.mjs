/* global console,process,fetch,setTimeout */
import {spawn} from "node:child_process";
import {openSync,closeSync,existsSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),api="http://127.0.0.1:3002",ui="http://127.0.0.1:5180";
async function healthy(url,kind){
  try{const response=await fetch(url,{signal:AbortSignal.timeout(2000)});if(!response.ok)return false;
    if(kind==="api"){const value=await response.json();return !!value.example?.aoi;}
    return (await response.text()).includes("/src/main.tsx");
  }catch{return false;}
}
function start(name,args,extraEnv){
  const log=openSync(path.join(repo,`.tmp-height-change-${name}.log`),"a");
  try{
    const child=spawn(process.execPath,args,{cwd:repo,env:{...process.env,...extraEnv},detached:true,windowsHide:true,stdio:["ignore",log,log]});
    child.on("error",error=>{console.error(`${name}: ${error.message}`);process.exitCode=1;});child.unref();
  }finally{closeSync(log);}
}
for(const file of [".env","build/server/index.js","node_modules/vite/bin/vite.js"])if(!existsSync(path.join(repo,file)))throw new Error(`Missing ${file}; configure the project and run npm run build first.`);
if(!await healthy(api+"/api/data-events/heights/catalog","api"))start("api",["--env-file=.env","build/server/index.js"],{PORT:"3002",HOST:"127.0.0.1"});
if(!await healthy(ui+"/data-events","ui"))start("ui",["node_modules/vite/bin/vite.js","--host","127.0.0.1","--port","5180","--strictPort"],{DEM_API_TARGET:api});
let ready=false;
for(let attempt=0;attempt<30;attempt++){
  if(await healthy(ui+"/api/data-events/heights/catalog","api")){ready=true;break;}
  await new Promise(resolve=>setTimeout(resolve,400));
}
if(!ready)throw new Error("Height-change services did not become ready. Check .tmp-height-change-api.log and .tmp-height-change-ui.log.");
const url=ui+"/data-events?view=height-change";console.log(`Height-change explorer: ${url}`);
if(process.argv.includes("--open")){
  const browser=spawn("explorer.exe",[url],{detached:true,windowsHide:true,stdio:"ignore"});browser.on("error",()=>console.log(`Open ${url} in your browser.`));browser.unref();
}
