// Builds the snapshot for a Tools-tab item that needs more than Cloudflare's 50 subrequests
// (Complete post-purchase). Runs the worker locally with no cap and keeps only the computed
// aggregates (counts / percentages / email stats), since this repo is public.
//
//   node beth-reports/scripts/build-tools-snapshot.mjs [tool-key]   (default complete-post-purchase)
//
// Writes cf-deploy/tools/<tool's "snapshot" file>. Needs HUBSPOT_TOKEN in the env (or ~/.secrets/hubspot_token).
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "cf-deploy");
const key = process.argv[2] || "complete-post-purchase";
const cfg = JSON.parse(fs.readFileSync(path.join(root, "tools/tools.json"), "utf8"));
const tool = cfg.tools.find((t) => t.key === key);
if (!tool || !tool.snapshot) throw new Error(`${key}: not in tools.json or has no "snapshot" file`);
const token = process.env.HUBSPOT_TOKEN || fs.readFileSync(path.join(os.homedir(), ".secrets/hubspot_token"), "utf8").trim();
const tmp = path.join(os.tmpdir(), `br-worker-${process.pid}.mjs`);
fs.copyFileSync(path.join(root, "_worker.js"), tmp);
const { default: worker } = await import(pathToFileURL(tmp).href);
const env = { HUBSPOT_TOKEN: token, SNAPSHOT_BUILD: "1",
  ASSETS: { fetch: async (req) => new Response(fs.readFileSync(path.join(root, new URL(req.url).pathname.slice(1)))) } };

let calls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = (...a) => { calls++; return realFetch(...a); };
const res = await worker.fetch(new Request(`https://local/api/watchlist?item=${key}&live=1`), env, { waitUntil() {} });
globalThis.fetch = realFetch;
fs.unlinkSync(tmp);
const body = await res.json();
const t = body.tools && body.tools[0];
if (!res.ok || !t || t.error) throw new Error(`${res.status} ${JSON.stringify(t || body).slice(0, 300)}`);

// Keep only what the worker computed; config fields come from tools.json at serve time.
const result = {};
for (const [k, v] of Object.entries(t)) if (!(k in tool)) result[k] = v;
const out = JSON.stringify({ snapshotAt: new Date().toISOString().slice(0, 16) + ":00Z", subrequests: calls, result }, null, 1);
if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(out)) throw new Error("email address in snapshot — not writing");
fs.writeFileSync(path.join(root, "tools", tool.snapshot), out + "\n");
console.log(`${key}: written (${calls} HubSpot calls locally; Cloudflare free plan allows 50)`);
