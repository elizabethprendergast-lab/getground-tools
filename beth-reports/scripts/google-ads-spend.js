// GetGround Growth Reports: sends Google Ads spend to beth-reports.pages.dev (Marketing Spend tab).
// Paste into Google Ads → Tools → Bulk actions → Scripts, in account 321-550-2268. Schedule: Hourly.
// Read-only: it reads spend per campaign per day (last 90 days) and changes nothing in the account.
// INGEST_KEY is a shared secret (Cloudflare secret GOOGLE_INGEST_KEY). Never commit the real value.
var ENDPOINT = 'https://beth-reports.pages.dev/api/google-spend-ingest';
var INGEST_KEY = 'PASTE_KEY_HERE';
var DAYS = 90;

function main() {
  var acct = AdsApp.currentAccount(), tz = acct.getTimeZone();
  var to = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  var from = Utilities.formatDate(new Date(Date.now() - (DAYS - 1) * 864e5), tz, 'yyyy-MM-dd');
  var q = 'SELECT segments.date, campaign.id, campaign.name, metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions ' +
          'FROM campaign WHERE segments.date BETWEEN \'' + from + '\' AND \'' + to + '\' AND metrics.cost_micros > 0';
  var rows = [], it = AdsApp.search(q);
  while (it.hasNext()) {
    var r = it.next();
    rows.push({ date: r.segments.date, campaignId: String(r.campaign.id), campaign: r.campaign.name,
      spend: Number(r.metrics.costMicros) / 1e6, clicks: Number(r.metrics.clicks) || 0,
      impressions: Number(r.metrics.impressions) || 0, conversions: Number(r.metrics.conversions) || 0 });
  }
  var res = UrlFetchApp.fetch(ENDPOINT, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'X-Ingest-Key': INGEST_KEY },
    payload: JSON.stringify({ account: acct.getCustomerId(), currency: acct.getCurrencyCode(), from: from, to: to, rows: rows })
  });
  Logger.log('Sent ' + rows.length + ' rows (' + from + ' to ' + to + '): HTTP ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 200));
  if (res.getResponseCode() !== 200) throw new Error('Upload failed: HTTP ' + res.getResponseCode());
}
