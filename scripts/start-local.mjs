/* global process, console, setTimeout */
import { spawn } from "node:child_process";
import { closeSync, existsSync, openSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const uiUrl = process.argv.includes("--data-events")
  ? "http://127.0.0.1:5173/data-events"
  : process.argv.includes("--extract")
  ? "http://127.0.0.1:5173/extract"
  : "http://127.0.0.1:5173/?area=leeds";

function healthy(url, validate) {
  return new Promise((resolve) => {
    const request = http.get(url, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => {
        try { resolve(response.statusCode === 200 && validate(body)); }
        catch { resolve(false); }
      });
    });
    request.setTimeout(1500, () => request.destroy());
    request.on("error", () => resolve(false));
  });
}

function start(name, args, env = process.env) {
  const log = openSync(path.join(root, `.tmp-local-${name}.log`), "a");
  try {
    const child = spawn(process.execPath, args, {
      cwd: root, env, detached: true, windowsHide: true,
      stdio: ["ignore", log, log],
    });
    child.on("error", (error) => {
      console.error(`Cannot start ${name}: ${error.message}`);
      process.exitCode = 1;
    });
    child.unref();
  } finally { closeSync(log); }
}

const checks = {
  api: () => healthy("http://127.0.0.1:3001/api/health/database", (body) => {
    const value = JSON.parse(body);
    return value.ok === true && value.database === "Europe_Opendatacube";
  }),
  ui: () => healthy(uiUrl, (body) => body.includes("/src/main.tsx")),
  imports: () => healthy("http://127.0.0.1:5173/api/import-events?areaId=leeds", (body) => {
    const value = JSON.parse(body);
    return Array.isArray(value.events) && value.summary?.import_events > 0;
  }),
  extraction: () => healthy("http://127.0.0.1:5173/api/odc/catalog", (body) => Array.isArray(JSON.parse(body).products)),
  dataEvents: () => healthy("http://127.0.0.1:5173/api/data-events/catalog", (body) => Array.isArray(JSON.parse(body).events)),
};

try {
  for (const required of [".env", "build/server/index.js", "node_modules/vite/bin/vite.js"]) {
    if (!existsSync(path.join(root, required))) {
      throw new Error(`Missing ${required}. Configure .env, install dependencies, and run npm run build first.`);
    }
  }
  if (!await checks.api()) {
    start("api", ["--env-file=.env", "build/server/index.js"], { ...process.env, PORT: "3001" });
  }
  if (!await checks.ui()) {
    start("ui", ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "5173", "--strictPort"]);
  }
  let ready = false;
  for (let attempt = 0; attempt < 25; attempt++) {
    const statuses = await Promise.all([checks.api(), checks.ui(), checks.imports(),
      ...(process.argv.includes("--extract") ? [checks.extraction()] : [])]);
    if(process.argv.includes("--data-events"))statuses.push(await checks.dataEvents());
    if (statuses.every(Boolean)) { ready = true; break; }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  if (!ready) throw new Error("Services did not become ready. Check .tmp-local-api.log and .tmp-local-ui.log.");
  console.log(`Leeds visualization is ready: ${uiUrl}`);
  console.log("Both the map and simulated import event API are responding.");
  if (process.argv.includes("--open")) {
    const browser = spawn("explorer.exe", [uiUrl], { detached: true, windowsHide: true, stdio: "ignore" });
    browser.on("error", () => console.log(`Open ${uiUrl} in your browser.`));
    browser.unref();
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
