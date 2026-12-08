// GetGround Growth Reports — Liquidity v2: who's off, from the team's Google Calendars (v2: fast, Calendar API).
// Paste into https://script.google.com in your @getground.co.uk account. Then: Services (left) → + → "Google Calendar API"
// → Add. Fill PEOPLE and INGEST_KEY, save, choose setup → Run once (read-only calendar access). It then runs hourly.
// For each person it asks Google Calendar only for Out-of-office events and all-day "holiday / leave / sick" events
// (about 10 quick requests). If you can only see someone's busy/free times, it uses those instead: one busy block of
// 6h+ in the 09:00–17:30 day = off, 3–6h = half day. Sends per HubSpot owner id the days off (1 = all day, 0.5 = half)
// — no titles, times or emails leave Google. INGEST_KEY is a shared secret (Cloudflare CAL_INGEST_KEY); never commit it.
var ENDPOINT = 'https://beth-reports.pages.dev/api/calendar-ingest';
var INGEST_KEY = 'PASTE_KEY_HERE';
var PAST_DAYS = 62, AHEAD_DAYS = 21;
// HubSpot owner id + work email for each SDR / IC / PC.
var PEOPLE = [
  // { ownerId: '12345', email: 'name@getground.co.uk' },
];
var OFF_WORDS = /holiday|annual leave|\bAL\b|\bOOO\b|out of office|day off|\boff\b|leave|sick|vacation|bank holiday|\bPTO\b/i;
var SEARCH = ['holiday', 'leave', 'annual', 'off', 'OOO', 'sick', 'vacation', 'PTO'];

function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('run').timeBased().everyHours(1).create();
  run();
}

function run() {
  var tz = Session.getScriptTimeZone();
  var fmt = function (d) { return Utilities.formatDate(d, tz, 'yyyy-MM-dd'); };
  var today = new Date(); today.setHours(0, 0, 0, 0);
  var start = new Date(today.getTime() - PAST_DAYS * 864e5), end = new Date(today.getTime() + (AHEAD_DAYS + 1) * 864e5);
  var people = {}, noAccess = [], modes = {};
  PEOPLE.forEach(function (p) {
    var days = {}, ok = false;
    var mark = function (d, f) { var k = fmt(d); if (k >= fmt(start) && k <= fmt(end)) days[k] = Math.max(days[k] || 0, f); };
    var markRange = function (s, e) { // timed: share of each 09:00–17:30 day it covers
      for (var day = new Date(s); day < e; day = new Date(day.getTime() + 864e5)) {
        var ds = new Date(day); ds.setHours(9, 0, 0, 0); var de = new Date(day); de.setHours(17, 30, 0, 0);
        var hrs = (Math.min(de, e) - Math.max(ds, s)) / 36e5;
        if (hrs >= 6) mark(day, 1); else if (hrs >= 3) mark(day, 0.5);
        day.setHours(0, 0, 0, 0);
      }
    };
    var take = function (ev, needWords) {
      if (needWords && !OFF_WORDS.test(ev.summary || '')) return;
      if (ev.start && ev.start.date) { // all-day: end date is exclusive
        for (var d = new Date(ev.start.date + 'T00:00:00'); d < new Date(ev.end.date + 'T00:00:00'); d = new Date(d.getTime() + 864e5)) mark(d, 1);
      } else if (ev.start && ev.start.dateTime) markRange(new Date(ev.start.dateTime), new Date(ev.end.dateTime));
    };
    var base = { timeMin: start.toISOString(), timeMax: end.toISOString(), singleEvents: true, maxResults: 250, fields: 'items(summary,start,end,eventType)' };
    try {
      (Calendar.Events.list(p.email, Object.assign({ eventTypes: ['outOfOffice'] }, base)).items || []).forEach(function (ev) { take(ev, false); });
      SEARCH.forEach(function (q) { (Calendar.Events.list(p.email, Object.assign({ q: q }, base)).items || []).forEach(function (ev) { if (ev.start && ev.start.date) take(ev, true); }); });
      ok = true; modes[p.ownerId] = 'events';
    } catch (e) {
      try { // only busy/free visible: long busy blocks = off
        var fb = Calendar.Freebusy.query({ timeMin: start.toISOString(), timeMax: end.toISOString(), items: [{ id: p.email }] });
        var cal = fb.calendars && fb.calendars[p.email];
        if (cal && !(cal.errors && cal.errors.length)) { (cal.busy || []).forEach(function (b) { markRange(new Date(b.start), new Date(b.end)); }); ok = true; modes[p.ownerId] = 'busy'; }
      } catch (e2) {}
    }
    if (ok) people[p.ownerId] = days; else noAccess.push(p.ownerId);
  });
  var res = UrlFetchApp.fetch(ENDPOINT, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'X-Ingest-Key': INGEST_KEY },
    payload: JSON.stringify({ from: fmt(start), to: fmt(new Date(end.getTime() - 864e5)), people: people, noAccess: noAccess, modes: modes })
  });
  var n = function (m) { return Object.keys(modes).filter(function (k) { return modes[k] === m; }).length; };
  Logger.log(PEOPLE.length + ' people: ' + n('events') + ' read from events, ' + n('busy') + ' from busy times, ' + noAccess.length + ' without access. Upload: HTTP ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 200));
  if (res.getResponseCode() !== 200) throw new Error('Upload failed: HTTP ' + res.getResponseCode());
}
