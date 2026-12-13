import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const workspace=path.resolve(repo,'../..');
const base='http://127.0.0.1:5173';
const api=`${base}/api/geographic-analysis/cross-layer-impact`;
const runDirectory=path.join(workspace,'Experiments/cross_layer_revalidation/runs/karlsruhe-notification-3.4.4');
const output=path.join(runDirectory,'ui-checks');
let playwright;
try{playwright=createRequire(path.join(repo,'package.json'))('playwright');}
catch{playwright=createRequire(path.join(workspace,'Experiments/odc_srci/package.json'))('playwright');}

async function json(url,options){
  const response=await fetch(url,options);
  assert.equal(response.status,200,url);
  return response.json();
}
const manifest=await json(`${api}/impact-experiment.json`);
assert.equal(manifest.geographic_detection_runs_executed,0);
assert.equal(manifest.unique_original_candidates,70);
assert.equal(manifest.registered_analysis_runs,2);
const expected={A:[2,2,70,3,0],B:[1,2,70,0,2],C:[1,0,0,0,0]};
const responses={};
for(const s of manifest.scenarios){
  const live=await json(`${base}/api/data-events/${s.event_id}/cross-layer-impact`);
  assert.deepEqual(live,await json(`${api}/${s.id}-impact.json`));
  assert.equal(live.geometry_crs,'EPSG:4326');
  assert.deepEqual([live.affected_chunks.length,live.affected_analysis_runs.length,live.related_geographic_events.length,
    live.spatial_context.overlapping_candidate_ids.length,live.polygon_only_baseline.missed_run_ids.length],expected[s.id]);
  assert.deepEqual(live.affected_analysis_runs.map(run=>run.analysis_run_id),live.verification.expected_run_ids);
  assert(live.affected_analysis_runs.every(run=>run.dependencies.every(dep=>dep.overlap_m2>0)&&run.observation.used_version_id.endsWith(':v1')));
  assert.equal(live.propagation.triggered_by,'data_event_completion');
  assert.equal(live.impact_notifications.length,s.affected_runs);
  assert(live.impact_notifications.every(n=>n.status==='Potentially Affected'));
  responses[s.id]=live;
}
const idB=responses.B.data_event.event_id;
const [replay,concurrent]=await Promise.all([0,1].map(()=>(json(`${base}/api/data-events/${idB}/propagate-impact`,{method:'POST'}))));
assert.deepEqual(replay,concurrent);
assert.equal(replay.created,false);
assert.deepEqual(replay.impact_notifications,responses.B.impact_notifications);
await writeFile(path.join(runDirectory,'B-propagate-http.json'),JSON.stringify(replay,null,2),'utf8');
const scope={spatial_scope:{bounds:[451618,5431000,452618,5432000],crs:'EPSG:25832'},
  event_time_range:['2016','2022'],semantic:'Building',event_type:['Construction'],product_type:'DSM'};
const subcube=(query)=>json(`${base}/api/geographic-analysis/extract`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(query)});
const returned=await subcube(scope);
assert.equal(returned.summary.event_count,70);
assert.equal(returned.summary.dataset_count,4);
assert.equal(returned.impact_notification_status,'available');
assert.equal(returned.impact_notifications.length,4);
assert(returned.events.features.every(f=>f.properties.impact_notification_ids.length===4));
assert.deepEqual(returned.impact_notifications.filter(n=>n.data_event_id===idB).map(n=>n.notification_id),
  replay.impact_notifications.map(n=>n.notification_id));
const negative=await subcube({...scope,event_time_range:['2035','2036']});
assert.equal(negative.summary.event_count,0);
assert.deepEqual(negative.impact_notifications,[]);
assert.equal((await fetch(`${base}/api/data-events/invalid/cross-layer-impact`)).status,400);
assert.equal((await fetch(`${base}/api/data-events/00000000-0000-0000-0000-000000000000/cross-layer-impact`)).status,404);
assert.equal((await fetch(`${base}/api/data-events/${manifest.scenarios[0].event_id}/revalidate`,{method:'POST'})).status,404);
for(const name of ['impact-results.csv','web-hillshade.png','listing-3x.md','figure-3xx-notification.pdf','table-3x.md']){
  const response=await fetch(`${api}/${name}`,{method:'HEAD'});
  assert.equal(response.status,200,name);
  assert(Number(response.headers.get('content-length'))>0,name);
}

await mkdir(output,{recursive:true});
const browser=await playwright.chromium.launch({channel:'msedge',headless:true});
try{
  const errors=[];
  const page=await browser.newPage({viewport:{width:1536,height:1024}});
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`${base}/data-events?view=geographic`);
  await page.getByRole('link',{name:'Impact Explorer ↗',exact:true}).click();
  await page.getByText(/No existing candidate overlaps this update/).waitFor();
  await page.getByRole('heading',{name:'2 impact notifications'}).waitFor();
  const map=page.locator('.ie-map-card .geo-map[data-map-ready=true]');
  await map.waitFor();
  assert.equal(await page.locator('.ie-explorer canvas.maplibregl-canvas').count(),1);
  const trace=page.getByRole('region',{name:'Dependency trace'});
  const chunk=responses.B.affected_chunks[0].chunk_id;
  await trace.getByRole('button',{name:new RegExp(chunk)}).click();
  await trace.getByText('2 run matches for this Chunk.').waitFor();
  const run=responses.B.affected_analysis_runs[0];
  const runButton=trace.getByRole('button',{name:new RegExp(run.analysis_run_id)});
  await runButton.click();
  assert.equal(await runButton.getAttribute('aria-pressed'),'true');
  await trace.getByText('Why this run matched',{exact:true}).waitFor();
  await trace.getByText(run.observation.used_version_id,{exact:true}).waitFor();
  await page.getByRole('button',{name:'Zoom to update'}).click();
  await page.screenshot({path:path.join(output,'scenario-b-desktop.png'),fullPage:true});
  await page.getByLabel('Analysis Run input AOI',{exact:true}).uncheck();
  await page.getByLabel('Analysis Run input AOI',{exact:true}).check();
  await trace.getByText('Browse related event IDs').click();
  assert.equal(await trace.locator('.ie-candidates button').count(),70);
  await trace.locator('.ie-candidates button').first().click();
  await trace.getByText('Selected existing candidate',{exact:true}).waitFor();

  const scenarios=page.locator('.ie-scenarios');
  await scenarios.getByRole('button',{name:/Update overlaps an existing candidate/}).click();
  await page.getByText('3 existing candidates overlap the update. 2 analysis runs match the recorded inputs.').waitFor();
  await scenarios.getByRole('button',{name:/Update outside the recorded inputs/}).click();
  await trace.getByText('No recorded run used this observation and changed area together.').waitFor();
  await map.waitFor();
  await page.screenshot({path:path.join(output,'scenario-c-desktop.png'),fullPage:true});
  await page.getByText('No notification was generated for this Data Event.').waitFor();
  await scenarios.getByRole('button',{name:/Update inside recorded inputs/}).click();
  await page.getByRole('link',{name:'Retrieve Geographic Event Subcube →'}).click();
  const notices=page.getByRole('region',{name:'Impact notifications'});
  await notices.getByText('Potentially Affected',{exact:true}).waitFor();
  await notices.getByRole('heading',{name:'Impact notifications 4'}).waitFor();
  await notices.getByText(idB,{exact:true}).waitFor();
  await notices.screenshot({path:path.join(output,'subcube-notifications.png')});
  await notices.getByRole('link',{name:'Trace this Data Event ↗'}).click();
  await page.getByText(/No existing candidate overlaps this update/).waitFor();
  await page.setViewportSize({width:390,height:844});
  await page.goto(`${base}/data-events?view=geographic&mode=impact&scenario=B`);
  await map.waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:path.join(output,'scenario-b-mobile.png'),fullPage:true});
  assert.deepEqual(errors,[]);
  console.log('Verified automatic notifications, idempotent HTTP propagation, Subcube retrieval, and desktop/mobile interaction.');
}finally{await browser.close();}
