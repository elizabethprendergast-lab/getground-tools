// Files tab (Adam, 13 Dec): one saved analysis per lead form, like the "Landlord savings calculator (CALC form)"
// artifact but for every form. Pulls every submission from HubSpot, works out aggregates only (counts, shares,
// medians, price points — no names, emails, phone numbers or full postcodes) and saves each report as a dated
// snapshot in KV (SPEND_KV: files:index + files:<id>), never in this public repo.
//
//   node scripts/build-form-files.mjs                 # build all, write to the LOCAL dev KV (wrangler --local)
//   node scripts/build-form-files.mjs --remote        # …and to production KV
//   node scripts/build-form-files.mjs --only calc,p2  # just some forms
//   node scripts/build-form-files.mjs --dry           # print a summary, write nothing
//
// Needs HUBSPOT_TOKEN in beth-reports/.dev.vars. Re-running adds a new dated version of each report; the Files
// tab keeps the older ones so you can look back.
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, "..");
const ARGS = process.argv.slice(2), REMOTE = ARGS.includes("--remote"), DRY = ARGS.includes("--dry");
const ONLY = (ARGS[ARGS.indexOf("--only") + 1] || "").split(",").filter((x) => ARGS.includes("--only") && x);
const TOKEN = (readFileSync(join(ROOT, ".dev.vars"), "utf8").match(/^HUBSPOT_TOKEN=(.*)$/m) || [])[1]?.replace(/^"|"$/g, "");
if (!TOKEN) throw new Error("HUBSPOT_TOKEN missing from .dev.vars");
const KV_ID = "c8bd2db629de491d8943f54a99e1f2d0", ACCOUNT = "5bb20de7016e6a1f0f732895a6adb37d";
const TODAY = new Date().toISOString().slice(0, 10);

// ---- The forms (same campaigns as Acquisition) ----
const FORMS = [
  { key: "calc", grp: "Platform", title: "Landlord savings calculator", form: "CALC Form", kind: "web", guids: ["1fd6509d-41d1-4ec6-9337-f89a5a5bc238"], since: "2026-10-28", analysis: "landlordCosts" },
  { key: "lettings-s5", grp: "Platform", title: "Lettings Saving [S5]", form: "Lettings Saving Form [S5]", kind: "web", guids: ["90e8579f-fc67-4f4b-9c48-c034c12ce0b7"], since: "2026-12-02", analysis: "landlordCosts" },
  { key: "unprofitable", grp: "Platform", title: "Unprofitable Landlord", form: "Unprofitable Landlord form", kind: "web", guids: ["41fb545e-657c-459a-8173-35921fa1116a"], since: "2026-11-22", analysis: "landlordCosts" },
  { key: "accounting-vsl", grp: "Platform", title: "Accounting VSL", form: "Acc Form", kind: "web", guids: ["c8a471be-6eb1-4b29-8184-3f2c8cc13cac"], since: "2026-11-13", analysis: "rents" },
  { key: "lettings-s6", grp: "Platform", title: "Lettings Saving VSL [S6]", form: "Lettings Saving VSL Form [S6]", kind: "web", guids: ["e32faf67-6964-42eb-a19c-06f57bb513e5"], since: "2026-12-02", analysis: "consult" },
  { key: "black-friday", grp: "Platform", title: "Black Friday / End of Year", form: "Black Friday Meta lead forms", kind: "leadad", conv: "BlackFriday", since: "2026-10-15" },
  { key: "vsl-test", grp: "Platform", title: "VSL test (Meta)", form: "Meta_VSL_FORM", kind: "leadad", conv: "Meta_VSL_FORM", since: "2026-10-27" },
  { key: "p1", grp: "Property", title: "Best Setup For BTL VSL [P1]", form: "Best Setup For BTL Form [P1]", kind: "web", guids: ["440b2205-59ee-4e3a-ad51-4795c9d53bf7"], since: "2026-11-21", analysis: "consult" },
  { key: "p2", grp: "Property", title: "Should you get a Ltd for BTL [P2]", form: "Should you get a limited company for your BTL [P2]", kind: "web", guids: ["79269b39-d01e-4b1c-94b4-b33d92ed054d"], since: "2026-11-21", analysis: "ltd" },
  { key: "p3", grp: "Property", title: "Best Budget For BTL [P3]", form: "Best property for BTL for your situation [P3]", kind: "web", guids: ["0a6342cf-26d4-44cf-a04e-508e2711a8ea"], since: "2026-11-21", analysis: "budget" },
  { key: "p4", grp: "Property", title: "Hands Free Property VSL [P4]", form: "Hands Free Property [P4]", kind: "web", guids: ["41f3581b-48b0-488a-b7da-f74d9d308138"], since: "2026-11-22", analysis: "consult" },
  { key: "meta-property", grp: "Property", title: "New Meta Form BTL", form: "Meta_Property_Form (+ v2)", kind: "leadad", conv: "Meta_Property_Form", since: "2026-11-26" },
  { key: "mql", grp: "Property", title: "MQL — Company Guide", form: "META_Company_Guide (Meta lead form)", kind: "leadad", conv: "META_Company_Guide", since: "2026-10-01" },
  { key: "google-property", grp: "Property", title: "Google Property", form: "Property Google Ads Lead Capture", kind: "web", guids: ["1723374b-912c-4148-8b06-989141e4ccc1"], since: "2026-10-15", analysis: "fields" },
];

// ---- HubSpot ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function hs(path, body) {
  for (let i = 0; i < 6; i++) {
    const r = await fetch("https://api.hubapi.com" + path, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${TOKEN}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 429 || r.status >= 500) { await sleep(1500 * (i + 1)); continue; }
    if (!r.ok) throw new Error(`${path}: ${r.status} ${(await r.text()).slice(0, 200)}`);
    return r.json();
  }
  throw new Error(`${path}: gave up`);
}
async function submissions(guid, sinceMs) {
  const out = []; let after;
  for (let i = 0; i < 400; i++) {
    const d = await hs(`/form-integrations/v1/submissions/forms/${guid}?limit=50${after ? `&after=${after}` : ""}`);
    for (const s of d.results || []) { if (s.submittedAt < sinceMs) return out; out.push({ at: s.submittedAt, v: Object.fromEntries((s.values || []).map((x) => [x.name, x.value])) }); }
    after = d.paging && d.paging.next && d.paging.next.after; if (!after) break;
  }
  return out;
}
let PROPS;
async function contactProps() { if (!PROPS) PROPS = (await hs("/crm/v3/properties/contacts")).results; return PROPS; }
async function leadAdContacts(conv, since) {
  const ids = new Map(), sinceMs = String(Date.parse(since + "T00:00:00Z"));
  for (const [prop, date] of [["first_conversion_event_name", "createdate"], ["recent_conversion_event_name", "recent_conversion_date"]]) {
    // Search is capped at 10k per query; walk it in date order in 9k slices.
    let from = sinceMs;
    for (let slice = 0; slice < 10; slice++) {
      let after, last = null, got = 0;
      for (let p = 0; p < 100; p++) {
        const d = await hs("/crm/v3/objects/contacts/search", { filterGroups: [{ filters: [{ propertyName: prop, operator: "CONTAINS_TOKEN", value: `*${conv}*` }, { propertyName: date, operator: "GTE", value: from }] }], sorts: [{ propertyName: date, direction: "ASCENDING" }], properties: [date], limit: 100, ...(after ? { after } : {}) });
        for (const c of d.results || []) { ids.set(c.id, Math.min(ids.get(c.id) ?? Infinity, Date.parse(c.properties[date] || c.createdAt))); last = c.properties[date]; got++; }
        after = d.paging && d.paging.next && d.paging.next.after; if (!after || got >= 9000) break;
        await sleep(110);
      }
      if (got < 9000 || !last) break;
      from = String(Date.parse(last));
    }
  }
  return ids; // id -> first time seen in the window
}
async function readContacts(ids, props) {
  const out = []; const list = [...ids];
  for (let i = 0; i < list.length; i += 100) {
    const d = await hs("/crm/v3/objects/contacts/batch/read", { inputs: list.slice(i, i + 100).map((id) => ({ id })), properties: props });
    out.push(...d.results.map((r) => r.properties)); await sleep(110);
  }
  return out;
}

// ---- Helpers ----
const num = (s) => { const m = String(s || "").replace(/,/g, "").match(/-?£?\s*(-?\d+(?:\.\d+)?)/); return m ? Number(m[1]) * (/^\s*-/.test(String(s)) ? -1 : 1) * (m[1].startsWith("-") ? 1 : 1) : null; };
const money = (s) => { const t = String(s || "").replace(/,/g, ""); const m = t.match(/(-)?£\s*(\d+(?:\.\d+)?)/); if (!m) return null; let v = Number(m[2]) * (m[1] ? -1 : 1); if (/a year/i.test(t)) v = v; return v; };
const perMonth = (s) => { const v = money(s); if (v == null) return null; return /a year/i.test(s) ? v / 12 : v; };
const perYear = (s) => { const v = money(s); if (v == null) return null; return /a month/i.test(s) ? v * 12 : v; };
const parseMsg = (m) => { const o = {}; for (const line of String(m || "").split("\n")) { const i = line.indexOf(":"); if (i > 0) { const k = line.slice(0, i).trim(); if (!(k in o)) o[k] = line.slice(i + 1).trim(); } } return o; };
const median = (a) => { const s = a.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = (a) => { const s = a.filter((x) => x != null && isFinite(x)); return s.length ? s.reduce((x, y) => x + y, 0) / s.length : null; };
const quant = (a, q) => { const s = a.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : null; };
const gbp = (v, dp = 0) => v == null ? "–" : (v < 0 ? "-" : "") + "£" + Math.abs(v).toLocaleString("en-GB", { minimumFractionDigits: dp, maximumFractionDigits: dp });
const pct = (a, b) => b ? Math.round((a / b) * 100) : 0;
const cut = (s, n) => (s = String(s)).length > n ? s.slice(0, n - 1).trimEnd() + "…" : s;
const pretty = (s) => String(s).replace(/^_+|_+$/g, "").replace(/_/g, " ").replace(/\s+/g, " ").replace(/^./, (c) => c.toUpperCase());
const count = (vals, opts = {}) => { const c = new Map(); for (const v of vals) { if (v == null || v === "" || /^\*?redacted\*?$/i.test(String(v))) continue; for (const x of opts.multi ? String(v).split(";") : [v]) { const k = opts.map ? opts.map(x) : x; if (k == null || k === "") continue; c.set(k, (c.get(k) || 0) + 1); } } let rows = [...c.entries()]; if (opts.order) rows.sort((a, b) => opts.order.indexOf(a[0]) - opts.order.indexOf(b[0])); else rows.sort((a, b) => b[1] - a[1]); if (opts.top && rows.length > opts.top) { const rest = rows.slice(opts.top).reduce((n, r) => n + r[1], 0); rows = rows.slice(0, opts.top).concat([["Other", rest]]); } return rows; };
const bars = (title, rows, sub, opts = {}) => ({ type: "bars", title, sub, rows, total: opts.total ?? rows.reduce((n, r) => n + r[1], 0), unit: opts.unit || "people" });
const hist = (title, vals, edges, fmt, sub, opts = {}) => { const v = vals.filter((x) => x != null && isFinite(x)); const bins = edges.slice(0, -1).map((lo, i) => { const hi = edges[i + 1]; return [lo === -Infinity ? `Under ${fmt(hi)}` : `${fmt(lo)}${hi === Infinity ? "+" : `–${fmt(hi)}`}`, v.filter((x) => x >= lo && (x < hi || (hi === Infinity))).length]; }); return { type: "hist", title, sub, bins, n: v.length, median: median(v), mean: mean(v), fmt: opts.fmtName || "gbp", unit: opts.unit || "people" }; };
const area = (pc) => { const m = String(pc || "").toUpperCase().replace(/\s+/g, "").match(/^([A-Z]{1,2})\d/); return m ? m[1] : null; };
const AREA = { B: "Birmingham", M: "Manchester", L: "Liverpool", LS: "Leeds", S: "Sheffield", NG: "Nottingham", LE: "Leicester", BS: "Bristol", CF: "Cardiff", G: "Glasgow", EH: "Edinburgh", NE: "Newcastle", E: "London E", N: "London N", NW: "London NW", SE: "London SE", SW: "London SW", W: "London W", WC: "London WC", EC: "London EC", CR: "Croydon", BR: "Bromley", RM: "Romford", IG: "Ilford", HA: "Harrow", UB: "Southall", TW: "Twickenham", KT: "Kingston", SM: "Sutton", EN: "Enfield", DA: "Dartford", WD: "Watford", AL: "St Albans", SL: "Slough", RG: "Reading", OX: "Oxford", MK: "Milton Keynes", LU: "Luton", CB: "Cambridge", CM: "Chelmsford", SS: "Southend", CO: "Colchester", IP: "Ipswich", NR: "Norwich", PE: "Peterborough", NN: "Northampton", CV: "Coventry", WV: "Wolverhampton", WS: "Walsall", DY: "Dudley", ST: "Stoke", DE: "Derby", WR: "Worcester", GL: "Gloucester", BA: "Bath", SN: "Swindon", SP: "Salisbury", SO: "Southampton", PO: "Portsmouth", BH: "Bournemouth", DT: "Dorchester", EX: "Exeter", PL: "Plymouth", TQ: "Torquay", TR: "Truro", TA: "Taunton", BN: "Brighton", RH: "Redhill", GU: "Guildford", ME: "Medway", CT: "Canterbury", TN: "Tonbridge", HP: "Hemel Hempstead", SG: "Stevenage", CH: "Chester", WA: "Warrington", WN: "Wigan", BL: "Bolton", OL: "Oldham", SK: "Stockport", PR: "Preston", BB: "Blackburn", FY: "Blackpool", LA: "Lancaster", CA: "Carlisle", BD: "Bradford", HX: "Halifax", HD: "Huddersfield", WF: "Wakefield", HG: "Harrogate", YO: "York", HU: "Hull", DN: "Doncaster", LN: "Lincoln", DH: "Durham", SR: "Sunderland", TS: "Teesside", DL: "Darlington", NP: "Newport", SA: "Swansea", LL: "Llandudno", SY: "Shrewsbury", TF: "Telford", HR: "Hereford", AB: "Aberdeen", DD: "Dundee", PA: "Paisley", KA: "Kilmarnock", ML: "Motherwell", FK: "Falkirk", KY: "Kirkcaldy", BT: "Belfast" };
const areaLabel = (a) => AREA[a] ? `${AREA[a]} (${a})` : a;
const weekly = (times) => { const c = new Map(); for (const t of times) { const d = new Date(t); const day = (d.getUTCDay() + 1) % 7; d.setUTCDate(d.getUTCDate() - day); const k = d.toISOString().slice(0, 10); c.set(k, (c.get(k) || 0) + 1); } return { type: "weekly", title: "Submissions by week", sub: "Weeks run Sat – Fri.", rows: [...c.entries()].sort() }; };

// ---- Analyses ----
// Landlord costs (CALC, S5, Unprofitable): what they pay a letting agent now, per property, and the lettings-only
// price that would beat it 50 / 60 / 70 / 80% of the time — the CALC artifact's method, for each calculator form.
function landlordCosts(rows, f) {
  const L = rows.map(({ m }) => {
    const props = num(m["Number of properties"] ?? m["Properties"]) || Object.keys(m).filter((k) => /^Property \d+( rent)?$/.test(k)).length || null;
    const rents = Object.keys(m).filter((k) => /^Property \d+( rent)?$/.test(k)).map((k) => perMonth(m[k])).filter((x) => x != null && x > 0);
    const totalRent = perMonth(m["Total rent"] ?? m["Total"]) ?? (rents.length ? rents.reduce((a, b) => a + b, 0) : null);
    const agentTxt = m["Letting agent"] ?? m["Letting agent fee"] ?? "";
    let agent = null, agentType = "none", pctFee = null;
    if (/none|no letting agent|^no$/i.test(agentTxt) || !agentTxt) agentType = "none";
    else if (/%/.test(agentTxt)) { agentType = "percent"; pctFee = num(agentTxt); const own = perMonth(m["Letting agent cost"]); agent = own ?? (totalRent && pctFee ? totalRent * pctFee / 100 * 1.2 : null); }
    else { agentType = "fixed"; agent = perMonth(agentTxt); }
    const perProp = agent != null && props ? agent / props : null;
    const suspicious = agentType === "fixed" && agent != null && agent < 20 && props >= 3;
    return { props, rents, totalRent, agentType, pctFee, agent, perProp: suspicious ? null : perProp, rentPerProp: totalRent && props ? totalRent / props : null,
      accountant: /^none|^no$/i.test(m["Accountant"] || "") ? 0 : perYear(m["Accountant"]), insurance: /^none|^no$/i.test(m["Landlord insurance"] || "") ? 0 : perYear(m["Landlord insurance"]), software: perYear(m["Software"]), ltd: m["Has a limited company set up"], reason: m["Reason"],
      plan: m["Best plan"] || (m["Best fit"] || "").split(" ")[0] || null, saving: money(m["Saving each year"] ?? m["Result"] ?? m["Saving"]), result: m["Result"], lead: m["LEAD"], paysNow: perYear(m["Total they pay"] ?? m["Pays now"] ?? m["Pays now for what a plan replaces"]) };
  });
  const withAgent = L.filter((x) => x.perProp != null && x.perProp > 0);
  const costs = withAgent.map((x) => x.perProp).sort((a, b) => a - b);
  const pctEq = withAgent.filter((x) => x.rentPerProp).map((x) => x.perProp / (x.rentPerProp * 1.2) * 100);
  const pricePoint = (t) => { if (!costs.length) return null; let best = null; for (let p = 1; p <= 1000; p++) { const share = costs.filter((c) => c > p).length / costs.length; if (share >= t) best = p; else break; } return best; };
  const pctPoint = (t) => { if (!pctEq.length) return null; let best = null; for (let p = 0.1; p <= 30; p = Math.round((p + 0.1) * 10) / 10) { const share = pctEq.filter((c) => c > p).length / pctEq.length; if (share >= t) best = p; else break; } return best; };
  const targets = [0.5, 0.6, 0.7, 0.8];
  const points = targets.map((t) => { const p = pricePoint(t); return { t, inc: p, ex: p != null ? Math.floor(p / 1.2) : null, beats: p != null ? pct(costs.filter((c) => c > p).length, costs.length) : null, pctRent: pctPoint(t) }; });
  const curve = []; for (let p = 5; p <= Math.min(400, Math.ceil((quant(costs, 0.97) || 100) / 5) * 5); p += 5) curve.push([p, costs.length ? Math.round(costs.filter((c) => c > p).length / costs.length * 100) : 0]);
  const p80 = points[3], p50 = points[0];
  const sections = [];
  if (costs.length >= 5) sections.push({ title: "Optimum lettings-only price", sub: `The highest price per property per month (incl. VAT) that would still be cheaper than their current letting agent for at least the target share of the ${costs.length} landlords who told us what their agent charges. Their monthly agent cost is divided by their number of properties.`,
    blocks: [{ type: "stats", items: points.map((p) => ({ label: `Cheaper ${Math.round(p.t * 100)}% of the time`, value: gbp(p.inc), note: `per property / month incl. VAT (${gbp(p.ex)} + VAT)${p.pctRent != null ? ` · or ${p.pctRent}% of rent + VAT` : ""}`, hi: p.t === 0.8 })) },
      { type: "curve", title: "How often we'd be cheaper at each flat price", sub: "Share of agent-using landlords whose current cost per property is above each price. Dots mark the 50 / 60 / 70 / 80% price points.", rows: curve, marks: points.filter((p) => p.inc != null).map((p) => [p.inc, Math.round(p.t * 100)]) },
      { type: "table", title: "Price points in full", cols: ["Cheaper than", "£ / property incl. VAT", "£ ex VAT", "Actually beats", "% of rent + VAT"], rows: points.map((p) => [`${Math.round(p.t * 100)}% of landlords`, gbp(p.inc), gbp(p.ex), p.beats != null ? p.beats + "%" : "–", p.pctRent != null ? p.pctRent + "%" : "–"]) }] });
  sections.push({ title: "What landlords pay their letting agent now", sub: `Monthly agent cost per property, incl. VAT, for the ${costs.length} landlords using an agent.${median(L.filter((x) => x.pctFee).map((x) => x.pctFee)) ? ` Median headline fee ${median(L.filter((x) => x.pctFee).map((x) => x.pctFee))}% + VAT.` : ""}`,
    blocks: [{ type: "stats", items: [{ label: "Use a letting agent", value: pct(L.filter((x) => x.agentType !== "none").length, L.length) + "%", note: `${L.filter((x) => x.agentType !== "none").length} of ${L.length}` }, { label: "Median agent cost / property", value: gbp(median(costs)), note: "a month, incl. VAT" }, { label: "Percentage agents", value: String(L.filter((x) => x.agentType === "percent").length), note: `fixed fee: ${L.filter((x) => x.agentType === "fixed").length}` }, { label: "Median paid now (all costs)", value: gbp(median(L.map((x) => x.paysNow))), note: "a year, what a plan would replace" }] },
      hist("Agent cost per property per month", costs, [0, 50, 75, 100, 125, 150, 200, 300, Infinity], (x) => "£" + x, "incl. VAT"),
      bars("Letting agent", count(L.map((x) => x.agentType), { map: (t) => ({ none: "No letting agent", percent: "% of rent", fixed: "Fixed fee" })[t], order: ["% of rent", "Fixed fee", "No letting agent"] }))] });
  const rentAll = L.flatMap((x) => x.rents);
  sections.push({ title: "Portfolios and rents", sub: `${rentAll.length} properties across ${L.length} landlords.`,
    blocks: [{ type: "stats", items: [{ label: "Median rent", value: gbp(median(rentAll)), note: `mean ${gbp(mean(rentAll))} a month` }, { label: "Own one property", value: pct(L.filter((x) => x.props === 1).length, L.length) + "%", note: `mean ${(mean(L.map((x) => x.props)) || 0).toFixed(1)} properties` }, { label: "Median total rent", value: gbp(median(L.map((x) => x.totalRent))), note: "a month, whole portfolio" }] },
      hist("Monthly rent per property", rentAll, [0, 600, 800, 1000, 1250, 1500, 2000, 3000, Infinity], (x) => x >= 1000 ? `£${x / 1000}k` : "£" + x, "", { unit: "properties" }),
      bars("Number of properties owned", count(L.map((x) => x.props), { map: (p) => p == null ? null : p >= 5 ? "5+" : String(p), order: ["1", "2", "3", "4", "5+"] }))] });
  const other = [];
  if (L.some((x) => x.accountant != null)) other.push(bars("Accountant", count(L.map((x) => x.accountant), { map: (v) => v === 0 ? "None" : v < 600 ? "Under £600 a year" : v < 1200 ? "£600–£1,200" : v < 2400 ? "£1,200–£2,400" : "£2,400+", order: ["None", "Under £600 a year", "£600–£1,200", "£1,200–£2,400", "£2,400+"] })));
  if (L.some((x) => x.ltd)) other.push(bars("Has a limited company", count(L.map((x) => x.ltd))));
  if (L.some((x) => x.reason)) other.push(bars("Why they used the calculator", count(L.map((x) => x.reason), { top: 6 })));
  if (L.some((x) => x.plan)) other.push(bars("Plan we'd recommend", count(L.map((x) => x.plan))));
  if (L.some((x) => x.lead)) other.push(bars("Lead temperature", count(L.map((x) => x.lead), { order: ["HOT", "WARM", "COLD"] })));
  if (L.some((x) => x.insurance != null)) other.push(bars("Landlord insurance", count(L.map((x) => x.insurance), { map: (v) => v === 0 ? "None" : v < 300 ? "Under £300 a year" : v < 600 ? "£300–£600" : "£600+", order: ["None", "Under £300 a year", "£300–£600", "£600+"] })));
  const sav = L.map((x) => x.saving).filter((x) => x != null);
  if (sav.length >= 5) other.push(hist("Saving we showed them (a year)", sav, [-Infinity, -1000, 0, 500, 1000, 2000, 5000, Infinity], (x) => x === -Infinity ? "Below" : gbp(x), "Negative = they'd pay more with us", {}));
  if (other.length) sections.push({ title: "Other answers", blocks: other });
  const head = costs.length >= 5 ? `To beat landlords' current letting agent 80% of the time, a lettings-only price needs to be ${gbp(p80.inc)} per property per month or less (incl. VAT). At ${gbp(p50.inc)} we'd be cheaper about half the time.` : `${L.length} landlords; median rent ${gbp(median(rentAll))} a month; ${pct(L.filter((x) => x.agentType !== "none").length, L.length)}% use a letting agent.`;
  const notes = ["Source: every submission of the form since it went live, with the calculator's inputs parsed from the Message field into anonymised figures (no names, emails or postcodes kept).", "Percentage agents: the calculator's own letting agent cost where it gives one, else total rent × % + VAT. Fixed-fee agents: the fee as entered, treated as the total for all their properties (we can't tell whether it includes VAT).", "Fixed fees under £20 a month for 3+ properties look like percentages typed as pounds and are left out of the pricing.", "Landlords with no letting agent are left out of the pricing: there's no agent price to beat.", costs.length < 70 ? `Small sample (${costs.length} agent-using landlords): treat each price point as roughly ±£5–10.` : null, "Calculator users skew towards people shopping around. Internal pricing analysis, not customer-facing."].filter(Boolean);
  return { headline: head, sections, notes, kpis: costs.length >= 5 ? [{ label: "Beat agent 80% of the time", value: gbp(p80.inc) }, { label: "Median agent cost / property", value: gbp(median(costs)) }] : [{ label: "Median rent", value: gbp(median(rentAll)) }] };
}
function rents(rows) {
  const L = rows.map(({ m }) => { const r = Object.keys(m).filter((k) => /^Property \d+$/.test(k)).map((k) => perMonth(m[k])).filter((x) => x > 0); return { r, props: r.length || null, total: perMonth(m["Total"]) ?? (r.length ? r.reduce((a, b) => a + b, 0) : null) }; });
  const all = L.flatMap((x) => x.r);
  return { headline: `${L.length} landlords with ${all.length} properties; median rent ${gbp(median(all))} a month, median portfolio rent ${gbp(median(L.map((x) => x.total)))} a month.`, kpis: [{ label: "Median rent / property", value: gbp(median(all)) }, { label: "Mean properties", value: (mean(L.map((x) => x.props)) || 0).toFixed(1) }],
    sections: [{ title: "Portfolios and rents", blocks: [{ type: "stats", items: [{ label: "Median rent", value: gbp(median(all)), note: "per property a month" }, { label: "Median portfolio rent", value: gbp(median(L.map((x) => x.total))), note: "a month" }, { label: "Own one property", value: pct(L.filter((x) => x.props === 1).length, L.length) + "%", note: `mean ${(mean(L.map((x) => x.props)) || 0).toFixed(1)}` }] },
      hist("Monthly rent per property", all, [0, 600, 800, 1000, 1250, 1500, 2000, 3000, Infinity], (x) => x >= 1000 ? `£${x / 1000}k` : "£" + x, "", { unit: "properties" }),
      bars("Number of properties", count(L.map((x) => x.props), { map: (p) => p == null ? null : p >= 5 ? "5+" : String(p), order: ["1", "2", "3", "4", "5+"] })),
      hist("Total portfolio rent a month", L.map((x) => x.total), [0, 1000, 2000, 3000, 5000, 10000, Infinity], (x) => x >= 1000 ? `£${x / 1000}k` : "£" + x, "")] }],
    notes: ["Source: every submission since the form went live; rents parsed from the Message field into anonymised figures."] };
}
function consult(rows) {
  const M = rows.map((r) => r.m), blocks = [];
  if (M.some((m) => m["LEAD"])) blocks.push(bars("Lead temperature", count(M.map((m) => m["LEAD"]), { order: ["HOT", "WARM", "COLD"] })));
  if (M.some((m) => m["Calendar offered"])) blocks.push(bars("Calendar offered", count(M.map((m) => m["Calendar offered"]), { map: (v) => v.split(/[(,]/)[0].trim() + (/\(/.test(v) ? " (" + v.split("(")[1].split(")")[0] + ")" : "") })));
  const hands = M.map((m) => m["Fully hands-off"] ? "Fully hands-off" : m["Mostly hands-off"] ? "Mostly hands-off" : m["Hands-on"] ? "Hands-on" : null);
  if (hands.some(Boolean)) blocks.push(bars("How hands-off they want to be", count(hands)));
  if (M.some((m) => m["BTL consult"])) blocks.push(bars("Consult type", count(M.map((m) => m["BTL consult"]), { map: (v) => pretty(v.split("(")[0]) })));
  const hot = M.filter((m) => m["LEAD"] === "HOT").length;
  return { headline: M.some((m) => m["LEAD"]) ? `${M.length} people asked for a free consult; ${pct(hot, M.length)}% came through as HOT leads.` : `${M.length} people asked for a free consult.`, kpis: [{ label: "HOT leads", value: pct(hot, M.length) + "%" }],
    sections: [{ title: "What they told us", blocks }], notes: ["Source: every submission since the form went live, read from the Message field. This form asks few questions, so there's less to analyse."] };
}
function ltd(rows) {
  const M = rows.map((r) => r.m);
  const tax = M.map((m) => { const t = m["Tax a year"] || ""; const p = money((t.match(/personal (£[\d,]+)/) || [])[1]), c = money((t.match(/company (£[\d,]+)/) || [])[1]); return p != null && c != null ? p - c : null; });
  const prio = M.map((m) => m["CALL BACK PRIORITY"] ? m["CALL BACK PRIORITY"].split("(")[0].trim() : m["HOT LEAD"] ? "HOT" : m["CALL BACK"] ? "Not requested" : null);
  const better = M.filter((m) => /limited company looks better/i.test(m["Result"] || "")).length;
  return { headline: `${pct(better, M.length)}% of the ${M.length} people who ran it were told a limited company looks better; the median would save ${gbp(median(tax.filter((x) => x > 0)))} a year in tax that way.`, kpis: [{ label: "Ltd looks better", value: pct(better, M.length) + "%" }, { label: "Median tax saving (ltd)", value: gbp(median(tax.filter((x) => x > 0))) }],
    sections: [{ title: "What the calculator told them", blocks: [bars("Result", count(M.map((m) => m["Result"]))), hist("Tax saved a year with a company (personal − company)", tax, [-Infinity, 0, 500, 1000, 2000, 5000, Infinity], (x) => x === -Infinity ? "Worse" : gbp(x), "Negative = personal ownership is cheaper")] },
      { title: "How ready they are", blocks: [bars("Call back priority", count(prio, { order: ["HOT", "WARM", "LOW", "Not requested"] })), bars("Hot lead type", count(M.map((m) => m["HOT LEAD"]), { map: (v) => pretty(v.split(",").slice(0, 2).join(",").toLowerCase()) })), bars("Booking calendar shown", count(M.map((m) => m["BOOKING"] ? "Calendar shown" : "Not shown")))] }],
    notes: ["Source: every submission since the form went live, read from the Message field (anonymised).", "Tax saving = the calculator's personal tax minus company tax, a year."] };
}
function budget(rows) {
  const M = rows.map((r) => r.m);
  const combo = M.map((m) => Object.keys(m).find((k) => (k.match(/\|/g) || []).length >= 2));
  const part = (i) => combo.map((c) => c ? c.split("|")[i]?.trim() : null);
  const prio = M.map((m) => m["CALL BACK PRIORITY"] ? m["CALL BACK PRIORITY"].split("(")[0].trim() : m["HOT LEAD"] ? "HOT" : m["CALL BACK"] ? "Not requested" : null);
  const setup = M.map((m) => m["Setup"] || "");
  const top = count(M.map((m) => (m["Best match"] || "").split(",")[0].trim()));
  return { headline: `${M.length} people ran the budget tool. Most-matched development: ${top[0] ? `${top[0][0]} (${pct(top[0][1], M.length)}%)` : "–"}. ${pct(setup.filter((s) => /limited/i.test(s)).length, M.length)}% were pointed to a limited company setup.`, kpis: [{ label: "Top match", value: top[0] ? top[0][0] : "–" }, { label: "HOT", value: pct(prio.filter((p) => p === "HOT").length, M.length) + "%" }],
    sections: [{ title: "Who they are", blocks: [bars("When they want to buy", count(part(0).filter(Boolean))), bars("Experience", count(part(1).filter(Boolean))), bars("Where they live", count(part(2).filter(Boolean)))] },
      { title: "What we recommended", blocks: [bars("Best-match development", count(M.map((m) => (m["Best match"] || "").split(",")[0].trim()), { top: 8 })), bars("Management", count(setup.map((s) => /fully managed/i.test(s) ? "Fully managed (Complete)" : /self-managed/i.test(s) ? "Self-managed (Core)" : null))), bars("Ownership", count(setup.map((s) => /limited/i.test(s) ? "Limited company" : /personal/i.test(s) ? "Personal name" : null)))] },
      { title: "How ready they are", blocks: [bars("Call back priority", count(prio, { order: ["HOT", "WARM", "LOW", "Not requested"] }))] }],
    notes: ["Source: every submission since the form went live, read from the Message field (anonymised).", "Timeline / experience / location come from the answer line the tool writes (e.g. \"In the next 3 to 6 months | First buy-to-let | UK based\")."] };
}
function fields(rows, f) {
  const V = rows.map((r) => r.v);
  const skip = /email|name|phone|post_?code|utm_|consent|privacy|lifecyclestage|message|additional/i;
  const keys = [...new Set(V.flatMap((v) => Object.keys(v)))].filter((k) => !skip.test(k));
  const blocks = keys.map((k) => bars(pretty(k).replace(/\s+$/, "?").replace(/\?\?$/, "?"), count(V.map((v) => v[k]), { top: 8 }))).filter((b) => b.rows.length && b.total >= rows.length * 0.25);
  return { headline: `${rows.length} enquiries. ${blocks[0] ? `${blocks[0].title.replace(/\?$/, "")}: ${blocks[0].rows[0][0]} (${pct(blocks[0].rows[0][1], blocks[0].total)}%).` : ""}`, kpis: blocks.slice(0, 2).map((b) => ({ label: cut(b.title.replace(/\?$/, ""), 30), value: cut(b.rows[0][0], 24) })), sections: [{ title: "What they told us", blocks }], notes: ["Source: every submission since the form went live (the form's own fields)."] };
}
async function leadAd(f) {
  const ids = await leadAdContacts(f.conv, f.since);
  const props = await contactProps();
  const Q = /^(what|when|where|how|do_you|are_you|whats|which|if_yes|budget|is_|have_you|would_you)/i;
  const cand = props.filter((p) => Q.test(p.name) && !/email|phone|name|address|zip|post/i.test(p.name));
  const recs = await readContacts(ids.keys(), cand.map((p) => p.name));
  const n = recs.length, blocks = [];
  for (const p of cand) {
    const vals = recs.map((r) => r[p.name]).filter((v) => v != null && v !== "");
    if (vals.length < Math.max(5, n * 0.15)) continue;
    const opt = Object.fromEntries((p.options || []).map((o) => [o.value, o.label]));
    const rows = count(vals, { multi: p.fieldType === "checkbox" || /;/.test(vals.join("")), map: (v) => opt[v] || pretty(v), top: 8 });
    if (rows.length > 12 || rows.length < 2) continue;
    blocks.push({ ...bars(p.label.replace(/\s+$/, ""), rows), total: vals.length, sub: `${vals.length} of ${n} answered (${pct(vals.length, n)}%)` });
  }
  blocks.sort((a, b) => b.total - a.total);
  const top = blocks.slice(0, 14);
  return { n, times: [...ids.values()], result: { headline: `${n.toLocaleString()} leads from ${f.form}${top[0] ? `. ${top[0].title.replace(/\?$/, "")}: ${top[0].rows[0][0]} (${pct(top[0].rows[0][1], top[0].total)}%)` : ""}.`, kpis: top.slice(0, 2).map((b) => ({ label: cut(b.title.replace(/\?$/, ""), 30), value: cut(b.rows[0][0], 24) })),
    sections: [{ title: "What they told us", sub: (top.length <= 2 ? `This lead ad asks ${top.length === 1 ? "one question" : "two questions"}, so there is less to break down. ` : "") + "Meta lead-ad answers are saved on the HubSpot contact. Each question below was answered by enough of these leads to be worth showing (the share who answered is under each title).", blocks: top }],
    notes: [`Source: HubSpot contacts whose first or latest conversion was the ${f.conv} lead ad, since ${f.since}.`, "Contacts keep their latest answer, so someone who filled in another form later may show that form's answer instead.", "No names, emails, phone numbers or postcodes are kept — counts only."] } };
}

// ---- Build ----
const report = (f, base, n, times, extra = {}) => ({ id: `${f.key}-${TODAY}`, key: f.key, title: f.title, grp: f.grp, form: f.form, createdAt: new Date().toISOString(), since: f.since, n, firstAt: times.length ? new Date(Math.min(...times)).toISOString().slice(0, 10) : null, lastAt: times.length ? new Date(Math.max(...times)).toISOString().slice(0, 10) : null, ...base, ...extra });
const out = [];
for (const f of FORMS) {
  if (ONLY.length && !ONLY.includes(f.key)) continue;
  process.stdout.write(`${f.key}… `);
  try {
    if (f.kind === "leadad") { const r = await leadAd(f); const rep = report(f, r.result, r.n, r.times); rep.sections.push({ title: "When they came in", blocks: [weekly(r.times)] }); out.push(rep); console.log(r.n); continue; }
    const subs = []; for (const g of f.guids) subs.push(...await submissions(g, Date.parse(f.since + "T00:00:00Z")));
    // One row per person (latest submission), matched on email in memory only.
    const by = new Map(); for (const s of subs.sort((a, b) => a.at - b.at)) by.set((s.v.email || "").toLowerCase() || Math.random(), s);
    const rows = [...by.values()].map((s) => ({ ...s, m: parseMsg(s.v.message) }));
    const fn = { landlordCosts, rents, consult, ltd, budget, fields }[f.analysis];
    const base = fn(rows, f);
    const allAreas = count(rows.map((r) => area(r.v.post_code || r.m["Postcode"])), { map: areaLabel }), withPc = allAreas.reduce((n, r) => n + r[1], 0);
    const areas = allAreas.slice(0, 15), restN = withPc - areas.reduce((n, r) => n + r[1], 0);
    base.sections.push({ title: "Where and when", blocks: [weekly(rows.map((r) => r.at)), ...(areas.length > 1 ? [{ ...bars("Postcode area — top 15", areas, `By postcode area (the letters at the start). ${restN ? `The other ${pct(restN, withPc)}% are spread over ${allAreas.length - 15} more areas. ` : ""}Full postcodes are not kept.`), total: withPc }] : [])] });
    out.push(report(f, base, rows.length, rows.map((r) => r.at), { submissions: subs.length }));
    console.log(`${rows.length} people (${subs.length} submissions)`);
  } catch (e) { console.log("FAILED", e.message); }
}
// All-forms overview.
if (!ONLY.length) {
  const tot = out.reduce((n, r) => n + r.n, 0);
  out.push({ id: `overview-${TODAY}`, key: "overview", title: "All forms — overview", grp: "All", form: `${out.length} forms`, createdAt: new Date().toISOString(), n: tot,
    headline: `${tot.toLocaleString()} people across ${out.length} lead forms. Largest: ${[...out].sort((a, b) => b.n - a.n).slice(0, 3).map((r) => `${r.title} (${r.n.toLocaleString()})`).join(", ")}.`, kpis: [{ label: "People", value: tot.toLocaleString() }, { label: "Forms", value: String(out.length) }],
    sections: [{ title: "People per form", blocks: [bars("Platform", out.filter((r) => r.grp === "Platform").map((r) => [r.title, r.n]).sort((a, b) => b[1] - a[1])), bars("Property", out.filter((r) => r.grp === "Property").map((r) => [r.title, r.n]).sort((a, b) => b[1] - a[1]))] },
      { title: "Headlines", blocks: [{ type: "table", title: "One line per form", cols: ["Form", "People", "Headline"], rows: out.map((r) => [r.title, r.n.toLocaleString(), r.headline]) }] }],
    notes: ["Each form has its own file with the full analysis."] });
}
console.log(`\n${out.length} reports`);
if (DRY) { for (const r of out) { console.log(`- ${r.title}: ${r.headline}`); for (const sct of r.sections) for (const b of sct.blocks) if (b.title) console.log(`     · ${b.title} (${b.total ?? b.n ?? ""})`); } process.exit(0); }
// Save: each report under files:<id>, plus files:index (every version, newest first).
const dir = mkdtempSync(join(tmpdir(), "files-"));
const kv = (args) => execFileSync("npx", ["-y", "wrangler@3.114.0", "kv", "key", ...args, "--namespace-id", REMOTE ? KV_ID : "SPEND_KV", ...(REMOTE ? ["--remote"] : ["--local"])], { cwd: ROOT, env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: ACCOUNT }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
let index = []; try { index = JSON.parse(kv(["get", "files:index"])); } catch (_) {}
for (const r of out) {
  const p = join(dir, r.id + ".json"); writeFileSync(p, JSON.stringify(r));
  kv(["put", `files:${r.id}`, "--path", p]);
  index = index.filter((x) => x.id !== r.id);
  index.push({ id: r.id, key: r.key, title: r.title, grp: r.grp, form: r.form, createdAt: r.createdAt, n: r.n, headline: r.headline, kpis: r.kpis, firstAt: r.firstAt || null, lastAt: r.lastAt || null });
}
index.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
const ip = join(dir, "index.json"); writeFileSync(ip, JSON.stringify(index)); kv(["put", "files:index", "--path", ip]);
console.log(`saved to ${REMOTE ? "PRODUCTION" : "local"} KV: ${out.length} reports, index has ${index.length}`);
