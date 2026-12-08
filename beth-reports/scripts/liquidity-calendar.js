// GetGround Growth Reports — Liquidity v2: who's off, from the team's Google Calendars.
// Paste into https://script.google.com (New project) in Adam's Google account, fill PEOPLE and INGEST_KEY,
// run setup() once (it asks for read-only calendar access), then it runs every hour by itself.
// Read-only: it only reads Out-of-office events and all-day "holiday / leave / sick" events, and sends
// per HubSpot owner id the days that person is off (1 = all day, 0.5 = half day). No titles, times or
// emails leave Google. INGEST_KEY is a shared secret (Cloudflare secret CAL_INGEST_KEY) — never commit it.
var ENDPOINT = 'https://beth-reports.pages.dev/api/calendar-ingest';
var INGEST_KEY = 'PASTE_KEY_HERE';
var PAST_DAYS = 62, AHEAD_DAYS = 21; // 62 days back so Liquidity v2 can show last month
// HubSpot owner id + work email for each SDR / IC / PC.
var PEOPLE = [
  // { ownerId: '12345', email: 'name@getground.co.uk' },
];
var OFF_WORDS = /holiday|annual leave|\bAL\b|\bOOO\b|out of office|day off|\boff\b|leave|sick|vacation|bank holiday|\bPTO\b/i;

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
  var people = {}, noAccess = [], seen = 0;
  PEOPLE.forEach(function (p) {
    var cal = null;
    try { cal = CalendarApp.getCalendarById(p.email) || CalendarApp.subscribeToCalendar(p.email, { hidden: true }); } catch (e) {}
    if (!cal) { noAccess.push(p.ownerId); return; }
    var days = {};
    cal.getEvents(start, end).forEach(function (e) {
      seen++;
      var ooo = false, title = '';
      try { ooo = e.getEventType() == CalendarApp.EventType.OUT_OF_OFFICE; } catch (x) {}
      try { title = e.getTitle() || ''; } catch (x) {}
      var allDay = e.isAllDayEvent();
      if (!(ooo || (allDay && OFF_WORDS.test(title)))) return;
      if (allDay) {
        for (var d = new Date(e.getAllDayStartDate()); d < e.getAllDayEndDate(); d = new Date(d.getTime() + 864e5)) days[fmt(d)] = 1;
        return;
      }
      // Timed out-of-office: share of a 09:00–17:30 day per date it covers (≥ 75% = all day, ≥ 25% = half).
      for (var day = new Date(e.getStartTime()); day < e.getEndTime(); day = new Date(day.getTime() + 864e5)) {
        var ds = new Date(day); ds.setHours(9, 0, 0, 0); var de = new Date(day); de.setHours(17, 30, 0, 0);
        var hrs = (Math.min(de, e.getEndTime()) - Math.max(ds, e.getStartTime())) / 36e5;
        var f = hrs >= 6.4 ? 1 : hrs >= 2 ? 0.5 : 0;
        if (f) days[fmt(day)] = Math.max(days[fmt(day)] || 0, f);
        day.setHours(0, 0, 0, 0);
      }
    });
    people[p.ownerId] = days;
  });
  var res = UrlFetchApp.fetch(ENDPOINT, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'X-Ingest-Key': INGEST_KEY },
    payload: JSON.stringify({ from: fmt(start), to: fmt(new Date(end.getTime() - 864e5)), people: people, noAccess: noAccess })
  });
  Logger.log('Read ' + seen + ' events for ' + PEOPLE.length + ' people (' + noAccess.length + ' without access): HTTP ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 200));
  if (res.getResponseCode() !== 200) throw new Error('Upload failed: HTTP ' + res.getResponseCode());
}
