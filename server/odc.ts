import express, { type Express } from "express";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./db.js";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const outputRoot = path.resolve(repo, "../../Real/outputs/odc_web");
const worker = path.resolve(repo, "../../Real/scripts/odc_web_worker.py");
const python = process.env.ODC_PYTHON ?? path.join(homedir(), ".conda/envs/opendatacube/python.exe");
const products = new Map([
  ["ea_lidar_dsm_native_025m", 0.25], ["ea_lidar_dsm_native_05m", 0.5],
  ["ea_lidar_dsm_native_1m", 1], ["ea_lidar_dsm_native_2m", 2],
]);
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ExtractionRequest {
  product: string; mode: "time" | "event"; bounds: number[]; resolution_m: number;
  start_date: string; end_date: string; event_id?: string;
}
interface Job {
  id: string; status: "queued" | "running" | "completed" | "error";
  logs: { stage: string; message: string; at: string }[];
  request: ExtractionRequest; result?: unknown; error?: string;
}
const jobs = new Map<string, Job>();
let running = false;

function log(job: Job, stage: string, message: string) {
  job.logs.push({ stage, message, at: new Date().toISOString() });
}

async function runNext() {
  if (running) return;
  const job = [...jobs.values()].find((value) => value.status === "queued");
  if (!job) return;
  running = true;
  job.status = "running";
  log(job, "start", "正在启动本地 ODC 提取任务…");
  const directory = path.join(outputRoot, job.id);
  try {
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, "request.json"), JSON.stringify(job.request));
    await new Promise<void>((resolve, reject) => {
      const child = spawn(python, ["-u", worker, directory], {
        cwd: repo, windowsHide: true, env: { ...process.env, PYTHONIOENCODING: "utf-8" },
        stdio: ["pipe", "pipe", "pipe"],
      });
      let pending = "";
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk: string) => {
        pending += chunk;
        const lines = pending.split(/\r?\n/);
        pending = lines.pop() ?? "";
        for (const line of lines) {
          try {
            const item = JSON.parse(line) as { stage: string; message: string };
            if (typeof item.stage === "string" && typeof item.message === "string") {
              log(job, item.stage, item.message);
              if (item.stage === "error") job.error = item.message;
            }
          } catch { /* Ignore library diagnostics; never expose configuration details. */ }
        }
      });
      child.stderr.resume();
      const timeout = setTimeout(() => { child.kill(); reject(new Error("提取超时，请缩小区域或时间范围。")); }, 180_000);
      child.on("error", () => { clearTimeout(timeout); reject(new Error("无法启动 ODC Python 环境。")); });
      child.on("close", (code) => {
        clearTimeout(timeout);
        if (code === 0) resolve();
        else reject(new Error(job.error ?? "ODC 提取失败，请检查本地数据服务。"));
      });
      child.stdin.on("error", () => {});
      child.stdin.end(JSON.stringify(job.request));
    });
    job.result = JSON.parse(await readFile(path.join(directory, "result.json"), "utf8"));
    job.status = "completed";
  } catch (error) {
    job.error = error instanceof Error ? error.message : "提取失败。";
    job.status = "error";
    log(job, "error", job.error);
  } finally {
    running = false;
    void runNext();
  }
}

function validate(value: unknown): ExtractionRequest {
  if (!value || typeof value !== "object") throw new Error("请填写提取条件。");
  const request = value as ExtractionRequest;
  if (!products.has(request.product)) throw new Error("请选择一个 Leeds DSM 产品。");
  if (request.mode !== "time" && request.mode !== "event") throw new Error("请选择测量时间或导入事件模式。");
  if (!Array.isArray(request.bounds) || request.bounds.length !== 4 || !request.bounds.every(Number.isFinite)) {
    throw new Error("区域需要四个有效坐标：xmin、ymin、xmax、ymax。");
  }
  const [xmin, ymin, xmax, ymax] = request.bounds;
  if (xmin >= xmax || ymin >= ymax) throw new Error("区域的最小坐标必须小于最大坐标。");
  if (Math.max(xmax-xmin, ymax-ymin) > 5000) throw new Error("本页支持最长边 5 km 的交互式提取，请缩小区域。");
  if (typeof request.resolution_m !== "number" || !Number.isFinite(request.resolution_m) ||
      request.resolution_m < products.get(request.product)! || request.resolution_m > 50) {
    throw new Error("输出像元尺寸应介于产品原始分辨率与 50 米之间。");
  }
  const width = Math.ceil((xmax-xmin)/request.resolution_m)+2;
  const height = Math.ceil((ymax-ymin)/request.resolution_m)+2;
  if (width*height > 1_050_000) throw new Error("单个时相超过约 100 万像元，请缩小区域或提高输出像元尺寸。");
  if (request.mode === "event") {
    if (!request.event_id || !uuidPattern.test(request.event_id)) throw new Error("请选择一个独立的导入事件。");
  } else {
    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    if (!datePattern.test(request.start_date ?? "") || !datePattern.test(request.end_date ?? "") ||
        !Number.isFinite(Date.parse(request.start_date)) || !Number.isFinite(Date.parse(request.end_date)) ||
        request.start_date > request.end_date) throw new Error("请填写有效的测量起止日期。");
  }
  return { product: request.product, mode: request.mode, bounds: request.bounds,
    resolution_m: request.resolution_m, start_date: request.start_date,
    end_date: request.end_date, ...(request.mode === "event" ? { event_id: request.event_id } : {}) };
}

export function registerOdcRoutes(app: Express) {
  app.use("/api/odc", express.json({ limit: "24kb" }));
  app.get("/api/odc/catalog", async (_request, response) => {
    try {
      const [productResult, eventResult] = await Promise.all([
        pool.query(`SELECT p.name, p.definition->'measurements' AS measurements,
          count(d.id)::integer AS dataset_count
          FROM agdc.dataset_type p JOIN agdc.dataset d ON d.dataset_type_ref=p.id AND d.archived IS NULL
          WHERE p.name=ANY($1::text[]) GROUP BY p.id ORDER BY p.name`, [[...products.keys()]]),
        pool.query(`SELECT e.import_event_id,e.batch_key,e.imported_at,e.acquisition_start,e.acquisition_end,
          c.odc_product_name AS product,c.resolution_m,count(d.odc_dataset_id)::integer AS dataset_count,
          sample.bbox_left,sample.bbox_bottom,sample.bbox_right,sample.bbox_top
          FROM eurodem.import_event e
          JOIN eurodem.coverage_event c ON c.coverage_version=e.coverage_version AND c.area_id=e.area_id
            AND c.model_type=e.model_type AND c.event_id=e.source_coverage_event_id
          JOIN eurodem.import_event_dataset d USING(import_event_id)
          JOIN LATERAL (SELECT l.bbox_left,l.bbox_bottom,l.bbox_right,l.bbox_top
             FROM eurodem.coverage_dataset_link l JOIN eurodem.import_event_dataset m ON m.odc_dataset_id=l.odc_dataset_id
             WHERE m.import_event_id=e.import_event_id AND l.coverage_version=e.coverage_version
               AND l.area_id=e.area_id AND l.event_id=e.source_coverage_event_id
             ORDER BY l.odc_dataset_id LIMIT 1) sample ON true
          WHERE e.area_id=$1 AND e.model_type=$2
          GROUP BY e.import_event_id,c.odc_product_name,c.resolution_m,
            sample.bbox_left,sample.bbox_bottom,sample.bbox_right,sample.bbox_top
          ORDER BY e.imported_at,e.batch_key`, ["leeds", "DSM"]),
      ]);
      response.json({ products: productResult.rows.map((row) => ({ ...row, resolution_m: products.get(row.name) })),
        events: eventResult.rows, crs: "EPSG:27700" });
    } catch { response.status(500).json({ error: "无法读取 ODC 产品和事件目录，请检查数据库服务。" }); }
  });
  app.post("/api/odc/jobs", async (request, response) => {
    try {
      const query = validate(request.body);
      if (!existsSync(python)) { response.status(503).json({ error: "找不到本地 ODC Python 环境。" }); return; }
      if ([...jobs.values()].filter((job) => job.status === "running" || job.status === "queued").length >= 4) {
        response.status(429).json({ error: "已有多个任务正在处理，请等待当前任务结束。" }); return;
      }
      // Validate explicit event/product association before starting a worker.
      if (query.mode === "event") {
        const matched = await pool.query(`SELECT 1 FROM eurodem.import_event e
          JOIN eurodem.coverage_event c ON c.coverage_version=e.coverage_version AND c.area_id=e.area_id
            AND c.model_type=e.model_type AND c.event_id=e.source_coverage_event_id
          WHERE e.import_event_id=$1::uuid AND e.area_id=$2 AND c.odc_product_name=$3`,
          [query.event_id, "leeds", query.product]);
        if (!matched.rowCount) { response.status(400).json({ error: "这个导入事件与所选产品不匹配。" }); return; }
      }
      const job: Job = { id: randomUUID(), status: "queued", request: query, logs: [] };
      jobs.set(job.id, job);
      log(job, "queued", "提取请求已接收。所有操作均读取现有 ODC 数据。");
      response.status(202).json(job);
      void runNext();
    } catch (error) {
      response.status(400).json({ error: error instanceof Error ? error.message : "无效的提取条件。" });
    }
  });
  app.get("/api/odc/jobs/:id", async (request, response) => {
    const id = String(request.params.id);
    if (!uuidPattern.test(id)) { response.status(400).json({ error: "无效的任务 ID。" }); return; }
    const job = jobs.get(id);
    if (job) { response.json(job); return; }
    try {
      const result = JSON.parse(await readFile(path.join(outputRoot, id, "result.json"), "utf8"));
      response.json({ id, status: "completed", logs: [], result });
    } catch { response.status(404).json({ error: "没有找到这个提取任务，请重新运行。" }); }
  });
  app.get("/api/odc/jobs/:id/files/:filename", (request, response) => {
    const id = String(request.params.id), filename = String(request.params.filename);
    if (!uuidPattern.test(id) || !/^(dsm-\d{3}\.tif|result\.json)$/.test(filename)) {
      response.status(400).json({ error: "无效的下载文件。" }); return;
    }
    const file = path.join(outputRoot, id, filename);
    if (!existsSync(file)) { response.status(404).json({ error: "文件尚未生成。" }); return; }
    response.download(file, filename);
  });
}
