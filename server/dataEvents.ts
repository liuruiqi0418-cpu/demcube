import express, { type Express } from "express";
import { pool } from "./db.js";
import {extractHeight,registerHeightRoutes} from "./heightEvents.js";

interface EventRow {
  import_event_id:string;event_id:string;batch_key:string;event_time:Date;
  import_area_m2:number;new_coverage_m2:number;existing_coverage_m2:number;new_observation_m2:number;
  sample_aoi:unknown;
}
const changes=["new_coverage","existing_coverage","new_observation","height_changed"];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function registerDataEventRoutes(app:Express) {
  registerHeightRoutes(app);
  app.use("/api/data-events",express.json({limit:"128kb"}));
  app.get("/api/data-events/catalog",async(_request,response)=>{
    try {
      const state=await pool.query(`SELECT s.*,s.source_signature=eurodem.import_impact_source_signature() AS current,
        (SELECT count(DISTINCT odc_dataset_id)::integer FROM eurodem.import_observation_source WHERE area_id='leeds' AND product='DSM') AS dataset_count
        FROM eurodem.data_event_processing_state s WHERE area_id=$1 AND product=$2`,["leeds","DSM"]);
      const events=await pool.query<EventRow>(`SELECT e.source_import_event_id AS import_event_id,
        e.data_event_id AS event_id,i.batch_key,e.event_time,e.source_crs,ST_Area(e.footprint) AS import_area_m2,
        coalesce(max(a.area_m2) FILTER(WHERE a.change_type='new_coverage'),0) AS new_coverage_m2,
        coalesce(max(a.area_m2) FILTER(WHERE a.change_type='existing_coverage'),0) AS existing_coverage_m2,
        coalesce(max(a.area_m2) FILTER(WHERE a.change_type='new_observation'),0) AS new_observation_m2,
        ST_AsGeoJSON(ST_Transform(ST_Envelope(ST_Expand(e.footprint,200)),4326),9)::jsonb AS sample_aoi
        FROM eurodem.data_event e JOIN eurodem.import_event i ON i.import_event_id=e.source_import_event_id
        LEFT JOIN eurodem.data_event_action a USING(data_event_id)
        WHERE e.area_id=$1 AND e.product=$2 GROUP BY e.data_event_id,i.batch_key
        ORDER BY e.event_time,i.batch_key`,["leeds","DSM"]);
      const first=events.rows[0];
      const overlap=events.rows.find(e=>e.new_coverage_m2===0&&e.existing_coverage_m2>0);
      const partial=events.rows.filter(e=>e.new_coverage_m2>0&&e.existing_coverage_m2>0)
        .sort((a,b)=>Math.abs(a.new_coverage_m2-a.existing_coverage_m2)/a.import_area_m2-
          Math.abs(b.new_coverage_m2-b.existing_coverage_m2)/b.import_area_m2||a.import_area_m2-b.import_area_m2)[0];
      response.json({processing:state.rows[0]??null,products:["DSM"],event_types:["Import"],change_types:changes,
        events:events.rows,cases:[
          {key:"first",label:"First coverage",event:first},
          {key:"overlap",label:"Full overlap",event:overlap},
          {key:"partial",label:"Partial new coverage",event:partial},
        ].filter(item=>item.event)});
    }catch{response.status(503).json({error:"Import impacts are not processed or the database is unavailable. Run process_import_impacts.py --apply."});}
  });
  app.post("/api/data-events/extract",async(request,response)=>{
    const body=request.body;
    const geometry=body?.aoi?.type==="Feature"?body.aoi.geometry:body?.aoi;
    const eventTypes=body?.event_types??["Import"],changeTypes=body?.change_types??["new_coverage"];
    const product=body?.product??"DSM",srid=body?.aoi_crs??4326;
    const importIds=body?.import_event_ids??null;
    const range=body?.event_time_range??[null,null];
    const validTime=(value:unknown)=>value===null||(typeof value==="string"&&
      /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value)&&Number.isFinite(Date.parse(value))&&
      new Date(value.slice(0,10)+"T00:00:00Z").toISOString().slice(0,10)===value.slice(0,10));
    if(!Array.isArray(range)||range.length!==2||!range.every(validTime)||
      (range[0]!==null&&range[1]!==null&&Date.parse(range[0])>=Date.parse(range[1]))) {
      response.status(400).json({error:"Enter a valid event time range with the start before the end."});return;
    }
    if(!geometry||!["Polygon","MultiPolygon"].includes(geometry.type)||!Array.isArray(geometry.coordinates)||
       !Number.isInteger(srid)||srid<=0||product!=="DSM"||!Array.isArray(eventTypes)||
       !eventTypes.every((type:unknown)=>type==="Import")||!Array.isArray(changeTypes)||
       !changeTypes.every((type:unknown)=>typeof type==="string"&&changes.includes(type))||
       (importIds!==null&&(!Array.isArray(importIds)||!importIds.every((id:unknown)=>typeof id==="string"&&uuid.test(id))))) {
      response.status(400).json({error:"Provide a valid Polygon AOI, DSM product, Import event type and supported change types."});return;
    }
    try {
      if(changeTypes.includes("height_changed")){await extractHeight(request,response);return;}
      const result=await pool.query(`SELECT eurodem.extract_data_event_subcube(
        ST_SetSRID(ST_GeomFromGeoJSON($1::jsonb),$2),$3,$4::text[],$5::text[],$6::uuid[],$7::timestamptz,$8::timestamptz) AS subcube`,
        [JSON.stringify(geometry),srid,product,eventTypes,changeTypes,importIds,
          typeof range[0]==="string"&&range[0].length===10?range[0]+"T00:00:00Z":range[0],
          typeof range[1]==="string"&&range[1].length===10?range[1]+"T00:00:00Z":range[1]]);
      response.json(result.rows[0].subcube);
    }catch(error){
      const problem=error as {code?:string;message?:string};
      if(problem.message?.includes("impacts are missing or stale")) {
        response.status(409).json({error:"Import data or metadata has changed. Reprocess Import impacts before querying the Subcube."});
      }else if(problem.code==="P0001"||problem.code==="XX000"||problem.code==="22P02") {
        response.status(400).json({error:"The AOI geometry or CRS is invalid. Draw a valid nonempty area."});
      }else response.status(500).json({error:"Data Event Subcube query failed. Check the database service."});
    }
  });
}
