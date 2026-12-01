// Email-click and email-meeting attribution data for every campaign project that sends emails.
// Run by hand (Beth chose manual refreshes, 1 Dec 2026): `node beth-reports/scripts/build-engagement.mjs`,
// then commit cf-deploy/engagement/*.json and push. It writes cf-deploy/engagement/<key>.json.
//
// Why offline: HubSpot only gives email clicks/deliveries per campaign send (41,000 clicks
// portal-wide in 3 weeks of Nov 2026), far past Cloudflare's 50-subrequest cap. So this script
// does the heavy reads and keeps ONLY the few contacts that qualify (IDs + timestamps, no names
// or emails, as this repo is public). The live worker adds them to the Deals card / Meetings card.
//
// Rules (Beth, 1 Dec 2026):
//   - Deals: a contact who CLICKED one of the project's emails and then opened or closed a Plans
//     deal within CLICK_DEAL_WINDOW_DAYS of that click counts for the project. Opens don't count.
//   - Meetings: a meeting the contact booked themselves (MEETINGS_PUBLIC) within
//     MEETING_WINDOW_DAYS of being sent (delivered) one of the project's emails counts as booked
//     from the email.
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";

export const CLICK_DEAL_WINDOW_DAYS = 14;
export const MEETING_WINDOW_DAYS = 7;
const DAY = 86400000;
const PLANS_PIPELINE_ID = "1882997999";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "cf-deploy");
const outDir = path.join(root, "engagement");
const token = process.env.HUBSPOT_TOKEN || fs.readFileSync(path.join(os.homedir(), ".secrets/hubspot_token"), "utf8").trim();
const H = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
const API = "https://api.hubapi.com";

// Load the worker's REPORTS config without changing the worker's exports.
const tmp = path.join(os.tmpdir(), `br-worker-eng-${process.pid}.mjs`);
fs.writeFileSync(tmp, fs.readFileSync(path.join(root, "_worker.js"), "utf8") + "\nexport { REPORTS as __REPORTS };\n");
const { __REPORTS: REPORTS } = await import(pathToFileURL(tmp).href);
fs.unlinkSync(tmp);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function hs(url, body) {
  for (let i = 0; ; i++) {
    const r = await fetch(API + url, body ? { method: "POST", headers: H, body: JSON.stringify(body) } : { headers: H });
    if ((r.status === 429 || r.status >= 500) && i < 6) { await sleep(1000 * (i + 1)); continue; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`HubSpot ${r.status} ${url}: ${j.message || ""}`);
    return j;
  }
}
const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

// Every email id a project lists (emails[] and campaignEmail).
function projectEmailIds(cfg) {
  const ids = (cfg.emails || []).map((e) => String(e.id));
  if (cfg.campaignEmail && cfg.campaignEmail.id) ids.push(String(cfg.campaignEmail.id));
  return [...new Set(ids)];
}

const emailInfo = {};
async function emailCampaigns(id) {
  if (!emailInfo[id]) {
    const e = await hs(`/marketing/v3/emails/${id}`);
    emailInfo[id] = { campaignIds: [...new Set([e.primaryEmailCampaignId, ...(e.allEmailCampaignIds || [])].filter(Boolean).map(String))], publishMs: Date.parse(e.publishDate || e.publishedAt || 0) || null };
  }
  return emailInfo[id];
}

// recipient (lowercase) -> [ms] for one campaign send and event type. Cached across projects.
const eventCache = {};
async function events(campaignId, type) {
  const k = `${campaignId}:${type}`;
  if (eventCache[k]) return eventCache[k];
  const out = new Map();
  let offset, appQ = "";
  do {
    let j;
    try {
      j = await hs(`/email/public/v1/events?campaignId=${campaignId}${appQ}&eventType=${type}&limit=1000${offset ? `&offset=${offset}` : ""}`);
    } catch (e) {
      // Some sends (e.g. workflow emails) need their appId alongside the campaign id.
      if (appQ || !/appId/.test(e.message)) { console.warn(`campaign ${campaignId} ${type} skipped (${e.message})`); break; }
      const c = await hs(`/email/public/v1/campaigns/${campaignId}`).catch(() => null);
      if (!c || !c.appId) break; // never-sent send id (e.g. a draft's)
      appQ = `&appId=${c.appId}`;
      continue;
    }
    for (const ev of j.events || []) {
      const r = (ev.recipient || "").toLowerCase();
      if (!r) continue;
      if (!out.has(r)) out.set(r, []);
      out.get(r).push(ev.created);
    }
    offset = j.hasMore ? j.offset : null;
  } while (offset);
  return (eventCache[k] = out);
}

async function searchAll(object, filters, properties) {
  const out = [];
  let after;
  do {
    const j = await hs(`/crm/v3/objects/${object}/search`, { filterGroups: [{ filters }], properties, limit: 200, ...(after ? { after } : {}) });
    out.push(...(j.results || []));
    after = j.paging && j.paging.next && j.paging.next.after;
  } while (after && Number(after) < 9800);
  return out;
}
async function assoc(from, to, ids) {
  const m = {};
  for (const c of chunk(ids, 100)) {
    const j = await hs(`/crm/v4/associations/${from}/${to}/batch/read`, { inputs: c.map((id) => ({ id: String(id) })) });
    for (const r of j.results || []) m[String(r.from.id)] = (r.to || []).map((t) => String(t.toObjectId));
  }
  return m;
}
const emailOfContact = {};
async function contactEmails(ids) {
  const need = ids.filter((id) => !(id in emailOfContact));
  for (const c of chunk(need, 100)) {
    const j = await hs(`/crm/v3/objects/contacts/batch/read`, { inputs: c.map((id) => ({ id })), properties: ["email", "hs_additional_emails"] });
    for (const r of j.results || []) {
      const p = r.properties || {};
      emailOfContact[r.id] = [p.email, ...(p.hs_additional_emails || "").split(";")].filter(Boolean).map((e) => e.trim().toLowerCase());
    }
    for (const id of c) if (!(id in emailOfContact)) emailOfContact[id] = [];
  }
}

// Plans deals and self-booked meetings since a date, shared across projects with the same start.
const dealCache = {}, meetingCache = {};
async function plansDealsSince(ms) {
  if (dealCache[ms]) return dealCache[ms];
  const iso = new Date(ms).toISOString();
  const props = ["createdate", "closedate", "hs_is_closed_won", "dealname"];
  const byId = {};
  for (const f of ["createdate", "closedate"]) {
    for (const d of await searchAll("deals", [{ propertyName: "pipeline", operator: "EQ", value: PLANS_PIPELINE_ID }, { propertyName: f, operator: "GTE", value: iso }], props)) byId[d.id] = d.properties;
  }
  const d2c = await assoc("deals", "contacts", Object.keys(byId));
  return (dealCache[ms] = { byId, d2c });
}
async function meetingsSince(ms) {
  if (meetingCache[ms]) return meetingCache[ms];
  const list = [];
  // Split by week so no single search passes HubSpot's 10,000-result cap.
  for (let a = ms; a < Date.now(); a += 7 * DAY) {
    list.push(...await searchAll("meetings", [
      { propertyName: "hs_createdate", operator: "GTE", value: new Date(a).toISOString() },
      { propertyName: "hs_createdate", operator: "LT", value: new Date(a + 7 * DAY).toISOString() },
      { propertyName: "hs_meeting_source", operator: "EQ", value: "MEETINGS_PUBLIC" },
    ], ["hs_createdate", "hs_meeting_title"]));
  }
  const m2c = await assoc("meetings", "contacts", list.map((m) => m.id));
  return (meetingCache[ms] = { list, m2c });
}

const first = (arr) => (arr && arr.length ? arr.reduce((a, b) => (b < a ? b : a)) : null);
fs.mkdirSync(outDir, { recursive: true });
const written = [];
for (const [reportKey, report] of Object.entries(REPORTS)) {
  for (const cfg of report.projects || []) {
    const ids = projectEmailIds(cfg);
    if (!ids.length) continue;
    const clicks = new Map(), delivered = new Map(); // recipient -> [ms]
    let startMs = Infinity;
    for (const id of ids) {
      let info;
      try { info = await emailCampaigns(id); } catch (e) { console.warn(`${cfg.key}: email ${id} skipped (${e.message})`); continue; }
      for (const c of info.campaignIds) {
        for (const [type, into] of [["CLICK", clicks], ["DELIVERED", delivered]]) {
          for (const [r, ts] of await events(c, type)) into.set(r, [...(into.get(r) || []), ...ts]);
        }
      }
      const d = first([...delivered.values()].map(first));
      if (d) startMs = Math.min(startMs, d);
    }
    if (!Number.isFinite(startMs)) { console.warn(`${cfg.key}: nothing delivered yet`); continue; }
    startMs = Math.floor(startMs / DAY) * DAY;

    // Deals: Plans deal opened or closed within the window after a click.
    const { byId, d2c } = await plansDealsSince(startMs);
    const dealContacts = [...new Set(Object.values(d2c).flat())];
    // Associated contacts count too (Beth, 1 Dec): a partner lead's deal is credited when the
    // contact it's linked to clicked (Shing Siu bought Core after Donald Siu clicked the RRA
    // Cantonese webinar emails).
    const related = await assoc("contacts", "contacts", dealContacts);
    await contactEmails([...new Set([...dealContacts, ...Object.values(related).flat()])]);
    const clickContacts = {}; // cid -> { clicks: [ms], deals: [id] }
    for (const [did, d] of Object.entries(byId)) {
      const dates = [Date.parse(d.createdate), d.hs_is_closed_won === "true" ? Date.parse(d.closedate) : NaN].filter((x) => x >= 0);
      for (const cid of d2c[did] || []) {
        const own = (emailOfContact[cid] || []).flatMap((e) => clicks.get(e) || []);
        const viaCids = (related[cid] || []).filter((r) => (emailOfContact[r] || []).some((e) => clicks.has(e)));
        const ts = [...own, ...viaCids.flatMap((r) => emailOfContact[r].flatMap((e) => clicks.get(e) || []))];
        const hit = ts.filter((t) => dates.some((x) => x >= t && x <= t + CLICK_DEAL_WINDOW_DAYS * DAY));
        if (!hit.length) continue;
        const row = (clickContacts[cid] ||= { clicks: [], deals: [] });
        if (!own.length && viaCids.length) row.via = viaCids;
        row.clicks = [...new Set([...row.clicks, ...ts])].sort((a, b) => a - b);
        row.deals.push(did);
      }
    }

    // Meetings: self-booked within the window after a delivery.
    const { list, m2c } = await meetingsSince(startMs);
    await contactEmails([...new Set(Object.values(m2c).flat())]);
    const meetings = [];
    for (const m of list) {
      const booked = Date.parse(m.properties.hs_createdate);
      for (const cid of m2c[m.id] || []) {
        const ds = (emailOfContact[cid] || []).flatMap((e) => delivered.get(e) || []).filter((t) => t <= booked && booked - t <= MEETING_WINDOW_DAYS * DAY);
        if (ds.length) { meetings.push({ id: m.id, cid, bookedMs: booked, deliveredMs: Math.max(...ds) }); break; }
      }
    }

    const out = {
      generatedAt: new Date().toISOString(), report: reportKey, project: cfg.key,
      rules: { clickDealWindowDays: CLICK_DEAL_WINDOW_DAYS, meetingWindowDays: MEETING_WINDOW_DAYS },
      emails: ids, firstDeliveredMs: startMs,
      clickContacts, meetings,
    };
    // Only rewrite when the data changed, so the scheduled job doesn't redeploy the site for a
    // new timestamp alone.
    const file = path.join(outDir, `${cfg.key}.json`);
    const strip = (o) => JSON.stringify({ ...o, generatedAt: null });
    let prev = null;
    try { prev = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
    if (!prev || strip(prev) !== strip(out)) fs.writeFileSync(file, JSON.stringify(out, null, 1) + "\n");
    written.push(`${cfg.key}: ${Object.keys(clickContacts).length} click→deal contacts, ${meetings.length} email meetings`);
  }
}
console.log(written.join("\n"));
