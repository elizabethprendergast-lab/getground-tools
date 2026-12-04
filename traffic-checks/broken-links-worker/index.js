// Daily broken-link check for getground.co.uk.
//
// The site is a single-page app, so every URL returns "200 OK" even when the
// page doesn't exist (the 404 is drawn in the browser). So instead of checking
// status codes, we read the site's own list of pages (its router, in the live
// JS bundle) and check every link that brings people in against it:
//   - live Google Ads (ads, sitelinks, Performance Max)
//   - live Meta ads
//   - HubSpot marketing emails: live automated ones + any sent in the last 14 days
//   - Beth's key landing pages
// Broken ones are posted to Slack (#beth-traffic-checks) via SLACK_WEBHOOK_URL.
//
// Runs as a Cloudflare Worker on Beth's own Cloudflare account (weekdays 07:30 UTC).
// Keys are Worker secrets there, never in this (public) repo.
// Local test: node traffic-checks/broken-links-worker/run-local.mjs --dry
// Env: GOOGLE_ADS_CLIENT_ID, GOOGLE_ADS_CLIENT_SECRET, GOOGLE_ADS_DEVELOPER_TOKEN,
//      GOOGLE_ADS_LOGIN_CUSTOMER_ID, GOOGLE_ADS_REFRESH_TOKEN, META_ADS_ACCESS_TOKEN,
//      META_ADS_ACCOUNT_IDS, HUBSPOT_ACCESS_TOKEN, SLACK_WEBHOOK_URL
// Optional: RESEND_API_KEY, REPORT_FROM, REPORT_TO (email fallback if no Slack webhook), RUN_KEY (manual run).

const SITE = 'https://www.getground.co.uk';
const KEY_PAGES = [
  '/property-landing', '/landlord-savings-v3', '/resources/tools/mortgage-fact-find',
  '/ltd-company-quiz', '/property-match-quiz',
];
const GADS_VERSION = 'v25'; // Google retires versions ~yearly; bump if Slack says Google Ads couldn't be checked
const META_VERSION = 'v21.0';
let ENV = {};
let errors = [];

// ---------- 1. The site's real pages ----------
async function loadRoutes() {
  const html = await (await fetch(SITE + '/')).text();
  const src = html.match(/src="(\/assets\/js\/index-[^"]+\.js)"/)?.[1];
  if (!src) throw new Error('could not find site bundle');
  const js = await (await fetch(SITE + src)).text();
  const exact = new Set();
  const patterns = [];
  for (const [, p] of js.matchAll(/path:"(\/[^"]*)"/g)) {
    if (p.includes(':')) {
      patterns.push(new RegExp('^' + p.replace(/:[^/]+/g, '[^/]+') + '/?$'));
    } else exact.add(norm(p));
  }
  // Redirects the site handles itself ({from:"/old",to:"/new"}) aren't broken.
  for (const [, p] of js.matchAll(/from:"(\/[^"]*)"/g)) exact.add(norm(p));
  if (exact.size < 100) throw new Error(`only ${exact.size} routes found, bundle format may have changed`);
  return { exact, patterns };
}
const norm = (p) => (p.length > 1 ? p.replace(/\/+$/, '') : p).toLowerCase();
const isValid = (routes, path) =>
  routes.exact.has(norm(path)) || routes.patterns.some((r) => r.test(path));

// Pull every getground.co.uk marketing-site link out of any JSON/HTML blob.
const LINK_RE = /https?:\/\/(?:www\.)?getground\.co\.uk(\/[^"'\s<>\\)]*)?/gi;
function extractPaths(text) {
  const out = new Set();
  for (const m of text.matchAll(LINK_RE)) {
    let p = (m[1] || '/').split(/[?#]/)[0];
    try { p = decodeURIComponent(p); } catch {}
    if (/\.(png|jpe?g|gif|svg|webp|pdf|ico|css|js|xml|txt)$/i.test(p)) continue;
    if (p.startsWith('/assets/') || p.startsWith('/hubfs/') || p.startsWith('/hs-fs/')) continue;
    if (p.includes('{{') || p.includes('%7B')) continue; // template placeholders
    out.add(p || '/');
  }
  return out;
}

// ---------- 2. Where links come from ----------
async function googleAds() {
  const found = []; // {path, where}
  const tok = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: ENV.GOOGLE_ADS_CLIENT_ID, client_secret: ENV.GOOGLE_ADS_CLIENT_SECRET,
      refresh_token: ENV.GOOGLE_ADS_REFRESH_TOKEN, grant_type: 'refresh_token',
    }),
  }).then((r) => r.json());
  if (!tok.access_token) throw new Error('Google Ads login failed');
  const login = String(ENV.GOOGLE_ADS_LOGIN_CUSTOMER_ID).replace(/-/g, '');
  const q = async (cid, query) => {
    const r = await fetch(`https://googleads.googleapis.com/${GADS_VERSION}/customers/${cid}/googleAds:search`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tok.access_token}`, 'developer-token': ENV.GOOGLE_ADS_DEVELOPER_TOKEN,
        'login-customer-id': login, 'content-type': 'application/json',
      },
      body: JSON.stringify({ query }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(`Google Ads ${r.status}: ${j.error?.message || ''}`.slice(0, 200));
    return j.results || [];
  };
  const clients = await q(login,
    "SELECT customer_client.id, customer_client.descriptive_name FROM customer_client WHERE customer_client.manager = false AND customer_client.status = 'ENABLED'");
  const ids = clients.length ? clients.map((c) => c.customerClient.id) : [login];
  for (const cid of ids) {
    const ads = await q(cid,
      "SELECT campaign.name, ad_group_ad.ad.final_urls FROM ad_group_ad WHERE ad_group_ad.status = 'ENABLED' AND ad_group.status = 'ENABLED' AND campaign.status = 'ENABLED'");
    for (const a of ads) for (const p of extractPaths(JSON.stringify(a.adGroupAd?.ad?.finalUrls || [])))
      found.push({ path: p, where: `Google Ads: ${a.campaign.name}` });
    const groups = await q(cid,
      "SELECT campaign.name, asset_group.final_urls FROM asset_group WHERE asset_group.status = 'ENABLED' AND campaign.status = 'ENABLED'").catch(() => []);
    for (const g of groups) for (const p of extractPaths(JSON.stringify(g.assetGroup?.finalUrls || [])))
      found.push({ path: p, where: `Google Ads: ${g.campaign.name}` });
    const links = await q(cid,
      "SELECT campaign.name, asset.final_urls FROM campaign_asset WHERE campaign_asset.status = 'ENABLED' AND campaign.status = 'ENABLED'").catch(() => []);
    for (const l of links) for (const p of extractPaths(JSON.stringify(l.asset?.finalUrls || [])))
      found.push({ path: p, where: `Google Ads sitelink: ${l.campaign.name}` });
  }
  return found;
}

async function metaAds() {
  const found = [];
  for (const raw of String(ENV.META_ADS_ACCOUNT_IDS || '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const act = raw.startsWith('act_') ? raw : `act_${raw}`;
    let url = `https://graph.facebook.com/${META_VERSION}/${act}/ads?` + new URLSearchParams({
      effective_status: '["ACTIVE"]', limit: '200',
      fields: 'name,campaign{name},creative{object_story_spec,asset_feed_spec,link_url}',
      access_token: ENV.META_ADS_ACCESS_TOKEN,
    });
    while (url) {
      const r = await fetch(url);
      const j = await r.json();
      if (!r.ok) throw new Error(`Meta ${r.status}: ${j.error?.message || ''}`.slice(0, 200));
      for (const ad of j.data || [])
        for (const p of extractPaths(JSON.stringify(ad.creative || {})))
          found.push({ path: p, where: `Meta ad: ${ad.campaign?.name || ad.name}` });
      url = j.paging?.next || null;
    }
  }
  return found;
}

async function hubspotEmails() {
  const found = [];
  const since = Date.now() - 14 * 864e5;
  let after;
  for (let page = 0; page < 30; page++) {
    const u = new URL('https://api.hubapi.com/marketing/v3/emails');
    u.searchParams.set('limit', '100');
    u.searchParams.set('isPublished', 'true');
    u.searchParams.set('includeStats', 'false');
    if (after) u.searchParams.set('after', after);
    const r = await fetch(u, { headers: { Authorization: `Bearer ${ENV.HUBSPOT_ACCESS_TOKEN}` } });
    const j = await r.json();
    if (!r.ok) throw new Error(`HubSpot ${r.status}: ${j.message || ''}`.slice(0, 200));
    for (const e of j.results || []) {
      const live = e.state === 'AUTOMATED' || e.state === 'AUTOMATED_FOR_FORM';
      const recent = e.publishDate && Date.parse(e.publishDate) >= since;
      if (!live && !recent) continue;
      for (const p of extractPaths(JSON.stringify(e.content || {})))
        found.push({ path: p, where: `HubSpot email: ${e.name}`, emailId: e.id });
    }
    after = j.paging?.next?.after;
    if (!after) break;
  }
  return found;
}

// ---------- 3. Run ----------
export async function run(env, { dry = false } = {}) {
ENV = env; errors = [];
async function safe(name, fn) {
  try { return await fn(); } catch (e) { errors.push(`${name}: ${e.message}`); return []; }
}

const routes = await loadRoutes();
const sources = {
  'Key pages': KEY_PAGES.map((path) => ({ path, where: 'Key landing page' })),
  'Google Ads': await safe('Google Ads', googleAds),
  'Meta': await safe('Meta', metaAds),
  'HubSpot': await safe('HubSpot emails', hubspotEmails),
};

const candidates = new Map(); // path -> Set(where)
let checked = 0;
for (const list of Object.values(sources)) for (const { path, where } of list) {
  checked++;
  if (isValid(routes, path)) continue;
  if (!candidates.has(path)) candidates.set(path, new Set());
  candidates.get(path).add(where);
}
// Double-check each one: only count it if the live site serves the app (and so its
// 404 page) for it. Paths handled elsewhere (HubSpot tracking, proxies) are skipped.
const shell = await (await fetch(SITE + '/__broken-link-check-' + Date.now())).text();
const broken = new Map();
for (const [path, wheres] of candidates) {
  const r = await fetch(SITE + encodeURI(path), { redirect: 'manual' });
  const body = r.status === 200 ? await r.text() : '';
  if (body && body.length === shell.length) broken.set(path, wheres);
}
console.log(`routes=${routes.exact.size}+${routes.patterns.length} links=${checked} ` +
  Object.entries(sources).map(([k, v]) => `${k}=${v.length}`).join(' ') +
  ` broken=${broken.size} errors=${errors.length}`);

// ---------- 4. Slack ----------
const lines = [];
for (const [path, wheres] of [...broken].slice(0, 8)) {
  const w = [...wheres];
  lines.push(`*⚠️ Broken link: ${path}*\nShows the 404 page\nWhy: used in ${w.slice(0, 3).join('; ')}${w.length > 3 ? ` +${w.length - 3} more` : ''}`);
}
if (broken.size > 8) lines.push(`+${broken.size - 8} more broken links`);
for (const e of errors) lines.push(`*⏳ Couldn't check ${e.split(':')[0]}*\n${e.slice(e.indexOf(':') + 1).trim()}`);
const text = lines.length ? lines.join('\n\n') : '✅ No broken links';

const summary = { links: checked, broken: broken.size, errors: errors.length };
if (dry) return { ...summary, text };
if (ENV.SLACK_WEBHOOK_URL) {
  const r = await fetch(ENV.SLACK_WEBHOOK_URL, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: `*Broken links check*\n\n${text}` }),
  });
  if (!r.ok) throw new Error(`Slack post failed: ${r.status}`);
  return { ...summary, sent: 'slack' };
}
// No Slack link yet: email Beth instead.
const html = '<div style="font-family:Inter,Arial,sans-serif;font-size:14px;line-height:1.5">' +
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\*(.+?)\*/g, '<b>$1</b>').replace(/\n/g, '<br>') + '</div>';
const r = await fetch('https://api.resend.com/emails', {
  method: 'POST',
  headers: { Authorization: `Bearer ${ENV.RESEND_API_KEY}`, 'content-type': 'application/json' },
  body: JSON.stringify({ from: ENV.REPORT_FROM, to: ENV.REPORT_TO.split(','), subject: broken.size ? `⚠️ ${broken.size} broken link${broken.size > 1 ? 's' : ''}` : '✅ No broken links', html }),
});
if (!r.ok) throw new Error(`Email failed: ${r.status}`);
return { ...summary, sent: 'email' };
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(run(env).then((s) => console.log(JSON.stringify(s))));
  },
  // Manual run: GET /?key=RUN_KEY (counts only in the reply).
  async fetch(req, env) {
    const key = new URL(req.url).searchParams.get('key');
    if (!env.RUN_KEY || key !== env.RUN_KEY) return new Response('Not found', { status: 404 });
    const dry = new URL(req.url).searchParams.has('dry'); // ?dry = check only, send nothing
    const s = await run(env, { dry });
    delete s.text; // counts only
    return Response.json(s);
  },
};
