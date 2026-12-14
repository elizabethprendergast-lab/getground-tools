// Cloudflare Pages advanced-mode worker for Beth Reports.
//   GET /api/stats     -> live call-task completion stats for the active report (no PII), token from secret
//   GET /api/outcomes  -> live call-outcome breakdown, matched task -> contact -> call
//   everything else    -> static assets (the reports page); /campaign/* rewrites to index.html (SPA)

// The 15 Oct batch of "LTD missed leads - Core Plan" #1 tasks came from the test version of the
// workflow and counts as the old LTD missed leads queue, as do those contacts' #2/#3 follow-ups:
// a follow-up stays in the tab its #1 went to. Follow-ups are all created by "Call Automation |
// Task Creation", so they can't be told apart by workflow, only by contact. The test workflow ran
// once (renamed to "Always on" since), so its contacts are a fixed list: the 287 contacts on its
// 286 Core Plan #1s, from raw_hubspot on 26 Oct. See tagLtdCoreTesting().
const LTD_CORE_TESTING_WF = "Testing | Growth | LTD missed leads reengage MRR | Calls only - 1026";
const LTD_CORE_TESTING_CONTACTS = [
  "10046951", "102868038872", "103296", "103758", "103791", "10419351", "104558", "10903669223",
  "10911519951", "11104878271", "11122810062", "11545959612", "115648", "118801", "12154351",
  "1222753", "12278901", "12307401", "123176", "1239251", "1239401", "124880", "12574801",
  "126110", "126356", "126385", "126946482382", "13043651", "13161202158", "132152900852",
  "132972", "13459502", "13462395860", "134876", "1379201", "1390452", "139511868652", "140433",
  "141401", "141419", "146251", "14979048661", "1501351", "153163", "154166", "154189", "15446501",
  "154498", "15540453", "157073848544", "16643764929", "169008975061", "16923838671",
  "171308904694", "17256428260", "17361173716", "17661801", "17754201", "178785321194",
  "18007904738", "18324831709", "186101", "19037520350", "19055701", "19150201", "19797701",
  "19963301", "2010901", "2099201", "2131401", "215428980977", "21776801", "21893551",
  "220696899783", "222742676679", "225219507413", "225762610375", "22581878731", "22597971",
  "228459669753", "230167634149", "234629186795", "23475804866", "235433820377", "235884574964",
  "240473092285", "241538455792", "243530643654", "24543051", "246964291776", "247213054186",
  "247432241342", "259592007905", "25967401", "26389335753", "26526342358", "272088959223",
  "27442901", "2752701", "275674546372", "27709310", "28040727502", "282264456428", "285072007415",
  "29024201", "29322801", "2952352", "297051", "299666980068", "3007701", "3095001",
  "310413684954", "310746504434", "310901985518", "312976956651", "31643511261", "32082892737",
  "326403685570", "33067351", "331287178478", "331310690523", "33274051", "33318001",
  "33451361485", "341622469841", "34391448515", "345681650897", "34600201", "349151",
  "350399983821", "35107201", "35185251", "35250901", "353880670430", "35973801", "36132051",
  "361607846115", "36202751", "36250251", "365013824730", "366052791521", "36830601", "36961951",
  "371206237410", "37123601", "37287801", "376792995030", "3771951", "37846451", "379384079604",
  "391531294959", "391952", "39825850087", "407799221474", "4091469506", "4128851", "416525768903",
  "416859997406", "4168734405", "416920748242", "416926615781", "41919259615", "421887588559",
  "422635518192", "4280012774", "431067019492", "432972609733", "437339297000", "449727003841",
  "450420017342", "452775267564", "453462364392", "456449531121", "462257771757", "469888230630",
  "483313417433", "490969391317", "4944701", "495406089405", "5130117355", "513428447448",
  "514109512901", "5253501", "5257551", "5299351", "531104600309", "534888646884", "53597303012",
  "540986601702", "546125462767", "55005161711", "552007302382", "552922853613", "565342467316",
  "570587921655", "5742838725", "578253643001", "581613720813", "591138075884", "596089805022",
  "608280386759", "612056320229", "614802711790", "617817355460", "617921942739", "618056157388",
  "6180617460", "621531125962", "621725809878", "632478611682", "632768005325", "633762607329",
  "641345689827", "645468273874", "646414848205", "647624050936", "656118764786", "657247234266",
  "658451", "659225400520", "6653407", "6696051", "6733401", "673885045995", "678523579602",
  "678991132919", "680064241879", "680846190829", "683062772969", "6927301", "6952201",
  "698781148393", "6988251", "6991551189", "700390564066", "70818438372", "71051", "7129101",
  "715442140382", "715798595798", "72601", "72781525199", "732074780915", "742943541480", "74308",
  "752302415066", "752656074970", "754652", "757545459899", "7578619330", "757879248119",
  "760598229211", "772824386809", "774504269041", "774807796974", "780566597862", "784097908948",
  "786966453436", "787513150709", "78882", "790721403085", "793575560439", "802692059373",
  "80469482693", "8097552", "813398440185", "818951", "8200351", "821332008164", "823349748956",
  "825791933631", "828463508683", "82851", "8356751", "83697", "83866", "849216205023",
  "860412178618", "866492931273", "868482262229", "87752", "88965", "892858398909", "89348551899",
  "91029", "9601451", "9945401"
];

const REPORTS = {
  "mrr-nov-sprint": {
    name: "MRR Nov Sprint",
    ownerIds: ["76256251", "1297173186"], // Asya Wu, Chey Pienaar
    ownerNames: { "76256251": "Asya Wu", "1297173186": "Chey Pienaar" },
    // Each rep's saved HubSpot task view (Assigned to <rep> AND Task stage is none of "All
    // closed") — the "not completed, assigned to me" queue Chey/Asya each built themselves.
    // The button links here with ?query=<campaign token> layered on top (HubSpot's saved-view
    // filters live server-side on the view id; only free-text query is settable via the URL).
    // Deliberately NOT adding owner IDs here to ownerIds/ownerNames (those drive the Active-Lead
    // owner filter and the pre-seeded rep list) — this is just button-link data for whoever
    // shows up dynamically in the reps breakdown (see fetchOwnerNames/stats in code below).
    // Display names for owners whose HubSpot user has no name (only used to key ownerViews).
    viewNames: { "39630337": "Gordon Chirwa", "78571230": "Ryan Welby", "454086197": "Tristan Webel" },
    ownerViews: { "76256251": "160475825", "1297173186": "160475731", "29178925": "160648025", "39630337": "160475742", "78571230": "160648076", "35666443": "162923133", "454086197": "164213844" }, // Asya, Chey, Yoana Chung, Gordon Chirwa, Ryan Welby, Billy Hunt, Tristan Webel
    // The only reps whose calls/meetings/notes count as campaign outcomes for projects with
    // campaignRepsOnly: true (see outcomeForEnrollmentTask). The property, mortgage and
    // Investment Consultant teams work many of the same contacts in parallel, and their calls
    // were being credited to these queues (2 Oct audit: 6 of 52 done BA/LTD tasks, e.g. David
    // Paradis's positive call on a Chey BA task). Activity by anyone else is ignored, not shown.
    campaignRepIds: ["76256251", "1297173186", "29178925"], // Asya, Chey, Yoana
    hubspotSubdomain: "app-eu1.hubspot.com",
    // "Created at is after 02/09/2026 (BST)" in the reference HubSpot report — HubSpot's
    // "is after [date]" is exclusive of that date, so this is 3 Sep 00:00 BST = 2 Sep 23:00 UTC.
    sprintStart: "2026-09-02T23:00:00.000Z",
    // Split by title so unrelated call sequences aren't reported as one meaningless combined
    // queue. First match wins; anything matching none falls into an "other" bucket (surfaced,
    // not silently dropped). NOTE: "Reengage" alone appears in more than one project's title
    // (both the LTD and Pack companies sequences) — match on the more specific full phrase
    // in each, not the shared word, or they'll collide.
    // Ordered by priority (highest first) — drives both the nav bar and the landing grid.
    projects: [
      {
        key: "plan-close-month-end",
        label: "Active Lead — Plan close (month end)",
        // Real subject: "#1 | Call | Active Lead | Plan close - month end Oct 26". A new wave is
        // created in the second-last week of every month with only the month changed ("Nov 26",
        // "Dec 26", ...), so every wave lands here and is split by that month (breakdownBy).
        // Listed before active-lead, whose match also excludes this phrase.
        match: (s) => s.includes("Plan close - month end"),
        namePattern: "Call | Active Lead | Plan close - month end",
        searchTerm: "Plan close - month end",
        context: "Leads the Investment Consultants have already spoken to who said they'd buy a plan but never finished the self-serve sign-up, re-called before month end. A new wave is added each month.",
        // Verified against real data (2026-10-21): "Plan" AND "close" AND "month" returns exactly
        // the 20 Oct 26 tasks since the sprint start, nothing else.
        attributionSearch: { tokens: ["Plan", "close", "month"], ownerFiltered: false },
        // A self-serve sign-up can land any time after the call, so attribute from task creation.
        outcomeMatching: "enrollment",
        // Tasks are split by the month in the title instead of by call attempt (see monthOfSubject).
        breakdownBy: "month",
        // 18 Nov: track the four ICs only (drop Talha / Carlos #2s that landed with them as contact owners).
        // 26 Nov: + Luke Worrell (mortgage leads moved over from Chey while she's off).
        taskOwnerIds: ["76256251", "1297173186", "29178925", "78571230", "1620806855"], // Asya, Chey, Yoana, Ryan, Luke
        // 7 open Oct 26 tasks bulk-closed by API on 18 Nov to start Nov fresh, not real calls.
        excludeTaskIds: ["533761622233", "533797219558", "533518030019", "544266537209", "544259519719", "548348353741", "548296843494"],
        campaignRepsOnly: true,
        campaignRepIds: ["76256251", "1297173186", "29178925", "78571230", "1620806855"],
      },
      {
        key: "reengage-nonpaying-master",
        closed: true, // Moved under "Closed" on the dashboard (21 Oct) — data still computed/shown.
        // Reopened 15 Oct as top priority (moved back out of "Closed", first in the list).
        label: "Reengage — Nonpaying customers final followup",
        // Real subject: "#1 | Call | Reengage | Nonpaying customers final followup" (some have a
        // double space after "#1 |"). Renamed 7 Oct from "Non paying customers (master list) mrr"
        // — the original 22 tasks (6 Oct) were renamed, plus 56 new ones created 7 Oct.
        // Key kept so the tab's URL doesn't change.
        match: (s) => s.includes("Call | Reengage | Nonpaying customers final followup"),
        namePattern: "Call | Reengage | Nonpaying customers final followup",
        searchTerm: "Call | Reengage | Nonpaying customers final followup",
        context: "Final follow-up with non-paying customers, called to move them onto a paid plan.",
        // Verified against real data (2026-10-07): "Nonpaying" AND "followup" returns exactly
        // 78 tasks portal-wide, every one of them this campaign — clean without an owner filter.
        attributionSearch: { tokens: ["Nonpaying", "followup"], ownerFiltered: false },
        // Same attribution rules as Upsell-Complete — see outcomeForEnrollmentTask.
        outcomeMatching: "enrollment",
        // "Action needed by 16th October" (nonpaying customer (master list) - 1026) went to 23
        // contacts at 11:35 UTC on 6 Oct, ~2.5h before the call tasks were created (14:03 UTC).
        // The attribution window opens at the send so a sign-up or self-booked meeting from the
        // email in that gap still counts — see attributionStartMs.
        campaignEmail: { id: 485822676194, sentAt: "2026-10-06T11:35:51Z" },
      },
      {
        key: "active-lead",
        closed: true, // Closed 7 Dec (Beth): Chey's last 2 open tasks deleted, backup in Downloads.
        // 18 Nov: live outcomes need over Cloudflare's 50 subrequests (blank on the live site) — snapshot.
        outcomesSnapshot: "active-lead/outcomes-snapshot.v2.json",
        // Closed 5 Oct, reopened 18 Nov (back under Call tasks → Active Lead & offers).
        label: "Active Lead — Ltd Company Set-up",
        match: (s) => s.includes("Active Lead") && !s.includes("Plan close - month end"),
        // Real naming convention (verified live against actual task subjects, not guessed):
        // "#N | Call | Active Lead | <subcategory>" — subcategory varies (A&T, BA Website
        // Enquiry, BA Property Forms Backlog | ..., etc.), so the fixed/searchable part
        // excluding the call number is "Call | Active Lead".
        namePattern: "Call | Active Lead",
        searchTerm: "Call | Active Lead",
        context: "Active, in-funnel leads for LTD company set-up (and related Accounting & Tax / Lettings & Management add-ons) — still warm, highest priority of the four.",
        // Deal attribution (see searchTasksForAttribution below) is meant to count a contact
        // regardless of which rep's name ended up on the task — but "Active"/"Lead"/"Call" are
        // too generic to isolate this project portal-wide: tested every AND combination
        // (including restricting to workflow-automated tasks) and it stayed stuck at 50,000+
        // results, almost all unrelated tasks from other workflows using the same common words.
        // No other task property (pipeline, source, etc.) distinguishes it either — every task
        // in this portal shares the same default task pipeline. So attribution for this one
        // project still uses the narrower owner-filtered search as a stopgap; a proper fix
        // would pull enrollment directly from the "Calls only Growth Loops" workflow
        // (4344179957) instead of matching on task text at all.
        attributionSearch: { tokens: ["Active Lead"], ownerFiltered: true },
      },
      {
        key: "reengage-pack",
        closed: true, // Moved under "Closed" on the dashboard (5 Oct) — data still computed/shown.
        label: "Reengage — Pack companies",
        match: (s) => s.includes("Pack companies"),
        // Real subject: "#N | Call | Reengage | Pack companies". "Pack" alone collides with
        // lots of unrelated tasks elsewhere in the portal (furniture pack, starter pack,
        // Pro Pack...) — use the full fixed phrase so a HubSpot search actually isolates
        // these, not just anything with "pack" in it.
        namePattern: "Call | Reengage | Pack companies",
        searchTerm: "Call | Reengage | Pack companies",
        context: "Customers who bought one of our previous company-formation packs, now outdated, who need to be moved onto a current plan.",
        // Verified against real data: "Pack" AND "companies" (CONTAINS_TOKEN has no phrase
        // matching, so these are ANDed as separate filters, not a literal substring) returns
        // 73 tasks, all real matches for this project — clean enough to search without an
        // owner filter, so attribution counts a contact regardless of which rep worked them.
        attributionSearch: { tokens: ["Pack", "companies"], ownerFiltered: false },
      },
      {
        key: "reengage-unmigrated",
        // 18 Nov: live outcomes need over Cloudflare's 50 subrequests (blank on the live site) — snapshot.
        outcomesSnapshot: "reengage-unmigrated/outcomes-snapshot.v2.json",
        closed: true, // Moved under "Closed" on the dashboard (7 Oct) — data still computed/shown.
        label: "Reengage — Unmigrated customers",
        match: (s) => s.includes("unmigrated customers"),
        // Real subject: "#N | Call | Reengage | unmigrated customers".
        namePattern: "Call | Reengage | unmigrated customers",
        searchTerm: "Call | Reengage | unmigrated customers",
        context: "Customers still on the old paywall-off pricing who haven't migrated to a current subscription. Companies flagged by Companies House as dissolved or struck off have already been removed from this queue and excluded via a HubSpot list.",
        // Verified against real data: "unmigrated" alone returns 175 tasks, all real matches
        // for this project (a genuinely rare word in this portal) — clean without an owner filter.
        attributionSearch: { tokens: ["unmigrated"], ownerFiltered: false },
      },
      {
        key: "reengage-ltd",
        label: "Experiment - missed LTD leads",
        // "LTD missed leads - Core Plan" tasks (a separate workflow, from 15 Oct) have their own
        // project below — they tripled this one's volume and broke its outcomes card (26 Oct).
        // Only the test workflow's Core Plan contacts (#1s and follow-ups) stay here (see
        // LTD_CORE_TESTING_CONTACTS).
        match: (s, t) => s.includes("LTD missed leads") && (!s.includes("Core Plan") || t.ltd_core_testing),
        // Real subject: "#N | Call | Reengage | LTD missed leads". "LTD" alone collides
        // heavily with dozens of unrelated LTD-setup/mortgage tasks — use the full phrase.
        namePattern: "Call | Reengage | LTD missed leads",
        searchTerm: "Call | Reengage | LTD missed leads",
        context: "Landlords who inquired about an LTD company and had a closed-lost deal — a second pass to re-engage them before writing them off.",
        // Verified against real data: "Reengage" AND "LTD" AND "missed" returns 165 tasks, all
        // real matches for this project ("LTD" + "missed" alone isn't enough — collides with
        // unrelated meeting-followup tasks — the third token is needed) — clean without an
        // owner filter.
        // "Core" excluded (26 Oct): leaves the 592 tasks of this campaign, without the Core Plan
        // ones. orGroups adds back every Core Plan task not from the "Always on" workflow (the test
        // workflow's 286 #1s plus all follow-ups); the follow-ups of other contacts are then dropped
        // in searchTasksForAttribution.
        attributionSearch: {
          tokens: ["Reengage", "LTD", "missed"], notTokens: ["Core"], ownerFiltered: false,
          orGroups: [
            { tokens: ["LTD", "missed", "Core", "Plan"], filters: [{ propertyName: "hs_object_source_detail_1", operator: "NEQ", value: "Always on | Growth | LTD missed leads reengage MRR | Calls only - 1026" }] },
          ],
        },
        // Enrollment-window rules (see outcomeForEnrollmentTask), restricted to campaignRepIds —
        // these leads overlap heavily with live property/mortgage pipelines.
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        // Original reps plus the team the queue was handed to on 8 Oct.
        campaignRepIds: ["76256251", "1297173186", "29178925", "35666443", "30345554", "30035011"], // Asya, Chey, Yoana, Billy Hunt, Iglesias Ang, Carlos Lam
        // Call tasks only — no campaign email. A contact self-booking (e.g. Sunny Idahosa, via
        // the follow-up email Asya sent after speaking to her) is the rep's doing, so every
        // meeting here counts as "by rep" — see outcomeForEnrollmentTask.
        noCampaignEmail: true,
        // Count meetings booked into anyone's calendar during the call window, not just the
        // campaign reps' own (15 Oct: 7 of ~28 meetings were counted) — see outcomeForEnrollmentTask.
        meetingsAnyHost: true,
        // Closed 3 Nov. At 1,200 done tasks (~611 contacts) its live outcomes need well over
        // Cloudflare's 50 subrequests, and the merged LTD page silently showed only the Always on
        // half (540). The outcomes card now reads a fixed snapshot instead (see outcomes()); task
        // counts stay live so the remaining open tasks can still be tracked.
        closed: true,
        // 18 Nov: rebuilt as a format-2 snapshot (contact IDs, names looked up on load) so hovers,
        // Plans-won counts and the date range work; live deals needed 47 of the 50 subrequests.
        outcomesSnapshot: "reengage-ltd/outcomes-snapshot.v2.json",
        dealsSnapshot: "reengage-ltd/deals-snapshot.v2.json",
      },
      {
        key: "reengage-ltd-core-plan",
        label: "Always on - missed LTD leads",
        // Real subject: "#1 |  Call | Reengage | LTD missed leads - Core Plan" (double space after
        // "#1 |"), from "Always on | Growth | LTD missed leads reengage MRR | Calls only - 1026",
        // first tasks 15 Oct. Split out of reengage-ltd on 26 Oct: 1,187 tasks in 11 days, too many
        // to compute alongside the original queue under Cloudflare's 50-subrequest cap.
        // #1s from the "Always on" workflow and their #2/#3 follow-ups. The test workflow's 15 Oct
        // contacts stay in reengage-ltd (see LTD_CORE_TESTING_CONTACTS).
        match: (s, t) => s.includes("LTD missed leads - Core Plan") && !t.ltd_core_testing,
        namePattern: "Call | Reengage | LTD missed leads - Core Plan",
        searchTerm: "LTD missed leads - Core Plan",
        context: "LTD missed leads offered the Core Plan — a calls-only re-engagement queue worked by Billy, Iglesias and Carlos.",
        // Verified against real data (2026-10-26): "LTD" AND "missed" AND "Core" AND "Plan" returns
        // the 1,187 Core Plan tasks ("missed" + "Core" alone also picks up a free-text "catch up on
        // missed meeting and chase core sign up" task). The test workflow's #1s are excluded here;
        // its contacts' follow-ups are dropped in searchTasksForAttribution.
        attributionSearch: {
          tokens: ["LTD", "missed", "Core", "Plan"], ownerFiltered: false,
          filters: [{ propertyName: "hs_object_source_detail_1", operator: "NEQ", value: LTD_CORE_TESTING_WF }],
        },
        // Same team, same rules as reengage-ltd — see that project's comments.
        // 18 Nov: at ~1,300 done tasks the live computation needs 102 (outcomes) / 52 (deals)
        // subrequests, over Cloudflare's 50, so both cards came back empty. Served from snapshots
        // until the account moves to Workers Paid; refresh by running /api/outcomes + /api/deals
        // ?campaign=reengage-ltd-core-plan locally and stripping contact names (public repo).
        outcomesSnapshot: "reengage-ltd-core-plan/outcomes-snapshot.v2.json",
        dealsSnapshot: "reengage-ltd-core-plan/deals-snapshot.v2.json",
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["76256251", "1297173186", "29178925", "35666443", "30345554", "30035011"], // Asya, Chey, Yoana, Billy Hunt, Iglesias Ang, Carlos Lam
        noCampaignEmail: true,
        meetingsAnyHost: true,
      },
      {
        key: "reengage-nonpaying",
        closed: true, // Closed 5 Oct; briefly reopened 13 Oct for the last Hoxton leads (Yoana), closed again 14 Oct.
        label: "Re-engagement — Non-paying customers (old partner leads)",
        match: (s) => s.includes("Non paying customers - old partner leads"),
        // Real subject: "#N | Call | Re-engagement | Non paying customers - old partner leads".
        // These are customers who used GetGround services for free via a now-deprecated
        // partner portal (Signature Finance Group Ltd, Titanium PF, etc.) and need to move to
        // a paid plan or offboard. Task creation/assignment is handled by a HubSpot workflow
        // (not tied to a fixed owner list) — this project exists purely for attribution
        // tracking, so it's owner-agnostic from the start rather than needing a later fix.
        namePattern: "Call | Re-engagement | Non paying customers - old partner leads",
        searchTerm: "Call | Re-engagement | Non paying customers - old partner leads",
        context: "Customers using GetGround services for free via a deprecated partner portal (Signature Finance Group Ltd, Titanium PF, and similar) who need to move to a paid plan before losing access.",
        // Verified against real data before shipping: "old" AND "partner" AND "leads" returns 0
        // existing tasks (a brand-new naming convention, not previously used in this portal) —
        // clean without an owner filter.
        attributionSearch: { tokens: ["old", "partner", "leads"], ownerFiltered: false },
      },
      {
        key: "ba-closed-won-reengage",
        closed: true, // Moved under "Closed" on the dashboard (5 Oct) — data still computed/shown.
        label: "Experiment — BA closed won deal reengage",
        match: (s) => s.includes("Experiment | BA closed won deal reengage"),
        // Real subject: "#N | Call | Experiment | BA closed won deal reengage". First wave:
        // old BuyAssociation leads with a Closed Won deal who bought 2+ properties via BA -
        // each gets an email plus this call task. Task creation/assignment mechanism not yet
        // confirmed to be owner-tied, so this starts owner-agnostic like the other experiments.
        namePattern: "Call | Experiment | BA closed won deal reengage",
        searchTerm: "Call | Experiment | BA closed won deal reengage",
        context: "First wave of old BuyAssociation leads with a Closed Won deal, starting with those who bought 2+ properties via BA - re-engagement experiment (email + call).",
        // Verified against real data before shipping: "BA" AND "closed" AND "won" returns 0
        // existing tasks (brand-new naming convention) - clean without an owner filter.
        attributionSearch: { tokens: ["BA", "closed", "won"], ownerFiltered: false },
        // Email + call, so enrollment-window rules apply; restricted to campaignRepIds since
        // David Paradis (Investment Consultants) works this BA base in parallel.
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
      },
      {
        key: "upsell-complete",
        // 18 Nov: live outcomes need over Cloudflare's 50 subrequests (blank on the live site) — snapshot.
        outcomesSnapshot: "upsell-complete/outcomes-snapshot.v2.json",
        dealsSnapshot: "upsell-complete/deals-snapshot.v2.json",
        label: "Reengage — Complete plan upsell",
        // Two naming conventions land here: the original "Complete upsell - <suffix>" batches
        // and, from 2026-09-28, "Complete plan mrr - core users" / "- free users". Matched as
        // two explicit fixed phrases (not a shared prefix) so a future unrelated "Complete ..."
        // task doesn't silently start counting here too.
        // 23 Nov: open tasks + contacts renamed "Call | Upsell | …" -> "Call | Reengage | …" (Beth). Completed
        // tasks keep the old name, so match both.
        match: (s) => s.includes("Call | Upsell | Complete upsell") || s.includes("Call | Upsell | Complete plan mrr")
          || s.includes("Call | Reengage | Complete upsell") || s.includes("Call | Reengage | Complete plan mrr"),
        // Real subjects: "#1 |  Call | Upsell | Complete upsell - <suffix>" (suffix varies:
        // "positive in last campaign", then later "batch 1", "batch 2", …) and "#1 | Call |
        // Upsell | Complete plan mrr - core users" / "- free users". Match the fixed middle
        // phrase so every batch is captured regardless of suffix or call number.
        namePattern: "Call | Reengage | Complete plan mrr / Call | Reengage | Complete upsell (was Call | Upsell | …)",
        searchTerm: "Complete plan mrr",
        context: "Core-plan customers called to upsell to Complete — starting with those who were positive in a previous campaign, then further batches (including the MRR-targeted core-users/free-users batches).",
        // Originally verified against real data (2026-09-28): "Upsell" AND "Complete" alone
        // collided with the older "#2 Call Task | Complete Plan Upsell | Reengagement" campaign
        // (1,000+ tasks) and free-text "complete plan upsell" tasks, so that first version
        // excluded "Plan" and "Reengagement" (17 tasks back: 16 real + 1 stray, "other"-bucketed).
        //
        // UPDATE (2026-09-28): all real tasks for this project (the original 16, renamed, plus
        // the new core-users/free-users batches) now share "Complete plan mrr" in the subject —
        // so require "mrr" as a positive AND token instead of trying to exclude the older
        // campaign by word. This is more direct than the notTokens approach it replaces: CONTAINS
        // _TOKEN has no phrase matching (confirmed elsewhere in this file — a multi-word filter
        // value is treated as an OR of its words, not a phrase, so "complete plan mrr" as a
        // single value would broaden the search, not narrow it) — but the file's usual pattern
        // of one word per filter, ANDed, works fine here: "mrr" is distinctive enough that the
        // older Reengagement campaign (no "mrr" in its title) should fall out on its own, without
        // depending on excluding "Plan" (which the new tasks legitimately contain) or guessing at
        // every stray free-text collision. Kept "Reengagement" as a second, redundant guard.
        // NOT independently re-verified against live HubSpot data (couldn't reach the API to test
        // this when writing it) — before relying on this campaign's numbers, check the
        // "other"/unmatched count on the dashboard for a jump, or re-run the token combination
        // against the real Tasks Search API the way the other projects above were verified.
        // "EPC" excluded (14 Oct): the EPC experiment's "Complete upsell - EPC list mrr" tasks
        // carry all three tokens too, so without it they'd come back here and land in "other".
        // 23 Nov: dropped "Upsell" token — renamed tasks say "Reengage" instead. "Complete"+"mrr" still
        // excludes the old "Complete Plan Upsell | Reengagement" campaign (no "mrr") and Gordon's hapi tasks.
        attributionSearch: { tokens: ["Complete", "mrr"], notTokens: ["Reengagement", "EPC"], ownerFiltered: false },
        // This queue runs alongside the complete_0926 email, and reps often tick the task off
        // before/after the actual call (or a colleague covers it), so the live -2h/+15min
        // completion anchor mis-attributed 7 of the first 34 done tasks vs a manual audit.
        // See outcomeForEnrollmentTask() for the enrollment-window rules used instead.
        outcomeMatching: "enrollment",
        // Display only (the "Campaign emails" card) — doesn't change attribution. Each contact got
        // one of three versions at the moment their #1 task was created (matched via BigQuery
        // email_events, 26 Oct): imputed fee data 214, solid fee data 51, free users 3.
        emails: [
          { id: 478310806731, label: "Imputed fee data" },
          { id: 478067884226, label: "Solid fee data" },
          { id: 480337566950, label: "Free users" },
        ],
      },
      {
        key: "reengage-off-platform",
        label: "Re-engage — Off-platform properties",
        // Real subject: "Call | Re-engage | Off-platform properties" — no "#N |" prefix: ONE call task
        // per contact, no #2/#3 follow-ups (call automation fields not set). ~267 tasks created by
        // API on 3 Dec 2026 for Ryan, Chey, Yoana, Asya and Tristan. "Re-engage"/"Reengage" alone is
        // shared with other projects, so match the specific phrase only (case-insensitive).
        match: (s) => /off-platform properties/i.test(s),
        singleCall: true, // no "#N |" in the title: hides the per-attempt table on the page
        namePattern: "Call | Re-engage | Off-platform properties",
        searchTerm: "Off-platform properties",
        context: "Customers with properties held outside the GetGround platform, called once to re-engage them and move those properties onto a plan.",
        // Verified 3 Dec (before any tasks existed): "platform" AND "properties" returns 0 tasks
        // since the sprint start, portal-wide. HubSpot splits hyphenated words into tokens (as with
        // "Post-webinar" -> "webinar" above), so "Off-platform" is searchable as "platform". Re-check
        // the dashboard's "other" count once the tasks exist.
        attributionSearch: { tokens: ["platform", "properties"], ownerFiltered: false },
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["78571230", "1297173186", "29178925", "76256251", "454086197"], // Ryan Welby, Chey Pienaar, Yoana Chung, Asya Wu, Tristan Webel
        onlyActualReps: true,
        repNames: { "78571230": "Ryan Welby", "454086197": "Tristan Webel" },
        // Calls only for now. If a campaign email is added later: list it in `emails: [{ id, label }]`
        // (display + click attribution, see build-engagement.mjs), or use `campaignEmail: { id, sentAt }`
        // if the send should open the attribution window — and drop noCampaignEmail. Add any
        // workflow to CAMPAIGN_WORKFLOWS below.
        noCampaignEmail: true,
        meetingsAnyHost: true,
        // ~267 tasks / contacts: live outcomes + deals will need more than Cloudflare's 50 subrequests
        // (blank on the live site). Once the tasks exist run
        //   node beth-reports/scripts/build-snapshot.mjs reengage-off-platform
        // then uncomment these two lines (the files must exist first, or the cards 502):
        // outcomesSnapshot: "reengage-off-platform/outcomes-snapshot.v2.json",
        // dealsSnapshot: "reengage-off-platform/deals-snapshot.v2.json",
      },
      {
        key: "reengage-ltd-freemium",
        closed: true, // Moved under "Closed" on the dashboard (14 Oct) — data still computed/shown.
        label: "Reengage — LTD freemium",
        // Real subjects: "#1 |  Call | Reengage | LTD freemium mrr" and "#2 | Call | Reengage |
        // LTD freemium mrr (Nurture)" — match the fixed phrase so later call numbers/suffixes
        // land here too. Doesn't collide with "LTD missed leads" (matched on its full phrase).
        match: (s) => s.includes("Call | Reengage | LTD freemium mrr"),
        namePattern: "Call | Reengage | LTD freemium mrr",
        searchTerm: "Call | Reengage | LTD freemium mrr",
        context: "LTD customers on the free plan, called to move them onto a paid plan — run alongside an email that lets them book a meeting directly.",
        // Verified against real data (2026-10-01): "freemium" alone returns 83 tasks portal-wide
        // (no date filter), every one of them this campaign (82 × #1, 1 × #2 Nurture). "LTD" is
        // a redundant second guard.
        attributionSearch: { tokens: ["LTD", "freemium"], ownerFiltered: false },
        // Email can book a meeting directly, same as Upsell-Complete — see outcomeForEnrollmentTask.
        outcomeMatching: "enrollment",
      },
      {
        key: "experiment-epc",
        closed: true, // Moved under "Closed" on the dashboard (18 Nov).
        label: "Experiment — EPC list Complete upsell",
        // Real subject: "#1 |  Call | Experiment | Complete upsell - EPC list mrr" (double space
        // after "#1 |"), from workflow 5096773821. Doesn't collide with Upsell-Complete's match
        // ("Call | Upsell | Complete ...") — that project's search excludes "EPC" instead.
        match: (s) => s.includes("Complete upsell - EPC list"),
        namePattern: "Call | Experiment | Complete upsell - EPC list mrr",
        searchTerm: "Complete upsell - EPC list",
        context: "279 customers who lodged a rental EPC between Apr 2025 and Jun 2026, split into 5 buckets by how long ago (4–6, 7–9, 10–12, 13–15, 16–18 months) to see whether timing changes how open they are to Complete. Everyone gets the same email from their owner, then 3 call tasks.",
        // Verified against real data (2026-10-14): "EPC" AND "mrr" returns exactly 110 tasks since
        // the sprint start, every one of them this campaign.
        attributionSearch: { tokens: ["EPC", "mrr"], ownerFiltered: false },
        // Email + calls, same as Upsell-Complete — see outcomeForEnrollmentTask.
        outcomeMatching: "enrollment",
        // "EPC list complete plan - 1026" goes out in hourly batches from 13 Oct 20:30 UTC, each
        // contact's #1 task created ~10 min after their email. The window opens at the first send
        // for tasks created within 24h of it (see attributionStartMs), so a reply to the email in
        // that 10-min gap still counts.
        // emailCampaignIds/subject drive the per-bucket email columns (see fetchEmailEngagement).
        // 148129104 is the send id for this automated email as of 14 Oct. If the email is edited
        // and republished HubSpot gives it a new one, which must be added here. Its subject is
        // shared with the 12 Oct complete-upsell emails, so replies only count from enrollment.
        campaignEmail: {
          id: 489962820831, sentAt: "2026-10-13T20:30:04Z",
          emailCampaignIds: [148129104], subject: "Quick question about your letting agent",
        },
        // Outcomes and deals are also broken down by this contact property (see segmentRows).
        segmentBy: {
          property: "epc_bucket",
          label: "EPC bucket",
          order: ["4-6 months", "7-9 months", "10-12 months", "13-15 months", "16-18 months"],
        },
      },
      {
        key: "reengage-property-closed-lost",
        closed: true, // Moved under "Closed" on the dashboard (9 Nov) — data still computed/shown.
        label: "Reengage — Property closed lost",
        // Real subject: "#1 |  Call | Reengage | Property closed lost mrr" (double space after
        // "#1 |"), from workflow 5154829523 ("Testing | Growth | Closed lost property deals -
        // re-market plans MRR | 1026"). Match the fixed phrase so later call numbers land here too.
        match: (s) => s.includes("Property closed lost"),
        namePattern: "Call | Reengage | Property closed lost mrr",
        searchTerm: "Property closed lost",
        context: "Contacts with a closed-lost property deal, re-marketed our plans by email and then called.",
        // Verified against real data (2026-10-26): "closed" AND "lost" AND "mrr" returns exactly
        // the 1 task created so far (21 Oct), nothing else.
        attributionSearch: { tokens: ["closed", "lost", "mrr"], ownerFiltered: false },
        // Email + call, so enrollment-window rules apply (see outcomeForEnrollmentTask).
        // Restricted to campaignRepIds because the property team works these contacts in parallel.
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        // "MRR Reengage - Closed Lost Property Deals - 1026" (subject "Buying takes weeks. Owning
        // takes years.") went out at 15:48 UTC on 21 Oct, 3h before the first call task. The window
        // opens at the send for tasks created within 24h of it (see attributionStartMs).
        campaignEmail: { id: 491653236932, sentAt: "2026-10-21T15:48:24Z" },
      },
      {
        key: "black-friday",
        label: "Black Friday — Ads",
        // Real subjects: "#1 |  Call | Black Friday | 50% off 6 month - Core Plans" (double space
        // after "#1 |") and, per the team, "Call | Black Friday | Free Company - Core Plans" (none
        // yet on 26 Oct). First tasks 23 Oct from "Testing | Growth | Black Friday post ad flow -
        // Calls only | 1026". Last year's "#1 | Call | High Priority | Black Friday Stock" tasks
        // don't end in "Core Plans", so they don't match.
        // From 23 Nov the subjects gained "Active": "Call | Active | Black Friday | 50% off 6 month -
        // Core Plans" (314 tasks by 30 Nov, which the old "Call | Black Friday |" match missed) and,
        // from 1 Dec, "Call | Active | Black Friday Ads - Core Plans". Match any of them. The
        // reengage tab's "Interest:" subjects don't contain "Core Plans", so they stay out.
        match: (s) => s.includes("Black Friday") && s.includes("Core Plans"),
        namePattern: "Call | Active | Black Friday | 50% off 6 month - Core Plans / Black Friday Ads - Core Plans",
        searchTerm: "Black Friday",
        context: "Ad leads for the Black Friday offer on Core Plans (50% off for 6 months, or a free company): emails plus call tasks after the post-ad flow. The database re-engagement is its own tab (Black Friday — Reengage).",
        // Verified against real data (2026-10-26): "Black" AND "Friday" AND "Core" AND "Plans" returns
        // exactly the 7 tasks of this campaign, portal-wide, even with no date filter.
        attributionSearch: { tokens: ["Black", "Friday", "Core", "Plans"], ownerFiltered: false },
        // Calls only, worked by the same team as LTD missed leads, so the same rules — see reengage-ltd.
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["76256251", "1297173186", "29178925", "35666443", "30345554", "30035011"], // Asya, Chey, Yoana, Billy Hunt, Iglesias Ang, Carlos Lam
        noCampaignEmail: true,
        meetingsAnyHost: true,
        // Display only. Sent at the same moment as each #1 task (7 of 7 contacts, 26 Oct). It has
        // no meeting-booking button, so noCampaignEmail stays true (self-booked = "by rep").
        emails: [{ id: 495692031170 }],
      },
      {
        key: "end-of-year",
        label: "End of Year offer — Ads",
        // The Black Friday offer ended 1 Dec 2026 and the ads flow (same workflows as Black Friday —
        // Ads) was switched to the End of Year offer. Subject per the team (2 Dec, none created yet):
        // "#1 | Call | Active | Core Plans - End of Year offer". Only tasks with this subject count;
        // earlier tasks keep their Black Friday subject and stay on that tab.
        match: (s) => s.includes("End of Year offer"),
        namePattern: "Call | Active | Core Plans - End of Year offer",
        searchTerm: "End of Year offer",
        context: "Ad leads for the End of Year offer on Core Plans (follows the Black Friday ads), called by the SDR team.",
        // Checked 2 Dec: "End" AND "Year" AND "offer" matches no existing task, portal-wide.
        attributionSearch: { tokens: ["End", "Year", "offer"], ownerFiltered: false },
        // Same flow and team as Black Friday — Ads, so the same rules.
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["76256251", "1297173186", "29178925", "35666443", "30345554", "30035011"], // Asya, Chey, Yoana, Billy Hunt, Iglesias Ang, Carlos Lam
        noCampaignEmail: true,
        meetingsAnyHost: true,
      },
      {
        key: "black-friday-reengage",
        closed: true, // Closed 7 Dec (Beth): 31 open tasks deleted, backup in Downloads.
        label: "Black Friday — Reengage",
        // Real subject: "#1 |  Call | Black Friday | 50% off Core (6 months) | Interest: Accounting"
        // (double space after "#1 |"). The BF re-engagement emails (workflow 5336168655) go to the
        // existing database (stock-onboarding list: Ltd owners + A&T interest, nobody on a current
        // plan); anyone who clicks gets this task. 42 #1s created 12 Nov 2026 for Billy, by
        // "Testing | Growth | Black Friday (AD+Reengage) - Calls only MRR | 1026", which also makes
        // the ads tab's "… - Core Plans" tasks — so the two tabs split on subject, not workflow.
        // "Interest:" keeps the ads tab's subjects out; "Core Plans" keeps these out of that tab.
        // Open tasks renamed 13 Nov to "Call | Reengage | Black Friday email | Interest: Accounting",
        // so match both the old and new phrasing (done tasks keep the old subject).
        match: (s) =>
          (s.includes("Call | Black Friday |") || s.includes("Call | Reengage | Black Friday email |")) &&
          s.includes("Interest:"),
        namePattern: "Call | Reengage | Black Friday email | Interest: …",
        searchTerm: "Black Friday",
        context: "Existing database (Ltd owners and A&T-interested non-customers) emailed the Black Friday offer (50% off Core for 6 months); anyone who clicks gets a call. They can also book a meeting straight from the email.",
        // Verified against real data (12 Nov): "Black" AND "Friday" AND "Interest" returns only
        // this campaign's tasks, portal-wide.
        attributionSearch: { tokens: ["Black", "Friday", "Interest"], ownerFiltered: false },
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["76256251", "1297173186", "29178925", "35666443", "30345554", "30035011"], // Asya, Chey, Yoana, Billy Hunt, Iglesias Ang, Carlos Lam
        meetingsAnyHost: true,
        // The emails carry a booking link tagged utm_campaign=bf_reengage_1126 (7 meetings by
        // 12 Nov, several booked before the contact's call task existed). Every meeting with this
        // UTM is listed on the Meetings card, with or without a call task, and a task whose contact
        // booked one counts as "Meeting booked — from email" whenever it was booked.
        // + the Complete 50% off email (27 Nov), whose links carry its own utm_campaign.
        utmMeetings: ["bf_reengage_1126", "BF50OFF_COMPLETE_1126"],
        // The re-engagement email is a one-off A/B batch send, not sent by either workflow:
        // "BF26 | Reengage email 01 - Specialised Accounting | 1126" (list 24683). Only list it —
        // ownEmailsOnly stops the ads workflow's email (5163907314) showing on this tab.
        emails: [
          { id: 511986247886, label: "BF26 Reengage email 01 — Company leads — Specialised Accounting (A/B)" },
          // Batch send 16 Nov to the company-signal list; B version is 514859070672.
          { id: 512759344376, label: "BF26 Reengage email 02 — Company leads — Cheaper Accounting (A/B)" },
          // Batch send 19 Nov to the no-company-signal, active-90d list (~27k).
          { id: 519327638751, label: "BF26 Reengage email 01 — Generic leads — Specialised Accounting" },
          // Final reminder to all leads, 25 Nov ("Can I save you a slot before Monday?").
          { id: 523440659661, label: "BF26 Reengage — All leads — Final reminder" },
          // Complete plan offer, sent 27 Nov ("Is your letting agent worth 15% of your rent?", A/B).
          { id: 524350737633, label: "BF26 Complete 50% off — email 01 (A/B)" },
        ],
        ownEmailsOnly: true,
      },
      {
        key: "properties-outside",
        closed: true, // Moved under "Closed" on the dashboard (9 Nov) — data still computed/shown.
        label: "Follow-up — Properties outside GG company",
        // Real subject: "#1 |  Call | Follow-up | Properties outside GG company (Joe's email followup)"
        // (double space after "#1 |"), from "Testing | Growth | Properties outside GG company - mrr |
        // 1026", first 21 tasks 26 Oct. Briefly counted in reengage-ltd (27 Oct), now its own page.
        match: (s) => s.includes("Properties outside GG company"),
        namePattern: "Call | Follow-up | Properties outside GG company",
        searchTerm: "Properties outside GG company",
        context: "Customers holding properties outside their GetGround company, called as a follow-up to Joe's email.",
        // Verified against real data (27 Oct): "Properties" AND "outside" AND "GG" AND "company"
        // returns exactly the 21 tasks of this campaign, portal-wide.
        attributionSearch: { tokens: ["Properties", "outside", "GG", "company"], ownerFiltered: false },
        // Calls only, worked by the SDRs (reassigned from Asya/Chey/Yoana on 27 Oct) — same rules
        // as reengage-ltd. Joe's email isn't a HubSpot marketing email, so there's no email card and
        // a self-booked meeting counts as "by rep".
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["76256251", "1297173186", "29178925", "35666443", "30345554", "30035011"], // Asya, Chey, Yoana, Billy Hunt, Iglesias Ang, Carlos Lam
        noCampaignEmail: true,
        meetingsAnyHost: true,
      },
      {
        key: "rent-anniversary",
        closed: true, // Moved under "Closed" on the dashboard (10 Nov) — data still computed/shown.
        label: "Experiment — Rent anniversary (Complete upsell)",
        // Real subject: "#1 |  Call | Complete Upsell | rent anniversary" (double space after "#1 |"),
        // from workflow 5209072844 "Experiment | Growth | Rent anniversary | 1026" (live 28 Oct).
        // Customers get a Renters' Rights Act rent-review nurture email 8–10 weeks before their rent
        // anniversary (date pushed daily by ~/code/growth/rent-anniversary-sync); anyone who clicks
        // with a phone gets this task, assigned to Yoana. Note "Complete Upsell" here, not the
        // upsell-complete project's "Upsell | Complete", so the two don't collide.
        match: (s) => s.includes("Complete Upsell | rent anniversary"),
        namePattern: "Call | Complete Upsell | rent anniversary",
        searchTerm: "rent anniversary",
        context: "Customers 8–10 weeks from their rent anniversary, emailed about the Renters' Rights Act once-a-year rent increase rule; anyone who clicks gets a call about Complete.",
        // Verified against real data (28 Oct): "rent" AND "anniversary" returns 0 tasks portal-wide
        // before launch (the one test task was deleted), so nothing else collides.
        attributionSearch: { tokens: ["rent", "anniversary"], ownerFiltered: false },
        // Calls only, worked by Yoana / the same team — same rules as the other recent campaigns.
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["76256251", "1297173186", "29178925", "35666443", "30345554", "30035011"], // Asya, Chey, Yoana, Billy Hunt, Iglesias Ang, Carlos Lam
        // The email has no meeting-booking button, so a self-booked meeting counts as "by rep".
        noCampaignEmail: true,
        meetingsAnyHost: true,
        // Display only: the automated nurture email each contact gets on enrolment.
        emails: [{ id: 501489227985, label: "RRA rent review nurture" }],
      },
      {
        key: "hapi-areas",
        closed: true, // Closed 7 Dec (Beth): 25 open #2/#3 tasks deleted, backup in Downloads.
        label: "Complete upsell — hapi areas (Gordon)",
        // Real subject: "#1 |  Call | Complete Upsell | hapi areas" (double space after "#1 |"),
        // 84 tasks created by API on 3 Nov 2026 for Gordon Chirwa (hapi), due 4 Nov. Core customers
        // (plus 11 non-customers) with property in Manchester, Birmingham or Liverpool who hit a
        // Complete target (rent £1k+, 3+ properties or a saving on Joe's list). Call fields set,
        // 3 attempts, Gordon is contact owner so #2/#3 also go to him. Each contact has a
        // "Gordon – Complete call prep" note.
        match: (s) => s.includes("Complete Upsell | hapi areas"),
        namePattern: "Call | Complete Upsell | hapi areas",
        searchTerm: "hapi areas",
        context: "Core customers (and a few non-customers) with property in hapi's areas (Manchester, Birmingham, Liverpool), called by Gordon from hapi to pitch Complete with lettings.",
        // Verified against real data (3 Nov): "hapi" AND "areas" returns exactly the 84 tasks of
        // this campaign, portal-wide, all owned by Gordon.
        attributionSearch: { tokens: ["hapi", "areas"], ownerFiltered: false },
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["39630337"], // Gordon Chirwa (hapi)
        // Only Gordon works these: hide the default Asya/Chey rep rows, and name him (his HubSpot
        // user has no first/last name, so it would otherwise show his email).
        onlyActualReps: true,
        repNames: { "39630337": "Gordon Chirwa" },
        noCampaignEmail: true,
        meetingsAnyHost: true,
      },
      {
        key: "rra-cantonese-webinar",
        label: "Webinar follow-up — RRA Cantonese (Carlos)",
        // Planned subject: "#1 | Call | Webinar follow-up | RRA Cantonese" for registrants/attendees of
        // the 17 Nov 2026 Cantonese Renters' Rights webinar (influencer leads: SmallFishBa, HKEXLIVE,
        // UK POA, Coco Gor, Moon Ma, Pure Sourcing), worked by Florence and Yoana, pitching Complete.
        // Lists: registrants 24980, attendees 24972, follow-up send 24979.
        match: (s) => s.includes("RRA Cantonese"),
        namePattern: "Call | Webinar follow-up | RRA Cantonese",
        searchTerm: "RRA Cantonese",
        context: "Registrants and attendees of the 17 Nov Cantonese Renters' Rights webinar (influencer leads), called by Carlos about Complete.",
        // Verified 17 Nov (before any tasks existed): "RRA" AND "Cantonese" returns 0 tasks portal-wide.
        attributionSearch: { tokens: ["RRA", "Cantonese"], ownerFiltered: false },
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["30035011", "279864776", "29178925"], // Carlos Lam (18 Nov: 186 #1 tasks, now contact owner), Florence Chan, Yoana Chung
        onlyActualReps: true,
        repNames: { "30035011": "Carlos Lam", "279864776": "Florence Chan", "29178925": "Yoana Chung" },
        noCampaignEmail: true,
        meetingsAnyHost: true,
        emails: [
          { id: 497998695632, label: "Invite 1 (Chinese)" },
          { id: 506327640273, label: "Invite 2 (English, from Yoana)" },
          { id: 516366363861, label: "Reminder (day of)" },
          { id: 517533297888, label: "Follow-up (recording)" },
        ],
      },
      {
        key: "landlord-savings-calculator",
        label: "Experiment — Landlord savings calculator (Plans)",
        // Real subject: "#1 |  Call | Experiment | Landlord savings calculator - Plans" (double space
        // after "#1 |"), from "Testing | Growth | Adam's Landlord Savings Calculator | 1126". First 15
        // tasks 3 Nov 12:54, assigned to Billy, Iglesias and Carlos.
        match: (s) => s.includes("Landlord savings calculator"),
        namePattern: "Call | Experiment | Landlord savings calculator - Plans",
        searchTerm: "Landlord savings calculator",
        context: "Leads from the Landlord Savings Calculator, called about Plans.",
        // Verified against real data (3 Nov): "Landlord" AND "savings" AND "calculator" returns
        // exactly the 15 tasks of this campaign, portal-wide. The older "Website | … calculator" and
        // "L&M Calculator Lead" tasks don't contain "savings".
        attributionSearch: { tokens: ["Landlord", "savings", "calculator"], ownerFiltered: false },
        // Calls only (no campaign email went to these contacts), worked by the LTD missed leads team,
        // so the same rules — see reengage-ltd.
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["76256251", "1297173186", "29178925", "35666443", "30345554", "30035011"], // Asya, Chey, Yoana, Billy Hunt, Iglesias Ang, Carlos Lam
        noCampaignEmail: true,
        meetingsAnyHost: true,
      },
      {
        key: "accounting-vsl",
        label: "Experiment — Accounting VSL call back (Plans)",
        // Real subject: "#1 |  Call | Experiment | Accounting Call Back- Plans" (double space after
        // "#1 |", no space before "-"), from the accounting VSL (ACC) form. First tasks 16 Nov 2026,
        // all assigned to Billy; #2s made by the call automation.
        match: (s) => s.includes("Accounting Call Back"),
        namePattern: "Call | Experiment | Accounting Call Back- Plans",
        searchTerm: "Accounting Call Back",
        context: "Leads from the accounting VSL (ACC) form who asked for a call back, called about Plans.",
        // Verified against real data (23 Nov): "Accounting" AND "Back" returns exactly the 9 tasks of
        // this campaign, portal-wide. The Black Friday "Interest: Accounting" tasks don't contain "Back".
        attributionSearch: { tokens: ["Accounting", "Back"], ownerFiltered: false },
        // Same set-up as the Landlord savings calculator: calls only, no campaign email.
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["76256251", "1297173186", "29178925", "35666443", "30345554", "30035011"], // Asya, Chey, Yoana, Billy Hunt, Iglesias Ang, Carlos Lam
        noCampaignEmail: true,
        meetingsAnyHost: true,
      },
      {
        key: "unprofitable-landlord",
        label: "Active — Unprofitable Landlord (Plans)",
        // Real subject: "#1 |  Call | Active | Unprofitable Landlord - Plans" (double space after
        // "#1 |"; the #2 has a single space). First tasks 23 Nov 2026, all assigned to Billy (Adam, 27 Nov).
        match: (s) => s.includes("Unprofitable Landlord"),
        namePattern: "Call | Active | Unprofitable Landlord - Plans",
        searchTerm: "Unprofitable Landlord",
        context: "Landlords whose buy-to-let isn't making a profit, called about Plans.",
        // Verified against real data (27 Nov): "Unprofitable" AND "Landlord" returns exactly the 3
        // tasks of this campaign, portal-wide, and no others.
        attributionSearch: { tokens: ["Unprofitable", "Landlord"], ownerFiltered: false },
        // Same set-up as the Accounting VSL / Landlord savings calculator: calls only, no campaign email.
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["76256251", "1297173186", "29178925", "35666443", "30345554", "30035011"], // Asya, Chey, Yoana, Billy Hunt, Iglesias Ang, Carlos Lam
        noCampaignEmail: true,
        meetingsAnyHost: true,
      },
      {
        key: "lettings-saving",
        label: "Active — Lettings Saving calculator [S5] (Plans)",
        // /lettings-calculator page, HubSpot form "Lettings Saving Form [S5]" (live 2 Dec; Adam, 3 Dec).
        // Real subject: "#1 |  Call | Active | Letting CALC - Platform" (double space), first tasks
        // 3 Dec, all Billy's. Meetings/leads are also counted from the form (FORM_LEADS in index.html).
        match: (s) => s.includes("Letting CALC"),
        namePattern: "Call | Active | Letting CALC - Platform",
        searchTerm: "Letting CALC",
        context: "Leads from the /lettings-calculator page (Lettings Saving Form [S5]): agent fees vs GetGround lettings.",
        // Verified 3 Dec: "Letting" AND "CALC" returns exactly the 5 tasks of this campaign, portal-wide.
        attributionSearch: { tokens: ["Letting", "CALC"], ownerFiltered: false },
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["76256251", "1297173186", "29178925", "35666443", "30345554", "30035011"], // Asya, Chey, Yoana, Billy Hunt, Iglesias Ang, Carlos Lam
        noCampaignEmail: true,
        meetingsAnyHost: true,
      },
      {
        key: "lettings-saving-vsl",
        label: "Active — Lettings Saving VSL [S6] (Plans)",
        // /free-lettings-consult VSL (6 months free lettings), HubSpot form "Lettings Saving VSL Form [S6]"
        // (live 2 Dec; Adam, 3 Dec). Real subject: "#1 |  Call | Active | Letting VSL - Platform",
        // first tasks 2 Dec, all Billy's.
        match: (s) => s.includes("Letting VSL"),
        namePattern: "Call | Active | Letting VSL - Platform",
        searchTerm: "Letting VSL",
        context: "Leads from the /free-lettings-consult VSL (Lettings Saving VSL Form [S6]): 6 months free lettings.",
        // Verified 3 Dec: "Letting" AND "VSL" returns exactly the 2 tasks of this campaign, portal-wide.
        attributionSearch: { tokens: ["Letting", "VSL"], ownerFiltered: false },
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["76256251", "1297173186", "29178925", "35666443", "30345554", "30035011"], // Asya, Chey, Yoana, Billy Hunt, Iglesias Ang, Carlos Lam
        noCampaignEmail: true,
        meetingsAnyHost: true,
      },
      {
        key: "new-meta-form-btl",
        label: "Active — New Meta Form BTL (Property)",
        // Real subject: "#1 | Call | Active | New Meta Form BTL - Property". First tasks 26 Nov 2026, all Carlos's (Adam, 27 Nov).
        match: (s) => s.includes("New Meta Form BTL"),
        namePattern: "Call | Active | New Meta Form BTL - Property",
        searchTerm: "New Meta Form BTL",
        context: "Leads from the new Meta property lead form, called about Property.",
        // Verified against real data (27 Nov): "Meta" AND "BTL" returns exactly the 4
        // tasks of this campaign, portal-wide, and no others.
        attributionSearch: { tokens: ["Meta", "BTL"], ownerFiltered: false },
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["76256251", "1297173186", "29178925", "35666443", "30345554", "30035011"], // Asya, Chey, Yoana, Billy Hunt, Iglesias Ang, Carlos Lam
        noCampaignEmail: true,
        meetingsAnyHost: true,
      },
      {
        key: "ltd-company-btl-lm",
        label: "Active — Should you get a limited company for your BTL (Property)",
        // Real subject: "#1 | Call | Active | Should you get a limited company for your BTL LM - Property". First tasks 25 Nov 2026, all Carlos's (Adam, 27 Nov).
        match: (s) => s.includes("Should you get a limited company for your BTL"),
        namePattern: "Call | Active | Should you get a limited company for your BTL LM - Property",
        searchTerm: "Should you get a limited company for your BTL",
        context: "Leads from the Should you get a limited company for your BTL lead magnet, called about Property.",
        // Verified against real data (27 Nov): "Should" AND "limited" returns exactly the 14
        // tasks of this campaign, portal-wide, and no others.
        attributionSearch: { tokens: ["Should", "limited"], ownerFiltered: false },
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["76256251", "1297173186", "29178925", "35666443", "30345554", "30035011"], // Asya, Chey, Yoana, Billy Hunt, Iglesias Ang, Carlos Lam
        noCampaignEmail: true,
        meetingsAnyHost: true,
      },
      {
        key: "best-budget-btl",
        label: "Active — Best Budget For BTL (Property)",
        // Real subject: "#1 | Call | Active | Best Budget For BTL  - Property". First tasks 23 Nov 2026, all Carlos's (Adam, 27 Nov).
        match: (s) => s.includes("Best Budget For BTL"),
        namePattern: "Call | Active | Best Budget For BTL  - Property",
        searchTerm: "Best Budget For BTL",
        context: "Leads from the Best Budget For BTL campaign, called about Property.",
        // Verified against real data (27 Nov): "Best" AND "Budget" AND "BTL" returns exactly the 9
        // tasks of this campaign, portal-wide, and no others.
        attributionSearch: { tokens: ["Best", "Budget", "BTL"], ownerFiltered: false },
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["76256251", "1297173186", "29178925", "35666443", "30345554", "30035011"], // Asya, Chey, Yoana, Billy Hunt, Iglesias Ang, Carlos Lam
        noCampaignEmail: true,
        meetingsAnyHost: true,
      },
      {
        key: "best-setup-btl",
        label: "Active — Best Setup For BTL VSL (Property)",
        // /btl-consult VSL, HubSpot form "Best Setup For BTL Form [P1]" (Adam, 27 Nov). Real subject (first tasks
        // ~1 Dec): "Call | Active | Best Setup VSL - Property" — not the "Best Setup For BTL" guessed on 27 Nov.
        // Meetings are still counted from the form (FORM_LEADS in index.html).
        match: (s) => s.includes("Best Setup"),
        namePattern: "Call | Active | Best Setup VSL - Property",
        searchTerm: "Best Setup VSL",
        context: "Leads from the /btl-consult VSL (Best Setup For BTL Form [P1]); £30k+ deposits can book a call themselves.",
        // Verified against real data (2 Dec): "Best" AND "Setup" returns exactly the 4 tasks of this
        // campaign, portal-wide, and no others.
        attributionSearch: { tokens: ["Best", "Setup"], ownerFiltered: false },
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["76256251", "1297173186", "29178925", "35666443", "30345554", "30035011"], // Asya, Chey, Yoana, Billy Hunt, Iglesias Ang, Carlos Lam
        noCampaignEmail: true,
        meetingsAnyHost: true,
      },
      {
        key: "hands-free-property",
        label: "Active — Hands Free Property VSL (Property)",
        // /tpwp-consult time-poor VSL, HubSpot form "Hands Free Property [P4]" (Adam, 27 Nov). No call tasks yet: the subject is assumed from Carlos's other P campaigns — update `match` once the workflow's first task appears. Counted from the form meanwhile (FORM_LEADS in index.html).
        match: (s) => s.includes("Hands Free Property"),
        namePattern: "Call | Active | Hands Free Property - Property",
        searchTerm: "Hands Free Property",
        context: "Leads from the /tpwp-consult time-poor professionals VSL (Hands Free Property [P4]); £30k+ deposits can book a call themselves.",
        // 27 Nov: "Hands" AND "Free" matches 0 tasks portal-wide (none created yet), so no
        // other campaign's tasks can be pulled in. Re-check once real tasks exist.
        attributionSearch: { tokens: ["Hands", "Free"], ownerFiltered: false },
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["76256251", "1297173186", "29178925", "35666443", "30345554", "30035011"], // Asya, Chey, Yoana, Billy Hunt, Iglesias Ang, Carlos Lam
        noCampaignEmail: true,
        meetingsAnyHost: true,
      },
      {
        key: "google-property",
        label: "Active — Google Property (Property)",
        // Google Ads property leads (form "Property Google Ads Lead Capture - 042026"). Real subject:
        // "#1 |  Call | Active Lead | Google property | Deposit: <band>", since 13 Oct 2026, split between
        // Carlos, Tristan, Eamon and David (Adam, 4 Dec). ~800 tasks since 13 Oct, so tasks are counted
        // from 21 Nov (same start as the P1–P4 property pages) and the project loads in its own
        // /api/stats?only=google-property call (separateStats) — the main stats call is at ~42 of the
        // ~50 Cloudflare subrequests.
        separateStats: true,
        match: (s) => s.includes("Google property"),
        namePattern: "Call | Active Lead | Google property",
        searchTerm: "Google property",
        context: "Leads from the Property Google Ads lead form, called about Property. Tasks counted from 21 Nov 2026 (the Google property calls started 13 Oct).",
        // Verified 4 Dec: "Google" AND "Deposit" returns only these tasks (823 since 13 Oct), portal-wide.
        attributionSearch: { tokens: ["Google", "Deposit"], ownerFiltered: false, filters: [{ propertyName: "hs_createdate", operator: "GTE", value: String(Date.parse("2026-11-21T00:00:00Z")) }] },
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["30035011", "454086197", "1183611640", "32079545"], // Carlos Lam, Tristan Webel, Eamon, David
        noCampaignEmail: true,
        meetingsAnyHost: true,
      },
      {
        key: "reengage-post-webinar-bf",
        closed: true, // Closed 7 Dec (Beth): last open task deleted, backup in Downloads.
        label: "Reengage — Post BF webinar email (follow up)",
        // Real subject: "#1 | Call | Reengage | Post-webinar email (BF 50% off 6M)" (single space),
        // created by API on 9 Nov 2026 for Billy Hunt: everyone who ever clicked "Black Friday post
        // webinar email - 1126" (content 506510187755), from static segment 24605 (minus DNC / P&P
        // segments and anyone already in a call chain). 180 created, 62 without a usable phone were
        // closed and renamed "Removed | no valid phone number", leaving 118. Contacts carry the Call
        // Automation fields (3 calls), so "Always on｜Growth｜Call Automation | Task Creation" makes
        // the #2/#3 with the same title.
        match: (s) => s.includes("Post-webinar email (BF"),
        namePattern: "Call | Reengage | Post-webinar email (BF 50% off 6M)",
        searchTerm: "Post-webinar email",
        context: "Contacts who clicked the Black Friday post-webinar email (Budget 2026 replay, 50% off for 6 months), called by Billy.",
        // Verified against real data (9 Nov): "webinar" AND "BF" returns exactly the 118 live tasks of
        // this campaign, portal-wide. The renamed "Removed | …" tasks don't match.
        attributionSearch: { tokens: ["webinar", "BF"], ownerFiltered: false },
        outcomeMatching: "enrollment",
        campaignRepsOnly: true,
        campaignRepIds: ["35666443"], // Billy Hunt
        onlyActualReps: true,
        // The email went out days before the tasks (they target past clickers), so it doesn't open
        // the attribution window; a self-booked meeting counts as "by rep".
        noCampaignEmail: true,
        meetingsAnyHost: true,
        // Display only: the email these contacts clicked.
        emails: [{ id: 506510187755 }],
      },
    ],
  },
};

// Leading "#N |" (or "Call Task #N |") in the task title is the call-attempt number in this
// naming convention.
function callNumber(subject) {
  const m = /#(\d+)\s*\|/.exec(subject || "");
  return m ? m[1] : null;
}

// Month in a "... month end Oct 26" title, as "Oct 2026" plus a sortable key (projects with
// breakdownBy: "month").
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function monthOfSubject(subject) {
  const m = /month end\s+([A-Za-z]{3})[a-z]*\s+(\d{2,4})/i.exec(subject || "");
  if (!m) return null;
  const mi = MONTHS.findIndex((x) => x.toLowerCase() === m[1].slice(0, 3).toLowerCase());
  if (mi < 0) return null;
  const year = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
  return { label: `${MONTHS[mi]} ${year}`, sort: year * 100 + mi };
}

// Takes the task's properties: match() gets the subject plus the props, for projects that also
// split on the workflow that created the task (hs_object_source_detail_1).
function classifyProject(report, task) {
  const p = (report.projects || []).find((p) => p.match(task.hs_task_subject || "", task));
  return p ? p.key : "other";
}

// ---- Call-outcome matching --------------------------------------------------------------
// This account has no direct task<->call association (confirmed by testing
// /crm/v4/associations/tasks/calls/batch/read on real completed tasks — always
// NO_ASSOCIATIONS_FOUND). We reconstruct the link via the shared contact, per the method in
// hubspot_task_call_matching_logic.md:
//   - contact-mediated join (only usable edge)
//   - OUTBOUND calls only
//   - time-bounded around an anchor
//   - same owner is a *preference* (ranking), not a hard gate
//
// Anchor choice: doc §8 flags the general-population completion anchor as UNRELIABLE for
// auto-generated bulk/admin-completed campaign tasks (its example: nearest real call lands
// ~10 days before completion), prescribing creation+14 days for that cohort instead. All four
// projects here share that same "#N | Call | ..." naming convention, so an earlier version of
// this worker applied that override to the three "Reengage" projects.
//
// That assumption was tested against this account's real data and disproven: sampling every
// completed task in every project and checking both anchors directly against logged calls,
// the creation+14d/±7d anchor matched ZERO calls in ANY project (including Active Lead) — while
// the completion-time anchor matched the large majority in every project (75% of reengage-ltd,
// 45% of reengage-pack, 51% of reengage-unmigrated, 88% of active-lead). Concretely: reengage-ltd
// task 517484336353 (created 7 Sep, completed 9 Sep) has a real OUTBOUND call at 9 Sep 11:45:29
// — 19 seconds before its 11:45:48 completion timestamp, i.e. worked live, not bulk-completed
// weeks later. So in this account, unlike the doc's example, these tasks are completed by reps
// in real time when they make the call — the general-SDR pattern (doc §3), not the bulk pattern
// (§8). All four projects use the doc §3 completion anchor; the creation+14d constants are kept
// below (unused) for reference — don't reapply that override without re-running this same check.
const LIVE_WINDOW_BEFORE_MS = 2 * 60 * 60 * 1000; // doc §3: completion - 2h
const LIVE_WINDOW_AFTER_MS = 15 * 60 * 1000; // doc §3: completion + 15min
const CALL_MATCH_WINDOW_MS = 7 * 24 * 60 * 60 * 1000; // unused bulk-cohort window, kept for reference
const CAMPAIGN_ANCHOR_OFFSET_MS = 14 * 24 * 60 * 60 * 1000; // unused bulk-cohort anchor, kept for reference

// Disposition categorisation (doc §6). Matched on label since this account's custom
// dispositions aren't guaranteed to share the doc's example GUIDs; labels are pulled live
// from /calling/v1/dispositions, not hardcoded.
const CONNECTED_ANSWERED = new Set(["Progress to deal", "Positive", "Thinking about it", "Ring back later", "Not a fit", "Uninterested"]);
const NO_CONTACT = new Set(["No answer", "Busy", "Left voicemail"]);
const INVALID = new Set(["Wrong number"]);
// Legacy/generic Aircall dispositions that mean "someone picked up" but carry no real
// outcome — doc is explicit these are NOT "answered" under the strict definition.
const GENERIC_CONNECTED = new Set(["Connected", "Left live message"]);

function categoriseDisposition(label) {
  if (!label) return "no_disposition";
  if (CONNECTED_ANSWERED.has(label)) return "answered";
  if (NO_CONTACT.has(label)) return "no_contact";
  if (INVALID.has(label)) return "invalid";
  if (GENERIC_CONNECTED.has(label)) return "unclassified_connected";
  return "unclassified_connected"; // unknown/legacy label — treat as connected-but-unclear rather than silently dropping
}

// Soft gate: a single shared password, password-only (no username field) — a small custom
// login page + cookie, not HTTP Basic Auth (whose browser-native prompt always shows a
// username field alongside the password, which isn't removable) and not a full Cloudflare
// Access/Zero Trust setup. Enter the password once, get a long-lived cookie, done — no
// per-user accounts. If the secret isn't set yet, this fails OPEN (site stays reachable)
// rather than locking everyone out before the secret exists — set SITE_PASSWORD to turn it on.
const AUTH_COOKIE = "bp";

function escapeAttr(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function isAuthed(request, env) {
  if (!env.SITE_PASSWORD) return true;
  const cookie = request.headers.get("Cookie") || "";
  const m = new RegExp(`(?:^|;\\s*)${AUTH_COOKIE}=([^;]+)`).exec(cookie);
  return !!m && decodeURIComponent(m[1]) === env.SITE_PASSWORD;
}

function loginPageHtml(redirectTo, wrongPassword) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Beth Reports</title>
<style>
  :root { color-scheme: light; }
  @media (prefers-color-scheme: dark) { :root { color-scheme: dark; } }
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
    background: light-dark(#f9f9f7, #0d0d0d); color: light-dark(#0b0b0b, #fff);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  form { display: flex; flex-direction: column; gap: 12px; width: 260px; padding: 28px;
    border: 1px solid light-dark(rgba(11,11,11,0.10), rgba(255,255,255,0.10)); border-radius: 10px;
    background: light-dark(#fcfcfb, #1a1a19); }
  h1 { font-size: 16px; margin: 0 0 4px; font-weight: 600; }
  input { font-size: 14px; padding: 8px 10px; border-radius: 6px;
    border: 1px solid light-dark(rgba(11,11,11,0.20), rgba(255,255,255,0.20));
    background: light-dark(#fff, #0d0d0d); color: inherit; }
  button { font-size: 14px; padding: 8px 10px; border-radius: 6px; border: none; cursor: pointer;
    background: #2a78d6; color: #fff; font-weight: 600; }
  .error { color: #d03b3b; font-size: 12px; margin: 0; }
</style></head>
<body>
  <form method="POST" action="/__login">
    <h1>Beth Reports</h1>
    <input type="hidden" name="redirect" value="${escapeAttr(redirectTo)}" />
    <input type="password" name="password" placeholder="Password" autofocus required />
    ${wrongPassword ? `<p class="error">Wrong password.</p>` : ""}
    <button type="submit">Enter</button>
  </form>
</body></html>`;
}

async function handleLogin(request, env) {
  const form = await request.formData();
  const password = String(form.get("password") || "");
  const redirectTo = String(form.get("redirect") || "/");
  if (env.SITE_PASSWORD && password === env.SITE_PASSWORD) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: redirectTo,
        "Set-Cookie": `${AUTH_COOKIE}=${encodeURIComponent(password)}; Path=/; Max-Age=15552000; HttpOnly; Secure; SameSite=Lax`,
      },
    });
  }
  return new Response(loginPageHtml(redirectTo, true), { status: 401, headers: { "content-type": "text/html; charset=utf-8" } });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/__login") return handleLogin(request, env);
    // Machine-to-machine (n8n): own key, no site password.
    if (url.pathname === "/api/rep-queue-sync") return repQueueSync(request, url, env);
    // Twilio WhatsApp webhooks (marketing number): own key in the query string, no site password.
    if (url.pathname === "/api/twilio-wa") return twilioWhatsApp(request, url, env, ctx);
    // Google Ads script (Adam, 4 Dec): runs hourly inside the Google Ads account and POSTs daily
    // campaign spend here. Own key (GOOGLE_INGEST_KEY), no site password; stored in KV (SPEND_KV).
    if (url.pathname === "/api/google-spend-ingest") return googleSpendIngest(request, env);
    // Calendar Apps Script (Liquidity v2): own key (CAL_INGEST_KEY), no site password. Reading it back needs the password.
    if (url.pathname === "/api/calendar-ingest") return calendarIngest(request, env);
    if (!isAuthed(request, env)) {
      if (url.pathname.startsWith("/api/")) return json({ error: "Authentication required" }, 401);
      return new Response(loginPageHtml(url.pathname + url.search, false), { status: 401, headers: { "content-type": "text/html; charset=utf-8" } });
    }
    if (url.pathname === "/api/stats") return stats(url, env);
    if (url.pathname === "/api/outcomes") return outcomes(url, env);
    if (url.pathname === "/api/deals") return dealAttribution(url, env);
    if (url.pathname === "/api/emails") return campaignEmails(url, env);
    if (url.pathname === "/api/assets") return campaignAssets(url, env);
    if (url.pathname === "/api/referrals") return referrals(url, env);
    if (url.pathname === "/api/meetings") return meetingsBooked(url, env);
    if (url.pathname === "/api/consultant-load") return consultantLoad(url, env);
    if (url.pathname === "/api/rep-meetings") return repMeetings(url, env);
    if (url.pathname === "/api/rep-deals") return repDeals(url, env);
    if (url.pathname === "/api/pipeline-overview") return pipelineOverview(url, env);
    if (url.pathname === "/api/plans-month") return plansMonth(url, env);
    if (url.pathname === "/api/keys-month") return keysMonth(url, env);
    if (url.pathname === "/api/rep-hot-leads") return repHotLeads(url, env);
    if (url.pathname === "/api/calendar-off") return calendarOff(env);
    if (url.pathname === "/api/days-off") return daysOff(request, env);
    if (url.pathname === "/api/hot-dismiss") return hotDismiss(request, url, env);
    if (url.pathname === "/api/new-leads") return newLeads(url, env);
    if (url.pathname === "/api/enrichment") return enrichment(url, env);
    if (url.pathname === "/api/btl-calc") return btlCalcReport(url, env, ctx);
    if (url.pathname === "/api/chatgpt-ltd") return chatgptLtdReport(url, env, ctx);
    if (url.pathname === "/api/bf-pages") return bfPagesReport(url, env, ctx);
    if (url.pathname === "/api/campaign-leads") return campaignLeads(url, env);
    if (url.pathname === "/api/campaign-meetings") return campaignMeetings(url, env);
    if (url.pathname === "/api/form-leads") return formLeads(url, env);
    if (url.pathname === "/api/meta-creatives") return metaCreatives(url, env, ctx);
    if (url.pathname === "/api/meta-preview") return metaPreview(url, env);
    if (url.pathname === "/api/meta-spend") return metaSpend(url, env, ctx);
    if (url.pathname === "/api/meta-changes") return metaChanges(url, env, ctx);
    if (url.pathname === "/api/mrr-track") return mrrTrack(url, env, ctx);
    // Files tab (Adam, 13 Dec): saved form analyses (aggregates only), written by scripts/build-form-files.mjs into KV.
    if (url.pathname === "/api/files") return json((env.SPEND_KV && (await env.SPEND_KV.get("files:index", "json"))) || []);
    if (url.pathname.startsWith("/api/files/")) { const id = decodeURIComponent(url.pathname.slice(11)); if (!/^[a-z0-9-]{1,80}$/.test(id)) return json({ error: "bad id" }, 400);
      const r = env.SPEND_KV && (await env.SPEND_KV.get(`files:${id}`, "json")); return r ? json(r) : json({ error: "not found" }, 404); }
    if (url.pathname === "/api/google-spend") return googleSpend(url, env);
    if (url.pathname === "/api/watchlist") return TOOLS_LIB.toolsApi(url, env);
    if (url.pathname === "/api/list-sizes") return listSizes(url, env);
    if (url.pathname === "/api/rep-queue") return repQueue(url, env);
    if (url.pathname === "/api/rep-activity") return repActivity(url, env);
    if (url.pathname === "/api/rep-plan") return repPlan(url, env);
    // Per-campaign pages are query-string routed (/?campaign=key) rather than path-routed
    // (/campaign/key) — tried path-routing first, but it needs a server-side rewrite to the
    // SPA shell for a path with no matching static file, and that rewrite hit an asset-server
    // redirect-to-"/" quirk in local dev (untested whether it also affects production; not
    // worth the risk). Query-string avoids the rewrite entirely: "/" already serves
    // index.html with no custom logic, so this needs none either.
    return env.ASSETS.fetch(request);
  },
};

function getReport(url) {
  const reportKey = url.searchParams.get("report") || "mrr-nov-sprint";
  return [reportKey, REPORTS[reportKey]];
}

// HubSpot's Search API rate-limits concurrent requests more aggressively than other CRM
// endpoints. /api/stats and /api/outcomes each run their own searchTasksForAttribution() pass
// and the client fires both at once (Promise.all), so a 429 here is expected, not exceptional.
// Every HubSpot call in this file MUST go through this helper: a naive `fetch(...).then(r =>
// r.json())` treats a rate-limit error body (no `.results` field) as "0 results, no more
// pages" and silently truncates counts instead of failing loudly — verified this happening
// (Pack companies read as 3 total instead of 73, Unmigrated as 0 instead of 175) before this
// fix, with no error surfaced anywhere.
let HS_CALLS = 0; // diagnostic: HubSpot calls made (form-leads reports it, to watch the 50-subrequest cap)
async function hsFetch(url, opts, attempt = 0) {
  HS_CALLS++;
  const r = await fetch(url, opts);
  if (r.status === 429 && attempt < 5) {
    const retryAfterS = Number(r.headers.get("Retry-After")) || 1;
    await new Promise((res) => setTimeout(res, Math.max(retryAfterS * 1000, 500 * (attempt + 1))));
    return hsFetch(url, opts, attempt + 1);
  }
  if (r.status >= 500 && attempt < 3) {
    await new Promise((res) => setTimeout(res, 500 * (attempt + 1)));
    return hsFetch(url, opts, attempt + 1);
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`HubSpot API ${r.status} on ${url}: ${j.message || JSON.stringify(j)}`);
  return j;
}

// maxPages caps pages of 200 (HubSpot's search max). Hitting the cap used to silently truncate:
// the old fixed 10 x 100 = 1,000 cap dropped every task past the first 1,000 of the combined
// 5-project search (2,144 by 12 Oct), so Billy/Iglesias/Carlos's new Reengage LTD tasks never
// showed. Callers now get `truncated` back and must handle it rather than under-count.
async function runTaskSearch(API, H, filterGroups, maxPages = 50) {
  let after = null, page = 0, total = 0;
  const results = [];
  do {
    const body = {
      filterGroups,
      properties: ["hs_task_subject", "hs_task_status", "hubspot_owner_id", "hs_createdate", "hs_task_completion_date", "hs_task_priority", "hs_object_source_detail_1", "hs_timestamp", "hs_queue_membership_ids"],
      limit: 200,
    };
    if (after) body.after = after;
    const j = await hsFetch(`${API}/crm/v3/objects/tasks/search`, { method: "POST", headers: H, body: JSON.stringify(body) });
    total = j.total ?? total;
    results.push(...(j.results || []));
    after = j.paging && j.paging.next && j.paging.next.after;
    page++;
  } while (after && page < maxPages);
  return { total, results, truncated: !!after };
}

// Deal attribution (see dealAttribution below) is meant to answer "did this contact convert,"
// not "did rep X convert them" — a contact should count whether Asya, Chey, or an SDR working
// the same queue made the call. Per-project ownerIds filtering was silently dropping real
// conversions whose qualifying task landed on an untracked owner (e.g. Kerry Wilton's Active
// Lead task was assigned to SDR Billy Hunt, not Asya/Chey, so she never entered the tracked
// contact set even though her resulting Plans deal was real and Asya-owned).
// CONTAINS_TOKEN has no phrase matching (a single filter value like "Call | Active Lead" is
// treated as an OR of its words, confirmed against real data: 51k+ results, barely narrower
// than "LTD" alone), so each project here searches on its own AND-combination of distinctive
// words instead of an owner filter — verified against real data per project (see each
// project's attributionSearch comment in REPORTS above). One project ("Active Lead") has no
// word combination distinctive enough to isolate portal-wide and keeps the owner filter as a
// stopgap (attributionSearch.ownerFiltered: true) — see its comment above for what was tried.
async function searchTasksForAttribution(API, H, report, opts = {}) {
  const sprintStartMs = Date.parse(report.sprintStart);
  // outcomes() and dealAttribution() pin to the original 5 projects (maxProjects: 5) so their
  // exact pre-6th-project behavior (single filterGroups batch, no extra HubSpot round-trip) is
  // untouched — new projects beyond 5 land in stats() first (already verified working batched)
  // until outcomes/deals attribution's batching is proven safe under real concurrent load, not
  // just in isolated testing.
  const projects = opts.maxProjects ? (report.projects || []).slice(0, opts.maxProjects) : (report.projects || []);
  // A project's search is one filter group, plus one per orGroups entry (ORed) for projects that
  // need two word combinations — e.g. reengage-ltd also takes the Core Plan tasks of one workflow.
  const filterGroups = projects.flatMap((p) => [p.attributionSearch, ...(p.attributionSearch.orGroups || [])].map((cfg) => {
    const filters = cfg.tokens.map((token) => ({ propertyName: "hs_task_subject", operator: "CONTAINS_TOKEN", value: token }));
    // Optional exclusions (NOT_CONTAINS_TOKEN) for when the positive tokens collide with another
    // campaign — e.g. "Upsell"+"Complete" also matches the older "Complete Plan Upsell" tasks,
    // so that project excludes "Plan"/"Reengagement".
    (cfg.notTokens || []).forEach((token) => filters.push({ propertyName: "hs_task_subject", operator: "NOT_CONTAINS_TOKEN", value: token }));
    // Optional extra property filters, e.g. on the workflow that created the task.
    (cfg.filters || []).forEach((f) => filters.push(f));
    if (cfg.ownerFiltered) filters.push({ propertyName: "hubspot_owner_id", operator: "IN", values: report.ownerIds });
    filters.push({ propertyName: "hs_createdate", operator: "GTE", value: String(sprintStartMs) });
    return { filters };
  }));
  // HubSpot's Search API hard-caps filterGroups at 5 per request ("too many filterGroups")
  // — one group per project here, so a 6th project broke every endpoint at once (blank page,
  // no graceful fallback client-side). Batch into groups of <=5 and merge instead of assuming
  // the project count stays under the cap forever.
  // It also caps filters at 18 per request across all groups: adding the EPC project (14 Oct)
  // made the second batch 19 and HubSpot rejected it, blanking every campaign. So a batch
  // closes at 5 groups or before it would pass 18 filters, whichever comes first.
  const MAX_FILTER_GROUPS = 5;
  const MAX_FILTERS = 18;
  const batches = [];
  for (const g of filterGroups) {
    const cur = batches[batches.length - 1];
    if (cur && cur.length < MAX_FILTER_GROUPS && cur.reduce((n, x) => n + x.filters.length, 0) + g.filters.length <= MAX_FILTERS) cur.push(g);
    else batches.push([g]);
  }
  let total = 0, truncated = false;
  let results = [];
  // Filter groups are ORed within one request, but not across batches — a task matched by
  // projects in two different batches would otherwise be counted twice.
  const seen = new Set();
  for (const batch of batches) {
    const r = await runTaskSearch(API, H, batch, opts.maxPages);
    total += r.total;
    truncated ||= r.truncated;
    for (const t of r.results) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      results.push(t);
    }
  }
  // LTD missed leads Core Plan tasks go to whichever tab the contact's #1 went to, so tag the test
  // workflow contacts' tasks, then drop any that belong to the other LTD tab than this request's.
  if (results.some((t) => (t.properties?.hs_task_subject || "").includes("LTD missed leads - Core Plan"))) {
    await tagLtdCoreTesting(API, H, results);
    results = results.filter((t) => !t.properties.hs_task_subject.includes("LTD missed leads - Core Plan") || classifyProject(report, t.properties) !== "other");
  }
  // Projects can limit tracking to tasks owned by named reps (taskOwnerIds), e.g. plan-close
  // counts only the ICs' tasks, not stray #2s that landed with other contact owners.
  results = results.filter((t) => { const pc = (report.projects || []).find((x) => x.key === classifyProject(report, t.properties || {}));
    if (pc && pc.excludeTaskIds && pc.excludeTaskIds.includes(String(t.id || (t.properties || {}).hs_object_id))) return false;
    return !(pc && pc.taskOwnerIds && !pc.taskOwnerIds.includes(String((t.properties || {}).hubspot_owner_id))); });
  return { total, results, truncated };
}

// Sets ltd_core_testing on tasks of the LTD_CORE_TESTING_CONTACTS (3 subrequests: 287 contacts in
// batches of 100), which the two LTD projects' match() use.
async function tagLtdCoreTesting(API, H, results) {
  const assoc = await batchAssociations(API, H, "contacts", "tasks", LTD_CORE_TESTING_CONTACTS);
  const ids = new Set(Object.values(assoc).flat());
  for (const t of results) if (ids.has(String(t.id))) t.properties.ltd_core_testing = true;
}

// Live owner-name lookup, used so the per-rep breakdown shows whoever actually owns a task
// (e.g. Yoana Chung) rather than only the names hardcoded in report.ownerNames. Portal has
// ~117 owners total, so one paginated fetch is cheap and avoids N+1 lookups per distinct owner.
// owner id -> HubSpot user id (filled by fetchOwnerNames); used to tell who booked a meeting.
const OWNER_USER = {};
async function fetchOwnerNames(API, H) {
  const map = {};
  let after;
  do {
    const params = new URLSearchParams({ limit: "500" });
    if (after) params.set("after", after);
    const j = await hsFetch(`${API}/crm/v3/owners?${params}`, { headers: H });
    for (const o of j.results || []) {
      map[String(o.id)] = [o.firstName, o.lastName].filter(Boolean).join(" ").trim() || o.email || String(o.id);
      if (o.userId) OWNER_USER[String(o.id)] = String(o.userId);
    }
    after = j.paging && j.paging.next && j.paging.next.after;
  } while (after);
  return map;
}

// Optional ?from=YYYY-MM-DD&to=YYYY-MM-DD (both inclusive, UK calendar days) narrows the
// report to work done in that window: done tasks and outcomes by task completion date, deals
// by close date. Open tasks are a live backlog, so they always count whatever the range.
function londonMidnightMs(day) {
  const utc = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(utc)) return null;
  // Europe/London is UTC+0 or +1 — read the offset for that day rather than hardcoding BST.
  const tz = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", timeZoneName: "shortOffset" })
    .formatToParts(new Date(utc + 12 * 3600 * 1000)).find((x) => x.type === "timeZoneName")?.value || "GMT";
  const m = tz.match(/GMT([+-]\d+)?/);
  return utc - Number((m && m[1]) || 0) * 3600 * 1000;
}
function dateRange(url) {
  const from = url.searchParams.get("from"), to = url.searchParams.get("to");
  const fromMs = from ? londonMidnightMs(from) : null;
  const toMs = to ? londonMidnightMs(to) : null;
  if (fromMs == null && toMs == null) return null;
  const endMs = toMs == null ? null : toMs + 24 * 3600 * 1000; // exclusive end of the "to" day
  return { from, to, has: (ms) => !Number.isNaN(ms) && (fromMs == null || ms >= fromMs) && (endMs == null || ms < endMs) };
}

async function stats(url, env) {
  const [reportKey, report0] = getReport(url);
  if (!report0) return json({ error: `unknown report '${reportKey}'` }, 404);
  // separateStats projects (4 Dec) load in their own call, ?only=<key>, so each stays under
  // Cloudflare's ~50-subrequest cap; the main call leaves them out.
  const only = url.searchParams.get("only");
  // 14 Dec: closed campaigns load in their own call too (?only=closed) — the main call had reached
  // 46 of the 50 subrequests and was tipping over, which blanked the Calls counts to 0.
  const report = { ...report0, projects: (report0.projects || []).filter((p) => only === "closed" ? p.closed && !p.separateStats : only ? p.key === only : !p.separateStats && !p.closed) };
  if (only && !report.projects.length) return json({ error: `unknown campaign '${only}'` }, 404);
  const inCall = new Set(report.projects.map((p) => p.key));
  if (!env.HUBSPOT_TOKEN) return json({ error: "HUBSPOT_TOKEN secret not set" }, 500);
  const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
  const API = "https://api.hubapi.com";
  const PORTAL_ID = "25516403";

  try {
    // Uses searchTasksForAttribution (not searchTasks) for the same reason as deal attribution:
    // other reps genuinely work these queues too (e.g. Yoana Chung had 68 of 175 unmigrated-
    // customers tasks, 27 not-done, completely invisible here before this fix — the old
    // owner-filtered search never even fetched her tasks, not just excluded her from the rep
    // breakdown). Active Lead still stays owner-filtered per its attributionSearch config.
    const { results } = await searchTasksForAttribution(API, H, report);
    const range = dateRange(url);
    // Rep names are resolved live from HubSpot rather than a fixed list, so whoever actually
    // owns a task shows up correctly instead of being lumped in as unnamed/invisible.
    const ownerNameMap = await fetchOwnerNames(API, H);

    const buckets = {}; // project key -> { total, done, reps: {name:{created,done}}, callNumbers: {n:{total,done}}, priority: {level:n} }
    const emptyBucket = () => ({
      total: 0, done: 0,
      reps: Object.fromEntries(Object.values(report.ownerNames).map((n) => [n, { created: 0, done: 0 }])),
      callNumbers: {},
      months: {},
      priority: {},
    });

    const seenOwnerIds = new Set(Object.keys(report.ownerNames)); // for the button-link export below

    for (const t of results) {
      const p = t.properties || {};
      // Classify against every campaign (first match wins, as before the split), then keep only
      // this call's campaigns; "other" is counted by the main and closed calls (the page adds them).
      const key = classifyProject(report0, p);
      if (!inCall.has(key) && !(key === "other" && (!only || only === "closed"))) continue;
      const b = (buckets[key] ||= emptyBucket());
      const done = p.hs_task_status === "COMPLETED";
      // Compact per-task row so the page can re-slice by date range without refetching:
      // [repName, done 0/1, completion ms (0 if open), call number, month label, month sort, priority, due ms, created ms]
      {
        const pcfg0 = (report.projects || []).find((x) => x.key === key);
        const rn = p.hubspot_owner_id ? ((pcfg0 && pcfg0.repNames && pcfg0.repNames[p.hubspot_owner_id]) || report.ownerNames[p.hubspot_owner_id] || ownerNameMap[p.hubspot_owner_id] || `Owner ${p.hubspot_owner_id}`) : null;
        const mo0 = monthOfSubject(p.hs_task_subject);
        (b.taskRows ||= []).push([rn, done ? 1 : 0, done ? (Date.parse(p.hs_task_completion_date) || 0) : 0, callNumber(p.hs_task_subject) || "?", mo0 ? mo0.label : "?", mo0 ? mo0.sort : null, p.hs_task_priority || "NONE", Date.parse(p.hs_timestamp || p.hs_createdate) || 0, Date.parse(p.hs_createdate) || 0]);
      }
      // Outside the date range: drop done tasks completed outside it (open ones always count).
      if (done && range && !range.has(Date.parse(p.hs_task_completion_date))) continue;
      b.total++;
      if (done) b.done++;
      const num = callNumber(p.hs_task_subject) || "?";
      if (p.hubspot_owner_id) {
        seenOwnerIds.add(p.hubspot_owner_id);
        const pcfg = (report.projects || []).find((x) => x.key === key);
        const name = (pcfg && pcfg.repNames && pcfg.repNames[p.hubspot_owner_id]) || report.ownerNames[p.hubspot_owner_id] || ownerNameMap[p.hubspot_owner_id] || `Owner ${p.hubspot_owner_id}`;
        const rep = (b.reps[name] ||= { created: 0, done: 0 });
        rep.created++; if (done) rep.done++;
        // Open tasks by call number, for the rep hover ("3 left at #1, 2 at #2").
        if (!done) { rep.openByCall ||= {}; rep.openByCall[num] = (rep.openByCall[num] || 0) + 1; }
      }
      const cn = (b.callNumbers[num] ||= { total: 0, done: 0 });
      cn.total++; if (done) cn.done++;
      const month = monthOfSubject(p.hs_task_subject);
      const mo = (b.months[month ? month.label : "?"] ||= { total: 0, done: 0, sort: month ? month.sort : Infinity });
      mo.total++; if (done) mo.done++;
      const pri = p.hs_task_priority || "NONE";
      b.priority[pri] = (b.priority[pri] || 0) + 1;
    }

    const projects = (report.projects || []).map((cfg) => {
      const b = buckets[cfg.key] || emptyBucket();
      // Campaigns worked by one person only (e.g. hapi-areas = Gordon): drop the default
      // Asya/Chey rows that emptyBucket() seeds, keeping only reps who actually own tasks.
      if (cfg.onlyActualReps) b.reps = Object.fromEntries(Object.entries(b.reps).filter(([, v]) => v.created > 0));
      const byCallNumber = Object.entries(b.callNumbers)
        .map(([number, v]) => ({ number, ...v, notDone: v.total - v.done }))
        .sort((a, b2) => (a.number === "?" ? 1 : b2.number === "?" ? -1 : Number(a.number) - Number(b2.number)));
      const byMonth = cfg.breakdownBy === "month"
        ? Object.entries(b.months)
          .map(([month, v]) => ({ month, total: v.total, done: v.done, notDone: v.total - v.done, sort: v.sort }))
          .sort((a, b2) => a.sort - b2.sort)
          .map(({ sort, ...r }) => r)
        : undefined;
      const priorityBreakdown = Object.entries(b.priority)
        .map(([level, count]) => ({ level, count }))
        .sort((a, b2) => b2.count - a.count);
      return {
        key: cfg.key,
        label: cfg.label,
        context: cfg.context || "",
        closed: !!cfg.closed,
        taskViewQuery: cfg.searchTerm || "",
        taskNamePattern: cfg.namePattern || "",
        singleCall: !!cfg.singleCall,
        hasEmails: projectEmails(cfg).length > 0,
        tasks: { total: b.total, done: b.done, notDone: b.total - b.done, reps: b.reps, byCallNumber, byMonth, priorityBreakdown, taskRows: b.taskRows || [] },
      };
    });

    const other = buckets.other
      ? { total: buckets.other.total, done: buckets.other.done, notDone: buckets.other.total - buckets.other.done }
      : { total: 0, done: 0, notDone: 0 };

    return json({
      generatedAt: new Date().toISOString(),
      report: reportKey,
      name: report.name,
      sprintStart: report.sprintStart,
      range: range ? { from: range.from, to: range.to } : null,
      projects,
      other,
      hubspot: {
        subdomain: report.hubspotSubdomain || "app.hubspot.com",
        portalId: PORTAL_ID,
        objectTypeId: "0-27", // tasks
        // rep name -> their saved "assigned to me, not completed" task view id. Built from
        // every owner actually seen in this report's tasks (not just the static Asya/Chey
        // list), same reasoning as the reps breakdown above — someone like Yoana still gets
        // listed even with no saved view of her own (button just won't render for her, same
        // graceful fallback already used for Florence), rather than being left out entirely.
        ownerViews: Object.fromEntries(
          [...seenOwnerIds].map((id) => [
            report.ownerNames[id] || (report.viewNames || {})[id] || ownerNameMap[id] || `Owner ${id}`,
            (report.ownerViews || {})[id] || null,
          ])
        ),
      },
    }, 200);
  } catch (e) {
    return json({ error: String(e) }, 502);
  }
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function batchAssociations(API, H, fromType, toType, ids) {
  const map = {};
  for (const c of chunk(ids, 100)) {
    if (!c.length) continue;
    const j = await hsFetch(`${API}/crm/v4/associations/${fromType}/${toType}/batch/read`, {
      method: "POST", headers: H, body: JSON.stringify({ inputs: c.map((id) => ({ id })) }),
    });
    for (const row of j.results || []) {
      map[row.from.id] = (row.to || []).map((t) => String(t.toObjectId));
    }
  }
  return map;
}

// Task -> contact ids. Some queues (e.g. Non-paying master list) create their call tasks on the
// contact's Lead, not the contact itself — Iain Park's task sits on lead "Iain Park 2026-10"
// with no contact association, so his Core Plan deal went unattributed. Tasks with no direct
// contact fall back to task -> lead -> contact. Fail-soft: if the leads read errors (e.g.
// missing crm.objects.leads.read scope) those tasks just stay contact-less, as before.
async function taskContacts(API, H, taskIds) {
  const map = await batchAssociations(API, H, "tasks", "contacts", taskIds);
  const orphans = taskIds.filter((id) => !(map[id] || []).length);
  if (!orphans.length) return map;
  try {
    const taskToLeads = await batchAssociations(API, H, "tasks", "leads", orphans);
    const leadIds = [...new Set(Object.values(taskToLeads).flat())];
    const leadToContacts = await batchAssociations(API, H, "leads", "contacts", leadIds);
    for (const id of orphans) {
      const cids = [...new Set((taskToLeads[id] || []).flatMap((l) => leadToContacts[l] || []))];
      if (cids.length) map[id] = cids;
    }
  } catch (e) {
    console.log(`taskContacts: lead fallback skipped (${e})`);
  }
  return map;
}

async function batchRead(API, H, objectType, ids, properties) {
  const map = {};
  for (const c of chunk(ids, 100)) {
    if (!c.length) continue;
    const j = await hsFetch(`${API}/crm/v3/objects/${objectType}/batch/read`, {
      method: "POST", headers: H, body: JSON.stringify({ properties, inputs: c.map((id) => ({ id })) }),
    });
    for (const row of j.results || []) map[row.id] = row.properties || {};
  }
  return map;
}

// The real source of truth for a Packs & Plans migration, per Jack: this custom behavioral
// event fires with a genuine occurredAt timestamp (unlike the is_migration_p_p contact
// property, which has no associated date anywhere in this account). One portal-wide call
// covers every contact — no need to check per-contact. Confirmed against contact 150791
// (Helen Shaw): event at 2026-09-16T13:22:15.754Z, is_migration=true, pack_plan_type="Core
// Restricted" — matches the Slack report and HubSpot's own timeline UI exactly.
const PACKS_AND_PLANS_EVENT_TYPE = "pe25516403_packs_and_plans___payment";

async function fetchMigrationEvents(API, H, sinceIso) {
  // contactId -> earliest is_migration=true event {occurredAt (ms), planType}
  const byContact = {};
  let after;
  do {
    const params = new URLSearchParams({ eventType: PACKS_AND_PLANS_EVENT_TYPE, occurredAfter: sinceIso, limit: "100" });
    if (after) params.set("after", after);
    const j = await hsFetch(`${API}/events/v3/events?${params}`, { headers: H });
    for (const e of j.results || []) {
      if (e.properties?.is_migration !== "true") continue; // this event also fires for non-migration plan purchases
      const cid = String(e.objectId);
      const ms = Date.parse(e.occurredAt);
      const prev = byContact[cid];
      if (!prev || ms < prev.occurredMs) byContact[cid] = { occurredMs: ms, planType: e.properties.pack_plan_type || "plan" };
    }
    after = j.paging?.next?.after;
  } while (after);
  return byContact;
}

function contactLabel(props) {
  if (!props) return "(unknown contact)";
  const name = [props.firstname, props.lastname].filter(Boolean).join(" ");
  return name || props.email || "(unnamed contact)";
}

// ---- Per-segment breakdown (projects with segmentBy) -------------------------------------
// An experiment can split its contacts by a contact property (e.g. the EPC campaign's
// epc_bucket) so its outcomes and deals can be compared across groups. Rows follow
// segmentBy.order, then any unexpected value, then "(not set)".
const SEGMENT_NOT_SET = "(not set)";
const POSITIVE_OUTCOMES = new Set(["Positive", "Progress to deal"]);
const SPOKE_TO_CATEGORIES = new Set(["converted", "meeting", "answered", "unclassified_connected"]);

function segmentProperties(report) {
  return [...new Set((report.projects || []).filter((p) => p.segmentBy).map((p) => p.segmentBy.property))];
}

// A task can have more than one contact — use the first one that has the property set.
function segmentValue(cfg, contactIds, contacts) {
  for (const cid of contactIds) {
    const v = contacts[cid] && contacts[cid][cfg.segmentBy.property];
    if (v) return v;
  }
  return SEGMENT_NOT_SET;
}

function orderedSegments(cfg, map) {
  const order = cfg.segmentBy.order || [];
  const extra = [...map.keys()].filter((v) => !order.includes(v) && v !== SEGMENT_NOT_SET).sort();
  return [...order, ...extra, ...(map.has(SEGMENT_NOT_SET) ? [SEGMENT_NOT_SET] : [])]
    .map((value) => ({ value, ...(map.get(value) || {}) }));
}

function segmentOutcomes(cfg, tallied, contacts) {
  const map = new Map();
  for (const t of tallied) {
    const v = segmentValue(cfg, t.contactIds, contacts);
    const s = map.get(v) || { tasksDone: 0, spokeTo: 0, positive: 0, meetings: 0 };
    s.tasksDone++;
    if (SPOKE_TO_CATEGORIES.has(t.category)) s.spokeTo++;
    if (POSITIVE_OUTCOMES.has(t.outcome)) s.positive++;
    if (t.category === "meeting") s.meetings++;
    map.set(v, s);
  }
  return { property: cfg.segmentBy.property, label: cfg.segmentBy.label, rows: orderedSegments(cfg, map) };
}

// ---- Campaign email engagement (projects whose campaignEmail has emailCampaignIds) ---------
// Per contact: was the email delivered, opened, clicked, replied to. Opens/clicks come from the
// legacy email events API, filtered to this email's send ids — exact per recipient, but it needs
// the private app's `content` scope. If that read fails, fall back to the contact's "last
// marketing email open/click date" on or after enrollment, which can also pick up a different
// marketing email sent since — the result says which source was used. Replies are incoming
// emails logged on the contact (the reply-to is the contact owner's connected inbox) whose
// subject contains every word of the campaign subject, on or after the contact's enrollment.
const EMAIL_FALLBACK_PROPS = ["hs_email_last_open_date", "hs_email_last_click_date"];

async function fetchEmailEvents(API, H, emailCampaignIds, type, sinceMs) {
  const out = []; // { recipient (lowercased), ms }
  for (const campaignId of emailCampaignIds) {
    let offset;
    do {
      const params = new URLSearchParams({ campaignId: String(campaignId), eventType: type, startTimestamp: String(sinceMs), limit: "1000" });
      if (offset) params.set("offset", offset);
      const j = await hsFetch(`${API}/email/public/v1/events?${params}`, { headers: H });
      for (const e of j.events || []) if (e.recipient) out.push({ recipient: e.recipient.toLowerCase(), ms: e.created });
      offset = j.hasMore ? j.offset : null;
    } while (offset);
  }
  return out;
}

async function fetchEmailEngagement(API, H, cfg, contactMap, contacts) {
  const ce = cfg.campaignEmail;
  const sinceMs = Date.parse(ce.sentAt);
  const byEmail = new Map();
  for (const cid of contactMap.keys()) {
    const email = (contacts[cid] && contacts[cid].email || "").toLowerCase();
    if (email) byEmail.set(email, cid);
  }
  const result = {}; // contactId -> { delivered, opened, clicked, replied }
  const mark = (cid, field) => { if (cid) (result[cid] ||= {})[field] = true; };

  let source = "events";
  try {
    for (const [type, field] of [["DELIVERED", "delivered"], ["OPEN", "opened"], ["CLICK", "clicked"]]) {
      for (const e of await fetchEmailEvents(API, H, ce.emailCampaignIds, type, sinceMs)) mark(byEmail.get(e.recipient), field);
    }
  } catch (err) {
    console.log(`email events unavailable, using contact properties (${err})`);
    source = "contact-properties";
    for (const [cid, enrolledMs] of contactMap) {
      const c = contacts[cid] || {};
      if (Date.parse(c.hs_email_last_open_date) >= enrolledMs) mark(cid, "opened");
      if (Date.parse(c.hs_email_last_click_date) >= enrolledMs) mark(cid, "clicked");
    }
  }

  try {
    // HubSpot allows 6 filters per group: the 4 longest subject words + direction + date.
    const words = ce.subject.split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, "")).filter((w) => w.length > 3)
      .sort((a, b) => b.length - a.length).slice(0, 4);
    const filters = words.map((w) => ({ propertyName: "hs_email_subject", operator: "CONTAINS_TOKEN", value: w }));
    filters.push({ propertyName: "hs_email_direction", operator: "EQ", value: "INCOMING_EMAIL" });
    filters.push({ propertyName: "hs_timestamp", operator: "GTE", value: String(sinceMs) });
    const replies = [];
    let after;
    do {
      const body = { filterGroups: [{ filters }], properties: ["hs_timestamp"], limit: 200 };
      if (after) body.after = after;
      const j = await hsFetch(`${API}/crm/v3/objects/emails/search`, { method: "POST", headers: H, body: JSON.stringify(body) });
      replies.push(...(j.results || []));
      after = j.paging && j.paging.next && j.paging.next.after;
    } while (after);
    const emailToContacts = await batchAssociations(API, H, "emails", "contacts", replies.map((r) => r.id));
    for (const r of replies) {
      const ms = Date.parse(r.properties.hs_timestamp);
      for (const cid of emailToContacts[r.id] || []) {
        if (contactMap.has(cid) && ms >= contactMap.get(cid)) mark(cid, "replied");
      }
    }
  } catch (err) {
    console.log(`email replies skipped (${err})`);
  }
  return { source, byContact: result };
}

// ---- Campaign emails card (/api/emails?campaign=<key>) -------------------------------------
// The email(s) a campaign's workflow sends alongside its call tasks, so a good open rate can be
// read next to the copy that earned it. Display only — attribution still runs off campaignEmail.
// A project lists them in `emails` ({ id: content id from the HubSpot email URL, label? });
// otherwise its campaignEmail.id is used. Stats are HubSpot's all-time counters for the email,
// which is fine because these workflow emails only go to the campaign's own contacts. One
// subrequest per email, on its own endpoint so it never eats into /api/outcomes' 50-call cap.
// Needs the private app's `content` scope — without it each email still shows a HubSpot link.
function projectEmails(cfg) {
  if (cfg.emails) return cfg.emails;
  return cfg.campaignEmail && cfg.campaignEmail.id ? [{ id: cfg.campaignEmail.id }] : [];
}

// "{{ personalization_token('contact.firstname', 'Hi there') }}" -> "[firstname]"
function prettyTokens(s) {
  return String(s || "")
    .replace(/\{\{\s*personalization_token\(\s*'[\w]+\.([\w.]+)'[^}]*\}\}/g, (_, f) => `[${f.split(".").pop()}]`)
    .replace(/\{\{\s*(?:contact|custom|company)\.([\w.]+)\s*\}\}/g, (_, f) => `[${f.split(".").pop()}]`);
}

function htmlToText(html) {
  return String(html || "")
    .replace(/<(br|\/p|\/h\d|\/li|\/div)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}

// Body copy in layout order: flexAreas gives the drag-and-drop order; anything left (coded
// templates) follows in object order. Footer/unsubscribe modules are skipped.
function emailBodyText(email) {
  const widgets = (email.content && email.content.widgets) || {};
  const order = [];
  const walk = (o) => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o.widgets)) for (const w of o.widgets) if (typeof w === "string") order.push(w);
    for (const v of Object.values(o)) if (v && typeof v === "object") walk(v);
  };
  walk(email.content && email.content.flexAreas);
  for (const k of Object.keys(widgets)) if (!order.includes(k)) order.push(k);
  const parts = [];
  for (const k of order) {
    const w = widgets[k];
    if (!w || /footer|social|unsubscribe/i.test(`${k} ${w.type || ""} ${w.module_id || ""}`)) continue;
    const body = w.body || {};
    const text = htmlToText(body.html || (body.text && body.text.value) || "");
    if (text) parts.push(text);
    else if (body.button_text || (body.text && typeof body.text === "string")) parts.push(`[Button: ${body.button_text || body.text}]`);
  }
  return prettyTokens(parts.join("\n\n")).slice(0, 4000);
}

// HubSpot workflows behind each campaign (enrol / set call fields / create #1 tasks, or send its
// email). Found 10 Nov 2026 by scanning every contact workflow for task subjects / active_task
// values this campaign's `match` accepts, plus the email-only and follow-up flows by hand.
// 4196785376 = "Call Automation | Task Creation" (makes the #2/#3 for API-created queues).
const CAMPAIGN_WORKFLOWS = {
  "active-lead": ["2777753849", "4344179957", "3686261997", "3694529746", "3745020107", "3963728078", "4153108690"],
  "reengage-pack": ["4884298939"],
  "reengage-unmigrated": ["4885447896"],
  "ba-closed-won-reengage": ["4940349643"],
  "upsell-complete": ["4974721270"],
  "reengage-ltd-freemium": ["5004185819"],
  "reengage-nonpaying-master": ["5063079150"],
  "reengage-ltd-core-plan": ["5066982616"],
  "reengage-ltd": ["5066982616"],
  "reengage-nonpaying": ["5096426690"],
  "experiment-epc": ["5096773821"],
  "reengage-property-closed-lost": ["5154829523"],
  "black-friday": ["5161774322", "5163907314"],
  "end-of-year": ["5161774322", "5163907314"],
  "black-friday-reengage": ["5336168655", "5163907314"],
  "properties-outside": ["5193566402"],
  "rent-anniversary": ["5209072844"],
  "landlord-savings-calculator": ["5252951265"],
  "reengage-post-webinar-bf": ["4196785376"],
  "hapi-areas": ["4196785376"],
  "rra-cantonese-webinar": ["5263564020", "5263566032", "4196785376"],
  "plan-close-month-end": ["4196785376"],
  // "reengage-off-platform": tasks created by API (3 Dec), no workflow yet — add its workflow ID(s) here if one is built.
};
// Emails not sent by one of the workflows above (sent by hand / one-off sends).
const CAMPAIGN_EXTRA_EMAILS = { "reengage-post-webinar-bf": ["506510187755"] };

// /api/assets?campaign= — the campaign's workflows (name, on/off, emails they send) and every
// email involved (its own config + the workflows'), with HubSpot links. Live names/status.
async function campaignAssets(url, env) {
  const API = "https://api.hubapi.com";
  const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
  const report = REPORTS[url.searchParams.get("report") || "mrr-nov-sprint"];
  const key = url.searchParams.get("campaign");
  const cfg = report && (report.projects || []).find((p) => p.key === key);
  if (!cfg) return json({ error: "unknown report or campaign" }, 400);
  const subdomain = report.hubspotSubdomain || "app-eu1.hubspot.com";
  const workflows = await Promise.all((CAMPAIGN_WORKFLOWS[key] || []).map(async (id) => {
    const link = `https://${subdomain}/workflows/25516403/platform/flow/${id}/edit`;
    try {
      const f = await hsFetch(`${API}/automation/v4/flows/${id}`, { headers: H });
      const emailIds = [...new Set((f.actions || []).map((a) => a.fields && a.fields.content_id).filter(Boolean).map(String))];
      return { id, name: f.name || `Workflow ${id}`, enabled: !!f.isEnabled, link, emailIds, shared: id === "4196785376" };
    } catch (e) {
      return { id, name: `Workflow ${id}`, enabled: null, link, emailIds: [], error: String(e).slice(0, 120) };
    }
  }));
  const emailIds = [...new Set([
    ...projectEmails(cfg).map((e) => String(e.id)),
    ...(CAMPAIGN_EXTRA_EMAILS[key] || []),
    ...(cfg.ownEmailsOnly ? [] : workflows.filter((w) => !w.shared).flatMap((w) => w.emailIds)),
  ])];
  const emails = await Promise.all(emailIds.map(async (id) => {
    const link = `https://${subdomain}/email/25516403/edit/${id}/content`;
    try {
      const e = await hsFetch(`${API}/marketing/v3/emails/${id}`, { headers: H });
      return { id, name: e.name || `Email ${id}`, subject: prettyTokens(e.subject), state: e.state || "", link,
        sentBy: workflows.filter((w) => w.emailIds.includes(id)).map((w) => w.name) };
    } catch (err) {
      return { id, name: `Email ${id}`, link, error: String(err).slice(0, 120) };
    }
  }));
  // Never-sent emails (drafts, e.g. the RRA day-of reminder Zoom sent instead) aren't shown (19 Nov).
  return json({ generatedAt: new Date().toISOString(), campaign: key, workflows, emails: emails.filter((e) => e.error || !/DRAFT/i.test(e.state)) });
}

async function campaignEmails(url, env) {
  const API = "https://api.hubapi.com";
  const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
  const report = REPORTS[url.searchParams.get("report") || "mrr-nov-sprint"];
  const cfg = report && (report.projects || []).find((p) => p.key === url.searchParams.get("campaign"));
  if (!cfg) return json({ error: "unknown report or campaign" }, 400);
  const subdomain = report.hubspotSubdomain || "app.hubspot.com";
  const emails = await Promise.all(projectEmails(cfg).map(async ({ id, label }) => {
    const link = `https://${subdomain}/email/25516403/details/${id}/performance`;
    try {
      const e = await hsFetch(`${API}/marketing/v3/emails/${id}?includeStats=true`, { headers: H });
      const c = (e.stats && e.stats.counters) || {};
      return {
        id, label: label || "", link,
        name: e.name || "", subject: prettyTokens(e.subject), previewText: prettyTokens(e.previewText || (e.content && e.content.previewText) || ""),
        fromName: prettyTokens(e.from && e.from.fromName), publishedAt: e.publishDate || e.publishedAt || null,
        stats: { sent: c.sent || 0, delivered: c.delivered || 0, opened: c.open || 0, clicked: c.click || 0, replied: c.reply || 0, unsubscribed: c.unsubscribed || 0, bounced: c.bounce || 0 },
        body: emailBodyText(e),
        campaignIds: [...new Set([e.primaryEmailCampaignId, ...(e.allEmailCampaignIds || [])].filter(Boolean).map(String))],
      };
    } catch (err) {
      return { id, label: label || "", link, error: String(err).slice(0, 200) };
    }
  }));
  let meetingAttribution = null;
  if (cfg.utmMeetings && cfg.utmMeetings.length) {
    try { meetingAttribution = await emailMeetings(API, H, cfg, emails); }
    catch (err) { meetingAttribution = { error: String(err).slice(0, 200) }; }
  }
  for (const e of emails) delete e.campaignIds;
  // Never-sent emails aren't shown anywhere in the reports (19 Nov).
  return json({ generatedAt: new Date().toISOString(), campaign: cfg.key, emails: emails.filter((e) => e.error || e.stats.sent > 0), meetingAttribution });
}

// Meetings booked per email (26 Nov). Every email in a utmMeetings campaign shares one
// utm_campaign (e.g. bf_reengage_1126), and meetings only keep utm_campaign — not utm_content —
// so the meeting alone can't say which email it came from. Instead: each meeting with that UTM is
// credited to the campaign email its contact last CLICKED before booking (HubSpot email events,
// one call per contact), else the one they last OPENED; anyone with neither stays unattributed.
// Sets e.meetings on each email and returns the totals. Capped at 38 contacts so the whole
// endpoint stays under Cloudflare's 50-subrequest limit; the rest count as unattributed.
const EMAIL_MEETINGS_MAX_CONTACTS = 38;
async function emailMeetings(API, H, cfg, emails) {
  const byCampaign = new Map();
  for (const e of emails) for (const c of e.campaignIds || []) byCampaign.set(c, e);
  for (const e of emails) if (!e.error) e.meetings = 0;
  const found = [];
  let after;
  do {
    const j = await hsFetch(`${API}/crm/v3/objects/meetings/search`, { method: "POST", headers: H, body: JSON.stringify({
      filterGroups: [{ filters: [{ propertyName: "utm_campaign_of_meeting", operator: "IN", values: cfg.utmMeetings }] }],
      properties: ["hs_createdate"], limit: 100, ...(after ? { after } : {}) }) });
    found.push(...(j.results || []));
    after = j.paging && j.paging.next && j.paging.next.after;
  } while (after && found.length < 300);
  if (!found.length) return { total: 0, attributed: 0, unattributed: 0 };
  const assoc = await hsFetch(`${API}/crm/v4/associations/meetings/contacts/batch/read`, { method: "POST", headers: H, body: JSON.stringify({ inputs: found.slice(0, 100).map((m) => ({ id: m.id })) }) });
  const contactOf = {};
  for (const r of assoc.results || []) { const t = (r.to || [])[0]; if (t) contactOf[String(r.from.id)] = String(t.toObjectId); }
  const contactIds = [...new Set(Object.values(contactOf))].slice(0, EMAIL_MEETINGS_MAX_CONTACTS);
  const emailOf = {};
  if (contactIds.length) {
    const cj = await hsFetch(`${API}/crm/v3/objects/contacts/batch/read`, { method: "POST", headers: H, body: JSON.stringify({ inputs: contactIds.map((id) => ({ id })), properties: ["email"] }) });
    for (const c of cj.results || []) if (c.properties && c.properties.email) emailOf[String(c.id)] = c.properties.email;
  }
  const since = Math.min(...found.map((m) => Date.parse(m.properties.hs_createdate))) - 30 * 86400000;
  const events = {};
  await Promise.all(Object.entries(emailOf).map(async ([cid, addr]) => {
    try {
      const j = await hsFetch(`${API}/email/public/v1/events?recipient=${encodeURIComponent(addr)}&startTimestamp=${since}&limit=1000`, { headers: H });
      events[cid] = (j.events || []).filter((ev) => (ev.type === "CLICK" || ev.type === "OPEN") && byCampaign.has(String(ev.emailCampaignId)));
    } catch { events[cid] = []; }
  }));
  let attributed = 0;
  for (const m of found) {
    const cid = contactOf[String(m.id)];
    const booked = Date.parse(m.properties.hs_createdate);
    const evs = (events[cid] || []).filter((ev) => ev.created <= booked + 5 * 60000);
    const pick = (type) => evs.filter((ev) => ev.type === type).sort((a, b) => b.created - a.created)[0];
    const ev = pick("CLICK") || pick("OPEN");
    if (!ev) continue;
    byCampaign.get(String(ev.emailCampaignId)).meetings++;
    attributed++;
  }
  return { total: found.length, attributed, unattributed: found.length - attributed };
}

// ---- Non-call outreach (WhatsApp / email / note) ----------------------------------------
// Reps also work these tasks by WhatsApp, email, or by just leaving a note — none of which is
// a Call object, so without this a task worked that way was mislabelled "(no matching call
// found)". WhatsApp/SMS/LinkedIn live on the "communications" object (hs_communication_channel_type).
// These channels are async (a note/WhatsApp is logged around when the task is closed, not
// during a live call), so they use a wider window than the live-call anchor above.
const ASYNC_WINDOW_BEFORE_MS = 3 * 60 * 60 * 1000; // completion - 3h
const ASYNC_WINDOW_AFTER_MS = 3 * 60 * 60 * 1000;  // completion + 3h

// ---- Enrollment-window outcomes (projects with outcomeMatching: "enrollment") ------------
// For queues worked alongside an email campaign, where the completion anchor above doesn't
// hold. Verified against a manual audit of the first 34 done Upsell-Complete tasks (30 Sep):
// every one landed in the audited bucket. Precedence, first hit wins:
//   1. Closed won — same rule as the Deals card (Closed Won Plans deal, closed on/after the
//      contact's enrollment), so the two cards never disagree.
//   2. Meeting booked — a meeting on the contact created on/after the task was created. Split
//      by hs_meeting_source: MEETINGS_PUBLIC means the contact booked it themselves via the
//      booking link (e.g. from the email — Julia Moulton, Alex O'Neill), so the call gets no
//      credit even if one was logged later (Carlos's reschedule call for Julia; Asya's
//      confirmation call for Alex). Anything else was created by a rep.
//   3. Call — the LATEST outbound or direction-less call (manually logged calls have no
//      hs_call_direction — Tareq Abuasbeh's positive call) between task creation and
//      completion + 48h. Calls by the task owner win if there are any; otherwise any rep's call
//      counts, since colleagues cover each other's tasks (Alex McCarthy, Maggie Leung). Inbound
//      calls are excluded — they're usually about something else (Gurpreet Bharaj's unrelated
//      inbound callback must not override Chey's no-answer).
//   4. Otherwise fall through to the note/WhatsApp/email reclassification used everywhere.
// Projects with campaignRepsOnly: true additionally ignore any meeting, call (and, in the
// fallback, note/WhatsApp/email) not owned by one of the report's campaignRepIds — so another
// team's work on the same contact never lands in the queue's outcomes. Closed won is unchanged.
// Projects with noCampaignEmail: true have no email for a contact to book from, so a self-booked
// meeting (booking link sent by the rep after a call) is labelled "by rep" too.
// Projects with meetingsAnyHost: true count a meeting whoever hosts it, but only if it was
// created between task creation and completion + 48h (the call window). Reps book contacts into
// consultants' calendars (Ryan Welby, Tristan Webel, the consultation round-robin), so the
// meeting owner is rarely the rep; the tighter window keeps those teams' later follow-ups out.
const ENROLLMENT_CALL_AFTER_MS = 48 * 60 * 60 * 1000; // completion + 48h

// Where a project's campaign email went out before its call tasks were created
// (campaignEmail.sentAt), the closed-won and meeting window opens at the send instead of the
// task's creation. Only if the task came within 24h of the send — a contact added to the queue
// later never got that email send, so their window stays at their own task.
const CAMPAIGN_EMAIL_LEAD_MAX_MS = 24 * 60 * 60 * 1000;
function attributionStartMs(cfg, taskCreatedMs) {
  const sentMs = cfg && cfg.campaignEmail ? Date.parse(cfg.campaignEmail.sentAt) : NaN;
  return sentMs <= taskCreatedMs && taskCreatedMs - sentMs <= CAMPAIGN_EMAIL_LEAD_MAX_MS ? sentMs : taskCreatedMs;
}

// Projects with utmMeetings: a meeting booked from the campaign's email (utm_campaign_of_meeting
// in the list) belongs to the campaign whenever it was booked and whoever hosts it — the contact
// can book before their call task exists.
function isUtmMeeting(cfg, m) {
  if (cfg && m && EMAIL_MEETING_IDS.get(cfg.key)?.has(String(m.hs_object_id))) return true;
  return !!(cfg && cfg.utmMeetings && m && cfg.utmMeetings.includes(m.utm_campaign_of_meeting));
}

// ---- Email click / email meeting attribution (1 Dec 2026) ----------------------------------
// Beth: credit a campaign with a Plans deal when the contact CLICKED one of its emails and the
// deal was opened/closed soon after (not opens), and with a meeting the contact booked
// themselves within a week of being sent one of its emails — for every campaign that sends
// emails, not just Black Friday. HubSpot only exposes clicks/deliveries per send (41k clicks in
// 3 weeks), far past the 50-subrequest cap, so scripts/build-engagement.mjs precomputes the few
// qualifying contacts/meetings (run by hand on request) into engagement/<key>.json (IDs
// and timestamps only — public repo). Contacts enrolled only by a click count deals inside
// [click, click + CLICK_DEAL_WINDOW_MS]; email meetings behave like utmMeetings bookings.
const CLICK_DEAL_WINDOW_MS = 14 * 86400000; // keep in sync with build-engagement.mjs
const EMAIL_MEETING_IDS = new Map(); // project key -> Set(meeting id), filled by loadEngagement
async function loadEngagement(env, origin, key) {
  try {
    const r = await env.ASSETS.fetch(new Request(`${origin}/engagement/${key}.json`));
    if (!r.ok) return null;
    const eng = await r.json();
    EMAIL_MEETING_IDS.set(key, new Set((eng.meetings || []).map((m) => String(m.id))));
    return eng;
  } catch {
    return null;
  }
}
const clickWindowOk = (eng, cid, ms) => {
  const row = eng && eng.clickContacts && eng.clickContacts[cid];
  return !!row && row.clicks.some((t) => ms >= t && ms <= t + CLICK_DEAL_WINDOW_MS);
};

// The meetings outcomeForEnrollmentTask would count for this task (same window + rep/host rule).
function campaignMeetingsForTask(p, ctx) {
  const { contactsForTask, contactToMeetings, meetings, repOk, projectCfg } = ctx;
  const startMs = attributionStartMs(projectCfg, Date.parse(p.hs_createdate));
  const hi = Date.parse(p.hs_task_completion_date) + ENROLLMENT_CALL_AFTER_MS;
  const out = [];
  for (const cid of contactsForTask) {
    for (const id of contactToMeetings[cid] || []) {
      const m = meetings[id];
      if (!m || !m.hs_createdate) continue;
      if (!isUtmMeeting(projectCfg, m)) {
        if (Date.parse(m.hs_createdate) < startMs) continue;
        if (projectCfg?.meetingsAnyHost) {
          if (Date.parse(m.hs_createdate) > hi) continue;
        } else if (!repOk(m)) continue;
      }
      out.push({ cid, id, m });
    }
  }
  return out;
}

// Meetings card row: has it happened yet, and how did it go. Status from the meeting's own
// outcome + start time. Result, for meetings that happened, in priority order: a closed-won
// Plans deal since the meeting was booked > any deal created since then > the latest call
// logged after the meeting started (its disposition, read as positive/negative) > nothing logged.
const MEETING_POSITIVE = /^(positive|progress to deal|thinking about it)$/i;
const MEETING_NEGATIVE = /^(uninterested|not a fit|wrong number)$/i;
function meetingSummary(cid, id, m, ctx) {
  const { contactToDeals, deals, contactToCalls, calls, isClosedPlansDeal, dispLabel, contacts, ownerNameMap } = ctx;
  const now = Date.now();
  const bookedMs = Date.parse(m.hs_createdate);
  const startMs = Date.parse(m.hs_meeting_start_time || "") || null;
  const oc = (m.hs_meeting_outcome || "").toUpperCase();
  let status;
  if (oc === "CANCELED" || oc === "CANCELLED") status = "Cancelled";
  else if (oc === "NO_SHOW") status = "No-show";
  else if (startMs && startMs > now && !MEETING_VERDICT[oc]) status = "Upcoming";
  else status = "Happened";

  let result = null, tone = "neutral";
  if (status === "Upcoming") { result = "Upcoming"; }
  else if (status !== "Happened") { result = status; tone = "negative"; }
  else {
    const ds = (contactToDeals[cid] || []).map((d) => deals[d]).filter(Boolean);
    const won = ds.find((d) => isClosedPlansDeal(d) && Date.parse(d.closedate) >= bookedMs);
    const opened = ds.filter((d) => Date.parse(d.createdate) >= bookedMs - 3600 * 1000);
    if (won) { result = `Closed won — ${won.plans___product_type || "plan"}`; tone = "positive"; }
    else if (opened.length) { result = `Deal opened — ${opened[0].dealname || "deal"}`; tone = "positive"; }
    else if (MEETING_VERDICT[oc]) { [result, tone] = MEETING_VERDICT[oc]; }
    else {
      const after = (contactToCalls[cid] || []).map((c) => calls[c])
        .filter((c) => c && c.hs_timestamp && c.hs_call_disposition && Date.parse(c.hs_timestamp) >= (startMs || bookedMs))
        .sort((a, b) => Date.parse(b.hs_timestamp) - Date.parse(a.hs_timestamp));
      const label = after.length ? dispLabel[after[0].hs_call_disposition] : null;
      if (label && MEETING_POSITIVE.test(label)) { result = `Positive — call after: ${label}`; tone = "positive"; }
      else if (label && MEETING_NEGATIVE.test(label)) { result = `Negative — call after: ${label}`; tone = "negative"; }
      else if (label) { result = `Call after: ${label}`; }
      else { result = "No outcome logged"; }
    }
  }
  return {
    meetingId: id, contactId: cid, name: contactLabel(contacts[cid]),
    title: m.hs_meeting_title || "Meeting", host: (ownerNameMap || {})[m.hubspot_owner_id] || null,
    bookedAt: m.hs_createdate, startTime: m.hs_meeting_start_time || null, status, result, tone,
  };
}

function outcomeForEnrollmentTask(p, ctx) {
  const { contactsForTask, enrolledMs, contactToCalls, calls, contactToMeetings, meetings, contactToDeals, deals, isClosedPlansDeal, dispLabel, repOk, noCampaignEmail, projectCfg } = ctx;
  const createdMs = Date.parse(p.hs_createdate);
  const startMs = attributionStartMs(projectCfg, createdMs);

  for (const cid of contactsForTask) {
    const won = (contactToDeals[cid] || []).map((id) => deals[id])
      .filter((d) => isClosedPlansDeal(d) && Date.parse(d.closedate) >= (enrolledMs[cid] ?? startMs));
    if (won.length) {
      const d = won[0];
      return { outcome: `Closed won — ${d.plans___product_type || "plan"} ${d.p_p___upsell === "true" ? "upsell" : "new"}`, category: "converted" };
    }
  }

  const hi = Date.parse(p.hs_task_completion_date) + ENROLLMENT_CALL_AFTER_MS;
  let meeting = null, meetingId = null, meetingCid = null;
  for (const cid of contactsForTask) {
    for (const id of contactToMeetings[cid] || []) {
      const m = meetings[id];
      if (!m || !m.hs_createdate) continue;
      if (!isUtmMeeting(projectCfg, m)) {
        if (Date.parse(m.hs_createdate) < startMs) continue;
        if (projectCfg?.meetingsAnyHost) {
          if (Date.parse(m.hs_createdate) > hi) continue;
          // A meeting a colleague put in their own calendar (synced / created by hand, not via a
          // booking link) isn't this call's result — e.g. Yoana adding an RRA contact's WhatsApp
          // call herself (Beth, 24 Nov). Link bookings record the LINK owner as creator, so they
          // can't be told apart from contact self-bookings and still count (labelled "via link").
          const by = m.hs_created_by_user_id, callerUser = OWNER_USER[String(p.hubspot_owner_id)];
          if (m.hs_meeting_source !== "MEETINGS_PUBLIC" && by && callerUser && String(by) !== callerUser) continue;
        } else if (!repOk(m)) continue;
      }
      if (!meeting || m.hs_meeting_source === "MEETINGS_PUBLIC") { meeting = m; meetingId = id; meetingCid = cid; } // self-booked wins: the call didn't cause it
    }
  }
  if (meeting) {
    const base = { category: "meeting", meetingId, meetingCid };
    const callerUser = OWNER_USER[String(p.hubspot_owner_id)];
    const byCaller = callerUser && String(meeting.hs_created_by_user_id || "") === callerUser;
    if (meeting.hs_meeting_source !== "MEETINGS_PUBLIC" || byCaller) return { outcome: "Meeting booked — by rep", ...base };
    // Booked through a link and not by the caller: the contact booked it (campaign email, or a
    // colleague's link), so don't credit it to the caller as "by rep".
    return { outcome: noCampaignEmail ? "Meeting booked — via link" : "Meeting booked — from email", ...base };
  }

  const candidates = [];
  for (const cid of contactsForTask) {
    for (const id of contactToCalls[cid] || []) {
      const c = calls[id];
      if (!c || !c.hs_timestamp) continue;
      const dir = (c.hs_call_direction || "").toUpperCase();
      if (dir && dir !== "OUTBOUND") continue;
      if (!repOk(c)) continue;
      const ts = Date.parse(c.hs_timestamp);
      if (ts < createdMs || ts > hi) continue;
      candidates.push({ c, ts });
    }
  }
  const own = candidates.filter(({ c }) => c.hubspot_owner_id && c.hubspot_owner_id === p.hubspot_owner_id);
  const pool = own.length ? own : candidates;
  if (!pool.length) return null;
  const best = pool.reduce((a, b) => (b.ts > a.ts ? b : a)).c;
  const label = best.hs_call_disposition ? dispLabel[best.hs_call_disposition] : null;
  return { outcome: label || "(no disposition set)", category: categoriseDisposition(label), call: true };
}

function stripHtml(s) {
  return (s || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
}

// Light keyword classifier for free-text rep notes. Wording varies by rep, so this only
// catches a few high-signal outcomes; anything it doesn't recognise returns null and the raw
// note is surfaced in the UI instead of being forced into a bucket. First hit wins — order
// matters (e.g. "already paying" before the generic contacted fallback).
function classifyNote(text) {
  const t = (text || "").toLowerCase();
  if (!t) return null;
  if (/\bmigrat/.test(t)) return "Migrated / migrating";
  if (/already pay|paying already|active subscription|active core|already on a? ?plan/.test(t)) return "Already paying";
  if (/dissolv|offboard|struck off|no longer a director|closed the compan/.test(t)) return "Company dissolved / offboarded";
  if (/not interest|uninterested|not a fit|declin/.test(t)) return "Not interested";
  if (/no answer|voicemail|didn'?t pick|no response|left a message/.test(t)) return "No answer";
  return null; // unknown wording — keep the raw note, don't guess a bucket
}

// Nearest activity (of whatever is in `acts`) on any of the task's contacts, within
// [anchor-before, anchor+after]. `filterFn` optionally restricts by type (e.g. WhatsApp only).
function nearestActivity(contactsForTask, contactToActs, acts, anchorMs, before, after, filterFn) {
  let best = null, bestDelta = Infinity;
  for (const cid of contactsForTask) {
    for (const id of contactToActs[cid] || []) {
      const a = acts[id];
      if (!a || !a.hs_timestamp) continue;
      if (filterFn && !filterFn(a)) continue;
      const ts = Date.parse(a.hs_timestamp);
      if (ts < anchorMs - before || ts > anchorMs + after) continue;
      const d = Math.abs(ts - anchorMs);
      if (d < bestDelta) { best = a; bestDelta = d; }
    }
  }
  return best;
}

// Snapshots (format 2) store contact IDs but no names — the repo is public. Names are looked up
// live when served: one batch read per 100 contacts (~9 calls for 850), well under the 50 cap.
// Any "{{name}}" placeholder in an object with a contactId (meeting titles, deal names) is
// filled with that contact's name. Build/refresh with beth-reports/scripts/build-snapshot.mjs.
async function hydrateSnapshot(obj, API, H) {
  const ids = new Set();
  const walk = (o, fn) => {
    if (Array.isArray(o)) { o.forEach((x) => walk(x, fn)); return; }
    if (!o || typeof o !== "object") return;
    fn(o);
    for (const v of Object.values(o)) if (v && typeof v === "object") walk(v, fn);
  };
  walk(obj, (o) => {
    if (o.contactId) ids.add(String(o.contactId));
    if (Array.isArray(o.contacts)) o.contacts.forEach((c) => c && c.id && ids.add(String(c.id)));
  });
  const names = {};
  const list = [...ids];
  for (let i = 0; i < list.length; i += 100) {
    try {
      const r = await fetch(`${API}/crm/v3/objects/contacts/batch/read`, { method: "POST", headers: H,
        body: JSON.stringify({ properties: ["firstname", "lastname", "email"], inputs: list.slice(i, i + 100).map((id) => ({ id })) }) });
      const j = await r.json();
      for (const c of j.results || []) {
        const p = c.properties || {};
        names[c.id] = [p.firstname, p.lastname].filter(Boolean).join(" ").trim() || p.email || `Contact ${c.id}`;
      }
    } catch (e) { console.log(`snapshot names skipped (${e})`); }
  }
  const nm = (id) => names[String(id)] || `Contact ${id}`;
  walk(obj, (o) => {
    if (Array.isArray(o.contacts)) for (const c of o.contacts) if (c && c.id && !c.name) c.name = nm(c.id);
    if (o.contactId) {
      const n = nm(o.contactId);
      if (!o.contactName) o.contactName = n;
      const fill = (x) => {
        if (Array.isArray(x)) return x.map(fill);
        if (x && typeof x === "object") { for (const k of Object.keys(x)) x[k] = fill(x[k]); return x; }
        return typeof x === "string" && x.includes("{{name}}") ? x.split("{{name}}").join(n) : x;
      };
      for (const k of Object.keys(o)) if (k !== "contacts") o[k] = fill(o[k]);
      if (!o.name) o.name = n;
    }
  });
  return obj;
}

// Serves a format-2 snapshot ({ snapshotAt, source, project }) for /api/outcomes or /api/deals.
async function serveSnapshot(url, env, API, H, PORTAL_ID, reportKey, reportConfig, proj, file) {
  try {
    const r = await env.ASSETS.fetch(new Request(`${url.origin}/${file}`));
    if (!r.ok) throw new Error(`snapshot ${r.status}`);
    const snap = await r.json();
    const p = await hydrateSnapshot(snap.project, API, H);
    return json({ generatedAt: new Date().toISOString(), report: reportKey, sprintStart: reportConfig.sprintStart, portalId: PORTAL_ID,
      projects: [{ ...p, key: proj.key, label: proj.label, computed: true, snapshotAt: snap.snapshotAt, snapshotSource: snap.source }] });
  } catch (err) {
    return json({ error: String(err) }, 502);
  }
}

// Local snapshot builds (scripts/build-snapshot.mjs) set SNAPSHOT_BUILD so ?live=1 bypasses the
// snapshot and computes the campaign live. Never set on Cloudflare.
const useSnapshot = (env, url, file) => !!file && !(env.SNAPSHOT_BUILD && url.searchParams.get("live") === "1");

// Outcomes for a closed project whose live computation no longer fits under Cloudflare's 50
// subrequests (reengage-ltd, 3 Nov): a fixed snapshot computed in BigQuery with the same rules,
// served from the project's outcomesSnapshot file. Aggregates only — no contacts or note text, as
// the repo is public — so the outcome rows have no hover list. Doesn't follow the date range.
// One HubSpot call at most (owner names, fail-soft), to show reps by name.
async function outcomesFromSnapshot(url, env, API, H, PORTAL_ID, reportKey, reportConfig, proj) {
  try {
    const r = await env.ASSETS.fetch(new Request(`${url.origin}/${proj.outcomesSnapshot}`));
    if (!r.ok) throw new Error(`snapshot ${r.status}`);
    const snap = await r.json();
    let ownerNameMap = {};
    try { ownerNameMap = await fetchOwnerNames(API, H); } catch (e) { console.log(`outcomes: owner names skipped (${e})`); }
    const repName = (id) => (reportConfig.ownerNames || {})[id] || ownerNameMap[id] || `Owner ${id}`;
    const byRep = {};
    for (const [id, v] of Object.entries(snap.byRepOwnerId || {})) byRep[repName(id)] = v;
    Object.assign(byRep, snap.byRep || {});
    return json({
      generatedAt: new Date().toISOString(),
      report: reportKey,
      sprintStart: reportConfig.sprintStart,
      portalId: PORTAL_ID,
      projects: [{
        key: proj.key, label: proj.label, computed: true,
        totalCompleted: snap.totalCompleted, totalMatchedToCall: snap.totalMatchedToCall, totalReached: snap.totalReached,
        dispositions: snap.dispositions, byRep, snapshotAt: snap.snapshotAt, snapshotSource: snap.source,
      }],
    });
  } catch (err) {
    return json({ error: String(err) }, 502);
  }
}

async function outcomes(url, env) {
  const [reportKey, reportConfig] = getReport(url);
  if (!reportConfig) return json({ error: `unknown report '${reportKey}'` }, 404);
  if (!env.HUBSPOT_TOKEN) return json({ error: "HUBSPOT_TOKEN secret not set" }, 500);
  const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
  const API = "https://api.hubapi.com";
  const PORTAL_ID = "25516403";

  // See stats() above for why this uses searchTasksForAttribution rather than searchTasks —
  // completed tasks from reps outside the fixed owner list (e.g. Yoana Chung) need to show up
  // in the outcomes/disposition breakdown too, not just Asya/Chey/Active-Lead's owners.
  // outcomes() does heavy per-task work — contact + call + WhatsApp + email + note association
  // reads for every completed task — so spanning every project in one request exceeded
  // Cloudflare's per-request subrequest/CPU limit and blanked EVERY campaign's outcomes.
  // Without ?campaign=, stay pinned to the first 5 projects (maxProjects: 5) as before —
  // projects beyond the 5th show completion stats only. With ?campaign=<project key>, scope
  // the whole request to that one project instead: a single project's per-task work is well
  // under the limit, so it needs neither the cap nor a slot among the first 5, which is what
  // lets a campaign like ba-closed-won-reengage (6th in the list) get real outcomes data.
  const campaignKey = url.searchParams.get("campaign");
  let report = reportConfig;
  // maxPages: 5 (x 200) keeps the unscoped batch at the same 1,000-task budget it always had —
  // the per-task work here is what hits Cloudflare's limit. If that budget truncates the search,
  // every project is marked computed:false below so the page falls back to its per-campaign
  // scoped fetch (no cap) instead of showing silently under-counted numbers.
  let searchOpts = { maxProjects: 5, maxPages: 5 };
  let computedKeys = new Set((reportConfig.projects || []).slice(0, 5).map((p) => p.key));
  if (campaignKey) {
    const proj = (reportConfig.projects || []).find((p) => p.key === campaignKey);
    if (!proj) return json({ error: `unknown campaign '${campaignKey}'` }, 404);
    if (useSnapshot(env, url, proj.outcomesSnapshot)) return proj.outcomesSnapshot.endsWith(".v2.json")
      ? serveSnapshot(url, env, API, H, PORTAL_ID, reportKey, reportConfig, proj, proj.outcomesSnapshot)
      : outcomesFromSnapshot(url, env, API, H, PORTAL_ID, reportKey, reportConfig, proj);
    report = { ...reportConfig, projects: [proj] };
    searchOpts = {};
    computedKeys = new Set([proj.key]);
  }

  try {
    const { results, truncated } = await searchTasksForAttribution(API, H, report, searchOpts);
    if (truncated) computedKeys = new Set();
    const range = dateRange(url);
    const completedTasks = results
      .map((t) => t.properties || {})
      .filter((p) => p.hs_task_status === "COMPLETED" && p.hs_task_completion_date && p.hs_createdate)
      .filter((p) => !range || range.has(Date.parse(p.hs_task_completion_date)));
    // Owner names for the per-rep outcome split (rep hover on the completion card). Fail-soft:
    // without them reps show as "Owner <id>", same fallback as stats().
    let ownerNameMap = {};
    try { ownerNameMap = await fetchOwnerNames(API, H); } catch (e) { console.log(`outcomes: owner names skipped (${e})`); }
    const repName = (id) => (reportConfig.ownerNames || {})[id] || ownerNameMap[id] || `Owner ${id}`;
    const tallyRep = (b, p, outcome) => {
      (b.taskInfo ||= {})[p.hs_object_id] = [Date.parse(p.hs_task_completion_date) || 0, p.hubspot_owner_id ? repName(p.hubspot_owner_id) : null, outcome, 0];
      if (!p.hubspot_owner_id) return;
      const r = ((b.byRep ||= {})[repName(p.hubspot_owner_id)] ||= { total: 0, outcomes: {} });
      r.total++;
      r.outcomes[outcome] = (r.outcomes[outcome] || 0) + 1;
    };

    // Disposition GUID -> human label, straight from this account's configured list.
    const dispositions = await hsFetch(`${API}/calling/v1/dispositions`, { headers: H });
    const dispLabel = {};
    for (const d of dispositions) dispLabel[d.id] = d.label;

    const taskIds = completedTasks.map((p) => p.hs_object_id);
    const taskToContacts = await taskContacts(API, H, taskIds);
    const contactIds = [...new Set(Object.values(taskToContacts).flat())];
    const contactToCalls = await batchAssociations(API, H, "contacts", "calls", contactIds);
    // Only read calls created around or after the earliest task: every match window starts at
    // task creation or later, and HubSpot ids rise over time (see ACTIVITY_IDS_PER_CONTACT
    // below), so older calls can never match. LTD missed leads' contacts have 2,685 calls but only
    // 556 are recent; reading them all took 27 of Cloudflare's 50 subrequests, so the
    // meetings/deals read after it failed and every meeting went missing from the card (16 Oct).
    // The margin is ~4-5 days of ids, well over the overlap between weeks.
    const CALL_ID_MARGIN = 1000000000n;
    const minTaskId = taskIds.reduce((m, id) => (BigInt(id) < m ? BigInt(id) : m), BigInt(taskIds[0] || 0));
    for (const cid of Object.keys(contactToCalls)) {
      contactToCalls[cid] = contactToCalls[cid].filter((id) => BigInt(id) >= minTaskId - CALL_ID_MARGIN);
    }
    const callIds = [...new Set(Object.values(contactToCalls).flat())];
    const calls = await batchRead(API, H, "calls", callIds, ["hs_timestamp", "hs_call_disposition", "hs_call_direction", "hubspot_owner_id"]);
    const contacts = await batchRead(API, H, "contacts", contactIds, ["firstname", "lastname", "email", ...segmentProperties(report)]);

    // Meetings + deals are only needed for enrollment-matched projects (see
    // outcomeForEnrollmentTask), so skip the extra reads when none is in this request. Fetched
    // BEFORE the note/WhatsApp/email reads so those (the expensive, fail-soft part) can only ever
    // lose the fallback rows, never these. Wrapped the same way, so a failure here degrades to
    // call-only matching instead of 502-ing the whole endpoint (which the UI shows as "no tasks").
    // Per-project owner gate for campaignRepsOnly projects (see outcomeForEnrollmentTask);
    // a pass-through everywhere else.
    const campaignReps = new Set(report.campaignRepIds || []);
    const repsOnlyKeys = new Set((report.projects || []).filter((p) => p.campaignRepsOnly).map((p) => p.key));
    // A project can name its own reps (campaignRepIds on the project) when its queue is worked by
    // a different team from the report default — e.g. LTD missed leads moved to Billy/Iglesias/
    // Carlos on 8 Oct, whose calls were otherwise ignored (227 of 270 done tasks showed as
    // "(no outreach found)" on 13 Oct; 87 once their activity counted).
    const projectReps = new Map((report.projects || []).filter((p) => p.campaignRepIds).map((p) => [p.key, new Set(p.campaignRepIds)]));
    const repFilterFor = (key) => {
      if (!repsOnlyKeys.has(key)) return () => true;
      const reps = projectReps.get(key) || campaignReps;
      return (a) => reps.has(a.hubspot_owner_id);
    };
    const enrollmentKeys = new Set((report.projects || []).filter((p) => p.outcomeMatching === "enrollment").map((p) => p.key));
    const enrolledByTask = new Map(); // task id -> outcomeForEnrollmentTask result (null = unresolved)
    const meetingsByProject = {}; // project key -> Map(meeting id -> meetingSummary row)
    if (enrollmentKeys.size) {
      const enrollTasks = completedTasks.filter((p) => enrollmentKeys.has(classifyProject(report, p)));
      // Meetings booked from a campaign email's booking link (projects with utmMeetings), found by
      // UTM so they show even when the contact has no done call task (~3 subrequests).
      const utmProjects = (report.projects || []).filter((c) => c.outcomeMatching === "enrollment");
      const utmMeetingContacts = {}; // project key -> [{ id, cid }]
      for (const c of utmProjects) {
        if (c.utmMeetings && c.utmMeetings.length) {
          try {
            const found = await hsFetch(`${API}/crm/v3/objects/meetings/search`, { method: "POST", headers: H, body: JSON.stringify({
              filterGroups: [{ filters: [{ propertyName: "utm_campaign_of_meeting", operator: "IN", values: c.utmMeetings }] }],
              properties: ["hs_createdate"], limit: 200 }) });
            const ids = (found.results || []).map((m) => m.id);
            const m2c = await batchAssociations(API, H, "meetings", "contacts", ids);
            utmMeetingContacts[c.key] = ids.map((id) => ({ id, cid: (m2c[id] || [])[0] })).filter((x) => x.cid);
          } catch (e) {
            console.log(`outcomes: utm meetings fetch skipped for ${c.key} (${e})`);
          }
        }
        // Self-booked within a week of being sent the campaign's email (see loadEngagement).
        const eng = await loadEngagement(env, url.origin, c.key);
        if (eng && (eng.meetings || []).length) {
          const list = (utmMeetingContacts[c.key] ||= []);
          const have = new Set(list.map((x) => String(x.id)));
          for (const m of eng.meetings) if (!have.has(String(m.id))) list.push({ id: String(m.id), cid: String(m.cid) });
        }
      }
      const utmCids = [...new Set(Object.values(utmMeetingContacts).flat().map((x) => x.cid))];
      const enrollContactIds = [...new Set([...enrollTasks.flatMap((p) => taskToContacts[p.hs_object_id] || []), ...utmCids])];
      // Email bookers with no done call task: read their names and their recent calls (newest 25
      // each), so the Meetings card can show the call logged after their meeting.
      const missingNames = utmCids.filter((cid) => !contacts[cid]);
      if (missingNames.length) {
        try {
          Object.assign(contacts, await batchRead(API, H, "contacts", missingNames, ["firstname", "lastname", "email"]));
          const extraCalls = await batchAssociations(API, H, "contacts", "calls", missingNames);
          for (const cid of Object.keys(extraCalls)) {
            contactToCalls[cid] = extraCalls[cid].sort((a, b) => (BigInt(b) > BigInt(a) ? 1 : -1)).slice(0, 25);
          }
          Object.assign(calls, await batchRead(API, H, "calls", [...new Set(Object.values(extraCalls).flatMap((x) => x.slice(0, 25)))], ["hs_timestamp", "hs_call_disposition", "hs_call_direction", "hubspot_owner_id"]));
        } catch (e) { console.log(`outcomes: utm contacts skipped (${e})`); }
      }
      let contactToMeetings = {}, meetings = {}, contactToDeals = {}, deals = {};
      try {
        contactToMeetings = await batchAssociations(API, H, "contacts", "meetings", enrollContactIds);
        meetings = await batchRead(API, H, "meetings", [...new Set(Object.values(contactToMeetings).flat())], ["hs_createdate", "hs_meeting_source", "hubspot_owner_id", "hs_meeting_start_time", "hs_meeting_outcome", "hs_meeting_title", "utm_campaign_of_meeting", "hs_created_by_user_id"]);
        contactToDeals = await batchAssociations(API, H, "contacts", "deals", enrollContactIds);
        deals = await batchRead(API, H, "deals", [...new Set(Object.values(contactToDeals).flat())], ["pipeline", "dealstage", "plans___product_type", "p_p___upsell", "closedate", "createdate", "dealname"]);
      } catch (e) {
        console.log(`outcomes: meetings/deals fetch skipped (${e})`);
      }
      // Enrollment = contact's earliest task in the project, same as the Deals card. Only done
      // tasks are fetched here, which is the same date in practice (#1 is the first created).
      const enrolledMs = {};
      const cfgFor = (key) => (report.projects || []).find((c) => c.key === key);
      for (const p of enrollTasks) {
        const ms = attributionStartMs(cfgFor(classifyProject(report, p)), Date.parse(p.hs_createdate));
        for (const cid of taskToContacts[p.hs_object_id] || []) if (!(enrolledMs[cid] <= ms)) enrolledMs[cid] = ms;
      }
      const ctx = { enrolledMs, contactToCalls, calls, contactToMeetings, meetings, contactToDeals, deals, isClosedPlansDeal, dispLabel };
      for (const p of enrollTasks) {
        const key = classifyProject(report, p);
        const projectCfg = cfgFor(key);
        const tctx = { ...ctx, repOk: repFilterFor(key), noCampaignEmail: !!projectCfg?.noCampaignEmail, projectCfg, contactsForTask: taskToContacts[p.hs_object_id] || [] };
        const res = outcomeForEnrollmentTask(p, tctx);
        enrolledByTask.set(p.hs_object_id, res);
        // Meetings card = exactly the tasks in the "Meeting booked" outcome bars (one row per
        // task, with the meeting that task was credited to), so the two always add up the same.
        if (res && res.category === "meeting" && res.meetingId) {
          const rows = (meetingsByProject[key] ||= new Map());
          rows.set(p.hs_object_id, { ...meetingSummary(res.meetingCid, res.meetingId, meetings[res.meetingId], { ...tctx, contacts, ownerNameMap }),
            taskIds: [p.hs_object_id], callNo: callNumber(p.hs_task_subject) || null,
            fromEmail: isUtmMeeting(projectCfg, meetings[res.meetingId]) || undefined });
        }
      }
      // Email-booked meetings no done call task was credited with (booked before the task, or the
      // task isn't done yet): listed too, marked as from the email, with no call number.
      for (const [key, list] of Object.entries(utmMeetingContacts)) {
        const projectCfg = cfgFor(key);
        const rows = (meetingsByProject[key] ||= new Map());
        const credited = new Set([...rows.values()].map((r) => String(r.meetingId)));
        const tctx = { ...ctx, repOk: repFilterFor(key), noCampaignEmail: !!projectCfg?.noCampaignEmail, projectCfg, contacts, ownerNameMap };
        for (const { id, cid } of list) {
          if (credited.has(String(id)) || !meetings[id]) continue;
          rows.set(`utm-${id}`, { ...meetingSummary(cid, id, meetings[id], tctx), taskIds: [], callNo: null, fromEmail: true });
        }
      }
    }

    // Non-call outreach, so a task worked by WhatsApp/email/note isn't shown as "no call found".
    // Needs the private-app token to have crm.objects.communications.read (+ notes/emails read).
    // Wrapped so a missing scope degrades to call-only rather than 502-ing the whole endpoint.
    //
    // Subrequest budget: Cloudflare caps a Worker invocation at 50 outbound requests, and
    // batchRead costs one per 100 ids. Reading every email ever logged on every contact blew
    // that (Upsell-Complete, 30 Sep: 34 contacts had 3,635 emails = ~37 reads on its own), which
    // silently emptied this fallback and then 502'd the first uncaught fetch after it. So:
    //   - only contacts whose task is still unresolved need this (enrollment-matched tasks
    //     already settled by a deal/meeting/call are skipped), and
    //   - only each contact's newest ACTIVITY_IDS_PER_CONTACT ids are read. HubSpot ids are
    //     allocated in increasing order (checked on this account's calls/emails/notes), and
    //     matching only looks within hours of a recent task completion, so older ids can't match.
    const ACTIVITY_IDS_PER_CONTACT = 25;
    const activityContactIds = [...new Set(completedTasks
      .filter((p) => !enrolledByTask.get(p.hs_object_id))
      .flatMap((p) => taskToContacts[p.hs_object_id] || []))];
    async function fetchActivity(toType, props) {
      try {
        const assoc = await batchAssociations(API, H, "contacts", toType, activityContactIds);
        for (const cid of Object.keys(assoc)) {
          assoc[cid] = assoc[cid].sort((a, b) => (BigInt(b) > BigInt(a) ? 1 : -1)).slice(0, ACTIVITY_IDS_PER_CONTACT);
        }
        const ids = [...new Set(Object.values(assoc).flat())];
        const objs = await batchRead(API, H, toType, ids, props);
        return [assoc, objs];
      } catch (e) {
        console.log(`outcomes: ${toType} fetch skipped (${e}) — check token scope`);
        return [{}, {}];
      }
    }
    const [contactToComms, comms] = await fetchActivity("communications", ["hs_timestamp", "hs_communication_channel_type", "hubspot_owner_id"]);
    const [contactToEmails, emails] = await fetchActivity("emails", ["hs_timestamp", "hs_email_direction", "hubspot_owner_id"]);
    const [contactToNotes, notes] = await fetchActivity("notes", ["hs_timestamp", "hs_note_body", "hubspot_owner_id"]);

    // project key -> { totalCompleted, matched, byOutcome: { outcome: { count, category, contacts:[{id,name,taskId}] } } }
    const buckets = {};
    const tallied = []; // { key, outcome, category, contactIds } per task, for segmentOutcomes()
    for (const p of completedTasks) {
      const key = classifyProject(report, p);
      const b = (buckets[key] ||= { totalCompleted: 0, matched: 0, byOutcome: {} });
      b.totalCompleted++;

      // Completion-time anchor (doc §3) — see constant comments above for why this account
      // uses it uniformly rather than the doc §8 bulk-cohort override.
      const anchorMs = Date.parse(p.hs_task_completion_date);
      const windowLo = anchorMs - LIVE_WINDOW_BEFORE_MS;
      const windowHi = anchorMs + LIVE_WINDOW_AFTER_MS;

      const contactsForTask = taskToContacts[p.hs_object_id] || [];

      const enrolled = enrolledByTask.get(p.hs_object_id) || null;
      if (enrolled) {
        if (enrolled.call) { b.matched++; (b.callTasks ||= []).push(p.hs_object_id); }
        else b.reached = (b.reached || 0) + 1;
        const o = (b.byOutcome[enrolled.outcome] ||= { count: 0, category: enrolled.category, contacts: [] });
        o.count++;
        for (const cid of contactsForTask) o.contacts.push({ id: cid, name: contactLabel(contacts[cid]), taskId: p.hs_object_id, note: null });
        tallied.push({ key, outcome: enrolled.outcome, category: enrolled.category, contactIds: contactsForTask });
        tallyRep(b, p, enrolled.outcome);
        continue;
      }
      // Enrollment-matched task with no deal/meeting/call: fall through to the note/WhatsApp/
      // email reclassification below. Skip the live-window call search — it can only find a
      // subset of what outcomeForEnrollmentTask already rejected.
      let best = null, bestKey = null, bestDelta = Infinity, bestOwnerMatch = false;
      for (const cid of enrollmentKeys.has(key) ? [] : contactsForTask) {
        for (const callId of contactToCalls[cid] || []) {
          const call = calls[callId];
          if (!call || !call.hs_timestamp) continue;
          if ((call.hs_call_direction || "").toUpperCase() !== "OUTBOUND") continue; // doc rule: OUTBOUND only
          const ts = Date.parse(call.hs_timestamp);
          if (ts < windowLo || ts > windowHi) continue; // outside the anchor window
          const delta = Math.abs(ts - anchorMs);
          const ownerMatch = call.hubspot_owner_id && call.hubspot_owner_id === p.hubspot_owner_id;
          // Owner match is a ranking preference, not a hard gate (doc §4): prefer same-owner,
          // then nearest to the anchor.
          const better = !best || (ownerMatch && !bestOwnerMatch) || (ownerMatch === bestOwnerMatch && delta < bestDelta);
          if (better) { best = call; bestKey = callId; bestDelta = delta; bestOwnerMatch = ownerMatch; }
        }
      }

      let outcome, category, noteText = null;
      if (best) {
        b.matched++;
        (b.callTasks ||= []).push(p.hs_object_id);
        const label = best.hs_call_disposition ? dispLabel[best.hs_call_disposition] : null;
        outcome = label || "(no disposition set)";
        category = categoriseDisposition(label);
      } else {
        // No matching call — was the task worked another way? Prefer a note (richest, in the
        // rep's own words), then WhatsApp, then email. Only if none of these exists is it
        // genuinely untouched. `reached` counts any-channel contact (vs matched = call only).
        const repOk = repFilterFor(key);
        const note = nearestActivity(contactsForTask, contactToNotes, notes, anchorMs, ASYNC_WINDOW_BEFORE_MS, ASYNC_WINDOW_AFTER_MS, repOk);
        const whatsapp = nearestActivity(contactsForTask, contactToComms, comms, anchorMs, ASYNC_WINDOW_BEFORE_MS, ASYNC_WINDOW_AFTER_MS,
          (a) => repOk(a) && (a.hs_communication_channel_type || "").toUpperCase() === "WHATS_APP");
        const email = nearestActivity(contactsForTask, contactToEmails, emails, anchorMs, ASYNC_WINDOW_BEFORE_MS, ASYNC_WINDOW_AFTER_MS, repOk);
        if (note) {
          noteText = stripHtml(note.hs_note_body);
          outcome = classifyNote(noteText) || "Contacted — note logged";
          category = "reached_other";
          b.reached = (b.reached || 0) + 1;
        } else if (whatsapp) {
          outcome = "Contacted via WhatsApp";
          category = "reached_other";
          b.reached = (b.reached || 0) + 1;
        } else if (email) {
          outcome = "Contacted via email";
          category = "reached_other";
          b.reached = (b.reached || 0) + 1;
        } else {
          outcome = "(no outreach found)";
          category = "unmatched";
        }
      }

      const o = (b.byOutcome[outcome] ||= { count: 0, category, contacts: [] });
      o.count++;
      // Attach contact identities for the hover-to-see-contacts UI. A task can have more than
      // one associated contact; list them all rather than guessing which one the call belongs to.
      // `note` carries the rep's note text (when that's what drove the outcome) so the UI can show it.
      for (const cid of contactsForTask) {
        o.contacts.push({ id: cid, name: contactLabel(contacts[cid]), taskId: p.hs_object_id, note: noteText });
      }
      tallied.push({ key, outcome, category, contactIds: contactsForTask });
      tallyRep(b, p, outcome);
    }

    const toRows = (b) => Object.entries(b.byOutcome)
      .map(([outcome, v]) => ({ outcome, tasks: v.count, category: v.category, contacts: v.contacts }))
      .sort((a, c) => c.tasks - a.tasks);

    const projects = (report.projects || []).map((cfg) => {
      const b = buckets[cfg.key] || { totalCompleted: 0, matched: 0, byOutcome: {} };
      // `computed: false` marks a project that fell outside this request's search (only possible
      // without ?campaign=, i.e. beyond the maxProjects:5 cap) — its zeros are "not fetched yet",
      // not a real "no data", so the client knows to fetch it scoped rather than trust them.
      const segments = cfg.segmentBy ? segmentOutcomes(cfg, tallied.filter((t) => t.key === cfg.key), contacts) : undefined;
      const meetingRows = meetingsByProject[cfg.key] ? [...meetingsByProject[cfg.key].values()].sort((a, c) => (c.startTime || "").localeCompare(a.startTime || "")) : undefined;
      return { key: cfg.key, label: cfg.label, computed: computedKeys.has(cfg.key), meetings: meetingRows, totalCompleted: b.totalCompleted, totalMatchedToCall: b.matched, totalReached: (b.matched || 0) + (b.reached || 0), dispositions: toRows(b), byRep: b.byRep || {}, segments, taskInfo: b.taskInfo || {}, callTasks: b.callTasks || [] };
    });
    const otherB = buckets.other || { totalCompleted: 0, matched: 0, byOutcome: {} };
    const other = { totalCompleted: otherB.totalCompleted, totalMatchedToCall: otherB.matched, totalReached: (otherB.matched || 0) + (otherB.reached || 0), dispositions: toRows(otherB) };

    return json({
      generatedAt: new Date().toISOString(),
      report: reportKey,
      sprintStart: report.sprintStart,
      portalId: PORTAL_ID,
      projects,
      other,
      method: "Each completed task is first matched to the nearest OUTBOUND call on the same contact, within -2h/+15min of completion, preferring same-owner calls (no direct task<->call association exists in this account). If no call matches, the task is reclassified by the next non-call outreach on the contact within -3h/+3h of completion, in priority order: a rep note (classified from its text where recognisable, otherwise shown verbatim), then a WhatsApp message, then an email. Only tasks with none of these show as '(no outreach found)'. totalReached counts contact by any channel; totalMatchedToCall counts calls only. EXCEPTION — the Complete plan upsell, EPC list experiment, LTD freemium, LTD missed leads and BA closed won queues use enrollment-window matching instead: Closed won (same rule as the Deals card) > meeting created since the task was created (split into from email — contact self-booked via the booking link — vs booked by a rep) > the latest outbound/manually-logged call between task creation and completion + 48h, preferring the task owner's calls > the note/WhatsApp/email fallback above. For LTD missed leads (Asya, Chey, Yoana, Billy, Iglesias, Carlos) and BA closed won (Asya, Chey, Yoana), only meetings/calls/notes by the campaign reps count — other teams' activity on the same contacts is ignored. LTD missed leads also counts a meeting booked with anyone (e.g. a consultant's calendar) if it was created between task creation and completion + 48h. LTD missed leads has no campaign email, so all its meetings count as booked by rep. Nonpaying final followup's email went out before its call tasks were created, so its closed-won and meeting window opens at the email send (6 Oct 11:35 UTC) instead. The EPC list experiment's email goes out in hourly batches from 13 Oct 20:30 UTC, ~10 minutes before each contact's call task, so its window opens at the first send for tasks created within 24h of it. Its outcomes are also split by the contact's epc_bucket: spoke to = answered, meeting or closed won; positive = a Positive or Progress to deal call.",
    }, 200);
  } catch (e) {
    return json({ error: String(e) }, 502);
  }
}

// ---- Deal stage labels (all deal pipelines) ----------------------------------------------
// won = closed with probability 1, lost = closed with probability 0, anything else = open.
async function dealStageInfo(API, H) {
  const res = await fetch(`${API}/crm/v3/pipelines/deals`, { headers: H });
  const out = { pipelines: {}, stages: {} };
  if (!res.ok) return out;
  for (const p of (await res.json()).results || []) {
    out.pipelines[p.id] = p.label;
    for (const st of p.stages || []) {
      const md = st.metadata || {};
      const closed = md.isClosed === "true" || md.isClosed === true;
      const prob = Number(md.probability);
      out.stages[st.id] = { label: st.label, won: closed && prob >= 1, lost: closed && !(prob > 0) };
    }
  }
  return out;
}

// ---- Deal attribution -------------------------------------------------------------------
// "Did a contact we put into one of these calling sequences end up in a closed Plans deal,
// and was it Core or Complete, new business or an upsell." Verified against real data (Jamie
// Yemm, contact 150778): he has two Closed Won deals in the "Plans" pipeline — an original
// "Core Plan" deal (plans___product_type=Core, p_p___upsell unset) and a later "Complete Plan
// - Upsell" deal (plans___product_type=Complete, p_p___upsell=true, closedate matching the
// Plan Upgrade note from 18 Aug). A contact can legitimately land in more than one bucket
// (start on Core, later upsell to Complete) — both are real, separate outcomes, not double-
// counting, so bucket at the deal level rather than deduping to one row per contact.
//
// CAUSALITY FIX: a contact's closed deal only counts if it closed ON OR AFTER the date they
// were first put into that project's sequence (their earliest task's creation date there) —
// otherwise a pre-existing deal from years before gets wrongly credited to the sequence.
// Caught on contact 802869500125 (Siu Ping Wong): her Core Plan deal closed 10 Jul 04:35, but
// her "Reengage — unmigrated customers" tasks weren't created until 9 Sep and 14 Sep — the
// deal plainly predates and is unrelated to that sequence, yet the first version of this
// endpoint (no date check at all) counted it anyway.
const PLANS_PIPELINE_ID = "1882997999";
// New Build | Direct (Property, Adam 3 Dec): stages in order; "reached" = furthest stage the deal ever entered
// (from hs_v2_date_entered_*), so a deal that skipped a stage or later went Closed lost still counts.
const NB_DIRECT_ID = "42285537";
const NB_STAGES = ["115740887", "115740888", "287701699", "115740890", "4197194965", "115740891", "259281106", "115771368", "195324645", "195324646", "115771369", "4954943714", "428063480"]; // Nurture … Property Completed (Closed lost left out)
const PLANS_CLOSED_WON_STAGE_ID = "2561311959";
// Shared with outcomes() (enrollment-matched projects) so its "Closed won" rows use exactly
// the Deals card's rule.
const isClosedPlansDeal = (d) => d && d.pipeline === PLANS_PIPELINE_ID && d.dealstage === PLANS_CLOSED_WON_STAGE_ID && d.closedate;

async function dealAttribution(url, env) {
  const [reportKey, reportConfig] = getReport(url);
  if (!reportConfig) return json({ error: `unknown report '${reportKey}'` }, 404);
  if (!env.HUBSPOT_TOKEN) return json({ error: "HUBSPOT_TOKEN secret not set" }, 500);
  const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
  const API = "https://api.hubapi.com";
  const PORTAL_ID = "25516403";

  // Same scoping as outcomes() above: without ?campaign=, stay pinned to the first 5 projects
  // (maxProjects: 5) — deal attribution's per-task association reads blow Cloudflare's
  // per-request limit across all projects, so projects beyond the 5th show completion stats
  // only. With ?campaign=<project key>, scope the whole request to that one project, which
  // needs neither the cap nor a slot among the first 5.
  const campaignKey = url.searchParams.get("campaign");
  let report = reportConfig;
  // maxPages: 5 (x 200) keeps the unscoped batch at the same 1,000-task budget it always had —
  // the per-task work here is what hits Cloudflare's limit. If that budget truncates the search,
  // every project is marked computed:false below so the page falls back to its per-campaign
  // scoped fetch (no cap) instead of showing silently under-counted numbers.
  let searchOpts = { maxProjects: 5, maxPages: 5 };
  let computedKeys = new Set((reportConfig.projects || []).slice(0, 5).map((p) => p.key));
  if (campaignKey) {
    const proj = (reportConfig.projects || []).find((p) => p.key === campaignKey);
    if (!proj) return json({ error: `unknown campaign '${campaignKey}'` }, 404);
    if (useSnapshot(env, url, proj.dealsSnapshot)) return serveSnapshot(url, env, API, H, PORTAL_ID, reportKey, reportConfig, proj, proj.dealsSnapshot);
    report = { ...reportConfig, projects: [proj] };
    searchOpts = {};
    computedKeys = new Set([proj.key]);
  }

  try {
    // Every contact ever put into a sequence, any task status — not just completed tasks —
    // since the question is "did this contact convert," not "did the call happen." Uses
    // searchTasksForAttribution (not searchTasks) so a contact counts regardless of which rep's
    // name is on the task — see that function's comment for why and what was tested.
    const { results, truncated } = await searchTasksForAttribution(API, H, report, searchOpts);
    if (truncated) computedKeys = new Set();
    const allTasks = results.map((t) => t.properties || {}).filter((p) => p.hs_object_id && p.hs_createdate);
    // Date range (see dateRange): only deals closed / migrations confirmed inside it count.
    const range = dateRange(url);
    const inRange = (ms) => !range || range.has(ms);

    const taskIds = allTasks.map((p) => p.hs_object_id);
    const taskToContacts = await taskContacts(API, H, taskIds);

    // key -> Map(contactId -> earliest enrollment ms in this project, i.e. earliest task hs_createdate)
    const projectContacts = {};
    for (const p of allTasks) {
      const key = classifyProject(report, p);
      const map = (projectContacts[key] ||= new Map());
      // Opens at the campaign email's send where it preceded the tasks — see attributionStartMs.
      const createdMs = attributionStartMs((report.projects || []).find((c) => c.key === key), Date.parse(p.hs_createdate));
      for (const cid of taskToContacts[p.hs_object_id] || []) {
        const prev = map.get(cid);
        if (prev === undefined || createdMs < prev) map.set(cid, createdMs);
      }
    }

    // Projects with utmMeetings: people who booked straight from the campaign email's booking link
    // count too, even with no call task (20 Nov: 3 contacts opened Plans deals after booking from
    // the BF reengage email but were missing from Deals and the Campaign page). They're enrolled from an hour before the booking — the same window the Meetings
    // card uses for "Deal opened" — or from their task, whichever is earlier.
    for (const c of report.projects || []) {
      if (!(c.utmMeetings && c.utmMeetings.length) || !computedKeys.has(c.key)) continue;
      try {
        const found = await hsFetch(`${API}/crm/v3/objects/meetings/search`, { method: "POST", headers: H, body: JSON.stringify({
          filterGroups: [{ filters: [{ propertyName: "utm_campaign_of_meeting", operator: "IN", values: c.utmMeetings }] }],
          properties: ["hs_createdate"], limit: 200 }) });
        const ms = (found.results || []).filter((m) => m.properties && m.properties.hs_createdate);
        const m2c = await batchAssociations(API, H, "meetings", "contacts", ms.map((m) => m.id));
        const map = (projectContacts[c.key] ||= new Map());
        for (const m of ms) {
          const at = Date.parse(m.properties.hs_createdate) - 3600 * 1000;
          for (const cid of m2c[m.id] || []) {
            const prev = map.get(cid);
            if (prev === undefined || at < prev) map.set(cid, at);
          }
        }
      } catch (e) {
        console.log(`deals: utm meetings skipped for ${c.key} (${e})`);
      }
    }

    // Email clickers who opened/closed a Plans deal soon after, and email-booked meetings (see
    // loadEngagement). Click-only contacts are limited to their click windows by dateOk below.
    const clickOnly = {}; // project key -> { eng, cids: Set }
    for (const c of report.projects || []) {
      if (!computedKeys.has(c.key)) continue;
      const eng = await loadEngagement(env, url.origin, c.key);
      if (!eng) continue;
      const map = (projectContacts[c.key] ||= new Map());
      for (const m of eng.meetings || []) {
        const at = m.bookedMs - 3600 * 1000, cid = String(m.cid);
        const prev = map.get(cid);
        if (prev === undefined || at < prev) map.set(cid, at);
      }
      const cids = new Set();
      for (const [cid, row] of Object.entries(eng.clickContacts || {})) {
        if (map.has(cid) || !(row.clicks || []).length) continue;
        map.set(cid, row.clicks[0]);
        cids.add(cid);
      }
      clickOnly[c.key] = { eng, cids };
    }
    const isClickOnly = (key, cid) => !!(clickOnly[key] && clickOnly[key].cids.has(cid));
    const dateOk = (key, cid, ms, enrolledMs) => (isClickOnly(key, cid) ? clickWindowOk(clickOnly[key].eng, cid, ms) : ms >= enrolledMs);

    const allContactIds = [...new Set(Object.values(projectContacts).flatMap((m) => [...m.keys()]))];
    const contactToDeals = await batchAssociations(API, H, "contacts", "deals", allContactIds);
    const dealIds = [...new Set(Object.values(contactToDeals).flat())];
    const deals = await batchRead(API, H, "deals", dealIds, ["pipeline", "dealstage", "plans___product_type", "p_p___upsell", "closedate", "createdate", "dealname", "amount"]);
    // Pipeline + stage labels and won/lost flags for the "All deals opened" table.
    const stageInfo = await dealStageInfo(API, H);
    const contacts = await batchRead(API, H, "contacts", allContactIds, [
      "firstname", "lastname", "email", "hs_active_contracts_mrr", ...segmentProperties(report),
      ...((report.projects || []).some((p) => p.campaignEmail && p.campaignEmail.emailCampaignIds) ? EMAIL_FALLBACK_PROPS : []),
    ]);
    // Migrations (old paywall-off pricing -> a current plan) never create a Plans-pipeline
    // deal — confirmed with the team: attribution for these runs off the contact owner field
    // instead, and MRR doesn't start until their trial ends (hs_active_contracts_mrr stays
    // null until then). Real source of truth per Jack: the "Packs and Plans confirmed"
    // behavioral event (see fetchMigrationEvents) — it carries a genuine timestamp, so unlike
    // the old is_migration_p_p-property approach this CAN be checked against the contact's
    // enrollment date, the same causality guard as deals.
    const migrationEvents = await fetchMigrationEvents(API, H, report.sprintStart);

    // Every deal (any pipeline) a contact in this project opened ON OR AFTER they were enrolled
    // (and inside the date range, by createdate) — opened / still open / won / lost per pipeline.
    const buildDealActivity = (contactMap, key) => {
      const seen = new Set();
      const byPipeline = new Map();
      const list = [];
      for (const [cid, enrolledMs] of contactMap) {
        for (const did of contactToDeals[cid] || []) {
          const d = deals[did];
          if (!d || seen.has(did) || !d.createdate) continue;
          // Plans pipeline only (Core/Complete) — Beth doesn't want Accounting & Tax etc. here.
          if (d.pipeline !== PLANS_PIPELINE_ID) continue;
          const created = Date.parse(d.createdate);
          if (!dateOk(key, cid, created, enrolledMs) || !inRange(created)) continue;
          seen.add(did);
          const st = stageInfo.stages[d.dealstage] || {};
          const status = st.won ? "won" : st.lost ? "lost" : "open";
          const pipeline = stageInfo.pipelines[d.pipeline] || d.pipeline || "Unknown pipeline";
          const row = byPipeline.get(pipeline) || { pipeline, opened: 0, open: 0, won: 0, lost: 0 };
          row.opened++; row[status]++;
          byPipeline.set(pipeline, row);
          list.push({ id: did, name: d.dealname || "(no name)", pipeline, stage: st.label || d.dealstage, status, createdMs: created, contactId: cid, contactName: contactLabel(contacts[cid]) });
        }
      }
      const rows = [...byPipeline.values()].sort((a, b) => b.opened - a.opened);
      const total = rows.reduce((t, r) => ({ opened: t.opened + r.opened, open: t.open + r.open, won: t.won + r.won, lost: t.lost + r.lost }), { opened: 0, open: 0, won: 0, lost: 0 });
      list.sort((a, b) => b.createdMs - a.createdMs);
      return { rows, total, deals: list };
    };

    const buildProject = (contactMap, key) => {
      const buckets = {};
      let contactsWithDeal = 0;
      const noDealContacts = [];
      const wonCids = new Set();
      for (const [cid, enrolledMs] of contactMap) {
        const dealsForContact = (contactToDeals[cid] || [])
          .map((did) => deals[did])
          .filter(isClosedPlansDeal)
          .filter((d) => dateOk(key, cid, Date.parse(d.closedate), enrolledMs) && inRange(Date.parse(d.closedate)));
        const c = contacts[cid];
        const migration = migrationEvents[cid];
        const validMigration = migration && dateOk(key, cid, migration.occurredMs, enrolledMs) && inRange(migration.occurredMs);
        if (dealsForContact.length) {
          contactsWithDeal++;
          wonCids.add(cid);
          for (const d of dealsForContact) {
            const productType = d.plans___product_type || "Unknown plan";
            const label = `${productType} — ${d.p_p___upsell === "true" ? "Upsell" : "New"}`;
            const b = (buckets[label] ||= { count: 0, contacts: [] });
            b.count++;
            b.contacts.push({ id: cid, name: contactLabel(contacts[cid]), at: Date.parse(d.closedate) || 0 });
          }
        } else if (validMigration) {
          contactsWithDeal++;
          wonCids.add(cid);
          const plan = migration.planType.replace(/\s*Restricted\s*/i, "").replace(/\s*Plan\s*$/i, "").trim() || "plan";
          const mrrLive = !!c.hs_active_contracts_mrr;
          const label = `Migrated to ${plan} (${mrrLive ? "MRR live" : "trial — MRR not started"})`;
          const b = (buckets[label] ||= { count: 0, contacts: [] });
          b.count++;
          b.contacts.push({ id: cid, name: contactLabel(contacts[cid]), at: migration.occurredMs || 0 });
        } else if (!isClickOnly(key, cid)) {
          noDealContacts.push({ id: cid, name: contactLabel(contacts[cid]) });
        }
      }
      if (noDealContacts.length) buckets["(no closed Plans deal since enrolling)"] = { count: noDealContacts.length, contacts: noDealContacts };
      const rows = Object.entries(buckets)
        .map(([label, v]) => ({ label, count: v.count, contacts: v.contacts }))
        .sort((a, b) => b.count - a.count);
      // Click-only contacts are only "in" the campaign when their click led to a closed deal.
      const idle = [...contactMap.keys()].filter((cid) => isClickOnly(key, cid) && !wonCids.has(cid)).length;
      return { totalContacts: contactMap.size - idle, contactsWithClosedDeal: contactsWithDeal, rows };
    };

    // Same deal/migration rule as buildProject, per segment value (projects with segmentBy).
    // Email engagement by segment, for projects that name their email's send ids.
    const segmentDeals = async (cfg, contactMap) => {
      const withEmail = !!(cfg.campaignEmail && cfg.campaignEmail.emailCampaignIds);
      const engagement = withEmail ? await fetchEmailEngagement(API, H, cfg, contactMap, contacts) : null;
      const map = new Map();
      for (const [cid, enrolledMs] of contactMap) {
        const v = segmentValue(cfg, [cid], contacts);
        const s = map.get(v) || { contacts: 0, closedWon: 0 };
        s.contacts++;
        const won = (contactToDeals[cid] || []).some((did) => isClosedPlansDeal(deals[did]) && dateOk(cfg.key, cid, Date.parse(deals[did].closedate), enrolledMs) && inRange(Date.parse(deals[did].closedate)));
        const migration = migrationEvents[cid];
        if (won || (migration && dateOk(cfg.key, cid, migration.occurredMs, enrolledMs) && inRange(migration.occurredMs))) s.closedWon++;
        if (engagement) {
          const e = engagement.byContact[cid] || {};
          for (const f of ["delivered", "opened", "clicked", "replied"]) s[f] = (s[f] || 0) + (e[f] ? 1 : 0);
        }
        map.set(v, s);
      }
      return { property: cfg.segmentBy.property, label: cfg.segmentBy.label, rows: orderedSegments(cfg, map), emailSource: engagement ? engagement.source : undefined };
    };

    const projects = [];
    for (const cfg of report.projects || []) {
      const contactMap = projectContacts[cfg.key] || new Map();
      const segments = cfg.segmentBy ? await segmentDeals(cfg, contactMap) : undefined;
      // See outcomes() for what `computed: false` means (project outside this request's search).
      projects.push({ key: cfg.key, label: cfg.label, computed: computedKeys.has(cfg.key), ...buildProject(contactMap, cfg.key), dealActivity: buildDealActivity(contactMap, cfg.key), segments });
    }
    const other = buildProject(projectContacts.other || new Map(), "other");

    return json({
      generatedAt: new Date().toISOString(),
      report: reportKey,
      portalId: PORTAL_ID,
      projects,
      other,
      method: "Every contact ever associated with a task in this sequence (any task status) — plus, for campaigns whose email has a tagged booking link, everyone who booked from it, and anyone who booked a meeting themselves within 7 days of being sent one of the campaign's emails (both enrolled from an hour before booking) — is checked for a Closed Won deal in the \"Plans\" HubSpot pipeline that closed ON OR AFTER the date they were first enrolled in that sequence (their earliest task's creation date there) — a deal that closed before they were ever put into the sequence doesn't count. Contacts who CLICKED one of the campaign's emails (opens don't count), or whose associated contact did (e.g. a partner lead linked to the clicker), also count, but only for a deal opened or closed within 14 days of a click. Where the campaign email went out before the call tasks (Nonpaying final followup: 6 Oct 11:35 UTC, for the first 22 contacts; EPC list experiment: first send 13 Oct 20:30 UTC), enrollment is the email send instead. The EPC list experiment's contacts and conversions are also split by epc_bucket, with email engagement per bucket: delivered/opened/clicked from HubSpot's email events for that email (falling back to the contact's last marketing email open/click date on or after enrollment if those events can't be read), and replied = an incoming email on the contact with the campaign's subject, on or after enrollment. Bucketed by plan type (plans___product_type: Core/Complete) and whether it was flagged an upsell (p_p___upsell). A contact can appear in more than one bucket if they closed more than one qualifying deal (e.g. closed Core shortly after enrolling, then upsold to Complete later) — both are real outcomes. SEPARATELY, contacts with no qualifying deal are checked against the \"Packs and Plans confirmed\" behavioral event (is_migration=true) — migrations never create a Plans deal, per the team, so they'd otherwise be invisible here. This event carries a real timestamp, so — same as deals — only an event that fired ON OR AFTER enrollment counts. Migration rows show whether MRR has actually started (hs_active_contracts_mrr) since these customers are usually still on trial.",
    }, 200);
  } catch (e) {
    return json({ error: String(e) }, 502);
  }
}

// ---- Referral funnel (live, from BigQuery) ----------------------------------------------
// Ports the Count referral canvas logic so the dashboard shows the funnel without going through
// Count. Reads the same warehouse tables (prod_module_core.plan_referrals / referral_codes,
// dbt_prod_hubspot_v2.*, mixpanel_production.mp_master_event).
// Needs two Cloudflare secrets for a READ-ONLY BigQuery service account:
//   GCP_SA_EMAIL        — the service account email
//   GCP_SA_PRIVATE_KEY  — its PEM private key (literal \n or real newlines both handled)
// The SA needs roles/bigquery.dataViewer on the datasets + roles/bigquery.jobUser on the project.
const BQ_PROJECT = "terranova-prod-module-core-v2";
// HubSpot content_id whose email audience defines the per-campaign funnel. Currently the
// referral email campaign the Count dashboard uses; change to the raf_250_0926 campaign's
// content_id once it's identified (the audience/attribution logic below stays the same).
const REFERRAL_CAMPAIGN_CONTENT_ID = "421597093062";

function b64url(bytes) {
  let bin = "";
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin).replace(/=+$/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function pemToPkcs8(pem) {
  const norm = (pem || "").replace(/\\n/g, "\n");
  const body = norm.replace(/-----BEGIN [^-]+-----/, "").replace(/-----END [^-]+-----/, "").replace(/\s+/g, "");
  const bin = atob(body);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return buf.buffer;
}

let _gcpToken = null; // { token, exp } cached across requests in a warm worker
async function gcpAccessToken(env) {
  const now = Math.floor(Date.now() / 1000);
  if (_gcpToken && _gcpToken.exp - 60 > now) return _gcpToken.token;
  const claim = {
    iss: env.GCP_SA_EMAIL,
    scope: "https://www.googleapis.com/auth/bigquery.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: now, exp: now + 3600,
  };
  const unsigned = `${b64url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })))}.${b64url(new TextEncoder().encode(JSON.stringify(claim)))}`;
  const key = await crypto.subtle.importKey("pkcs8", pemToPkcs8(env.GCP_SA_PRIVATE_KEY), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "RSASSA-PKCS1-v1_5" }, key, new TextEncoder().encode(unsigned));
  const jwt = `${unsigned}.${b64url(sig)}`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${jwt}`,
  });
  const j = await res.json();
  if (!j.access_token) throw new Error("GCP token error: " + JSON.stringify(j));
  _gcpToken = { token: j.access_token, exp: now + (j.expires_in || 3600) };
  return _gcpToken.token;
}

async function bqQuery(env, sql) {
  const token = await gcpAccessToken(env);
  const res = await fetch(`https://bigquery.googleapis.com/bigquery/v2/projects/${BQ_PROJECT}/queries`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: sql, useLegacySql: false, timeoutMs: 55000 }),
  });
  const j = await res.json();
  if (j.error) throw new Error("BQ error: " + JSON.stringify(j.error));
  const fields = (j.schema && j.schema.fields) || [];
  return (j.rows || []).map((r) => {
    const o = {};
    r.f.forEach((cell, i) => { o[fields[i].name] = cell.v; });
    return o;
  });
}

const PROGRAMME_SQL = `
WITH t AS (
  SELECT
    COUNT(DISTINCT CASE WHEN event_name='button_clicked' AND JSON_VALUE(properties,'$.button_id')='referrals_copy_link' THEN distinct_id END) AS copied,
    COUNT(DISTINCT CASE WHEN event_name='page_viewed' AND JSON_VALUE(properties,'$.page_url') LIKE '%/onboarding/create-account?referral=%' THEN distinct_id END) AS landed
  FROM \`${BQ_PROJECT}.mixpanel_production.mp_master_event\`
  WHERE event_name IN ('button_clicked','page_viewed')
),
r AS (
  SELECT COUNT(*) AS redeemed,
         COUNTIF(plan_purchase_id IS NOT NULL) AS plans_bought,
         COUNTIF(applied_at IS NOT NULL) AS reward_paid
  FROM \`${BQ_PROJECT}.prod_module_core.plan_referrals\`
)
SELECT t.copied, t.landed, r.redeemed, r.plans_bought, r.reward_paid FROM t, r`;

function campaignFunnelSql(contentId) {
  return `
WITH campaigns AS (
  SELECT id FROM \`${BQ_PROJECT}.dbt_prod_hubspot_v2.campaigns\` WHERE content_id IN (${contentId})
),
events AS (
  SELECT hee.recipient, hee.type, hc.gg_user_id
  FROM \`${BQ_PROJECT}.dbt_prod_hubspot_v2.email_events\` hee
  JOIN campaigns c ON hee.email_campaign_id = c.id
  LEFT JOIN \`${BQ_PROJECT}.dbt_prod.hubspot_contacts\` hc ON LOWER(hee.recipient)=LOWER(hc.contact_email)
  WHERE hee.type IN ('SENT','OPEN','CLICK') AND hee.filtered_event IS NOT TRUE
),
clicker_users AS (SELECT DISTINCT CAST(gg_user_id AS INT64) AS user_id FROM events WHERE type='CLICK' AND gg_user_id IS NOT NULL),
copy_link AS (
  SELECT DISTINCT CAST(user_id AS INT64) AS user_id
  FROM \`${BQ_PROJECT}.mixpanel_production.mp_master_event\`
  WHERE event_name='button_clicked' AND JSON_VALUE(properties,'$.button_id')='referrals_copy_link' AND user_id IS NOT NULL
),
target_users AS (SELECT ec.user_id FROM clicker_users ec INNER JOIN copy_link cl ON ec.user_id=cl.user_id),
user_codes AS (
  SELECT rc.id AS referral_code_id, rc.code
  FROM \`${BQ_PROJECT}.prod_module_core.referral_codes\` rc
  WHERE rc.user_id IN (SELECT user_id FROM target_users)
)
SELECT 1 AS step, 'Sent' AS stage, (SELECT COUNT(DISTINCT recipient) FROM events WHERE type='SENT') AS users
UNION ALL SELECT 2, 'Opened',  (SELECT COUNT(DISTINCT recipient) FROM events WHERE type='OPEN')
UNION ALL SELECT 3, 'Clicked', (SELECT COUNT(DISTINCT recipient) FROM events WHERE type='CLICK')
UNION ALL SELECT 4, 'Code created', (SELECT COUNT(DISTINCT rc.user_id) FROM \`${BQ_PROJECT}.prod_module_core.referral_codes\` rc WHERE rc.user_id IN (SELECT user_id FROM clicker_users))
UNION ALL SELECT 5, 'Copied link', (SELECT COUNT(DISTINCT user_id) FROM target_users)
UNION ALL SELECT 6, 'Referee landed', (SELECT COUNT(DISTINCT distinct_id) FROM \`${BQ_PROJECT}.mixpanel_production.mp_master_event\` WHERE event_name='page_viewed' AND REGEXP_EXTRACT(JSON_VALUE(properties,'$.page_url'), r'[?&]referral=([^&]+)') IN (SELECT code FROM user_codes))
UNION ALL SELECT 7, 'Referee applied code', (SELECT COUNT(DISTINCT referee_id) FROM \`${BQ_PROJECT}.prod_module_core.plan_referrals\` WHERE referral_code_id IN (SELECT referral_code_id FROM user_codes))
ORDER BY step`;
}

async function referrals(url, env) {
  if (!env.GCP_SA_EMAIL || !env.GCP_SA_PRIVATE_KEY) {
    return json({ error: "BigQuery service account not configured (set GCP_SA_EMAIL + GCP_SA_PRIVATE_KEY)" }, 501);
  }
  try {
    const [prog, camp] = await Promise.all([
      bqQuery(env, PROGRAMME_SQL),
      bqQuery(env, campaignFunnelSql(REFERRAL_CAMPAIGN_CONTENT_ID)),
    ]);
    const p = prog[0] || {};
    const n = (v) => Number(v || 0);
    return json({
      generatedAt: new Date().toISOString(),
      campaignContentId: REFERRAL_CAMPAIGN_CONTENT_ID,
      campaign: camp.map((r) => ({ stage: r.stage, users: n(r.users) })),
      programme: [
        { stage: "Links copied (referrers)", users: n(p.copied) },
        { stage: "Referees landed", users: n(p.landed) },
        { stage: "Redeemed (code applied)", users: n(p.redeemed) },
        { stage: "Plans bought", users: n(p.plans_bought) },
        { stage: "Reward paid", users: n(p.reward_paid) },
      ],
      method: "Ported from the Count referral canvas: programme totals from prod_module_core.plan_referrals + mixpanel page_viewed/button_clicked; per-campaign funnel from the HubSpot email audience (content_id) through code-created → copied → referee landed/applied.",
    }, 200);
  } catch (e) {
    return json({ error: String(e) }, 502);
  }
}


// /api/list-sizes?ids=24980,24972 — HubSpot list sizes (webinar registered / attended etc.).
// /api/rep-queue?owner=<hubspot owner id> — one rep's live call-task queue split by campaign
// (task name minus the "#N |" prefix): open, overdue, due today, open by attempt number, done in
// the last 7 days, and which report project (if any) the campaign belongs to. Powers the per-rep
// tabs (e.g. Billy) on the dashboard. Added 23 Nov 2026.
async function repQueue(url, env) {
  const API = "https://api.hubapi.com";
  const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
  const owner = url.searchParams.get("owner") || "";
  if (!/^\d+$/.test(owner)) return json({ error: "owner required" }, 400);
  const [, report] = getReport(url);
  const now = Date.now();
  const weekAgo = new Date(now - 7 * 864e5).toISOString();
  const todayEnd = new Date(); todayEnd.setUTCHours(23, 59, 59, 999);
  const [open, done] = await Promise.all([
    runTaskSearch(API, H, [{ filters: [{ propertyName: "hubspot_owner_id", operator: "EQ", value: owner }, { propertyName: "hs_task_status", operator: "NEQ", value: "COMPLETED" }] }], 15),
    runTaskSearch(API, H, [{ filters: [{ propertyName: "hubspot_owner_id", operator: "EQ", value: owner }, { propertyName: "hs_task_status", operator: "EQ", value: "COMPLETED" }, { propertyName: "hs_task_completion_date", operator: "GTE", value: weekAgo }] }], 15),
  ]);
  const name = (subj) => String(subj || "").replace(/^\s*#\s*\d+\s*\|\s*/, "").replace(/\s+/g, " ").trim() || "(no task name)";
  const attempt = (subj) => { const m = String(subj || "").match(/^\s*#\s*(\d+)\s*\|/); return m ? m[1] : "-"; };
  const projectFor = (subj) => { const pr = (report.projects || []).find((x) => { try { return x.match(String(subj || ""), {}); } catch (_) { return false; } }); return pr ? { key: pr.key, label: pr.label, closed: !!pr.closed } : null; };
  const groups = {};
  const g = (t) => { const k = name(t.properties.hs_task_subject); return (groups[k] = groups[k] || { name: k, open: 0, overdue: 0, dueToday: 0, high: 0, byAttempt: {}, done7d: 0, oldestDue: null, project: projectFor(t.properties.hs_task_subject) }); };
  for (const t of open.results) {
    const x = g(t); const due = Date.parse(t.properties.hs_timestamp || "") || 0;
    x.open++; if (due && due < now) x.overdue++; else if (due && due <= todayEnd.getTime()) x.dueToday++;
    if (t.properties.hs_task_priority === "HIGH") x.high++;
    const a = attempt(t.properties.hs_task_subject); x.byAttempt[a] = (x.byAttempt[a] || 0) + 1;
    if (due && (!x.oldestDue || due < Date.parse(x.oldestDue))) x.oldestDue = new Date(due).toISOString();
  }
  for (const t of done.results) g(t).done7d++;
  const list = Object.values(groups).sort((a, b) => b.open - a.open || b.done7d - a.done7d);
  return json({
    owner, generatedAt: new Date().toISOString(), truncated: open.truncated || done.truncated,
    totals: { open: open.results.length, overdue: list.reduce((n, x) => n + x.overdue, 0), dueToday: list.reduce((n, x) => n + x.dueToday, 0), done7d: done.results.length },
    hubspot: { subdomain: report.hubspotSubdomain, portalId: "25516403", objectTypeId: "0-27", viewId: (report.ownerViews || {})[owner] || null },
    campaigns: list,
  });
}

// /api/rep-activity?owner=<owner id>&user=<user id>&period=day|week|month — per-rep history for
// the rep overview page: call tasks completed per bucket (one count-only search per bucket, so
// it stays well inside Cloudflare's subrequest cap: 30 days / 13 weeks / 6 months) and meetings
// the rep booked (hs_created_by_user_id = rep), each tagged with the contact's current call
// campaign (power_dialler__active_task) so the chart can split meetings by the task they came
// from. Campaign = the contact's campaign now, not a per-meeting snapshot — good enough for SDR
// queues, where the active task rarely changes after a booking. Added 23 Nov 2026.
async function repActivity(url, env) {
  const API = "https://api.hubapi.com";
  const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
  const owner = url.searchParams.get("owner") || "";
  const user = url.searchParams.get("user") || owner;
  const period = ["day", "week", "month"].includes(url.searchParams.get("period")) ? url.searchParams.get("period") : "day";
  if (!/^\d+$/.test(owner) || !/^\d+$/.test(user)) return json({ error: "owner required" }, 400);
  // Range = from..to (YYYY-MM-DD, inclusive, UK days ≈ UTC days); default last 30 days. Buckets are
  // clipped to the range. Caps keep each request inside Cloudflare's 50 subrequests: day view
  // (paged fetch) ≤ 31 days, week/month views (3 count searches per bucket) ≤ 12 buckets.
  const d0 = new Date(); d0.setUTCHours(0, 0, 0, 0);
  const pd = (v, dflt) => /^\d{4}-\d{2}-\d{2}$/.test(v || "") ? new Date(`${v}T00:00:00Z`) : dflt;
  const rFrom = pd(url.searchParams.get("from"), new Date(d0.getTime() - 29 * 864e5));
  const rEnd = new Date(pd(url.searchParams.get("to"), d0).getTime() + 864e5); // exclusive
  if (!(rEnd > rFrom)) return json({ error: "bad range" }, 400);
  const buckets = [];
  let cur = new Date(rFrom);
  if (period === "week") cur = new Date(cur.getTime() - ((cur.getUTCDay() + 6) % 7) * 864e5);
  if (period === "month") cur = new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth(), 1));
  while (cur < rEnd) {
    const nx = period === "day" ? new Date(cur.getTime() + 864e5) : period === "week" ? new Date(cur.getTime() + 7 * 864e5) : new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth() + 1, 1));
    buckets.push({ start: new Date(Math.max(cur, rFrom)), end: new Date(Math.min(nx, rEnd)), label: cur.toISOString() });
    cur = nx;
  }
  if ((period === "day" && buckets.length > 31) || (period !== "day" && buckets.length > 12)) return json({ error: `too many ${period}s for this range — pick a bigger grouping` }, 400);
  // Task-type families (same split as the rep's daily plan). Week/month views count each family
  // per bucket with token searches (OR = several filterGroups); day view classifies fetched tasks.
  const base = (b) => [{ propertyName: "hubspot_owner_id", operator: "EQ", value: owner }, { propertyName: "hs_task_status", operator: "EQ", value: "COMPLETED" },
    { propertyName: "hs_task_completion_date", operator: "BETWEEN", value: b.start.toISOString(), highValue: new Date(b.end.getTime() - 1).toISOString() }];
  const tok = (v, op = "CONTAINS_TOKEN") => ({ propertyName: "hs_task_subject", operator: op, value: v });
  const FAMILY_GROUPS = {
    total: () => [[]],
    active: () => [[tok("Active")], [tok("Landlord"), tok("savings")], [tok("Black"), tok("Friday"), tok("Reengage", "NOT_CONTAINS_TOKEN")]],
    reengage: () => [[tok("Reengage")], [tok("Re-engagement")]],
  };
  const countFam = async (b, fam) => {
    const j = await hsFetch(`${API}/crm/v3/objects/tasks/search`, { method: "POST", headers: H, body: JSON.stringify({ limit: 1, properties: ["hs_task_subject"],
      filterGroups: FAMILY_GROUPS[fam]().map((extra) => ({ filters: base(b).concat(extra) })) }) });
    return j.total || 0;
  };

  const part = url.searchParams.get("part") || "all"; // tasks | meetings | calls | all
  buckets.forEach((b) => { b.tasksDone = 0; b.meetings = {}; b.byType = { Active: 0, Reengage: 0, Other: 0 }; });
  const famOf = (subj) => { const n = String(subj || "").replace(/^\s*#\s*\d+\s*\|\s*/, "").replace(/\s+/g, " ").trim();
    if (/\bRe-?engage(ment)?\b/i.test(n)) return "Reengage";
    if (/\bActive\b/i.test(n) || /Landlord savings/i.test(n) || /Accounting Call Back/i.test(n) || /^Call \| Black Friday\b/i.test(n)) return "Active";
    return "Other"; };
  // Campaign per done task (Beth, 9 Dec: "it just says Reengage, not what campaign"): the report project's
  // label, else the task subject without "#N |" / "Call |".
  const campReport = REPORTS["mrr-nov-sprint"];
  const campLabel = Object.fromEntries((campReport.projects || []).map((p) => [p.key, p.label]));
  const campOf = (props) => { const k = classifyProject(campReport, props); if (k !== "other" && campLabel[k]) return campLabel[k];
    const n = String(props.hs_task_subject || "").replace(/^\s*#\s*\d+\s*\|\s*/, "").replace(/^\s*Call\s*\|\s*/i, "").replace(/\s+/g, " ").trim();
    return n.slice(0, 60) || "No subject"; };
  if (part !== "meetings" && part !== "calls") {
  // Every view now pages the done tasks (≤ 40 pages = 8,000 tasks) so each bucket gets a campaign split;
  // if a long week/month range has more than that, fall back to the old family counts (no campaign split).
  let paged = null;
  if (period !== "day") {
    paged = await runTaskSearch(API, H, [{ filters: [{ propertyName: "hubspot_owner_id", operator: "EQ", value: owner }, { propertyName: "hs_task_status", operator: "EQ", value: "COMPLETED" },
      { propertyName: "hs_task_completion_date", operator: "BETWEEN", value: rFrom.toISOString(), highValue: new Date(rEnd.getTime() - 1).toISOString() }] }], 40);
    if (paged.truncated) paged = null;
  }
  if (paged) {
    buckets.forEach((b) => { b.byCamp = {}; });
    for (const t of paged.results) {
      const ts = Date.parse(t.properties.hs_task_completion_date || ""); const b = buckets.find((x) => ts >= x.start.getTime() && ts < x.end.getTime());
      if (b) { b.tasksDone++; b.byType[famOf(t.properties.hs_task_subject)]++; const c = campOf(t.properties); b.byCamp[c] = (b.byCamp[c] || 0) + 1; }
    }
  } else if (period === "day") {
    // 30 count queries + meetings came to ~47 subrequests (cap 50), so fetch the month's completed
    // call tasks in pages of 200 instead (~15-20 requests at Billy's volume) and bucket them here.
    const r = await runTaskSearch(API, H, [{ filters: [{ propertyName: "hubspot_owner_id", operator: "EQ", value: owner }, { propertyName: "hs_task_status", operator: "EQ", value: "COMPLETED" },
      { propertyName: "hs_task_completion_date", operator: "BETWEEN", value: rFrom.toISOString(), highValue: new Date(rEnd.getTime() - 1).toISOString() }] }], 30);
    for (const t of r.results) {
      const ts = Date.parse(t.properties.hs_task_completion_date || ""); const b = buckets.find((x) => ts >= x.start.getTime() && ts < x.end.getTime());
      if (b) { b.tasksDone++; b.byType[famOf(t.properties.hs_task_subject)]++; const c = campOf(t.properties); (b.byCamp ||= {})[c] = (b.byCamp[c] || 0) + 1; }
    }
    buckets.forEach((b) => { b.byCamp ||= {}; });
  } else {
    // Search API allows ~4-5 req/s: count in small sequential batches (hsFetch retries any 429).
    const jobs = buckets.flatMap((b) => ["total", "active", "reengage"].map((f) => [b, f]));
    for (let i = 0; i < jobs.length; i += 3) {
      const chunk = jobs.slice(i, i + 3);
      const n = await Promise.all(chunk.map(([b, f]) => countFam(b, f)));
      chunk.forEach(([b, f], k) => { b["_" + f] = n[k]; });
    }
    for (const b of buckets) { b.tasksDone = b._total; b.byType = { Active: b._active, Reengage: b._reengage, Other: Math.max(0, b._total - b._active - b._reengage) }; }
  }
  }
  // part=calls (Beth, 24 Nov): the rep's outbound calls in the range, bucketed by outcome group,
  // plus a campaign x outcome table (campaign = contact's power_dialler__active_task now — same
  // approximation as the meetings chart). Campaign lookup only for the latest 1,200 calls so the
  // request stays under Cloudflare's 50-subrequest cap.
  if (part === "calls") {
    const dl = {}; for (const d of await hsFetch(`${API}/calling/v1/dispositions`, { headers: H })) dl[d.id] = d.label;
    const calls = []; let ca;
    do {
      const j = await hsFetch(`${API}/crm/v3/objects/calls/search`, { method: "POST", headers: H, body: JSON.stringify({ limit: 200, after: ca, properties: ["hs_timestamp", "hs_call_disposition"], sorts: [{ propertyName: "hs_timestamp", direction: "DESCENDING" }],
        filterGroups: [{ filters: [{ propertyName: "hubspot_owner_id", operator: "EQ", value: owner }, { propertyName: "hs_call_direction", operator: "EQ", value: "OUTBOUND" },
          { propertyName: "hs_timestamp", operator: "BETWEEN", value: rFrom.toISOString(), highValue: new Date(rEnd.getTime() - 1).toISOString() }] }] }) });
      calls.push(...(j.results || [])); ca = j.paging && j.paging.next && j.paging.next.after;
    } while (ca && calls.length < 2000);
    const GROUP = (l) => /^(Positive|Progress to deal|Thinking about it)$/i.test(l) ? "Positive" : /^(Connected|Follow up|Left live message)$/i.test(l) ? "Spoke to"
      : /^(Uninterested|Not a fit)$/i.test(l) ? "Not interested" : /^(No answer|Busy|Left voicemail)$/i.test(l) ? "No answer" : "Other";
    const sub = calls.slice(0, 1200), c2c = {}, camp = {};
    for (let i = 0; i < sub.length; i += 100) {
      const j = await hsFetch(`${API}/crm/v4/associations/calls/contacts/batch/read`, { method: "POST", headers: H, body: JSON.stringify({ inputs: sub.slice(i, i + 100).map((c) => ({ id: c.id })) }) });
      for (const r of j.results || []) c2c[String(r.from.id)] = r.to && r.to[0] ? String(r.to[0].toObjectId) : null;
    }
    const cids = [...new Set(Object.values(c2c).filter(Boolean))];
    for (let i = 0; i < cids.length; i += 100) {
      const j = await hsFetch(`${API}/crm/v3/objects/contacts/batch/read`, { method: "POST", headers: H, body: JSON.stringify({ inputs: cids.slice(i, i + 100).map((id) => ({ id })), properties: ["power_dialler__active_task"] }) });
      for (const r of j.results || []) camp[r.id] = String(r.properties.power_dialler__active_task || "").replace(/\s+/g, " ").trim();
    }
    const byOutcome = {}, byCamp = {};
    buckets.forEach((b) => { b.calls = {}; });
    for (const c of calls) {
      const lbl = dl[c.properties.hs_call_disposition] || "No outcome logged", g = GROUP(lbl), t = Date.parse(c.properties.hs_timestamp || "");
      const b = buckets.find((x) => t >= x.start.getTime() && t < x.end.getTime()); if (b) b.calls[g] = (b.calls[g] || 0) + 1;
      byOutcome[lbl] = (byOutcome[lbl] || 0) + 1;
      if (c.id in c2c) { const k = camp[c2c[c.id]] || "No call campaign"; const r = (byCamp[k] = byCamp[k] || { name: k, total: 0, groups: {} }); r.total++; r.groups[g] = (r.groups[g] || 0) + 1; }
    }
    return json({ owner, period, part, generatedAt: new Date().toISOString(), callsTotal: calls.length, truncated: !!ca, campaignSample: sub.length,
      buckets: buckets.map((b) => ({ start: b.label, calls: b.calls })),
      outcomes: Object.entries(byOutcome).sort((a, b) => b[1] - a[1]).map(([label, n]) => ({ label, n, group: GROUP(label) })),
      campaigns: Object.values(byCamp).sort((a, b) => b.total - a.total) });
  }
  const from = buckets[0].start.toISOString();
  const meetings = []; let after; const totals = {};
  if (part !== "tasks") {
  do {
    const j = await hsFetch(`${API}/crm/v3/objects/meetings/search`, { method: "POST", headers: H, body: JSON.stringify({ limit: 200, after,
      properties: ["hs_meeting_title", "hs_createdate", "hs_meeting_outcome", "hs_meeting_start_time"],
      filterGroups: [{ filters: [{ propertyName: "hs_created_by_user_id", operator: "EQ", value: user }, { propertyName: "hs_createdate", operator: "BETWEEN", value: from, highValue: new Date(rEnd.getTime() - 1).toISOString() }] }] }) });
    meetings.push(...(j.results || [])); after = j.paging && j.paging.next && j.paging.next.after;
  } while (after && meetings.length < 1000);
  const m2c = {};
  for (let i = 0; i < meetings.length; i += 100) {
    const j = await hsFetch(`${API}/crm/v4/associations/meetings/contacts/batch/read`, { method: "POST", headers: H, body: JSON.stringify({ inputs: meetings.slice(i, i + 100).map((m) => ({ id: m.id })) }) });
    for (const r of j.results || []) m2c[String(r.from.id)] = r.to && r.to[0] ? String(r.to[0].toObjectId) : null;
  }
  const cids = [...new Set(Object.values(m2c).filter(Boolean))];
  const camp = {};
  for (let i = 0; i < cids.length; i += 100) {
    const j = await hsFetch(`${API}/crm/v3/objects/contacts/batch/read`, { method: "POST", headers: H, body: JSON.stringify({ inputs: cids.slice(i, i + 100).map((id) => ({ id })), properties: ["power_dialler__active_task"] }) });
    for (const r of j.results || []) camp[r.id] = String(r.properties.power_dialler__active_task || "").replace(/\s+/g, " ").trim();
  }
  for (const m of meetings) {
    const t = Date.parse(m.properties.hs_createdate || "");
    const b = buckets.find((x) => t >= x.start.getTime() && t < x.end.getTime());
    if (!b) continue;
    const c = camp[m2c[m.id]] || "No call campaign";
    b.meetings[c] = (b.meetings[c] || 0) + 1; totals[c] = (totals[c] || 0) + 1;
  }
  }
  return json({
    owner, user, period, generatedAt: new Date().toISOString(),
    part, from: rFrom.toISOString(), to: rEnd.toISOString(), buckets: buckets.map((b) => ({ start: b.label, from: b.start.toISOString(), end: b.end.toISOString(), tasksDone: b.tasksDone, byType: b.byType, ...(b.byCamp ? { byCamp: b.byCamp } : {}), meetings: b.meetings })),
    meetingCampaigns: Object.entries(totals).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n })),
    meetingsTotal: meetings.length,
  });
}

// Daily slot plans per rep (Beth, 23 Nov): the rep's day split into calling slots, each with a
// target and a rule for which open tasks belong in it. /api/rep-plan rebuilds the list from the
// live queue on every load, so it changes each day with what's available.
// Billy's "active" queues (Beth, 23 Nov): Active Lead campaigns, the Landlord savings calculator
// experiment and the Black Friday 50%-off calls. "Call | Reengage | Black Friday email …" is a
// reengage queue, not active, so Black Friday must be the campaign name right after "Call |".
const isBillyActive = (t) => /^Call \| Active Lead\b/i.test(t.name) || /^Call \| Active \|/i.test(t.name) || /Landlord savings calculator/i.test(t.name) || /Accounting Call Back/i.test(t.name) || /^Call \| Black Friday\b/i.test(t.name);
// Complete upsell call order (Beth for Billy, 7 Dec): biggest saving first, but only people it's a
// sensible hour for right now. Re-sorted on every queue sync (n8n 08:30 / 13:15 / 16:15), so in the
// morning Asia contacts (only reachable before ~12:30 UK) lead, and after lunch UK/Europe/Americas
// move up and Asia drops to the bottom. Saving = the 12 Oct upsell note ("£X/mo incl. insurance"),
// else the contact's upsell_annual_savings_including_insurance / 12. Time zone = phone country, else hs_timezone.
const isCompleteUpsell = (t) => /Complete plan mrr|Complete upsell/i.test(t.name) && !/rent anniversary/i.test(t.name);
const PHONE_TZ = { GB: "Europe/London", IE: "Europe/Dublin", HK: "Asia/Hong_Kong", SG: "Asia/Singapore", MY: "Asia/Kuala_Lumpur", CN: "Asia/Shanghai", TW: "Asia/Taipei", VN: "Asia/Ho_Chi_Minh", TH: "Asia/Bangkok", ID: "Asia/Jakarta", PH: "Asia/Manila", JP: "Asia/Tokyo", KR: "Asia/Seoul", IN: "Asia/Kolkata", AE: "Asia/Dubai", QA: "Asia/Qatar", SA: "Asia/Riyadh", BH: "Asia/Bahrain", KW: "Asia/Kuwait", NG: "Africa/Lagos", ZA: "Africa/Johannesburg", KE: "Africa/Nairobi", AU: "Australia/Sydney", NZ: "Pacific/Auckland", US: "America/New_York", CA: "America/Toronto", BR: "America/Sao_Paulo", DK: "Europe/Copenhagen", NL: "Europe/Amsterdam", DE: "Europe/Berlin", FR: "Europe/Paris", ES: "Europe/Madrid", IT: "Europe/Rome", CH: "Europe/Zurich", AT: "Europe/Vienna" };
const tzOfContact = (c) => PHONE_TZ[c.hs_calculated_phone_number_country_code] || (c.hs_timezone ? c.hs_timezone.split("_slash_").map((x) => x.replace(/(^|_)([a-z])/g, (m, a, b) => a + b.toUpperCase())).join("/") : "Europe/London");
const localHour = (tz, d) => { try { return Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(d)); } catch { return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "numeric", hourCycle: "h23" }).format(d)); } };
const callableAt = (tz, d) => { const h = localHour(tz, d); return h >= 9 && h < 20; };
async function completeUpsellInfo(API, H, tasks) {
  const info = {};
  if (!tasks.length) return info;
  const post = (path, body) => hsFetch(`${API}${path}`, { method: "POST", headers: H, body: JSON.stringify(body) });
  const t2c = {};
  for (let i = 0; i < tasks.length; i += 1000) {
    const a = await post("/crm/v4/associations/tasks/contacts/batch/read", { inputs: tasks.slice(i, i + 1000).map((t) => ({ id: t.id })) });
    for (const r of a.results || []) if (r.to && r.to[0]) t2c[r.from.id] = String(r.to[0].toObjectId);
  }
  const cids = [...new Set(Object.values(t2c))];
  const contacts = {};
  for (let i = 0; i < cids.length; i += 100) {
    const c = await post("/crm/v3/objects/contacts/batch/read", { inputs: cids.slice(i, i + 100).map((id) => ({ id })), properties: ["hs_calculated_phone_number_country_code", "hs_timezone", "upsell_annual_savings_including_insurance"] });
    for (const r of c.results || []) contacts[r.id] = r.properties;
  }
  const c2n = {};
  for (let i = 0; i < cids.length; i += 1000) {
    const a = await post("/crm/v4/associations/contacts/notes/batch/read", { inputs: cids.slice(i, i + 1000).map((id) => ({ id })) });
    for (const r of a.results || []) c2n[r.from.id] = (r.to || []).map((z) => String(z.toObjectId));
  }
  const nids = [...new Set(Object.values(c2n).flat())], notes = {};
  for (let i = 0; i < nids.length; i += 100) {
    const n = await post("/crm/v3/objects/notes/batch/read", { inputs: nids.slice(i, i + 100).map((id) => ({ id })), properties: ["hs_note_body", "hs_timestamp"] });
    for (const r of n.results || []) notes[r.id] = r.properties;
  }
  const now = new Date(), later = new Date(now.getTime() + 3 * 3600e3);
  // Billy's afternoon Complete slot, 13:30–16:30 UK today: "only now" = callable now but not then.
  const ukDayStr = ukDay(), offH = localHour("Europe/London", new Date(`${ukDayStr}T12:00:00Z`)) - 12;
  const pmStart = new Date(Date.parse(`${ukDayStr}T13:30:00Z`) - offH * 3600e3), pmEnd = new Date(pmStart.getTime() + 3 * 3600e3);
  for (const t of tasks) {
    const cid = t2c[t.id], c = contacts[cid] || {};
    let saving = null, props = null, unknown = false;
    const ns = (c2n[cid] || []).map((id) => notes[id]).filter(Boolean).filter((n) => (n.hs_timestamp || "") >= "2026-09-20").sort((a, b) => (a.hs_timestamp < b.hs_timestamp ? -1 : 1));
    for (const n of ns) {
      const b = String(n.hs_note_body || "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
      const m = b.match(/(-?£-?[\d,]+)\/mo incl\. insurance/);
      if (m && /saving|est\./.test(b)) { saving = Number(m[1].replace(/[£,]/g, "")); const pp = b.match(/(\d+) propert/); if (pp) props = Number(pp[1]); unknown = false; }
      const u = b.match(/(\d+) propert(?:y|ies)\. Rent unknown/);
      if (u) { props = Number(u[1]); if (saving == null) unknown = true; }
    }
    if (saving == null && c.upsell_annual_savings_including_insurance) saving = Math.round(Number(c.upsell_annual_savings_including_insurance) / 12);
    const tier = saving == null ? 2 : saving >= 30 ? 1 : saving > 0 ? 3 : 4;
    const tz = tzOfContact(c);
    const reachable = callableAt(tz, now) || callableAt(tz, later);
    const pmOk = callableAt(tz, pmStart) || callableAt(tz, pmEnd);
    const onlyNow = reachable && !pmOk && now < pmStart;
    info[t.id] = { saving, props, tier, tz, reachable, onlyNow, unknown };
  }
  return info;
}
const cuRank = (a) => [a.reachable ? 0 : 1, a.onlyNow ? 0 : 1, a.tier, -(a.saving || 0), -(a.props || 0)];
const cuCompare = (a, b) => { const x = cuRank(a), y = cuRank(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
// Same four-slot day for every rep (Beth, 24 Nov). ids = optional HubSpot queue/view per slot.
const ukDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
const repSlots = (ids = {}) => [
      { key: "fresh", start: "09:30", end: "12:30", title: "Active leads — fresh (#1 calls)", target: 50, queueId: ids.freshQ, viewId: ids.freshV,
        rule: (t) => isBillyActive(t) && t.attempt === 1 && !(ids.eveningExtra && ids.eveningExtra(t)), sort: "oldest", first: ids.priority },
      { key: "lunch", start: "12:30", end: "13:30", title: "Lunch", lunch: true },
      { key: "reengage", start: "13:30", end: "16:30", title: ids.reTitle || "Reengage — high priority first (Complete plan)", target: ids.reTarget || 50, queueId: ids.reQ, viewId: ids.reV,
        rule: (t) => /\bRe-?engage(ment)?\b/i.test(t.name), sort: "priority", first: ids.reFirst },
      { key: "followups", start: "16:30", end: "18:30", title: ids.eveningTitle || "Active leads — follow-ups (#2, #3, #4)", target: 50, queueId: ids.fuQ, viewId: ids.fuV,
        rule: ids.eveningRule || ((t) => (isBillyActive(t) && [2, 3, 4].includes(t.attempt)) || !!(ids.eveningExtra && ids.eveningExtra(t))), sort: ids.eveningSort || "oldestDue", first: (ids.eveningExtra || ids.priority) && ((t) => !!((ids.eveningExtra && ids.eveningExtra(t)) || (ids.priority && ids.priority(t)))) },
    ];
const REP_PLANS = {
  "78571230": { slots: repSlots() }, // Ryan Welby — simple version: buttons open his "Ryan Active" view by campaign, no queues (Beth, 24 Nov)
  "35666443": { slots: repSlots({ freshQ: "26605608", freshV: "163734977", reQ: "26605687", reV: "163745482", fuQ: "26605688", fuV: "163745472",
    // Landlord savings calculator + Unprofitable Landlord go to the top of his slots, so their follow-ups
    // aren't stuck behind 170+ older Black Friday ones; Black Friday fills the rest, oldest due first (Adam, 2 Dec).
    priority: (t) => /Landlord savings calculator|Unprofitable Landlord/i.test(t.name),
    // 7 Dec only (Beth): Billy has extra capacity — 50 Off-platform properties calls on top of his 50
    // Complete upsell, Off-platform first.
    reTarget: () => ukDay() === "2026-12-07" ? 100 : 50,
    reTitle: () => ukDay() === "2026-12-07" ? "Reengage — Off-platform properties first, then Complete plan" : "Reengage — high priority first (Complete plan)",
    reFirst: (t) => ukDay() === "2026-12-07" && /Off-platform properties/i.test(t.name) }) }, // Billy Hunt
  // Carlos: 24 Nov only (Beth) — Black Friday #1s in a #1-only evening slot. From 25 Nov he's back
  // to the normal day like Billy (Black Friday treated as any other active campaign) unless asked.
  "30035011": { slots: repSlots({
    eveningExtra: (t) => ukDay() === "2026-11-24" && /^Call \| (Active \| )?Black Friday\b/i.test(t.name),
    eveningTitle: () => ukDay() === "2026-11-24" ? "Fresh leads (#1 calls) — Black Friday first" : "Active leads — follow-ups (#2, #3, #4)",
    eveningRule: (t) => ukDay() === "2026-11-24" ? isBillyActive(t) && t.attempt === 1 : isBillyActive(t) && [2, 3, 4].includes(t.attempt),
    eveningSort: () => ukDay() === "2026-11-24" ? "oldest" : "oldestDue",
    // New "Call | Active | …" campaigns (New Meta Form BTL, Best Budget, Ltd for BTL, the P1/P4 VSLs…) go to the
    // top of his first and last slots, so their follow-ups aren't buried under 200 older Ltd Company Set-up ones (Adam, 27 Nov).
    // Google property leads ("Call | Active Lead | Google property | Deposit: …") too, so they aren't
    // left behind the Ltd Company Set-up backlog (Adam, 3 Dec).
    priority: (t) => /^Call \| Active \|/i.test(t.name) || /Google property/i.test(t.name),
    freshQ: "26605949", freshV: "163751796", reQ: "26605950", reV: "163751827", fuQ: "26605951", fuV: "163751835" }) }, // Carlos Lam
};
async function repPlan(url, env) {
  const owner = url.searchParams.get("owner") || "";
  if (!REP_PLANS[owner]) return json({ error: "no plan for this owner" }, 404);
  // ?from=&to= (YYYY-MM-DD): the plan isn't stored, so for any range other than just today show
  // what the rep completed in each slot over that range (added up) instead of the live list.
  const from = url.searchParams.get("from") || "", to = url.searchParams.get("to") || "";
  const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d);
  if (isDay(from) && isDay(to) && from <= to && to <= ukDay()) return json(await buildRepPlanHistory(owner, from, to, env));
  const r = await buildRepPlan(owner, env);
  const [, report] = getReport(url);
  r.out.hubspot = { subdomain: report.hubspotSubdomain, portalId: "25516403", objectTypeId: "0-27", viewId: (report.ownerViews || {})[owner] || null };
  return json(r.out);
}
// POST /api/rep-queue-sync?owner=<id>  (header x-sync-key: REP_SYNC_KEY) — called by n8n every
// weekday morning. For each plan slot with a queueId, makes that HubSpot task queue contain
// exactly today's picks: adds the picked tasks, removes anything else still open in it. Other
// queue memberships on a task are kept. Writes use HUBSPOT_TASK_TOKEN (task write scope).
async function repQueueSync(request, url, env) {
  if (request.method !== "POST") return json({ error: "POST only" }, 405);
  if (!env.REP_SYNC_KEY || request.headers.get("x-sync-key") !== env.REP_SYNC_KEY) return json({ error: "bad key" }, 401);
  if (!env.HUBSPOT_TASK_TOKEN) return json({ error: "HUBSPOT_TASK_TOKEN not set" }, 500);
  const ownerParam = url.searchParams.get("owner") || "";
  // n8n calls this for one rep; every rep with queues is refilled in the same run.
  const owners = ownerParam === "all" || REP_PLANS[ownerParam] ? Object.keys(REP_PLANS).filter((o) => REP_PLANS[o].slots.some((x) => x.queueId)) : [];
  if (!owners.length) return json({ error: "no plan for this owner" }, 404);
  const results = [];
  for (const owner of owners) results.push(await syncOneRep(owner, env));
  return json({ ranAt: new Date().toISOString(), reps: results });
}
async function syncOneRep(owner, env) {
  const API = "https://api.hubapi.com";
  const HR = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
  const HW = { Authorization: `Bearer ${env.HUBSPOT_TASK_TOKEN}`, "Content-Type": "application/json" };
  const { out, openById, picksBySlot } = await buildRepPlan(owner, env);
  const report = [];
  for (const sl of REP_PLANS[owner].slots.filter((x) => x.queueId)) {
    const Q = sl.queueId, want = new Set(picksBySlot[sl.key] || []);
    // Open tasks currently in this queue (any owner — e.g. tasks moved to someone else).
    const inQ = await runTaskSearch(API, HR, [{ filters: [{ propertyName: "hs_queue_membership_ids", operator: "IN", values: [Q] }, { propertyName: "hs_task_status", operator: "NEQ", value: "COMPLETED" }] }], 5);
    const qs = (v) => String(v || "").split(";").filter(Boolean);
    const updates = [];
    for (const t of inQ.results) if (!want.has(t.id)) updates.push({ id: t.id, properties: { hs_queue_membership_ids: qs(t.properties.hs_queue_membership_ids).filter((x) => x !== Q).join(";") } });
    for (const id of want) { const cur = qs((openById[id] || {}).queues); if (!cur.includes(Q)) updates.push({ id, properties: { hs_queue_membership_ids: cur.concat(Q).join(";") } }); }
    // Complete upsell picks: due today 09:00 UK + 1 min per place, so the queue (sorted by due date)
    // shows them in the ranked order. Merged into the same batch update as the queue changes.
    const day = ukDay(), offH = localHour("Europe/London", new Date(`${day}T12:00:00Z`)) - 12, base = Date.parse(`${day}T09:00:00Z`) - offH * 3600e3;
    (picksBySlot[sl.key] || []).filter((id) => openById[id] && openById[id].cu).forEach((id, i) => {
      const due = new Date(base + i * 60e3).toISOString();
      if (Date.parse(openById[id].due || 0) === Date.parse(due)) return;
      const u = updates.find((x) => x.id === id);
      if (u) u.properties.hs_timestamp = due; else updates.push({ id, properties: { hs_timestamp: due } });
    });
    for (let i = 0; i < updates.length; i += 100) {
      await hsFetch(`${API}/crm/v3/objects/tasks/batch/update`, { method: "POST", headers: HW, body: JSON.stringify({ inputs: updates.slice(i, i + 100) }) });
    }
    report.push({ slot: sl.key, queueId: Q, picked: want.size, changed: updates.length });
  }
  return { owner, day: out.day, queues: report };
}
async function buildRepPlan(owner, env) {
  const API = "https://api.hubapi.com";
  const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
  const plan = REP_PLANS[owner];
  // London midnight today (UTC in winter, UTC+1 in summer).
  const londonDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
  const offH = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "numeric", hourCycle: "h23" }).format(new Date(`${londonDay}T12:00:00Z`))) - 12;
  const todayStart = new Date(Date.parse(`${londonDay}T00:00:00Z`) - offH * 3600e3).toISOString();
  const [open, done] = await Promise.all([
    runTaskSearch(API, H, [{ filters: [{ propertyName: "hubspot_owner_id", operator: "EQ", value: owner }, { propertyName: "hs_task_status", operator: "NEQ", value: "COMPLETED" }, { propertyName: "hs_task_type", operator: "EQ", value: "CALL" }] }], 15),
    runTaskSearch(API, H, [{ filters: [{ propertyName: "hubspot_owner_id", operator: "EQ", value: owner }, { propertyName: "hs_task_status", operator: "EQ", value: "COMPLETED" }, { propertyName: "hs_task_type", operator: "EQ", value: "CALL" }, { propertyName: "hs_task_completion_date", operator: "GTE", value: todayStart }] }], 5),
  ]);
  const shape = (t) => { const subj = String(t.properties.hs_task_subject || ""); const m = subj.match(/^\s*#\s*(\d+)\s*\|/);
    return { id: t.id, subject: subj, name: subj.replace(/^\s*#\s*\d+\s*\|\s*/, "").replace(/\s+/g, " ").trim(), attempt: m ? Number(m[1]) : null,
      priority: t.properties.hs_task_priority || "NONE", due: t.properties.hs_timestamp || null, created: t.properties.hs_createdate || null, queues: t.properties.hs_queue_membership_ids || "" }; };
  // Only "Not started" tasks go into the plan/queues (Beth, 24 Nov): anything moved to another
  // stage (In progress / No answer, Waiting, …) has already been touched and stays out.
  const openT = open.results.filter((t) => (t.properties.hs_task_status || "NOT_STARTED") === "NOT_STARTED").map(shape), doneT = done.results.map(shape);
  const cuTasks = openT.filter(isCompleteUpsell);
  if (cuTasks.length) { try { const ci = await completeUpsellInfo(API, H, cuTasks); for (const t of cuTasks) t.cu = ci[t.id] || null; } catch (e) { /* fall back to due-date order */ } }
  const pr = { HIGH: 0, MEDIUM: 1, LOW: 2, NONE: 3 };
  const sorters = {
    newest: (a, b) => Date.parse(b.created || 0) - Date.parse(a.created || 0),
    oldest: (a, b) => Date.parse(a.created || 0) - Date.parse(b.created || 0),
    oldestDue: (a, b) => Date.parse(a.due || 0) - Date.parse(b.due || 0),
    // Complete upsell tasks count as HIGH (new #2/#3s arrive with no priority) and are ordered by
    // reachable-now + saving (cuCompare) instead of due date.
    priority: (a, b) => (a.cu ? 0 : pr[a.priority] ?? 3) - (b.cu ? 0 : pr[b.priority] ?? 3) || (/Complete/i.test(b.name) - /Complete/i.test(a.name)) || (a.cu && b.cu ? cuCompare(a.cu, b.cu) : 0) || Date.parse(a.due || 0) - Date.parse(b.due || 0),
  };
  const used = new Set(), picksBySlot = {}, doneUsed = new Set();
  const slots = plan.slots.map((sl) => {
    if (sl.lunch) return { key: sl.key, start: sl.start, end: sl.end, title: sl.title, lunch: true };
    const srt = sorters[typeof sl.sort === "function" ? sl.sort() : sl.sort] || sorters.oldestDue;
    // sl.first: tasks matching it go to the top of the slot (e.g. Carlos's Black Friday in his evening).
    const pool = openT.filter((t) => !used.has(t.id) && sl.rule(t)).sort((a, b) => (sl.first ? (!!sl.first(b) - !!sl.first(a)) : 0) || srt(a, b));
    const target = typeof sl.target === "function" ? sl.target() : sl.target;
    const pick = pool.slice(0, target); pick.forEach((t) => used.add(t.id)); picksBySlot[sl.key] = pick.map((t) => t.id);
    const byCampaign = {}; pool.forEach((t) => { byCampaign[t.name] = (byCampaign[t.name] || 0) + 1; });
    // Per campaign in today's picks: how many, which call numbers, and where it first appears
    // (so the page lists rows in the order they're worked).
    const pickBy = {}, pickAtt = {}, pickPos = {};
    pick.forEach((t, i) => { pickBy[t.name] = (pickBy[t.name] || 0) + 1; (pickAtt[t.name] ||= new Set()).add(t.attempt); if (!(t.name in pickPos)) pickPos[t.name] = i; });
    return { key: sl.key, start: sl.start, end: sl.end, title: typeof sl.title === "function" ? sl.title() : sl.title, target, viewId: sl.viewId || null, queueId: sl.queueId || null, available: pool.length, doneToday: doneT.filter((t) => !doneUsed.has(t.id) && sl.rule(t)).map((t) => doneUsed.add(t.id)).length, sortKey: typeof sl.sort === "function" ? sl.sort() : sl.sort,
      byCampaign: Object.entries(byCampaign).sort((a, b) => ((a[0] in pickPos ? pickPos[a[0]] : 1e9) - (b[0] in pickPos ? pickPos[b[0]] : 1e9)) || b[1] - a[1])
      .map(([name, n]) => ({ name, n, today: pickBy[name] || 0, attempts: [...(pickAtt[name] || [])].filter((x) => x != null).sort((x, y) => x - y) })), picked: pick.length };
  });
  const inPlan = new Set(slots.flatMap((x) => x.lunch ? [] : openT.filter((t) => plan.slots.find((p) => p.key === x.key).rule(t)).map((t) => t.id)));
  const outside = {}; openT.filter((t) => !inPlan.has(t.id)).forEach((t) => { outside[t.name] = (outside[t.name] || 0) + 1; });
  const out = { owner, day: londonDay, generatedAt: new Date().toISOString(), portalId: "25516403", truncated: open.truncated,
    slots, notInPlan: Object.entries(outside).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n })) };
  const openById = Object.fromEntries(openT.map((t) => [t.id, t]));
  return { out, openById, picksBySlot };
}
// Past-range view of a rep's plan (Adam, 26 Nov): call tasks the rep completed between `from`
// and `to` (London days, inclusive), sorted into the same slots with the same rules, against
// each slot's target × working days. Slot rules that depend on ukDay() (Carlos's 24 Nov evening)
// use today's version, not the historical one.
async function buildRepPlanHistory(owner, from, to, env) {
  const API = "https://api.hubapi.com";
  const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
  const plan = REP_PLANS[owner];
  const nextDay = (d) => new Date(Date.parse(`${d}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
  const londonStart = (d) => { const offH = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "numeric", hourCycle: "h23" }).format(new Date(`${d}T12:00:00Z`))) - 12; return new Date(Date.parse(`${d}T00:00:00Z`) - offH * 3600e3).toISOString(); };
  let days = 0, workdays = 0;
  for (let d = from; d <= to; d = nextDay(d)) { days++; const wd = new Date(`${d}T12:00:00Z`).getUTCDay(); if (wd !== 0 && wd !== 6) workdays++; }
  const done = await runTaskSearch(API, H, [{ filters: [
    { propertyName: "hubspot_owner_id", operator: "EQ", value: owner }, { propertyName: "hs_task_status", operator: "EQ", value: "COMPLETED" },
    { propertyName: "hs_task_type", operator: "EQ", value: "CALL" },
    { propertyName: "hs_task_completion_date", operator: "GTE", value: londonStart(from) }, { propertyName: "hs_task_completion_date", operator: "LT", value: londonStart(nextDay(to)) },
  ] }], 40);
  const doneT = done.results.map((t) => { const subj = String(t.properties.hs_task_subject || ""); const m = subj.match(/^\s*#\s*(\d+)\s*\|/);
    return { id: t.id, name: subj.replace(/^\s*#\s*\d+\s*\|\s*/, "").replace(/\s+/g, " ").trim(), attempt: m ? Number(m[1]) : null }; });
  const used = new Set();
  const slots = plan.slots.map((sl) => {
    if (sl.lunch) return { key: sl.key, start: sl.start, end: sl.end, title: sl.title, lunch: true };
    const mine = doneT.filter((t) => !used.has(t.id) && sl.rule(t)); mine.forEach((t) => used.add(t.id));
    const by = {}; mine.forEach((t) => { const c = (by[t.name] ||= { name: t.name, n: 0, att: new Set() }); c.n++; c.att.add(t.attempt); });
    return { key: sl.key, start: sl.start, end: sl.end, title: typeof sl.title === "function" ? sl.title() : sl.title, target: (typeof sl.target === "function" ? sl.target() : sl.target) * workdays, done: mine.length,
      byCampaign: Object.values(by).sort((a, b) => b.n - a.n).map((c) => ({ name: c.name, n: c.n, attempts: [...c.att].filter((x) => x != null).sort((x, y) => x - y) })) };
  });
  const other = {}; doneT.filter((t) => !used.has(t.id)).forEach((t) => { other[t.name] = (other[t.name] || 0) + 1; });
  return { owner, history: true, from, to, days, workdays, generatedAt: new Date().toISOString(), truncated: done.truncated, total: doneT.length,
    slots, notInPlan: Object.entries(other).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n })) };
}

async function listSizes(url, env) {
  const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}` };
  const ids = (url.searchParams.get("ids") || "").split(",").filter((x) => /^\d+$/.test(x)).slice(0, 10);
  const out = {};
  await Promise.all(ids.map(async (id) => {
    try { const j = await hsFetch(`https://api.hubapi.com/crm/v3/lists/${id}`, { headers: H }); out[id] = (j.list && j.list.size) ?? null; } catch (_) { out[id] = null; }
  }));
  return json({ sizes: out });
}

// /api/campaign-meetings?lists=24980,24979&since=<ISO> — every meeting booked (created) since
// `since` by contacts on the campaign's audience lists, with HubSpot outcome and what happened
// next (closed-won Plans deal / any deal opened after booking). Catches bookings made before
// any call task existed (e.g. straight after a webinar), which /api/outcomes can't credit.
// Includes this portal's custom meeting outcomes (Positive, Follow up, Not a fit, GG product too generic).
const MEETING_OUTCOMES = { SCHEDULED: "Scheduled", COMPLETED: "Completed", NO_SHOW: "No show", CANCELED: "Cancelled", RESCHEDULED: "Rescheduled",
  POSITIVE: "Positive", "FOLLOW UP": "Follow up", "NOT A FIT": "Not a fit", "GG PRODUCT TOO GENERIC": "GG product too generic" };
// A rep-logged meeting outcome that says how it went (not just Scheduled/Completed).
const MEETING_VERDICT = { POSITIVE: ["Positive", "positive"], "FOLLOW UP": ["Follow up", "neutral"], "NOT A FIT": ["Not a fit", "negative"], "GG PRODUCT TOO GENERIC": ["GG product too generic", "negative"] };
async function campaignMeetings(url, env) {
  const API = "https://api.hubapi.com";
  const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
  const lists = (url.searchParams.get("lists") || "").split(",").filter((x) => /^\d+$/.test(x)).slice(0, 5);
  const sinceMs = Date.parse(url.searchParams.get("since") || "") || 0;
  if (!lists.length || !sinceMs) return json({ error: "lists and since required" }, 400);
  const ids = new Set();
  for (const L of lists) {
    let after;
    do {
      const j = await hsFetch(`${API}/crm/v3/lists/${L}/memberships?limit=250${after ? `&after=${after}` : ""}`, { headers: H });
      for (const r of j.results || []) ids.add(String(r.recordId));
      after = j.paging && j.paging.next && j.paging.next.after;
    } while (after && ids.size < 3000);
  }
  const meetingContacts = {};
  for (const c of chunk([...ids], 100)) {
    const j = await hsFetch(`${API}/crm/v4/associations/contacts/meetings/batch/read`, { method: "POST", headers: H, body: JSON.stringify({ inputs: c.map((id) => ({ id })) }) });
    for (const r of j.results || []) for (const t of r.to || []) (meetingContacts[String(t.toObjectId)] ||= []).push(String(r.from.id));
  }
  const mp = await batchRead(API, H, "meetings", Object.keys(meetingContacts), ["hs_meeting_title", "hs_createdate", "hs_meeting_start_time", "hubspot_owner_id", "hs_meeting_outcome", "hs_meeting_source"]);
  const recent = Object.entries(mp).filter(([, m]) => (Date.parse(m.hs_createdate) || 0) >= sinceMs);
  const contactIds = [...new Set(recent.flatMap(([id]) => meetingContacts[id]))];
  const cp = await batchRead(API, H, "contacts", contactIds, ["firstname", "lastname", "email"]);
  const dealsOf = {};
  for (const c of chunk(contactIds, 100)) {
    const j = await hsFetch(`${API}/crm/v4/associations/contacts/deals/batch/read`, { method: "POST", headers: H, body: JSON.stringify({ inputs: c.map((id) => ({ id })) }) });
    for (const r of j.results || []) dealsOf[String(r.from.id)] = (r.to || []).map((t) => String(t.toObjectId));
  }
  const dp = await batchRead(API, H, "deals", [...new Set(Object.values(dealsOf).flat())], ["dealname", "dealstage", "pipeline", "createdate", "closedate"]);
  const stageInfo = await dealStageInfo(API, H);
  const owners = {};
  try { for (const o of (await hsFetch(`${API}/crm/v3/owners?limit=500`, { headers: H })).results || []) owners[o.id] = [o.firstName, o.lastName].filter(Boolean).join(" ") || o.email; } catch (_) {}
  const meetings = recent.map(([id, m]) => {
    const cid = meetingContacts[id][0];
    const c = cp[cid] || {};
    const booked = Date.parse(m.hs_createdate);
    const after = (dealsOf[cid] || []).map((d) => dp[d] && { ...dp[d], id: d }).filter((d) => d && Date.parse(d.createdate) >= booked);
    const won = after.find((d) => isClosedPlansDeal(d));
    const verdict = MEETING_VERDICT[(m.hs_meeting_outcome || "").toUpperCase()];
    const result = won ? "Closed won" : after.length ? "Deal opened" : verdict ? verdict[0] : (Date.parse(m.hs_meeting_start_time) > Date.now() ? "Upcoming" : "No outcome logged");
    return { meetingId: id, contactId: cid, name: [c.firstname, c.lastname].filter(Boolean).join(" ") || c.email || cid, title: m.hs_meeting_title,
      host: owners[m.hubspot_owner_id] || "", bookedAt: m.hs_createdate, startTime: m.hs_meeting_start_time,
      status: MEETING_OUTCOMES[m.hs_meeting_outcome] || (Date.parse(m.hs_meeting_start_time) > Date.now() ? "Upcoming" : ""),
      result, deals: after.map((d) => { const st = stageInfo.stages[d.dealstage] || {};
        return { id: d.id, name: d.dealname, createdate: d.createdate, pipeline: stageInfo.pipelines[d.pipeline] || d.pipeline, stage: st.label || d.dealstage, status: st.won ? "won" : st.lost ? "lost" : "open" }; }), fromLink: m.hs_meeting_source === "MEETINGS_PUBLIC" };
  }).sort((a, b) => b.bookedAt.localeCompare(a.bookedAt));
  return json({ generatedAt: new Date().toISOString(), meetings });
}

// /api/meta-creatives?since=YYYY-MM-DD&until=YYYY-MM-DD — Creatives tab (Adam, 3 Dec): every Meta ad
// that ran in the range or is switched on now, with its creative (thumbnail, copy), spend, leads
// and CPL, straight from the Meta Marketing API. Read-only: env.META_TOKEN needs ads_read only.
// Leads = Meta's "lead" action (lead-form submits + pixel Lead events, Meta's own attribution),
// so it won't match HubSpot exactly. Cached 10 min per range to stay well inside Meta's limits.
const META_AD_ACCOUNT = "act_327177988858832"; // "GG - Platform" (GBP)
// /api/meta-preview?ad=<ad id> — Meta's own playable preview of one ad (feed format), as an iframe
// src for the Creatives tab's player. The video files belong to the Facebook Page, which an
// ads_read token can't open directly, but the ad preview plays them.
async function metaPreview(url, env) {
  if (!env.META_TOKEN) return json({ error: "META_TOKEN not set" }, 500);
  const ad = url.searchParams.get("ad") || "";
  if (!/^\d+$/.test(ad)) return json({ error: "ad required" }, 400);
  const fmt = url.searchParams.get("format") === "story" ? "INSTAGRAM_STORY" : "MOBILE_FEED_STANDARD";
  const r = await fetch(`https://graph.facebook.com/v21.0/${ad}/previews?ad_format=${fmt}`, { headers: { Authorization: `Bearer ${env.META_TOKEN}` } });
  const d = await r.json();
  if (d.error) return json({ error: d.error.message || "Meta API error" }, 502);
  const body = ((d.data || [])[0] || {}).body || "";
  const src = (body.match(/src="([^"]+)"/) || [])[1];
  const w = Number((body.match(/width="(\d+)"/) || [])[1]) || 335, h = Number((body.match(/height="(\d+)"/) || [])[1]) || 450;
  if (!src) return json({ error: "no preview" }, 502);
  return json({ src: src.replace(/&amp;/g, "&"), width: w, height: h });
}
// /api/meta-spend?since=&until= — Ads Overview (3 Dec): Meta spend per campaign per day, so the page
// can match it to our campaigns by name (and split Black Friday / End of Year by date). Read-only.
async function metaSpend(url, env, ctx) {
  if (!env.META_TOKEN) return json({ error: "META_TOKEN not set" }, 500);
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const since = url.searchParams.get("since") || "", until = url.searchParams.get("until") || "";
  if (!day.test(since) || !day.test(until) || since > until) return json({ error: "since/until required (YYYY-MM-DD)" }, 400);
  const cacheKey = new Request(`https://cache.local/meta-spend/v1/${since}/${until}`);
  if (!url.searchParams.has("fresh")) { const hit = await caches.default.match(cacheKey); if (hit) return new Response(hit.body, { headers: { "content-type": "application/json", "cache-control": "no-store" } }); }
  try {
    const H = { Authorization: `Bearer ${env.META_TOKEN}` };
    let u = `https://graph.facebook.com/v21.0/${META_AD_ACCOUNT}/insights?${new URLSearchParams({ level: "campaign", time_increment: "1", time_range: JSON.stringify({ since, until }), fields: "campaign_id,campaign_name,spend,impressions,clicks,actions", limit: "500" })}`;
    const rows = [];
    for (let i = 0; u && i < 20; i++) {
      const d = await (await fetch(u, { headers: H })).json();
      if (d.error) throw new Error(d.error.message || "Meta API error");
      for (const r of d.data || []) rows.push({ date: r.date_start, campaign: r.campaign_name, campaignId: r.campaign_id, spend: Number(r.spend || 0),
        metaLeads: Number(((r.actions || []).find((a) => a.action_type === "lead") || {}).value || 0) });
      u = d.paging && d.paging.next;
    }
    const res = json({ generatedAt: new Date().toISOString(), since, until, rows });
    const cached = new Response(res.clone().body, { headers: { "content-type": "application/json", "cache-control": "max-age=600" } });
    if (ctx && ctx.waitUntil) ctx.waitUntil(caches.default.put(cacheKey, cached)); else await caches.default.put(cacheKey, cached);
    return res;
  } catch (e) { return json({ error: String(e.message || e) }, 502); }
}
// /api/mrr-track — Revenue tab (Adam, 14 Dec): Count's "Progress vs Target" series (KPI Platform MRR canvas), read
// from the visible table cell progress_vs_target_series_api with the Count service-account key (COUNT_API_KEY).
// The cell is DuckDB over other cells, so each upstream cell it names is run first and passed in as an external
// result. Cached 1 hour; the last good copy is kept in KV so a Count hiccup still shows the latest numbers.
const COUNT_API = "https://api.eu.count.co/v1", COUNT_CANVAS = "eq33Hxr8nYF", COUNT_MRR_CELL = "4ZgPVV5Udz1";
async function mrrTrack(url, env, ctx) {
  const cacheKey = new Request("https://cache.local/mrr-track/v1");
  if (!url.searchParams.has("fresh")) { const hit = await caches.default.match(cacheKey); if (hit) return new Response(hit.body, { headers: { "content-type": "application/json", "cache-control": "no-store" } }); }
  const last = async (why) => { const d = env.SPEND_KV && (await env.SPEND_KV.get("mrr-track:last", "json")); return d ? json({ ...d, stale: true, error: why }) : json({ error: why }, 502); };
  if (!env.COUNT_API_KEY) return last("COUNT_API_KEY not set");
  try {
    const H = { Authorization: `Bearer ${env.COUNT_API_KEY}`, "content-type": "application/json" };
    const call = async (u, o) => { const r = await fetch(COUNT_API + u, { headers: H, ...o }); const d = await r.json(); if (!r.ok || d.success === false) throw new Error(d.message || `Count ${r.status}`); return d.result; };
    const wait = async (q) => { for (let i = 0; i < 40 && /^(queued|running|pending)$/.test(q.status); i++) { await new Promise((z) => setTimeout(z, 1500)); q = await call(`/queries/${q.job_key}?num_rows=1000`); } return q; };
    const done = new Map(); let calls = 0;
    const run = async (key) => {
      if (done.has(key)) return done.get(key);
      const ext = [];
      for (;;) {
        if (++calls > 40) throw new Error("too many Count calls");
        let q = await call(`/queries/canvases/${COUNT_CANVAS}/cells/${key}`, { method: "POST", body: JSON.stringify({ cache_strategy: "default", external_results: ext }) });
        q = await wait(q);
        const m = q.error && q.error.match(/results for cell "([^"]+)" \("([^"]+)"\)/);
        if (m) { let up = null; try { up = await run(m[2]); } catch (_) {} // hidden CSV uploads resolve without a job key
          ext.push(up ? { cell_key: m[2], cell_name: m[1], job_key: up.job_key } : { cell_key: m[2], cell_name: m[1] }); continue; }
        // Uploaded CSV cells must be passed without a job key (Count resolves them itself) — drop it and retry.
        const bad = q.error && q.error.match(/^Cell (.+?) has an error/), e = bad && ext.find((x) => x.cell_name === bad[1] && x.job_key);
        if (e) { delete e.job_key; continue; }
        if (q.status !== "completed") throw new Error(q.error || `Count query ${q.status}`);
        done.set(key, q); return q;
      }
    };
    let q = await run(COUNT_MRR_CELL);
    if (!q.result_preview) q = await call(`/queries/${q.job_key}?num_rows=1000`);
    const lines = String(q.result_preview || "").replace(/^\uFEFF/, "").trim().split(/\r?\n/);
    const head = lines.shift().split(","), col = (n) => head.indexOf(n);
    const iS = col("snapshot"), iA = col("actual_mrr_gbp"), iT = col("linear_target_path_mrr_gbp"), iP = col("last_7d_pace_projection_mrr_gbp"), iL = col("today_pace_gap_label");
    if (iS < 0 || iA < 0 || iT < 0) throw new Error("unexpected columns from Count");
    const rows = lines.map((l) => l.split(",")).filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r[iS])).sort((a, b) => a[iS].localeCompare(b[iS]));
    if (rows.length < 30) throw new Error("too few rows from Count");
    const num = (v) => (v === "" || v == null ? null : Math.round(Number(v)));
    const label = (rows.find((r) => iL >= 0 && r[iL]) || [])[iL] || null;
    const out = { asOf: new Date().toISOString().slice(0, 10), fetchedAt: new Date().toISOString(), live: true, start: rows[0][iS],
      actual: rows.map((r) => num(r[iA])), target: rows.map((r) => num(r[iT])), pace: rows.map((r) => (iP >= 0 ? num(r[iP]) : null)), paceLabel: label };
    if (env.SPEND_KV) ctx.waitUntil(env.SPEND_KV.put("mrr-track:last", JSON.stringify(out)));
    const res = json(out);
    const cached = new Response(res.clone().body, { headers: { "content-type": "application/json", "cache-control": "max-age=3600" } });
    ctx.waitUntil(caches.default.put(cacheKey, cached));
    return res;
  } catch (e) { return last(String(e.message || e)); }
}
// /api/meta-changes?since=YYYY-MM-DD — Efficiency tab (Adam, 13 Dec): the Meta ad account's change log (budget,
// on / off, targeting, bid, new and edited ads), each mapped to its campaign, so the page can mark when a campaign
// was adjusted on its cost charts. Read-only (activities + object lookups). Cached 1 hour.
async function metaChanges(url, env, ctx) {
  if (!env.META_TOKEN) return json({ error: "META_TOKEN not set" }, 500);
  const since = url.searchParams.get("since") || "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since)) return json({ error: "since required (YYYY-MM-DD)" }, 400);
  const cacheKey = new Request(`https://cache.local/meta-changes/v2/${since}`);
  if (!url.searchParams.has("fresh")) { const hit = await caches.default.match(cacheKey); if (hit) return new Response(hit.body, { headers: { "content-type": "application/json", "cache-control": "no-store" } }); }
  try {
    const G = "https://graph.facebook.com/v21.0", H = { Authorization: `Bearer ${env.META_TOKEN}` };
    const get = async (u) => { const d = await (await fetch(u, { headers: H })).json(); if (d.error) throw new Error(d.error.message || "Meta API error"); return d; };
    const sinceTs = Math.floor(Date.parse(since + "T00:00:00Z") / 1000);
    const pages = async (u, max) => { const rows = []; for (let i = 0; u && i < max; i++) { const d = await get(u); rows.push(...(d.data || [])); u = d.paging && d.paging.next; } return rows; };
    const act = (category) => pages(`${G}/${META_AD_ACCOUNT}/activities?${new URLSearchParams({ fields: "event_time,object_id,object_name,object_type,translated_event_type,extra_data,actor_name", since: String(sinceTs), limit: "250", category })}`, 12);
    // Ad sets / ads / campaigns touched since then (any status, incl. deleted) → campaign id and name.
    const ALL = JSON.stringify([{ field: "effective_status", operator: "IN", value: ["ACTIVE", "PAUSED", "DELETED", "ARCHIVED", "CAMPAIGN_PAUSED", "ADSET_PAUSED", "IN_PROCESS", "WITH_ISSUES", "PENDING_REVIEW", "DISAPPROVED"] }]);
    const list = (edge, fields) => pages(`${G}/${META_AD_ACCOUNT}/${edge}?${new URLSearchParams({ fields, limit: "500", updated_since: String(sinceTs), filtering: ALL })}`, 6);
    const [e1, e2, e3, sets, ads, camps] = await Promise.all([act("CAMPAIGN"), act("AD_SET"), act("AD"), list("adsets", "id,campaign_id"), list("ads", "id,campaign_id"), list("campaigns", "id,name")]);
    const evs = [...e1, ...e2, ...e3];
    const pj = (x) => { try { return typeof x === "string" ? JSON.parse(x) : x || {}; } catch (_) { return {}; } };
    const gbp = (v, w) => v && typeof v === "object" && v.type === "payment_amount" ? `£${(Number(v.old_value ?? v.new_value) / 100).toLocaleString("en-GB")}${/day/i.test(v.additional_value || (w && w.additional_value) || "") ? "/day" : ""}` : null;
    const STATUS_OK = new Set(["Active", "Paused", "Inactive", "Deleted", "Archived"]);
    const out = [];
    for (const e of evs) {
      const t = e.translated_event_type || "", x = pj(e.extra_data), lvl = e.object_type === "CAMPAIGN_GROUP" ? "campaign" : e.object_type === "CAMPAIGN" ? "adset" : e.object_type === "ADGROUP" ? "ad" : null;
      if (!lvl) continue;
      let kind = null, from = null, to = null;
      if (/budget updated$/i.test(t)) { kind = "budget"; from = gbp(x.old_value, x.new_value); to = gbp(x.new_value, x.old_value); }
      else if (/^(Campaign|Ad set) status updated$/i.test(t)) { if (/pending/i.test(`${x.old_value} ${x.new_value}`)) continue; kind = "status"; from = x.old_value; to = x.new_value; } // Meta's own "Pending process" flips aren't edits
      else if (/^Ad status updated$/i.test(t)) { if (!STATUS_OK.has(x.old_value) || !STATUS_OK.has(x.new_value)) continue; kind = "creative"; from = x.old_value; to = x.new_value; }
      // Targeting / bid set when an ad set is created (old value empty) is part of "created", not a change.
      else if (/targeting updated$/i.test(t)) { if (Array.isArray(x.old_value) && !x.old_value.length) continue; kind = "targeting"; }
      else if (/bid strategy updated$|performance goal updated$/i.test(t)) { if (x.old_value == null) continue; kind = "bid"; from = typeof x.old_value === "string" ? x.old_value : null; to = typeof x.new_value === "string" ? x.new_value : null; }
      else if (/schedule updated$/i.test(t)) kind = "schedule";
      else if (/name updated$/i.test(t)) { kind = "name"; from = x.old_value; to = x.new_value; }
      else if (/^Campaign created$/i.test(t)) { kind = "created"; to = gbp(x.new_value); }
      else if (/^Ad set created$/i.test(t)) kind = "created";
      else if (/^Ad (created|updated)$/i.test(t)) kind = "creative";
      else continue;
      const pid = lvl === "ad" ? (x.campaign_id && typeof x.campaign_id === "object" ? x.campaign_id.new : x.campaign_id) : null;
      out.push({ t: e.event_time, level: lvl, kind, what: t, name: e.object_name || "", from: from == null ? null : String(from), to: to == null ? null : String(to), who: e.actor_name || "", id: String(e.object_id), adsetId: pid ? String(pid) : null });
    }
    // (The ?ids= bulk lookup is gone in newer Graph versions, so map through the account's own lists.)
    const adset = Object.fromEntries(sets.map((x) => [x.id, x.campaign_id])), adCamp = Object.fromEntries(ads.map((x) => [x.id, x.campaign_id]));
    const names = Object.fromEntries(camps.map((x) => [x.id, x.name]));
    for (const o of out) o.campaignId = o.level === "campaign" ? o.id : o.level === "adset" ? adset[o.id] || null : adCamp[o.id] || (o.adsetId && adset[o.adsetId]) || null;
    const changes = out.filter((o) => o.campaignId).map(({ adsetId, ...o }) => ({ ...o, campaign: names[o.campaignId] || (o.level === "campaign" ? o.name : "") }));
    changes.sort((a, b) => a.t.localeCompare(b.t));
    const res = json({ generatedAt: new Date().toISOString(), since, changes, unmapped: out.length - changes.length });
    const cached = new Response(res.clone().body, { headers: { "content-type": "application/json", "cache-control": "max-age=3600" } });
    if (ctx && ctx.waitUntil) ctx.waitUntil(caches.default.put(cacheKey, cached)); else await caches.default.put(cacheKey, cached);
    return res;
  } catch (e) { return json({ error: String(e.message || e) }, 502); }
}
async function metaCreatives(url, env, ctx) {
  if (!env.META_TOKEN) return json({ error: "META_TOKEN not set" }, 500);
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const since = url.searchParams.get("since") || "", until = url.searchParams.get("until") || "";
  if (!day.test(since) || !day.test(until) || since > until) return json({ error: "since/until required (YYYY-MM-DD)" }, 400);
  const cacheKey = new Request(`https://cache.local/meta-creatives/v2/${since}/${until}`);
  // Server-side cache only: the browser is told no-store, so a refresh always gets the server's copy.
  if (!url.searchParams.has("fresh")) { const hit = await caches.default.match(cacheKey); if (hit) return new Response(hit.body, { headers: { "content-type": "application/json", "cache-control": "no-store" } }); }
  const G = "https://graph.facebook.com/v21.0";
  const H = { Authorization: `Bearer ${env.META_TOKEN}` };
  const get = async (u) => { const r = await fetch(u, { headers: H }); const d = await r.json(); if (d.error) throw new Error(d.error.message || "Meta API error"); return d; };
  const all = async (u, max = 6) => { const out = []; for (let i = 0; u && i < max; i++) { const d = await get(u); out.push(...(d.data || [])); u = d.paging && d.paging.next; } return out; };
  try {
    const q = (o) => new URLSearchParams(o).toString();
    const [ins, active] = await Promise.all([
      all(`${G}/${META_AD_ACCOUNT}/insights?${q({ level: "ad", time_range: JSON.stringify({ since, until }), fields: "ad_id,ad_name,campaign_id,campaign_name,adset_name,spend,impressions,clicks,actions", limit: "500" })}`),
      all(`${G}/${META_AD_ACCOUNT}/ads?${q({ effective_status: JSON.stringify(["ACTIVE"]), fields: "id", limit: "500" })}`),
    ]);
    const ids = [...new Set([...ins.map((r) => r.ad_id), ...active.map((a) => a.id)])];
    const info = {};
    for (let i = 0; i < ids.length; i += 50) {
      // (The ?ids= lookup is gone in newer Graph versions, so filter the account's ads by id instead.)
      const rows = await all(`${G}/${META_AD_ACCOUNT}/ads?${q({ filtering: JSON.stringify([{ field: "id", operator: "IN", value: ids.slice(i, i + 50) }]), limit: "50",
        fields: "id,name,effective_status,created_time,campaign{id,name},adset{name},creative.thumbnail_width(480).thumbnail_height(480){thumbnail_url,image_url,title,body,object_type,video_id},preview_shareable_link" })}`, 2);
      for (const r of rows) info[r.id] = r;
    }
    // Real video file + a frame from it, for a native player and a proper thumbnail. The videos
    // belong to the Facebook Page, so this only works once the Page is shared with the token's
    // system user; until then the batch fails and the tab falls back to Meta's ad preview.
    const vids = {};
    const spendOf = (id) => Number((ins.find((r) => r.ad_id === id) || {}).spend || 0);
    // The video file itself is only given to the Page's own token, which the system user can read
    // from /me/accounts now the Page is shared with it (never sent to the browser).
    let pageTok = null;
    try { const pg = await get(`${G}/me/accounts?fields=id,access_token&limit=10`); pageTok = ((pg.data || [])[0] || {}).access_token || null; } catch (_) {}
    // All videos in one Graph batch call per 50 (a batch counts as one subrequest).
    const isOn = (id) => ((info[id] || {}).effective_status === "ACTIVE" ? 1 : 0);
    const vidIds = [...new Set(ids.slice().sort((a, b) => isOn(b) - isOn(a) || spendOf(b) - spendOf(a)).map((id) => ((info[id] || {}).creative || {}).video_id).filter(Boolean))].slice(0, 200);
    for (let i = 0; i < vidIds.length; i += 50) {
      try {
        const chunk = vidIds.slice(i, i + 50);
        const body = new URLSearchParams({ access_token: pageTok || env.META_TOKEN, include_headers: "false",
          batch: JSON.stringify(chunk.map((v) => ({ method: "GET", relative_url: `${v}?fields=source,picture,thumbnails{uri,is_preferred,width}` }))) });
        const out = await (await fetch("https://graph.facebook.com/v21.0/", { method: "POST", body })).json();
        if (!Array.isArray(out)) break; // no access / error: fall back to Meta's preview
        out.forEach((r, j) => {
          if (!r || r.code !== 200) return;
          const d = JSON.parse(r.body || "{}"); if (d.error) return;
          const th = (d.thumbnails && d.thumbnails.data) || [];
          const pick = th.find((t) => t.is_preferred) || th.sort((a, b) => (b.width || 0) - (a.width || 0))[0];
          vids[chunk[j]] = { src: d.source || "", poster: (pick && pick.uri) || d.picture || "" };
        });
      } catch (_) { break; }
    }
    const lead = (r) => Number(((r.actions || []).find((a) => a.action_type === "lead") || {}).value || 0);
    const byId = Object.fromEntries(ins.map((r) => [r.ad_id, r]));
    const ads = ids.map((id) => {
      const r = byId[id] || {}, a = info[id] || {}, c = a.creative || {};
      const spend = Number(r.spend || 0), leads = lead(r), impressions = Number(r.impressions || 0), clicks = Number(r.clicks || 0);
      return { id, name: a.name || r.ad_name || id, status: a.effective_status || "", created: a.created_time || "",
        campaign: (a.campaign && a.campaign.name) || r.campaign_name || "", campaignId: (a.campaign && a.campaign.id) || r.campaign_id || "",
        adset: (a.adset && a.adset.name) || r.adset_name || "",
        thumb: c.image_url || c.thumbnail_url || "", type: c.object_type === "VIDEO" ? "Video" : "Image", // SHARE / PHOTO = static image (or link) ads
        title: c.title || "", body: (c.body || "").slice(0, 400), preview: a.preview_shareable_link || "",
        videoSrc: (vids[c.video_id] || {}).src || "", poster: (vids[c.video_id] || {}).poster || "",
        spend, leads, impressions, clicks, cpl: leads ? spend / leads : null, ctr: impressions ? clicks / impressions : null };
    });
    const res = json({ generatedAt: new Date().toISOString(), account: META_AD_ACCOUNT, since, until, videoAccess: Object.keys(vids).length > 0, ads });
    const cached = new Response(res.clone().body, { headers: { "content-type": "application/json", "cache-control": "max-age=600" } });
    if (ctx && ctx.waitUntil) ctx.waitUntil(caches.default.put(cacheKey, cached)); else await caches.default.put(cacheKey, cached);
    return res;
  } catch (e) {
    return json({ error: String(e.message || e) }, 502);
  }
}

// /api/form-leads?forms=<guid,…>&since=YYYY-MM-DD — everyone who submitted one of these HubSpot
// forms since `since`, with every meeting and deal they've had since their first submission, and
// where each lead is at. For the two acquisition campaigns whose leads weren't all given a call
// task (Landlord savings calculator, Accounting VSL — Adam, 27 Nov), so their task-based meeting
// and deal cards under-count. New campaigns get their tasks from the workflows, so stay task-based.
async function formLeads(url, env) {
  const API = "https://api.hubapi.com";
  const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
  const forms = (url.searchParams.get("forms") || "").split(",").filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 3);
  HS_CALLS = 0;
  const sinceMs = Date.parse(`${url.searchParams.get("since") || ""}T00:00:00Z`) || 0;
  // ?until=YYYY-MM-DD (exclusive): same forms, different offer from that day (Black Friday -> End of Year ads, 2 Dec).
  const untilMs = Date.parse(`${url.searchParams.get("until") || ""}T00:00:00Z`) || Infinity;
  const conv = (url.searchParams.get("conv") || "").replace(/[^A-Za-z0-9_]/g, "");
  if (!forms.length || !sinceMs) return json({ error: "forms and since required" }, 400);
  // 1. Submissions -> each email's first fill (needs the token's forms scope, as btlCalcReport).
  const firstFill = {}; let submissions = 0; const noExport = [];
  for (const f of forms) {
    let after;
    try { do {
      const j = await hsFetch(`${API}/form-integrations/v1/submissions/forms/${f}?limit=50${after ? `&after=${after}` : ""}`, { headers: H });
      for (const sub of j.results || []) {
        if (sub.submittedAt < sinceMs || sub.submittedAt >= untilMs) continue;
        const em = ((sub.values || []).find((v) => v.name === "email") || {}).value;
        if (!em) continue;
        submissions++; const k = em.trim().toLowerCase();
        if (!firstFill[k] || sub.submittedAt < firstFill[k]) firstFill[k] = sub.submittedAt;
      }
      after = j.paging && j.paging.next && j.paging.next.after;
      // Submissions come newest first (4 Dec): once a whole page is older than `since`, the rest is too.
      // Without this, a form live since April (Google Ads) paged through every submission ever (~50+ calls).
      const rs = j.results || [];
      if (rs.length && Math.max(...rs.map((x) => x.submittedAt || 0)) < sinceMs) after = null;
    } while (after); } catch (e) {
      // Meta lead-ad forms: "Submissions can't be exported for this form." Found below from contacts instead.
      if (/can't be exported/i.test(String(e.message || e))) noExport.push(f); else throw e;
    }
  }
  // 1b. Lead-ad forms: contacts whose first/latest conversion name contains ?conv= (e.g. "BlackFriday",
  // "Meta_Property_Form") and were touched since `since`, kept only if hs_calculated_form_submissions
  // has one of these forms in the window (same approach as campaignLeads).
  if (noExport.length) {
    if (!conv) return json({ error: "lead-ad form: conv required" }, 400);
    const seenC = new Set(); // a contact can come back from both searches
    // (a) latest conversion is this lead form (catches older, non-ads contacts who just filled it);
    // (b) Meta-sourced contacts who converted since `since` (3 Dec: a Black Friday buyer was missed because
    //     they filled another form the next day, so neither their first nor latest conversion said "BlackFriday").
    const since = new Date(sinceMs).toISOString();
    // ?bounded=1 (high-volume forms, e.g. the MQL Company Guide, ~900 leads a month): both searches are
    // fenced by date on both sides so they stay under HubSpot's 10,000-result search cap; call it per
    // half-month window. Misses only returning contacts whose latest conversion was something else.
    const until = Number.isFinite(untilMs) ? new Date(untilMs).toISOString() : null;
    const win = (prop) => [{ propertyName: prop, operator: "GTE", value: since }].concat(until ? [{ propertyName: prop, operator: "LT", value: until }] : []);
    const searches = url.searchParams.get("bounded") === "1" ? [
      [{ propertyName: "first_conversion_event_name", operator: "CONTAINS_TOKEN", value: `*${conv}*` }, ...win("createdate")],
      [{ propertyName: "recent_conversion_event_name", operator: "CONTAINS_TOKEN", value: `*${conv}*` }, ...win("recent_conversion_date")],
    ] : [
      [{ propertyName: "recent_conversion_event_name", operator: "CONTAINS_TOKEN", value: `*${conv}*` }, { propertyName: "lastmodifieddate", operator: "GTE", value: since }],
      [{ propertyName: "hs_analytics_source", operator: "EQ", value: "PAID_SOCIAL" }, { propertyName: "recent_conversion_date", operator: "GTE", value: since }],
    ];
    for (const filters of searches) {
      let after;
      do {
        const j = await hsFetch(`${API}/crm/v3/objects/contacts/search`, { method: "POST", headers: H, body: JSON.stringify({ filterGroups: [{ filters }],
          properties: ["email", "hs_calculated_form_submissions"], limit: 200, ...(after ? { after } : {}) }) });
        for (const r of j.results || []) {
          const em = String(r.properties.email || "").trim().toLowerCase();
          if (!em || seenC.has(r.id)) continue;
          seenC.add(r.id);
          for (const [f, ts] of String(r.properties.hs_calculated_form_submissions || "").split(";").map((e) => e.split("::"))) {
            const t = Number(ts);
            if (!noExport.includes(f) || !(t >= sinceMs) || t >= untilMs) continue;
            submissions++;
            if (!firstFill[em] || t < firstFill[em]) firstFill[em] = t;
          }
        }
        after = j.paging && j.paging.next && j.paging.next.after;
      } while (after);
    }
  }
  // 2. Contacts by email.
  const contacts = {};
  for (const c of chunk(Object.keys(firstFill), 100)) {
    const j = await hsFetch(`${API}/crm/v3/objects/contacts/batch/read`, { method: "POST", headers: H, body: JSON.stringify({ idProperty: "email", inputs: c.map((id) => ({ id })), properties: ["firstname", "lastname", "email", "lifecyclestage", "hs_analytics_source"] }) });
    for (const r of j.results || []) contacts[r.id] = { ...r.properties, filledAt: firstFill[String(r.properties.email || "").toLowerCase()] };
  }
  const ids = Object.keys(contacts);
  const assoc = async (to) => { const out = {}; for (const c of chunk(ids, 100)) {
    const j = await hsFetch(`${API}/crm/v4/associations/contacts/${to}/batch/read`, { method: "POST", headers: H, body: JSON.stringify({ inputs: c.map((id) => ({ id })) }) });
    for (const r of j.results || []) out[String(r.from.id)] = (r.to || []).map((t) => String(t.toObjectId)); } return out; };
  // 3. Meetings created on/after the contact's first fill.
  const mOf = await assoc("meetings");
  const mp = await batchRead(API, H, "meetings", [...new Set(Object.values(mOf).flat())], ["hs_meeting_title", "hs_createdate", "hs_meeting_start_time", "hubspot_owner_id", "hs_meeting_outcome", "hs_meeting_source", "hs_created_by_user_id"]);
  // 4. Deals created on/after the first fill (a failed deals read leaves deals empty, not a 500).
  let dOf = {}, dp = {}, stageInfo = { pipelines: {}, stages: {} }, dealsError = null;
  try { dOf = await assoc("deals"); dp = await batchRead(API, H, "deals", [...new Set(Object.values(dOf).flat())], ["dealname", "dealstage", "pipeline", "createdate", "closedate", "amount", "plans___product_type", ...NB_STAGES.map((id) => `hs_v2_date_entered_${id}`)]); stageInfo = await dealStageInfo(API, H); }
  catch (e) { dealsError = String(e.message || e).slice(0, 200); }
  const owners = {}, users = {}; // users: HubSpot user id -> name, for who created (booked) a meeting
  try { for (const o of (await hsFetch(`${API}/crm/v3/owners?limit=500`, { headers: H })).results || []) { owners[o.id] = [o.firstName, o.lastName].filter(Boolean).join(" ") || o.email; if (o.userId) users[String(o.userId)] = owners[o.id]; } } catch (_) {}
  const now = Date.now();
  const leads = ids.map((id) => {
    const c = contacts[id], from = c.filledAt || sinceMs;
    const meetings = (mOf[id] || []).map((m) => mp[m] && { id: m, ...mp[m] }).filter((m) => m && Date.parse(m.hs_createdate) >= from)
      .sort((a, b) => a.hs_createdate.localeCompare(b.hs_createdate))
      .map((m) => { const oc = (m.hs_meeting_outcome || "").toUpperCase(), v = MEETING_VERDICT[oc];
        // Same status rules as meetingSummary() so this matches the Meetings card.
        const status = oc === "CANCELED" || oc === "CANCELLED" ? "Cancelled" : oc === "NO_SHOW" ? "No-show" : Date.parse(m.hs_meeting_start_time) > now && !v ? "Upcoming" : "Happened";
        return { id: m.id, title: m.hs_meeting_title, host: owners[m.hubspot_owner_id] || "", bookedAt: m.hs_createdate, startTime: m.hs_meeting_start_time,
          status, verdict: v ? v[0] : null, verdictTone: v ? v[1] : null,
          // Booked by the lead through a meetings link (e.g. the calendar on the landing page), not by a rep.
          selfBooked: m.hs_meeting_source === "MEETINGS_PUBLIC",
          // Who put the meeting in HubSpot (Meetings booked tab, Adam 4 Dec); empty for self-booked or synced meetings.
          bookedBy: m.hs_meeting_source === "MEETINGS_PUBLIC" ? "" : (users[String(m.hs_created_by_user_id || "")] || "") }; });
    const deals = (dOf[id] || []).map((d) => dp[d] && { id: d, ...dp[d] }).filter((d) => d && Date.parse(d.createdate) >= from)
      .map((d) => { const st = stageInfo.stages[d.dealstage] || {};
        return { id: d.id, name: d.dealname, createdate: d.createdate, pipeline: stageInfo.pipelines[d.pipeline] || d.pipeline, stage: st.label || d.dealstage, status: isClosedPlansDeal(d) || st.won ? "won" : st.lost ? "lost" : "open",
          // For the Ads Overview (3 Dec): Plans pipeline flag, Core/Complete, deal amount, close date.
          plans: d.pipeline === PLANS_PIPELINE_ID, product: d.plans___product_type || "", amount: Number(d.amount) || 0, closedate: d.closedate || "",
          nb: d.pipeline === NB_DIRECT_ID, nbReach: d.pipeline === NB_DIRECT_ID ? Math.max(NB_STAGES.indexOf(d.dealstage), ...NB_STAGES.map((id, i) => (d[`hs_v2_date_entered_${id}`] ? i : -1))) : -1 }; });
    // Where they're at: furthest step reached.
    const won = deals.find((d) => d.status === "won"), open = deals.find((d) => d.status === "open"), last = meetings[meetings.length - 1];
    const at = won ? ["won", `Closed won — ${won.stage}`] : open ? ["deal", `Deal open — ${open.stage}`] : deals.length ? ["lost", "Deal lost"]
      : last ? (last.status === "Upcoming" ? ["upcoming", "Meeting booked (upcoming)"] : last.verdict ? ["met", `Met — ${last.verdict}`] : /No-show|Cancel/i.test(last.status) ? ["noshow", `Meeting ${last.status.toLowerCase()}`] : ["met", "Met — no outcome logged"])
      : ["none", "No meeting yet"];
    return { contactId: id, name: [c.firstname, c.lastname].filter(Boolean).join(" ") || c.email || id, filledAt: new Date(from).toISOString(), lifecycle: c.lifecyclestage || "",
      source: SOURCE_LABELS[c.hs_analytics_source] || (c.hs_analytics_source ? c.hs_analytics_source.replace(/_/g, " ").toLowerCase().replace(/^./, (x) => x.toUpperCase()) : ""), meetings, deals, at: at[0], atLabel: at[1] };
  });
  const order = { won: 0, deal: 1, upcoming: 2, met: 3, noshow: 4, lost: 5, none: 6 };
  leads.sort((a, b) => order[a.at] - order[b.at] || b.filledAt.localeCompare(a.filledAt));
  return json({ generatedAt: new Date().toISOString(), forms, since: url.searchParams.get("since"), submissions, dealsError, hubspotCalls: HS_CALLS,
    totals: { leads: leads.length, withMeeting: leads.filter((l) => l.meetings.length).length, meetings: leads.reduce((n, l) => n + l.meetings.length, 0),
      selfBooked: leads.reduce((n, l) => n + l.meetings.filter((m) => m.selfBooked).length, 0),
      withDeal: leads.filter((l) => l.deals.length).length, deals: leads.reduce((n, l) => n + l.deals.length, 0), won: leads.filter((l) => l.at === "won").length }, leads });
}

// /api/campaign-leads?campaign=<project key>&since=YYYY-MM-DD — the paid leads behind a
// campaign's call queue (e.g. Black Friday — Ads: everyone the post-ad flow gave a call task).
// Returns each contact once, whether they're new to HubSpot since `since`, and where they
// came from (original source + latest conversion, e.g. the Meta lead form). Campaign overview.
const SOURCE_LABELS = { PAID_SOCIAL: "Paid social", PAID_SEARCH: "Paid search", ORGANIC_SEARCH: "Organic search", DIRECT_TRAFFIC: "Direct", EMAIL_MARKETING: "Email", REFERRALS: "Referral", SOCIAL_MEDIA: "Organic social", OFFLINE: "Offline / import", OTHER_CAMPAIGNS: "Other campaigns", AI_REFERRALS: "AI referrals" };
async function campaignLeads(url, env) {
  const API = "https://api.hubapi.com";
  const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
  // Form mode (?forms=<guid,…>&conv=<token>&src=<token>): paid leads = everyone who submitted one
  // of those (Meta lead-ad) forms since `since`, read from hs_calculated_form_submissions. Candidates
  // come from conversion-name / source-campaign searches, then are filtered on the form GUIDs.
  if (url.searchParams.get("forms")) {
    const forms = url.searchParams.get("forms").split(",").filter(Boolean);
    const since = url.searchParams.get("since") || "2026-01-01";
    const sinceMs = Date.parse(`${since}T00:00:00Z`);
    const conv = url.searchParams.get("conv"), src = url.searchParams.get("src");
    const groups = [];
    if (conv) for (const prop of ["recent_conversion_event_name", "first_conversion_event_name"]) groups.push([{ propertyName: prop, operator: "CONTAINS_TOKEN", value: `*${conv}*` }]);
    if (src) for (const prop of ["hs_latest_source_data_2", "hs_analytics_source_data_2"]) groups.push([{ propertyName: prop, operator: "CONTAINS_TOKEN", value: `*${src}*` }]);
    const props = ["firstname", "lastname", "email", "createdate", "hs_analytics_source", "hs_calculated_form_submissions", "hs_latest_source_data_2"];
    const found = {};
    for (const filters of groups) {
      let after;
      do {
        const j = await hsFetch(`${API}/crm/v3/objects/contacts/search`, { method: "POST", headers: H, body: JSON.stringify({ filterGroups: [{ filters }], properties: props, limit: 200, ...(after ? { after } : {}) }) });
        for (const r of j.results || []) found[r.id] = r.properties;
        after = j.paging && j.paging.next && j.paging.next.after;
      } while (after);
    }
    const formNames = {};
    try { for (const f of await hsFetch(`${API}/forms/v2/forms?formTypes=FACEBOOK_LEAD_AD`, { headers: H })) formNames[f.guid] = f.name; } catch (_) {}
    const contacts = []; const byForm = {};
    for (const [id, p] of Object.entries(found)) {
      const subs = String(p.hs_calculated_form_submissions || "").split(";").map((e) => e.split("::")).filter(([f, ts]) => forms.includes(f) && Number(ts) >= sinceMs);
      if (!subs.length) continue;
      for (const [f] of subs) byForm[formNames[f] || f] = (byForm[formNames[f] || f] || 0) + 1;
      const firstTs = Math.min(...subs.map(([, ts]) => Number(ts)));
      contacts.push({ id, name: [p.firstname, p.lastname].filter(Boolean).join(" ") || p.email || id, createdMs: Date.parse(p.createdate) || 0,
        isNew: (Date.parse(p.createdate) || 0) >= sinceMs, source: SOURCE_LABELS[p.hs_analytics_source] || p.hs_analytics_source || "Unknown",
        conversion: `Meta lead form: ${formNames[subs[0][0]] || subs[0][0]}`, convertedMs: firstTs, submissions: subs.length });
    }
    contacts.sort((a, b) => b.convertedMs - a.convertedMs);
    return json({ generatedAt: new Date().toISOString(), mode: "forms", since, total: contacts.length, submissions: Object.values(byForm).reduce((a, b) => a + b, 0),
      byForm, isNew: contacts.filter((c) => c.isNew).length, paid: contacts.filter((c) => /^Paid/.test(c.source)).length, contacts });
  }
  const report = REPORTS["mrr-nov-sprint"];
  const cfg = (report.projects || []).find((p) => p.key === url.searchParams.get("campaign"));
  if (!cfg || !cfg.attributionSearch) return json({ error: "unknown campaign" }, 400);
  const since = url.searchParams.get("since") || "2026-01-01";
  const tasks = []; let after;
  do {
    const j = await hsFetch(`${API}/crm/v3/objects/tasks/search`, { method: "POST", headers: H, body: JSON.stringify({
      filterGroups: [{ filters: cfg.attributionSearch.tokens.map((t) => ({ propertyName: "hs_task_subject", operator: "CONTAINS_TOKEN", value: t }))
        .concat([{ propertyName: "hs_createdate", operator: "GTE", value: `${since}T00:00:00Z` }]) }],
      properties: ["hs_task_subject", "hs_createdate"], limit: 200, ...(after ? { after } : {}) }) });
    tasks.push(...(j.results || []).filter((t) => cfg.match(t.properties.hs_task_subject || "")));
    after = j.paging && j.paging.next && j.paging.next.after;
  } while (after && tasks.length < 2000);
  const contactIds = new Set();
  for (const c of chunk(tasks.map((t) => t.id), 100)) {
    const j = await hsFetch(`${API}/crm/v4/associations/tasks/contacts/batch/read`, { method: "POST", headers: H, body: JSON.stringify({ inputs: c.map((id) => ({ id })) }) });
    for (const r of j.results || []) for (const t of r.to || []) contactIds.add(String(t.toObjectId));
  }
  const props = await batchRead(API, H, "contacts", [...contactIds], ["firstname", "lastname", "email", "createdate", "hs_analytics_source", "recent_conversion_event_name", "recent_conversion_date"]);
  const sinceMs = Date.parse(`${since}T00:00:00Z`);
  const contacts = Object.entries(props).map(([id, p]) => ({
    id, name: [p.firstname, p.lastname].filter(Boolean).join(" ") || p.email || id,
    createdMs: Date.parse(p.createdate) || 0, isNew: (Date.parse(p.createdate) || 0) >= sinceMs,
    source: SOURCE_LABELS[p.hs_analytics_source] || p.hs_analytics_source || "Unknown",
    conversion: (p.recent_conversion_event_name || "").replace(/^Facebook Lead Ads:\s*/, "Meta lead form: "),
    convertedMs: Date.parse(p.recent_conversion_date) || 0,
  })).sort((a, b) => b.createdMs - a.createdMs);
  return json({ generatedAt: new Date().toISOString(), campaign: cfg.key, since, total: contacts.length,
    isNew: contacts.filter((c) => c.isNew).length, paid: contacts.filter((c) => /^Paid/.test(c.source)).length, contacts });
}

function json(o, s) {
  return new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

// ---------------------------------------------------------------------------------------------
// Meetings Booked report (/meetings-booked/) — every meeting booked through a HubSpot meeting
// link (hs_meeting_source = MEETINGS_PUBLIC), with the link, the GetGrounder, the contact and the
// UTMs captured on the booking (utm_*_of_meeting meeting properties, added to the portal Jun 2026).
//
// Paged on purpose: the client calls this repeatedly with ?after=<cursor> until `next` is null.
// Each call is ~5 HubSpot subrequests (1 search page of 200 + 2 assoc batches + 2 contact
// batches, owners cached per isolate), so no single request can hit the Workers subrequest cap
// regardless of date range — the same failure mode fixed for /api/outcomes in 3935a90.
//
// Link slug: this token has no scheduler scope, so meeting-link IDs can't be looked up live.
// MEETING_LINK_SLUGS was built 5 Oct 2026 by matching each booking to the contact's
// "Meetings Link: <slug>" form submission (1,306/1,307 matched, no ID mapped to two slugs).
// For links created after that, fall back to the contact's recent_conversion_event_name when its
// timestamp is within 10 min of the booking — then to "Link #<id>" so nothing is dropped.
// Search API caps any one query at 10k results (~2 years of bookings at current volume).
const MEETING_LINK_SLUGS = {
  "16906496": "florence-chan",
  "17459534": "scott-dixon",
  "17834907": "ecarpenter",
  "17948915": "chey",
  "18252443": "luke-worrell",
  "18315607": "talha-abbasi",
  "18526925": "luke-worrell/quick-chat-with-luke",
  "19015255": "tristan-webel",
  "19042292": "alis-ilgaz",
  "19260980": "jayden-burns/introduction-to-getground",
  "19261577": "jhigueras/mortgages",
  "19261604": "jhigueras/sm-property-strategy-session",
  "19261610": "jhigueras/intro-to-getground",
  "19264499": "jhigueras/account-managers",
  "19558770": "florence-chan/smallfishba",
  "19880012": "asya-wu",
  "20171235": "ryan-welby",
  "20295615": "yoana-chung",
  "20295786": "yoana-chung/yoana-external-meeting-link",
  "20297517": "tristan-webel/tristan-external",
  "20297574": "ryan-welby/ryan-internal",
  "20969297": "deepinder",
  "21065298": "carlos-lam",
  "21065422": "carlos-lam/carlos-investment-consultants",
  "21128572": "carlos-lam/carlos-yoana",
  "21273179": "iglesias-ang",
  "21279056": "iglesias-ang/iglesias-investment-consultants",
  "22113907": "danica-villegas",
  "22272929": "henry-shaw",
  "22573679": "jhigueras/sm-sdr-intro",
  "22598364": "esther-grant/certification-calls",
  "23074395": "billy-hunt",
  "23078722": "billy-hunt/billy-investment-consultants",
  "23114844": "yoana-chung/quick-chat",
  "23405258": "srobson/15-minute-client-call",
  "23453598": "carlos-lam/carlos-platform-referral",
  "23453609": "billy-hunt/billy-platform-referral",
  "23453613": "iglesias-ang/iglesias-platform-referral",
  "23453673": "carlos-lam/carlos-property-referral",
  "23453677": "billy-hunt/billy-property-referral",
  "23453682": "iglesias-ang/iglesias-property-referral",
  "23531545": "elizabeth-prendergast/plan-ics",
  "23558613": "khalid-soueidan/property-platform-referral",
  "23558620": "khalid-soueidan/platform-property-referral"
};
const MEETING_PROPS = ["hs_createdate", "hs_meeting_start_time", "hs_meeting_outcome", "hubspot_owner_id",
  "hs_meeting_created_from_link_id", "utm_source_of_meeting", "utm_medium_of_meeting", "utm_campaign_of_meeting"];
const MEETING_CONTACT_PROPS = ["firstname", "lastname", "email", "recent_conversion_event_name", "recent_conversion_date"];
let ownerNameCache = null, ownerNameCacheAt = 0;

// /api/new-leads?from=YYYY-MM-DD&to=YYYY-MM-DD — new inbound leads per UK day (first_conversion_date),
// split Platform (→ IC) / Property (→ PC) by the form they first came in on, for the Liquidity tab (Adam,
// 8 Dec). last_product_intent alone can't split them: the Meta Company Guide (MQL) leads say "Ltd Company
// Set-up" but are Property leads the PCs book. Mortgages, support / ops forms and meeting links are left out.
function leadTeam(ev, intent) {
  ev = ev || ""; intent = intent || "";
  if (/mortgage/i.test(intent + " " + ev)) return "excluded";
  if (/Meetings Link|Ops Request|Security Check|Feedback Survey|Sales Referrals|CSAT|Customer Support/i.test(ev)) return "excluded";
  if (/property/i.test(intent) || /\[P\d\]|property|BuyAssociation|BA Clone|META_Company_Guide|Property Match|Hands Free|Best Setup|Best Budget|off-plan|apartments/i.test(ev)) return "property";
  return "platform";
}
async function newLeads(url, env) {
  try {
    const API = "https://api.hubapi.com";
    const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
    const from = url.searchParams.get("from"), to = url.searchParams.get("to");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from || "") || !/^\d{4}-\d{2}-\d{2}$/.test(to || "")) return json({ error: "from and to (YYYY-MM-DD) are required" }, 400);
    const fromMs = Date.parse(`${from}T00:00:00Z`) - 3600e3, toMs = Date.parse(`${to}T23:59:59.999Z`);
    const day = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
    // kind=new (default): first conversion in the day; kind=any: latest conversion in the day (new + returning).
    const ANY = url.searchParams.get("kind") === "any";
    const FIELD = ANY ? "recent_conversion_date" : "first_conversion_date", EVF = ANY ? "recent_conversion_event_name" : "first_conversion_event_name";
    const days = {}, sources = {}; let after, pages = 0;
    do {
      const j = await hsFetch(`${API}/crm/v3/objects/contacts/search`, { method: "POST", headers: H, body: JSON.stringify({
        filterGroups: [{ filters: [{ propertyName: FIELD, operator: "BETWEEN", value: String(fromMs), highValue: String(toMs) }] }],
        properties: [FIELD, EVF, "last_product_intent"], limit: 200, ...(after ? { after } : {}) }) });
      for (const c of j.results || []) {
        const p = c.properties || {}, d = day(p[FIELD]);
        if (d < from || d > to) continue;
        const t = leadTeam(p[EVF], p.last_product_intent);
        const o = (days[d] ||= { platform: 0, property: 0, excluded: 0 }); o[t]++;
        const src = String(p[EVF] || "(none)").replace(/\s+/g, " ").slice(0, 80);
        const so = (sources[src] ||= { team: t, n: 0 }); so.n++;
      }
      after = j.paging && j.paging.next && j.paging.next.after;
    } while (after && ++pages < 40);
    return json({ from, to, days, sources: Object.entries(sources).map(([name, v]) => ({ name, ...v })).sort((a, b) => b.n - a.n), truncated: !!after });
  } catch (e) {
    return json({ error: String(e).slice(0, 300) }, 502);
  }
}

// /api/enrichment?from=YYYY-MM-DD&to=YYYY-MM-DD — Enrichment tracking (Adam, 13 Dec). Adam's hourly Claude task
// ("Hubspot Enrichment") researches each new contact and writes one HubSpot note starting "Auto-enrichment <date>".
// Per contact created in the range: enriched (note with findings), no_details ("Couldn't find any details"),
// waiting (under 3h old, no note yet: the task looks back 3h) or missed (older, no note: it won't be picked up).
// Contacts from before the task started (ENRICH_START) are left out. Read-only.
const ENRICH_START = "2026-12-13T14:30:00Z";
async function enrichment(url, env) {
  try {
    const API = "https://api.hubapi.com";
    const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
    const from = url.searchParams.get("from"), to = url.searchParams.get("to");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from || "") || !/^\d{4}-\d{2}-\d{2}$/.test(to || "")) return json({ error: "from and to (YYYY-MM-DD) are required" }, 400);
    const fromMs = Math.max(londonMidnightMs(from), Date.parse(ENRICH_START)), toMs = londonMidnightMs(to) + 864e5 - 1;
    const contacts = []; let after, pages = 0;
    if (fromMs <= toMs) do {
      const j = await hsFetch(`${API}/crm/v3/objects/contacts/search`, { method: "POST", headers: H, body: JSON.stringify({
        filterGroups: [{ filters: [{ propertyName: "createdate", operator: "BETWEEN", value: String(fromMs), highValue: String(toMs) }] }],
        properties: ["firstname", "lastname", "email", "company", "createdate", "hs_analytics_source", "hs_analytics_source_data_1", "hs_analytics_source_data_2", "utm_campaign", "first_conversion_event_name", "hs_calculated_form_submissions"],
        sorts: [{ propertyName: "createdate", direction: "ASCENDING" }], limit: 200, ...(after ? { after } : {}) }) });
      contacts.push(...(j.results || []));
      after = j.paging && j.paging.next && j.paging.next.after;
    } while (after && ++pages < 10);
    const c2n = await batchAssociations(API, H, "contacts", "notes", contacts.map((c) => c.id));
    const notes = await batchRead(API, H, "notes", [...new Set(Object.values(c2n).flat())], ["hs_note_body", "hs_createdate"]);
    const text = (h) => String(h || "").replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/[ \t]+/g, " ").replace(/\n\s*/g, "\n").trim();
    // Where they came from: HubSpot original source, and for ads the campaign (utm_campaign, else the source
    // drill-down: Meta keeps the campaign name in data_2, Google Ads in data_1) and the form they first filled in.
    const SRC = { PAID_SOCIAL: "Paid social", PAID_SEARCH: "Google ad", ORGANIC_SEARCH: "Organic search", DIRECT_TRAFFIC: "Direct", OFFLINE: "Offline / import",
      REFERRALS: "Referral", EMAIL_MARKETING: "Email", SOCIAL_MEDIA: "Organic social", OTHER_CAMPAIGNS: "Other campaign", AI_REFERRALS: "AI referral" };
    const origin = (p) => {
      const s = p.hs_analytics_source || "", d1 = p.hs_analytics_source_data_1 || "", d2 = p.hs_analytics_source_data_2 || "";
      const source = s === "PAID_SOCIAL" && /facebook|instagram|meta/i.test(d1) ? "Meta ad" : SRC[s] || (s ? s.toLowerCase().replace(/_/g, " ") : "Unknown");
      const ad = s === "PAID_SOCIAL" || s === "PAID_SEARCH";
      const campaign = ad ? (p.utm_campaign || (d2 && !/^\d+$/.test(d2) ? d2 : "") || (s === "PAID_SEARCH" && d1 ? d1 : "")).trim() : "";
      // First form GUID they submitted (hs_calculated_form_submissions = "guid::ms;guid::ms"), for the page's FORM_LEADS map.
      const subs = String(p.hs_calculated_form_submissions || "").split(";").map((e) => e.split("::")).filter(([g, t]) => g && Number(t)).sort((a, b) => Number(a[1]) - Number(b[1]));
      return { source, campaign, formId: subs.length ? subs[0][0] : "", form: String(p.first_conversion_event_name || "").replace(/^Facebook Lead Ads:\s*/i, "").trim() };
    };
    const now = Date.now(), rows = [];
    for (const c of contacts) {
      const p = c.properties || {}, created = Date.parse(p.createdate);
      const auto = (c2n[c.id] || []).map((id) => notes[id]).filter((n) => n && /Auto-enrichment/i.test(n.hs_note_body || ""))
        .sort((a, b) => Date.parse(a.hs_createdate) - Date.parse(b.hs_createdate));
      const n = auto[0], body = n ? text(n.hs_note_body) : "";
      const status = n ? (/couldn.t find any details/i.test(body) ? "no_details" : "enriched") : now - created < 3 * 3600e3 ? "waiting" : "missed";
      const summary = body.replace(/^Auto-enrichment\s*\d{4}-\d{2}-\d{2}\s*:?\s*/i, "").replace(/\s+/g, " ").slice(0, 220);
      rows.push({ contactId: c.id, name: [p.firstname, p.lastname].filter(Boolean).join(" ") || p.email || `Contact ${c.id}`,
        company: p.company || "", ...origin(p), createdAt: p.createdate, status, property: !!n && /Owns property:?\s*Yes/i.test(body),
        notedAt: n ? n.hs_createdate : null, notes: auto.length, summary });
    }
    return json({ from, to, since: ENRICH_START, rows, truncated: !!after });
  } catch (e) {
    return json({ error: String(e).slice(0, 300) }, 502);
  }
}

// /api/rep-meetings?owner=<owner id>&from=YYYY-MM-DD&to=YYYY-MM-DD — one IC / PC's meetings (they're the
// host), by the day they take place, for their Sales Overview page (Adam, 8 Dec). Only that person's
// meetings are fetched (one search), not every campaign's. Per meeting: contact, campaign (the contact's
// call campaign, power_dialler__active_task), who booked it (self-booked through a link, or the HubSpot user
// who created it), status, and result (closed won > deal opened since booking > the meeting outcome).
async function repMeetings(url, env) {
  try {
    const API = "https://api.hubapi.com";
    const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
    const owner = url.searchParams.get("owner") || "", from = url.searchParams.get("from"), to = url.searchParams.get("to");
    const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
    if (!/^\d+(,\d+)*$/.test(owner) || !isDay(from) || !isDay(to)) return json({ error: "owner, from and to (YYYY-MM-DD) are required" }, 400);
    const ownerIds = owner.split(",").slice(0, 10); // several = Sales Overview pipeline page (all ICs)
    const fromMs = Date.parse(`${from}T00:00:00Z`) - 3600e3, toMs = Date.parse(`${to}T23:59:59.999Z`);
    const meetings = []; let after, pages = 0;
    do {
      const j = await hsFetch(`${API}/crm/v3/objects/meetings/search`, { method: "POST", headers: H, body: JSON.stringify({
        filterGroups: [{ filters: [ownerIds.length > 1 ? { propertyName: "hubspot_owner_id", operator: "IN", values: ownerIds } : { propertyName: "hubspot_owner_id", operator: "EQ", value: owner },
          { propertyName: "hs_meeting_start_time", operator: "BETWEEN", value: String(fromMs), highValue: String(toMs) }] }],
        properties: ["hs_meeting_title", "hs_meeting_start_time", "hs_createdate", "hs_meeting_outcome", "hs_meeting_source", "hs_created_by_user_id", "hubspot_owner_id"],
        sorts: [{ propertyName: "hs_meeting_start_time", direction: "ASCENDING" }], limit: 200, ...(after ? { after } : {}) }) });
      meetings.push(...(j.results || []));
      after = j.paging && j.paging.next && j.paging.next.after;
    } while (after && ++pages < 10);
    const m2c = await batchAssociations(API, H, "meetings", "contacts", meetings.map((m) => m.id));
    const cids = [...new Set(Object.values(m2c).flat())];
    const contacts = await batchRead(API, H, "contacts", cids, ["firstname", "lastname", "email", "power_dialler__active_task"]);
    let c2d = {}, deals = {}, stageInfo = { pipelines: {}, stages: {} };
    try { c2d = await batchAssociations(API, H, "contacts", "deals", cids); deals = await batchRead(API, H, "deals", [...new Set(Object.values(c2d).flat())], ["dealname", "dealstage", "pipeline", "createdate", "closedate"]); stageInfo = await dealStageInfo(API, H); } catch (_) {}
    const users = {}, ownerNames = {};
    try { for (const o of (await hsFetch(`${API}/crm/v3/owners?limit=500`, { headers: H })).results || []) { const n = [o.firstName, o.lastName].filter(Boolean).join(" ") || o.email; ownerNames[o.id] = n; if (o.userId) users[String(o.userId)] = n; } } catch (_) {}
    const now = Date.now();
    const rows = [];
    for (const m of meetings) {
      const p = m.properties || {}, oc = (p.hs_meeting_outcome || "").toUpperCase(), v = MEETING_VERDICT[oc];
      const status = oc === "CANCELED" || oc === "CANCELLED" ? "Cancelled" : oc === "NO_SHOW" ? "No-show" : Date.parse(p.hs_meeting_start_time) > now && !v ? "Upcoming" : "Happened";
      const cid = (m2c[m.id] || [])[0], c = (cid && contacts[cid]) || {};
      const booked = Date.parse(p.hs_createdate);
      const ds = (c2d[cid] || []).map((d) => deals[d] && { id: d, ...deals[d] }).filter(Boolean).map((d) => { const st = stageInfo.stages[d.dealstage] || {}; return { ...d, stage: st.label || d.dealstage, won: isClosedPlansDeal(d) || !!st.won }; });
      const won = ds.find((d) => d.won && Date.parse(d.createdate) >= booked - 3600e3), opened = ds.find((d) => Date.parse(d.createdate) >= booked - 3600e3);
      let result = "No outcome logged", tone = "neutral";
      if (status === "Upcoming") result = "—";
      else if (status !== "Happened") { result = status; tone = "negative"; }
      else if (won) { result = `Closed won — ${won.stage}`; tone = "positive"; }
      else if (opened) { result = `Deal opened — ${opened.stage}`; tone = "positive"; }
      else if (v) { result = v[0]; tone = v[1]; }
      const self = p.hs_meeting_source === "MEETINGS_PUBLIC";
      rows.push({ id: m.id, contactId: cid || null, name: [c.firstname, c.lastname].filter(Boolean).join(" ") || c.email || "(no contact)", title: p.hs_meeting_title || "",
        startTime: p.hs_meeting_start_time, bookedAt: p.hs_createdate, status, result, tone, selfBooked: self, host: ownerNames[p.hubspot_owner_id] || "",
        ownerId: p.hubspot_owner_id || "", outcome: oc, // raw HubSpot outcome, for the Meeting outcome review (Adam, 8 Dec)
        bookedBy: self ? "" : users[String(p.hs_created_by_user_id || "")] || "",
        campaign: String(c.power_dialler__active_task || "").replace(/\s+/g, " ").trim().replace(/^Call \| /, "") || "No call campaign" });
    }
    return json({ owner, from, to, rows, truncated: !!after });
  } catch (e) {
    return json({ error: String(e).slice(0, 300) }, 502);
  }
}

// /api/rep-deals?owner=<owner id> — one IC / PC's open New Build | Direct deals (deal owner = them), for the top of their Sales
// Overview page (Adam, 8 Dec): name, pipeline, stage (in pipeline order), amount, created, last activity.
async function repDeals(url, env) {
  try {
    const API = "https://api.hubapi.com";
    const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
    const owner = url.searchParams.get("owner") || "";
    if (!/^\d+$/.test(owner)) return json({ error: "owner required" }, 400);
    // pipe=plans → Plans (ICs), otherwise New Build | Direct (PCs) — Adam, 8 Dec.
    const PIPE = repPipe(url.searchParams.get("pipe")); // plans (IC) · mortgage (MC) · else New Build | Direct (PC)
    const pl = await hsFetch(`${API}/crm/v3/pipelines/deals`, { headers: H });
    const pipes = {}, stages = {};
    for (const p of pl.results || []) { pipes[p.id] = { label: p.label, order: p.displayOrder || 0 };
      for (const st of p.stages || []) stages[st.id] = { label: st.label, order: st.displayOrder || 0, closed: String((st.metadata || {}).isClosed) === "true" }; }
    const deals = []; let after, pages = 0;
    do {
      const j = await hsFetch(`${API}/crm/v3/objects/deals/search`, { method: "POST", headers: H, body: JSON.stringify({
        // New Build | Direct only (Adam, 8 Dec): the deals they own in that pipeline.
        filterGroups: [{ filters: [{ propertyName: "hubspot_owner_id", operator: "EQ", value: owner }, { propertyName: "hs_is_closed", operator: "EQ", value: "false" },
          { propertyName: "pipeline", operator: "EQ", value: PIPE }] }],
        properties: ["dealname", "dealstage", "pipeline", "amount", "createdate", "notes_last_updated", "hs_lastmodifieddate", "closedate"],
        sorts: [{ propertyName: "createdate", direction: "DESCENDING" }], limit: 200, ...(after ? { after } : {}) }) });
      deals.push(...(j.results || []));
      after = j.paging && j.paging.next && j.paging.next.after;
    } while (after && ++pages < 10);
    const rows = deals.map((d) => { const p = d.properties || {}, st = stages[p.dealstage] || {}, pi = pipes[p.pipeline] || {};
      return { id: d.id, name: p.dealname || "(no name)", pipeline: pi.label || p.pipeline, pipelineOrder: pi.order ?? 99, stage: st.label || p.dealstage, stageOrder: st.order ?? 99,
        amount: Number(p.amount) || 0, created: p.createdate, lastActivity: p.notes_last_updated || null, closeDate: p.closedate || null }; })
      .filter((r) => !(stages[deals.find((d) => d.id === r.id).properties.dealstage] || {}).closed);
    // Every open stage of the pipeline in order (for the funnel, including stages with no deals).
    const nb = (pl.results || []).find((p) => p.id === PIPE);
    const stageList = nb ? (nb.stages || []).filter((st) => String((st.metadata || {}).isClosed) !== "true").sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)).map((st) => st.label) : [];
    return json({ owner, pipeline: nb ? nb.label : "", rows, stages: stageList, truncated: !!after });
  } catch (e) {
    return json({ error: String(e).slice(0, 300) }, 502);
  }
}

// /api/pipeline-overview?days=14 — Sales Overview → Pipeline (Beth, 8 Dec): every open Plans deal and every
// upcoming IC meeting (next `days` days), each credited to a campaign and typed Core / Complete.
// Campaign = (1) the contact is on a campaign audience list (PIPELINE_COHORTS, e.g. the RRA webinar lists —
// people who replied to an invite never got a call task), else (2) the contact's latest call task created
// before the deal / meeting whose subject matches a report project, else "Other / inbound".
// Type = Complete / Core from the deal (plans___product_type, else the deal name); a meeting takes the type of
// the contact's open Plans deal, else "Not known yet". ~20-30 HubSpot calls; cached 10 min (?fresh=1 skips).
const PIPELINE_COHORTS = { "rra-cantonese-webinar": ["24980", "24979"] };
const PIPELINE_IC_HOSTS = ["78571230", "1297173186", "76256251", "29178925"]; // Ryan, Chey, Asya, Yoana (REPS group IC)
const PIPELINE_PC_HOSTS = ["454086197", "1183611640", "32079545"]; // Tristan, Eamon, David (REPS group PC)
// MC = Mortgage Consultants (Adam, 9 Dec): Luke Worrell, Deepinder Bhangoo — Mortgages pipeline.
const MORTGAGE_PIPELINE_ID = "73875678";
const PIPELINE_MC_HOSTS = ["1620806855", "29593969"];
const repPipe = (v) => v === "plans" ? PLANS_PIPELINE_ID : v === "mortgage" ? MORTGAGE_PIPELINE_ID : NB_DIRECT_ID;
// ?team=pc (Adam, 8 Dec): the same overview for the PCs — open New Build | Direct deals and upcoming PC meetings.
async function pipelineOverview(url, env) {
  const days = Math.min(60, Math.max(1, Number(url.searchParams.get("days")) || 14));
  const TEAM = ["pc", "mc"].includes(url.searchParams.get("team")) ? url.searchParams.get("team") : "ic", PC = TEAM !== "ic"; // PC = "not Plans" (no Core / Complete)
  const PIPE = TEAM === "pc" ? NB_DIRECT_ID : TEAM === "mc" ? MORTGAGE_PIPELINE_ID : PLANS_PIPELINE_ID, HOSTS = TEAM === "pc" ? PIPELINE_PC_HOSTS : TEAM === "mc" ? PIPELINE_MC_HOSTS : PIPELINE_IC_HOSTS;
  const cacheKey = new Request(`https://cache.local/pipeline-overview/v2/${TEAM === "ic" ? "" : TEAM + "/"}${days}`);
  if (!url.searchParams.has("fresh")) { const hit = await caches.default.match(cacheKey); if (hit) return new Response(hit.body, { headers: { "content-type": "application/json", "cache-control": "no-store" } }); }
  try {
    const API = "https://api.hubapi.com";
    const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
    const search = async (obj, body, max = 5) => { const out = []; let after, n = 0;
      do { const j = await hsFetch(`${API}/crm/v3/objects/${obj}/search`, { method: "POST", headers: H, body: JSON.stringify({ ...body, limit: 200, ...(after ? { after } : {}) }) });
        out.push(...(j.results || [])); after = j.paging && j.paging.next && j.paging.next.after; } while (after && ++n < max);
      return { rows: out, truncated: !!after }; };
    const pl = await hsFetch(`${API}/crm/v3/pipelines/deals`, { headers: H });
    const stages = {};
    for (const p of pl.results || []) if (p.id === PIPE) for (const st of p.stages || []) stages[st.id] = { label: st.label, order: st.displayOrder || 0, closed: String((st.metadata || {}).isClosed) === "true" };
    const D = await search("deals", { filterGroups: [{ filters: [{ propertyName: "pipeline", operator: "EQ", value: PIPE }, { propertyName: "hs_is_closed", operator: "EQ", value: "false" }] }],
      properties: ["dealname", "dealstage", "amount", "createdate", "hubspot_owner_id", "plans___product_type", "notes_last_updated"], sorts: [{ propertyName: "createdate", direction: "DESCENDING" }] });
    const now = Date.now();
    const M = await search("meetings", { filterGroups: [{ filters: [{ propertyName: "hubspot_owner_id", operator: "IN", values: HOSTS },
      { propertyName: "hs_meeting_start_time", operator: "BETWEEN", value: String(now - 3600e3), highValue: String(now + days * 864e5) }] }],
      properties: ["hs_meeting_title", "hs_meeting_start_time", "hs_createdate", "hubspot_owner_id", "hs_meeting_outcome", "hs_meeting_source"], sorts: [{ propertyName: "hs_meeting_start_time", direction: "ASCENDING" }] }, 3);
    const meetings = M.rows.filter((m) => !/^CANCEL/.test(String((m.properties || {}).hs_meeting_outcome || "").toUpperCase()));
    const d2c = await batchAssociations(API, H, "deals", "contacts", D.rows.map((d) => d.id));
    const m2c = await batchAssociations(API, H, "meetings", "contacts", meetings.map((m) => m.id));
    const cids = [...new Set([...Object.values(d2c), ...Object.values(m2c)].map((a) => a[0]).filter(Boolean))];
    const contacts = await batchRead(API, H, "contacts", cids, ["firstname", "lastname", "email"]);
    // Campaign audience lists.
    const cohortOf = {};
    // A key without the lists scope (e.g. a local dev key) skips this step instead of failing the whole page.
    try { for (const [key, lists] of Object.entries(PIPELINE_COHORTS)) for (const L of lists) { let after;
      do { const j = await hsFetch(`${API}/crm/v3/lists/${L}/memberships?limit=250${after ? `&after=${after}` : ""}`, { headers: H });
        for (const r of j.results || []) if (!cohortOf[String(r.recordId)]) cohortOf[String(r.recordId)] = key;
        after = j.paging && j.paging.next && j.paging.next.after; } while (after); } } catch (_) {}
    // Latest few call tasks per contact (task ids rise over time, so the highest ids are the newest).
    const c2t = await batchAssociations(API, H, "contacts", "tasks", cids.filter((c) => !cohortOf[c]));
    for (const k of Object.keys(c2t)) c2t[k] = c2t[k].sort((a, b) => (BigInt(b) > BigInt(a) ? 1 : -1)).slice(0, 6);
    const tasks = await batchRead(API, H, "tasks", [...new Set(Object.values(c2t).flat())], ["hs_task_subject", "hs_createdate", "hs_object_source_detail_1"]);
    const report = REPORTS["mrr-nov-sprint"];
    const projLabel = Object.fromEntries((report.projects || []).map((p) => [p.key, p.label]));
    const campaignFor = (cid, refIso) => {
      if (!cid) return "other";
      if (cohortOf[cid]) return cohortOf[cid];
      const ref = (Date.parse(refIso) || now) + 3600e3;
      const ts = (c2t[cid] || []).map((id) => tasks[id]).filter((t) => t && (Date.parse(t.hs_createdate) || 0) <= ref).sort((a, b) => String(b.hs_createdate).localeCompare(String(a.hs_createdate)));
      for (const t of ts) { const k = classifyProject(report, t); if (k !== "other") return k; }
      return "other";
    };
    const typeOf = (p) => { if (PC) return TEAM === "mc" ? "Mortgage" : "New Build"; const t = String(p.plans___product_type || ""); if (/complete/i.test(t)) return "Complete"; if (/core/i.test(t)) return "Core";
      const n = String(p.dealname || ""); return /complete/i.test(n) ? "Complete" : /\bcore\b/i.test(n) ? "Core" : "Type not set"; };
    const owners = {};
    try { for (const o of (await hsFetch(`${API}/crm/v3/owners?limit=500`, { headers: H })).results || []) owners[o.id] = [o.firstName, o.lastName].filter(Boolean).join(" ") || o.email; } catch (_) {}
    const nm = (cid) => { const c = contacts[cid] || {}; return [c.firstname, c.lastname].filter(Boolean).join(" ") || c.email || "(no contact)"; };
    const openTypeByContact = {};
    const deals = D.rows.map((d) => { const p = d.properties || {}, cid = (d2c[d.id] || [])[0] || null, st = stages[p.dealstage] || {}, type = typeOf(p);
      if (cid && (!openTypeByContact[cid] || openTypeByContact[cid] === "Type not set")) openTypeByContact[cid] = type;
      return { id: d.id, name: p.dealname || "(no name)", contactId: cid, contact: cid ? nm(cid) : "", type, stage: st.label || p.dealstage, stageOrder: st.order ?? 99,
        amount: Number(p.amount) || 0, created: p.createdate, lastActivity: p.notes_last_updated || null, ownerId: p.hubspot_owner_id || "", owner: owners[p.hubspot_owner_id] || "Unassigned",
        campaign: campaignFor(cid, p.createdate) }; });
    const mtgs = meetings.map((m) => { const p = m.properties || {}, cid = (m2c[m.id] || [])[0] || null;
      return { id: m.id, title: p.hs_meeting_title || "", contactId: cid, contact: cid ? nm(cid) : "(no contact)", startTime: p.hs_meeting_start_time, bookedAt: p.hs_createdate,
        selfBooked: p.hs_meeting_source === "MEETINGS_PUBLIC", ownerId: p.hubspot_owner_id || "", owner: owners[p.hubspot_owner_id] || "", type: (cid && openTypeByContact[cid]) || "Not known yet",
        campaign: campaignFor(cid, p.hs_createdate) }; });
    const used = new Set([...deals, ...mtgs].map((r) => r.campaign));
    const campaigns = Object.fromEntries([...used].map((k) => [k, k === "other" ? "Other / inbound" : projLabel[k] || k]));
    const stageList = Object.values(stages).filter((st) => !st.closed).sort((a, b) => a.order - b.order).map((st) => st.label).filter((l) => !/closed/i.test(l));
    const body = JSON.stringify({ generatedAt: new Date().toISOString(), team: TEAM, days, deals, meetings: mtgs, campaigns, stages: stageList, truncated: D.truncated || M.truncated, hsCalls: HS_CALLS });
    try { await caches.default.put(cacheKey, new Response(body, { headers: { "content-type": "application/json", "cache-control": "max-age=600" } })); } catch (_) {}
    return new Response(body, { headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch (e) {
    return json({ error: String(e).slice(0, 300) }, 502);
  }
}

// /api/keys-month — Sales Overview → "Keys" card (Beth, 11 Dec): progress to the monthly keys target.
// Keys = every row of the LRG Lettings Referral Tracker sheet (Harry: the sheet is the single source of truth;
// HubSpot L&M "Managed (Won)" deals do NOT count). The sheet isn't reachable from here, so its rows are copied
// into keys/tracker.json (contact IDs, postcode area, type, stage — no names or addresses: public repo) and
// refreshed by hand. Names come from HubSpot. Also lists Complete plans closed won this month whose contact
// isn't on the tracker yet (e.g. an upgrade waiting on the onboarding form) and flags any already managed.
async function keysMonth(url, env) {
  try {
    const API = "https://api.hubapi.com";
    const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
    const t = await (await env.ASSETS.fetch(new Request(`${url.origin}/keys/tracker.json`))).json();
    const n = new Date(), since = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), 1) - 3600e3).toISOString();
    const won = (await hsFetch(`${API}/crm/v3/objects/deals/search`, { method: "POST", headers: H, body: JSON.stringify({ filterGroups: [{ filters: [
      { propertyName: "pipeline", operator: "EQ", value: PLANS_PIPELINE_ID }, { propertyName: "dealstage", operator: "EQ", value: PLANS_CLOSED_WON_STAGE_ID },
      { propertyName: "closedate", operator: "GTE", value: since }] }], properties: ["dealname", "plans___product_type", "closedate", "hubspot_owner_id", "plans___number_of_properties"], limit: 200 }) })).results || [];
    const complete = won.filter((d) => /complete/i.test(`${d.properties.plans___product_type || ""} ${d.properties.dealname || ""}`));
    const onTracker = new Set(t.rows.map((r) => String(r.contactId)));
    const dc = complete.length ? (await hsFetch(`${API}/crm/v4/associations/deals/contacts/batch/read`, { method: "POST", headers: H, body: JSON.stringify({ inputs: complete.map((d) => ({ id: d.id })) }) })).results || [] : [];
    const dealContact = {}; for (const r of dc) dealContact[r.from.id] = (r.to || []).map((x) => String(x.toObjectId));
    const candidates = complete.map((d) => ({ dealId: d.id, closed: d.properties.closedate, props: Number(d.properties.plans___number_of_properties) > 0 ? Number(d.properties.plans___number_of_properties) : null, ownerId: d.properties.hubspot_owner_id || "", contactIds: dealContact[d.id] || [] }))
      .filter((c) => !c.contactIds.some((id) => onTracker.has(id)));
    // Already managed? (L&M deal at Managed (Won) / Billed & Paid — those don't count as new keys.)
    const candIds = [...new Set(candidates.flatMap((c) => c.contactIds))];
    const managed = new Set();
    if (candIds.length) {
      const cd = (await hsFetch(`${API}/crm/v4/associations/contacts/deals/batch/read`, { method: "POST", headers: H, body: JSON.stringify({ inputs: candIds.map((id) => ({ id })) }) })).results || [];
      const dealIds = [...new Set(cd.flatMap((r) => (r.to || []).map((x) => String(x.toObjectId))))];
      const ds = dealIds.length ? (await hsFetch(`${API}/crm/v3/objects/deals/batch/read`, { method: "POST", headers: H, body: JSON.stringify({ properties: ["pipeline", "dealstage"], inputs: dealIds.slice(0, 100).map((id) => ({ id })) }) })).results || [] : [];
      const mDeals = new Set(ds.filter((d) => d.properties.pipeline === "412732646" && ["852712910", "958692561"].includes(d.properties.dealstage)).map((d) => d.id));
      for (const r of cd) if ((r.to || []).some((x) => mDeals.has(String(x.toObjectId)))) managed.add(String(r.from.id));
    }
    // Pipeline (Beth, 14 Dec): open Complete Plans deals with a close date on or before the end of this UK month
    // (overdue close dates included: still open, could still close) whose contact isn't on the tracker yet.
    // Counted in properties (plans___number_of_properties, 1 if unset) so you can see if the target is reachable.
    const monthEnd = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 1) - 3600e3).toISOString();
    const PIPE_STAGES = { "2561311954": ["Discovery", 0], "2561311955": ["Engaging", 1], "2561311956": ["Progressing", 2] };
    const open = ((await hsFetch(`${API}/crm/v3/objects/deals/search`, { method: "POST", headers: H, body: JSON.stringify({ filterGroups: [{ filters: [
      { propertyName: "pipeline", operator: "EQ", value: PLANS_PIPELINE_ID }, { propertyName: "dealstage", operator: "IN", values: Object.keys(PIPE_STAGES) },
      { propertyName: "closedate", operator: "LT", value: monthEnd }] }], properties: ["dealname", "plans___product_type", "closedate", "hubspot_owner_id", "plans___number_of_properties", "dealstage"], limit: 200 }) })).results || [])
      .filter((d) => /complete/i.test(`${d.properties.plans___product_type || ""} ${d.properties.dealname || ""}`));
    const pc = open.length ? (await hsFetch(`${API}/crm/v4/associations/deals/contacts/batch/read`, { method: "POST", headers: H, body: JSON.stringify({ inputs: open.map((d) => ({ id: d.id })) }) })).results || [] : [];
    const pipeContact = {}; for (const r of pc) pipeContact[r.from.id] = (r.to || []).map((x) => String(x.toObjectId));
    const pipeline = open.map((d) => ({ dealId: d.id, closeDate: d.properties.closedate, stage: (PIPE_STAGES[d.properties.dealstage] || ["?"])[0], stageNo: (PIPE_STAGES[d.properties.dealstage] || [0, 0])[1],
      props: Number(d.properties.plans___number_of_properties) > 0 ? Number(d.properties.plans___number_of_properties) : null, ownerId: d.properties.hubspot_owner_id || "", contactIds: pipeContact[d.id] || [] }))
      // Customer partly on the tracker (e.g. Ken: 1 of ~8 properties in): count only the properties not on it yet.
      .map((c) => { const inT = t.rows.filter((r) => c.contactIds.includes(String(r.contactId))).length; return { ...c, onTracker: inT, props: inT ? (c.props || 0) - inT : c.props }; })
      .filter((c) => !c.onTracker || c.props > 0);
    const pipeIds = pipeline.flatMap((c) => c.contactIds);
    const ids = [...new Set([...onTracker, ...candIds, ...pipeIds])], names = {};
    const cOwner = {};
    for (let i = 0; i < ids.length; i += 100) for (const c of (await hsFetch(`${API}/crm/v3/objects/contacts/batch/read`, { method: "POST", headers: H, body: JSON.stringify({ properties: ["firstname", "lastname", "hubspot_owner_id"], inputs: ids.slice(i, i + 100).map((id) => ({ id })) }) })).results || []) {
      names[c.id] = [c.properties.firstname, c.properties.lastname].filter(Boolean).join(" ") || "(no name)"; cOwner[c.id] = c.properties.hubspot_owner_id || ""; }
    const owners = {}; try { for (const o of (await hsFetch(`${API}/crm/v3/owners?limit=500`, { headers: H })).results || []) owners[o.id] = [o.firstName, o.lastName].filter(Boolean).join(" "); } catch (_) {}
    return json({ generatedAt: new Date().toISOString(), trackerUpdatedAt: t.updatedAt, targets: t.targets, stages: t.stages,
      rows: t.rows.map((r) => ({ ...r, name: names[r.contactId] || "", owner: owners[cOwner[r.contactId]] || "Unassigned" })),
      notOnTracker: candidates.map((c) => ({ dealId: c.dealId, closed: c.closed, props: c.props, owner: owners[c.ownerId] || "Unassigned", contactId: c.contactIds[0] || "",
        name: c.contactIds.map((id) => names[id]).filter(Boolean).join(", ") || "(no contact)", managed: c.contactIds.some((id) => managed.has(id)) })),
      pipeline: pipeline.map((c) => ({ dealId: c.dealId, closeDate: c.closeDate, stage: c.stage, stageNo: c.stageNo, props: c.props, onTracker: c.onTracker, owner: owners[c.ownerId] || "Unassigned", contactId: c.contactIds[0] || "",
        name: c.contactIds.map((id) => names[id]).filter(Boolean).join(", ") || "(no contact)" })) });
  } catch (e) {
    return json({ error: String(e).slice(0, 300) }, 502);
  }
}

// /api/plans-month — Sales Overview → "Plans & MRR" card (Beth, 9 Dec, after Joe asked "how are plans and MRR
// looking this month" in #kpi-platformrr): every Plans deal moved to closed won since the start of the month two
// months back. MRR = plans___monthly_amount, else amount / 12 (deal amount is annual: Core £480, Complete £1,980).
// Upsell = the deal name says "Upsell" (existing customer). The page buckets by UK month. ~3-5 HubSpot calls; cached 10 min.
async function plansMonth(url, env) {
  const cacheKey = new Request("https://cache.local/plans-month/v1");
  if (!url.searchParams.has("fresh")) { const hit = await caches.default.match(cacheKey); if (hit) return new Response(hit.body, { headers: { "content-type": "application/json", "cache-control": "no-store" } }); }
  try {
    const API = "https://api.hubapi.com";
    const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
    const n = new Date(), since = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - 2, 1) - 864e5).toISOString();
    const rows = []; let after, pages = 0;
    do { const j = await hsFetch(`${API}/crm/v3/objects/deals/search`, { method: "POST", headers: H, body: JSON.stringify({ filterGroups: [{ filters: [
        { propertyName: "pipeline", operator: "EQ", value: PLANS_PIPELINE_ID }, { propertyName: "dealstage", operator: "EQ", value: PLANS_CLOSED_WON_STAGE_ID },
        { propertyName: "closedate", operator: "GTE", value: since }] }],
        properties: ["dealname", "amount", "plans___monthly_amount", "plans___product_type", "closedate", "hubspot_owner_id"], sorts: [{ propertyName: "closedate", direction: "DESCENDING" }], limit: 200, ...(after ? { after } : {}) }) });
      rows.push(...(j.results || [])); after = j.paging && j.paging.next && j.paging.next.after; } while (after && ++pages < 8);
    const owners = {};
    try { for (const o of (await hsFetch(`${API}/crm/v3/owners?limit=500`, { headers: H })).results || []) owners[o.id] = [o.firstName, o.lastName].filter(Boolean).join(" ") || o.email; } catch (_) {}
    const typeOf = (p) => { const t = String(p.plans___product_type || ""); if (/complete/i.test(t)) return "Complete"; if (/core/i.test(t)) return "Core";
      const nm = String(p.dealname || ""); return /complete/i.test(nm) ? "Complete" : /\bcore\b/i.test(nm) ? "Core" : "Type not set"; };
    const deals = rows.map((d) => { const p = d.properties || {}, amt = Number(p.amount) || 0, mo = Number(p.plans___monthly_amount) || 0;
      return { id: d.id, name: p.dealname || "(no name)", type: typeOf(p), upsell: /upsell|upgrade/i.test(p.dealname || ""), mrr: mo || amt / 12, amount: amt,
        closed: p.closedate, ownerId: p.hubspot_owner_id || "", owner: owners[p.hubspot_owner_id] || "Unassigned" }; });
    const body = JSON.stringify({ generatedAt: new Date().toISOString(), since, deals, truncated: !!after });
    try { await caches.default.put(cacheKey, new Response(body, { headers: { "content-type": "application/json", "cache-control": "max-age=600" } })); } catch (_) {}
    return new Response(body, { headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch (e) {
    return json({ error: String(e).slice(0, 300) }, 502);
  }
}

// /api/rep-hot-leads?owner=<owner id>&pipe=plans|nb&days=60 — people an IC / PC has MET (a meeting they hosted
// that happened) who are worth following up, judged only on what happened from that meeting on, and why
// (Adam, 8 Dec). Same positive rules as the Re-engage / Upsell pages: a call outcome of Positive / Progress
// to deal / Thinking about it (plus Ring back later), a meeting outcome of Positive / Follow up (or a no-show
// to rebook), and buying words in their notes or call notes. Dropped: anyone whose latest signal is negative
// (Not interested / Not a fit / Uninterested / Wrong number, or the note classifier says so), anyone already
// in that person's open deals in their pipeline, and closed-won. Scored by signal strength, recency, and
// whether a next step is already booked (notes_next_activity_date).
const HOT_WORDS = /\b(interested|keen|call ?back|ring back|follow ?up|send (?:over|him|her|them|the|a|info|details|proposal|pricing)|next week|wants? to|looking (?:to|for)|ready to|budget|pricing|quote|proposal|book (?:in|a)|speak (?:to|with) (?:his|her|their|my) (?:wife|husband|partner|accountant|broker)|think(?:ing)? (?:about|it over)|come back to|get back to|deposit|reserve)\b/i;
const COLD_WORDS = /not interest|uninterested|not a fit|no longer|don'?t call|do not call|unsubscrib|already (?:got|have|with|paying)|wrong number|passed away|dissolv|offboard/i;
// Aircall writes "Outbound answered call on X made by Y - Call back NAME +44… Call ID: 123" into call bodies;
// strip that so only what the rep actually wrote is read (and "Call back" isn't taken as a hot word).
const aircallClean = (t) => String(t || "")
  .replace(/\b(?:Outbound|Inbound)\s+(?:answered|unanswered|missed)\s+call\s+on\s+.*?\s+(?:made|answered)\s+by\s+[A-Za-z'’ -]+?(?=\s+-\s+|$)/gi, " ")
  .replace(/\bVoicemail on [A-Za-z'’ -]+/gi, " ").replace(/-?\s*Call back\s+[^+\d]*\+?\d[\d ]{6,}/gi, " ")
  .replace(/\(Voicemail\)|Call ID:\s*\d+|Recording:?\s*\S+|https?:\/\/\S+/gi, " ").replace(/\+?\d[\d ]{9,}\d/g, " ").replace(/\(\s*Call Summary:\s*/gi, "").replace(/^[\s-–—|]+|[\s-–—|]+$/g, "").replace(/\s{2,}/g, " ").trim();
// Kill a hot lead (Adam, 8 Dec), shared for everyone, per IC / PC, in SPEND_KV "hot-dismiss:<owner>".
// Snooze reasons hide it until a newer signal arrives; permanent ones hide it for good. POST {owner, contactId,
// reason} to add, {owner, contactId, undo: true} to remove.
const HOT_REASONS = { called: { label: "Already called", snooze: true }, booked: { label: "Booked / in hand", snooze: true }, notint: { label: "Not interested", snooze: false }, dead: { label: "Dead / not a fit", snooze: false } };
async function hotDismiss(request, url, env) {
  if (!env.SPEND_KV) return json({ error: "SPEND_KV not bound" }, 500);
  if (request.method === "GET") { const owner = url.searchParams.get("owner") || ""; if (!/^\d+$/.test(owner)) return json({ error: "owner required" }, 400);
    return json((await env.SPEND_KV.get(`hot-dismiss:${owner}`, "json")) || {}); }
  if (request.method !== "POST") return json({ error: "GET or POST" }, 405);
  let b; try { b = await request.json(); } catch { return json({ error: "bad json" }, 400); }
  const owner = String(b.owner || ""), cid = String(b.contactId || "");
  if (!/^\d+$/.test(owner) || !/^\d+$/.test(cid)) return json({ error: "owner and contactId required" }, 400);
  const key = `hot-dismiss:${owner}`, map = (await env.SPEND_KV.get(key, "json")) || {};
  if (b.undo) delete map[cid];
  else { if (!HOT_REASONS[b.reason]) return json({ error: "bad reason" }, 400); map[cid] = { reason: b.reason, at: new Date().toISOString(), name: String(b.name || "").slice(0, 80) }; }
  await env.SPEND_KV.put(key, JSON.stringify(map));
  return json({ ok: true, hidden: Object.keys(map).length });
}
async function repHotLeads(url, env) {
  try {
    const API = "https://api.hubapi.com";
    const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
    const owner = url.searchParams.get("owner") || "";
    if (!/^\d+$/.test(owner)) return json({ error: "owner required" }, 400);
    const PIPE = repPipe(url.searchParams.get("pipe")); // plans (IC) · mortgage (MC) · else New Build | Direct (PC)
    const days = Math.min(120, Math.max(7, Number(url.searchParams.get("days")) || 60));
    const since = Date.now() - days * 864e5, now = Date.now();
    const search = async (type, filters, properties, max = 4) => { const out = []; let after, n = 0;
      do { const j = await hsFetch(`${API}/crm/v3/objects/${type}/search`, { method: "POST", headers: H, body: JSON.stringify({ filterGroups: [{ filters }], properties,
          sorts: [{ propertyName: "hs_timestamp", direction: "DESCENDING" }], limit: 200, ...(after ? { after } : {}) }) });
        out.push(...(j.results || [])); after = j.paging && j.paging.next && j.paging.next.after; } while (after && ++n < max); return out; };
    const byOwner = (ts = "hs_timestamp") => [{ propertyName: "hubspot_owner_id", operator: "EQ", value: owner }, { propertyName: ts, operator: "GTE", value: String(since) }];
    const dl = {}; try { for (const d of await hsFetch(`${API}/calling/v1/dispositions`, { headers: H })) dl[d.id] = d.label; } catch (_) {}
    const [calls, notes, mtgs] = await Promise.all([
      search("calls", byOwner(), ["hs_timestamp", "hs_call_disposition", "hs_call_body"]),
      search("notes", byOwner(), ["hs_timestamp", "hs_note_body"], 3),
      search("meetings", byOwner(), ["hs_timestamp", "hs_meeting_outcome", "hs_meeting_start_time", "hs_meeting_title"], 2),
    ]);
    // Signals per engagement.
    const sig = []; // { type, id, ts, weight, label, neg, text }
    const CALL_W = { "Progress to deal": 5, "Positive": 4, "Thinking about it": 3, "Ring back later": 2 };
    for (const c of calls) { const p = c.properties || {}, lbl = dl[p.hs_call_disposition] || "", body = aircallClean(stripHtml(p.hs_call_body || "")).slice(0, 400);
      const neg = /^(Not a fit|Uninterested|Wrong number|Not interested)$/i.test(lbl) || COLD_WORDS.test(body);
      const w = CALL_W[lbl] || (HOT_WORDS.test(body) ? 2 : 0);
      if (w || neg) sig.push({ type: "calls", id: c.id, ts: Date.parse(p.hs_timestamp), weight: neg ? 0 : w, neg, label: CALL_W[lbl] ? `${lbl} call` : "Call note sounds keen", text: body }); }
    for (const n of notes) { const p = n.properties || {}, body = aircallClean(stripHtml(p.hs_note_body || "")).slice(0, 400), cls = classifyNote(body);
      const neg = (cls && cls !== "No answer") || COLD_WORDS.test(body), hot = HOT_WORDS.test(body);
      if (hot || neg) sig.push({ type: "notes", id: n.id, ts: Date.parse(p.hs_timestamp), weight: neg ? 0 : 2, neg, label: "Note sounds keen", text: body }); }
    for (const m of mtgs) { const p = m.properties || {}, oc = (p.hs_meeting_outcome || "").toUpperCase(), start = Date.parse(p.hs_meeting_start_time || p.hs_timestamp);
      if (start > now) continue;
      if (oc === "CANCELED" || oc === "CANCELLED") continue;
      // Every meeting that happened counts (Adam, 8 Dec: hot leads are people they've MET); no outcome = worth a look.
      const w = oc === "POSITIVE" ? 4 : oc === "FOLLOW UP" ? 3 : 1, neg = oc === "NOT A FIT" || oc === "GG PRODUCT TOO GENERIC";
      sig.push({ type: "meetings", id: m.id, ts: start, weight: neg ? 0 : w, neg, met: true, label: oc === "POSITIVE" ? "Positive meeting" : oc === "FOLLOW UP" ? "Meeting: follow up" : oc === "NO_SHOW" ? "No-show — rebook" : "Met — no outcome logged", text: p.hs_meeting_title || "" }); }
    if (!sig.length) return json({ owner, days, rows: [] });
    // Engagement → contact.
    const contactOf = {};
    for (const type of ["calls", "notes", "meetings"]) { const ids = sig.filter((x) => x.type === type).map((x) => x.id).slice(0, 600);
      if (ids.length) { const m = await batchAssociations(API, H, type, "contacts", ids); for (const id of ids) if (m[id] && m[id][0]) contactOf[`${type}:${id}`] = String(m[id][0]); } }
    const per = {};
    for (const x of sig) { const cid = contactOf[`${x.type}:${x.id}`]; if (!cid) continue; (per[cid] ||= []).push(x); }
    // Only people this IC / PC has met, and only what happened from their latest meeting on (Adam, 8 Dec).
    for (const cid of Object.keys(per)) {
      const metAt = Math.max(...per[cid].filter((x) => x.met).map((x) => x.ts));
      if (!isFinite(metAt)) { delete per[cid]; continue; }
      per[cid] = per[cid].filter((x) => x.ts >= metAt - 3600e3);
    }
    // Latest signal negative → drop. Score the rest.
    let cands = Object.entries(per).map(([cid, xs]) => { xs.sort((a, b) => b.ts - a.ts);
      if (xs[0].neg) return null;
      const pos = xs.filter((x) => !x.neg && x.weight), best = pos.reduce((a, x) => x.weight > a.weight ? x : a, pos[0]);
      if (!best) return null;
      return { cid, xs: pos, best, last: pos[0] }; }).filter(Boolean);
    cands.sort((a, b) => b.best.weight - a.best.weight || b.last.ts - a.last.ts);
    cands = cands.slice(0, 120);
    const ids = cands.map((c) => c.cid);
    const contacts = await batchRead(API, H, "contacts", ids, ["firstname", "lastname", "email", "notes_next_activity_date", "notes_last_contacted"]);
    // Drop anyone already in their pipeline (open deal they own) or closed won.
    let c2d = {}, deals = {};
    try { c2d = await batchAssociations(API, H, "contacts", "deals", ids); deals = await batchRead(API, H, "deals", [...new Set(Object.values(c2d).flat())].slice(0, 500), ["pipeline", "hubspot_owner_id", "hs_is_closed", "hs_is_closed_won", "dealstage"]); } catch (_) {}
    const killed = env.SPEND_KV ? (await env.SPEND_KV.get(`hot-dismiss:${owner}`, "json")) || {} : {};
    const hidden = [];
    const rows = [];
    for (const c of cands) {
      const kd = killed[c.cid];
      if (kd) { const r = HOT_REASONS[kd.reason] || {};
        // Permanent → always hidden; snoozed → hidden unless there's a signal newer than the kill.
        if (!r.snooze || c.last.ts <= Date.parse(kd.at)) { hidden.push({ contactId: c.cid, name: kd.name || "", reason: r.label || kd.reason, at: kd.at }); continue; } }
      const ds = (c2d[c.cid] || []).map((d) => deals[d]).filter(Boolean);
      if (ds.some((d) => d.pipeline === PIPE && String(d.hs_is_closed) !== "true" && String(d.hubspot_owner_id) === owner)) continue; // in Active deals already
      if (ds.some((d) => String(d.hs_is_closed_won) === "true")) continue;
      const k = contacts[c.cid] || {}, next = k.notes_next_activity_date ? Date.parse(k.notes_next_activity_date) : null, lastC = k.notes_last_contacted ? Date.parse(k.notes_last_contacted) : null;
      const ageD = Math.round((now - c.last.ts) / 864e5);
      let score = c.best.weight + (ageD <= 7 ? 2 : ageD <= 21 ? 1 : 0) + (c.xs.filter((x) => !x.met).length > 1 ? 1 : 0);
      const booked = next && next > now - 864e5;
      if (booked) score -= 2; else score += 1;
      const why = [`${c.best.label} (${new Date(c.best.ts).toLocaleDateString("en-GB", { day: "numeric", month: "short" })})`];
      const after = c.xs.filter((x) => !x.met).length;
      if (after && !(c.best && !c.best.met && after === 1)) why.push(`${after} keen call${after === 1 ? "" : "s"} / note${after === 1 ? "" : "s"} since the meeting`);
      why.push(booked ? `next step booked ${new Date(next).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : "no next step booked");
      if (lastC) why.push(`last contacted ${Math.round((now - lastC) / 864e5)}d ago`);
      const snip = c.xs.find((x) => x.text && x.text.length > 12 && x.type !== "meetings");
      if (kd) why.unshift(`new since marked “${(HOT_REASONS[kd.reason] || {}).label || kd.reason}” on ${new Date(kd.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`);
      rows.push({ contactId: c.cid, name: [k.firstname, k.lastname].filter(Boolean).join(" ") || k.email || `Contact ${c.cid}`, score, heat: score >= 7 ? "Hot" : score >= 5 ? "Warm" : "Worth a look",
        why, snippet: snip ? snip.text.slice(0, 220) : "", lastSignal: new Date(c.last.ts).toISOString(), nextStep: booked ? new Date(next).toISOString() : null });
    }
    rows.sort((a, b) => b.score - a.score || b.lastSignal.localeCompare(a.lastSignal));
    // Killed leads no longer in the candidates still show in "Hidden" so they can be undone.
    for (const [cid, kd] of Object.entries(killed)) if (!hidden.some((h) => h.contactId === cid) && !rows.some((r) => r.contactId === cid)) hidden.push({ contactId: cid, name: kd.name || "", reason: (HOT_REASONS[kd.reason] || {}).label || kd.reason, at: kd.at });
    return json({ owner, days, scanned: { calls: calls.length, notes: notes.length, meetings: mtgs.length }, rows: rows.slice(0, 40), hidden });
  } catch (e) {
    return json({ error: String(e).slice(0, 300) }, 502);
  }
}

// /api/consultant-load?owners=<owner id,…>&from=YYYY-MM-DD&to=YYYY-MM-DD — meetings each owner hosts
// per UK day (by start time, cancelled left out), for the Liquidity tab (Adam, 8 Dec): how full the
// IC / PC diaries actually are next to the demand the leads create.
async function consultantLoad(url, env) {
  try {
    const API = "https://api.hubapi.com";
    const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
    const owners = (url.searchParams.get("owners") || "").split(",").filter((x) => /^\d+$/.test(x)).slice(0, 20);
    const from = url.searchParams.get("from"), to = url.searchParams.get("to");
    if (!owners.length || !/^\d{4}-\d{2}-\d{2}$/.test(from || "") || !/^\d{4}-\d{2}-\d{2}$/.test(to || "")) return json({ error: "owners, from and to (YYYY-MM-DD) are required" }, 400);
    const fromMs = Date.parse(`${from}T00:00:00Z`) - 3600e3, toMs = Date.parse(`${to}T23:59:59.999Z`);
    const day = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
    const days = {}, self = {}; let after, pages = 0, cancelled = 0;
    do {
      const j = await hsFetch(`${API}/crm/v3/objects/meetings/search`, { method: "POST", headers: H, body: JSON.stringify({
        filterGroups: [{ filters: [{ propertyName: "hubspot_owner_id", operator: "IN", values: owners },
          { propertyName: "hs_meeting_start_time", operator: "BETWEEN", value: String(fromMs), highValue: String(toMs) }] }],
        properties: ["hs_meeting_start_time", "hubspot_owner_id", "hs_meeting_outcome", "hs_meeting_source"], limit: 200, ...(after ? { after } : {}) }) });
      for (const m of j.results || []) {
        const p = m.properties || {}, oc = (p.hs_meeting_outcome || "").toUpperCase();
        if (oc === "CANCELED" || oc === "CANCELLED") { cancelled++; continue; }
        const d = day(p.hs_meeting_start_time);
        if (d < from || d > to) continue;
        const o = (days[d] ||= {}); o[p.hubspot_owner_id] = (o[p.hubspot_owner_id] || 0) + 1;
        if (p.hs_meeting_source === "MEETINGS_PUBLIC") self[d] = (self[d] || 0) + 1; // self-booked through a booking link
      }
      after = j.paging && j.paging.next && j.paging.next.after;
    } while (after && ++pages < 30);
    return json({ from, to, owners, days, self, cancelled, truncated: !!after });
  } catch (e) {
    return json({ error: String(e).slice(0, 300) }, 502);
  }
}

async function meetingsBooked(url, env) {
  try {
    const API = "https://api.hubapi.com";
    const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
    const from = url.searchParams.get("from"), to = url.searchParams.get("to");
    const after = url.searchParams.get("after");
    if (!from || !to) return json({ error: "from and to (YYYY-MM-DD) are required" }, 400);
    // UK dates: treat the range as whole days in Europe/London (BST offset is close enough at
    // day granularity — see the "is after" boundary gotcha documented for MRR Nov Sprint).
    const fromMs = Date.parse(`${from}T00:00:00+01:00`);
    const toMs = Date.parse(`${to}T23:59:59.999+01:00`);
    const body = {
      filterGroups: [{ filters: [
        { propertyName: "hs_meeting_source", operator: "EQ", value: "MEETINGS_PUBLIC" },
        { propertyName: "hs_createdate", operator: "BETWEEN", value: String(fromMs), highValue: String(toMs) },
      ] }],
      properties: MEETING_PROPS,
      sorts: [{ propertyName: "hs_createdate", direction: "DESCENDING" }],
      limit: 200,
    };
    if (after) body.after = after;
    const search = await hsFetch(`${API}/crm/v3/objects/meetings/search`, { method: "POST", headers: H, body: JSON.stringify(body) });
    const meetings = search.results || [];

    if (!ownerNameCache || Date.now() - ownerNameCacheAt > 3600e3) {
      ownerNameCache = await fetchOwnerNames(API, H);
      ownerNameCacheAt = Date.now();
    }
    const m2c = await batchAssociations(API, H, "meetings", "contacts", meetings.map((m) => m.id));
    const contactIds = [...new Set(Object.values(m2c).flat())];
    const contacts = await batchRead(API, H, "contacts", contactIds, MEETING_CONTACT_PROPS);

    const rows = meetings.map((m) => {
      const p = m.properties || {};
      const bookedMs = Date.parse(p.hs_createdate);
      const cids = m2c[m.id] || [];
      const linkId = p.hs_meeting_created_from_link_id || null;
      let slug = linkId ? MEETING_LINK_SLUGS[linkId] : null;
      if (!slug) {
        for (const cid of cids) {
          const c = contacts[cid] || {};
          const ev = c.recent_conversion_event_name || "";
          if (ev.startsWith("Meetings Link: ") && Math.abs(Date.parse(c.recent_conversion_date) - bookedMs) < 10 * 60e3) {
            slug = ev.slice("Meetings Link: ".length); break;
          }
        }
      }
      if (!slug) slug = linkId ? `Link #${linkId}` : "(no link recorded)";
      const people = cids.map((cid) => {
        const c = contacts[cid] || {};
        return { id: cid, name: [c.firstname, c.lastname].filter(Boolean).join(" ").trim() || c.email || `Contact ${cid}`, email: c.email || "" };
      });
      return {
        id: m.id,
        booked: p.hs_createdate,
        start: p.hs_meeting_start_time || null,
        outcome: p.hs_meeting_outcome || null,
        link: slug,
        linkId,
        owner: ownerNameCache[p.hubspot_owner_id] || (p.hubspot_owner_id ? `Owner ${p.hubspot_owner_id}` : "(unassigned)"),
        contacts: people,
        utmSource: p.utm_source_of_meeting || null,
        utmMedium: p.utm_medium_of_meeting || null,
        utmCampaign: p.utm_campaign_of_meeting || null,
      };
    });
    const next = search.paging && search.paging.next && search.paging.next.after;
    return json({ total: search.total ?? rows.length, rows, next: next || null }, 200);
  } catch (e) {
    return json({ error: String(e) }, 502);
  }
}

// ---------------------------------------------------------------------------------------------
// BTL calculator landing page report (/btl-calculator-page/) — www.getground.co.uk/
// btl-limited-company-calculator, the Company Google Ads landing page. Relaunched 6 Oct 2026
// (monorepo PR #1623: free-setup hero, instant tax calculator, Set up today -> checkout), then
// 7 Oct Set up today switched to app sign-up first (#1629). Compares the 4 weeks before the
// relaunch with the days since. Aggregates only — no contact-level data leaves the worker.
//
// Sources:
//   - Visits, clicks, calculator use, app sign-up landings and sign-ups: Mixpanel via BigQuery
//     (mixpanel_production.mp_master_event; may lag Mixpanel itself by up to a day).
//   - Form leads: HubSpot form submissions on this page (both forms the page has used).
//   - Plans bought: Core/Complete Plans deals (closed won) for form leads after they submitted,
//     and for app accounts created from this page's sign-up link (matched by contact user_id).
const BTL = {
  pagePath: "/btl-limited-company-calculator",
  launchIso: "2026-10-06T13:02:00Z",      // #1623 merged (14:02 BST)
  signupFirstIso: "2026-10-07T08:32:00Z", // #1629 merged (09:32 BST)
  // "Since" can start at the relaunch or at the lead forms going back on (#1694, 11:53 BST).
  periods: { forms: "2026-10-16T10:53:00Z", relaunch: "2026-10-06T13:02:00Z" },
  baselineStartIso: "2026-09-07T23:00:00Z", // 8 Sep 00:00 BST — 4 weeks before launch day
  // Both forms this page has embedded, so the old and new versions are counted alike.
  forms: {
    "e2ab0d60-3478-495c-bd6a-8ac066202cc2": "Set Up / Learn more form",
    "01c695d9-e896-4391-bcdf-1621b23e873d": "Old Calculate form",
  },
  plansPipeline: "1882997999",
  // The sign-up link Set up today sends people to (app login page with the Core Plan checkout as
  // the redirect). Matched both URL-encoded and decoded, since page_url may be stored either way.
  appLandingLikes: [
    "%app.getground.co.uk/%redirect=packs-and-plans%2Fcheckout%3Fplan_short_id%3DPL0000002%",
    "%app.getground.co.uk/%redirect=packs-and-plans/checkout?plan_short_id=PL0000002%",
  ],
};

// Button ids -> readable groups. Old ids are kept so the "before" period reads correctly.
function btlButtonGroup(id) {
  if (!id) return "Other";
  if (id.startsWith("btl_calc_landing_setup_today")) return "Set up today";
  if (id.startsWith("btl_calc_landing_learn_more")) return "Learn more (form)";
  if (id.startsWith("btl_calc_landing_calculator")) return "Calculate my tax savings";
  if (id.startsWith("btl_calc_landing_cta1")) return "Old: Set Up My Limited Company (form)";
  if (id.startsWith("btl_calc_landing_cta2")) return "Old: Calculate My Tax Savings (form)";
  if (id.startsWith("btl_calc_quiz") || id.startsWith("btl_calculator_quiz") || id.includes("see_my_tax")) return "Old: See My Tax Savings (quiz)";
  return "Header / footer / other";
}

const BTL_CACHE_VERSION = "v16-mp-sequential";

let _mpTimeCol = null; // detected once per warm worker
async function mpTimeExpr(env) {
  if (_mpTimeCol) return _mpTimeCol;
  const cols = await bqQuery(env, `SELECT column_name, data_type FROM \`${BQ_PROJECT}.mixpanel_production.INFORMATION_SCHEMA.COLUMNS\` WHERE table_name = 'mp_master_event'`);
  const byName = Object.fromEntries(cols.map((c) => [c.column_name, c.data_type]));
  const pick = ["time", "event_time", "timestamp", "mp_time"].find((n) => byName[n]);
  if (!pick) throw new Error(`mp_master_event: no time column found (columns: ${Object.keys(byName).join(", ")})`);
  const t = byName[pick];
  // Mixpanel exports time as TIMESTAMP, or as epoch seconds/millis in INT64 depending on the export.
  _mpTimeCol = t === "TIMESTAMP" ? `\`${pick}\``
    : t === "INT64" ? `IF(\`${pick}\` > 100000000000, TIMESTAMP_MILLIS(\`${pick}\`), TIMESTAMP_SECONDS(\`${pick}\`))`
    : `TIMESTAMP(\`${pick}\`)`;
  return _mpTimeCol;
}

function btlMixpanelSql(T) {
  const url = `COALESCE(JSON_VALUE(properties,'$.page_url'), JSON_VALUE(properties,'$."$current_url"'))`;
  const landing = BTL.appLandingLikes.map((l) => `${url} LIKE '${l}'`).join(" OR ");
  return `
WITH ev AS (
  SELECT ${T} AS ts, event_name, distinct_id, CAST(user_id AS STRING) AS user_id,
         ${url} AS url,
         JSON_VALUE(properties,'$.button_id') AS button_id,
         JSON_VALUE(properties,'$.page_section') AS section,
         JSON_VALUE(properties,'$.option_group') AS option_group,
         JSON_VALUE(properties,'$."$device_id"') AS device_id
  FROM \`${BQ_PROJECT}.mixpanel_production.mp_master_event\`
  WHERE ${T} >= TIMESTAMP('${BTL.baselineStartIso}')
),
page AS (SELECT * FROM ev WHERE url LIKE '%getground.co.uk${BTL.pagePath}%'),
landings AS (SELECT ts, distinct_id, device_id, user_id FROM ev WHERE ts >= TIMESTAMP('${BTL.launchIso}') AND (${landing})),
signups AS (
  SELECT DISTINCT e.ts, COALESCE(e.user_id, e.distinct_id) AS uid
  FROM (SELECT * FROM ev WHERE event_name IN ('user_creation_succeeded','web_session_user_creation_succeeded') AND ts >= TIMESTAMP('${BTL.launchIso}')) e
  JOIN landings l ON (e.distinct_id = l.distinct_id OR (e.device_id IS NOT NULL AND e.device_id = l.device_id))
  WHERE e.ts >= l.ts
)
SELECT 'daily' AS kind, CAST(DATE(ts,'Europe/London') AS STRING) AS d, CAST(NULL AS STRING) AS bucket, CAST(NULL AS STRING) AS section,
  COUNT(DISTINCT distinct_id) AS users, COUNTIF(event_name='page_viewed') AS events,
  COUNT(DISTINCT IF(event_name='option_selected' AND option_group='btl_tax_savings_calculator', distinct_id, NULL)) AS extra
FROM page GROUP BY d
UNION ALL
SELECT 'click', IF(ts >= TIMESTAMP('${BTL.launchIso}'),'after','before'), button_id, section,
  COUNT(DISTINCT distinct_id), COUNT(*), NULL
FROM page WHERE event_name='button_clicked' GROUP BY 2,3,4
UNION ALL
SELECT 'clickday', CAST(DATE(ts,'Europe/London') AS STRING), button_id, NULL, COUNT(DISTINCT distinct_id), COUNT(*), NULL
FROM page WHERE event_name='button_clicked' GROUP BY 2,3
UNION ALL
SELECT 'landing', CAST(DATE(ts,'Europe/London') AS STRING), NULL, NULL, COUNT(DISTINCT distinct_id), COUNT(*), NULL
FROM landings GROUP BY 2
UNION ALL
SELECT 'signup', CAST(DATE(ts,'Europe/London') AS STRING), uid, NULL, 1, 1, NULL FROM signups
UNION ALL
SELECT DISTINCT 'landinguid', NULL, user_id, NULL, 1, 1, NULL FROM landings WHERE user_id IS NOT NULL`;
}

async function btlWonStages(API, H) {
  const p = await hsFetch(`${API}/crm/v3/pipelines/deals/${BTL.plansPipeline}`, { headers: H });
  return new Set((p.stages || []).filter((s) => s.metadata && s.metadata.isClosed === "true" && Number(s.metadata.probability) === 1).map((s) => s.id));
}

async function btlPlansForContacts(API, H, contactSince, won) {
  // contactSince: { contactId: sinceMs } -> number of won Plans deals created after sinceMs
  const ids = Object.keys(contactSince);
  if (!ids.length) return [];
  const c2d = await batchAssociations(API, H, "contacts", "deals", ids);
  const dealIds = [...new Set(Object.values(c2d).flat())];
  const deals = await batchRead(API, H, "deals", dealIds, ["pipeline", "dealstage", "createdate", "amount"]);
  const out = [];
  for (const cid of ids) {
    for (const did of c2d[cid] || []) {
      const d = deals[did];
      if (!d || d.pipeline !== BTL.plansPipeline || !won.has(d.dealstage)) continue;
      const ms = Date.parse(d.createdate);
      if (ms >= contactSince[cid] - 3600e3) out.push({ ms, amount: Number(d.amount) || 0, contactId: cid, leadMs: contactSince[cid] });
    }
  }
  return out;
}

async function btlFormLeads(API, H) {
  const since = Date.parse(BTL.baselineStartIso);
  const subs = [];
  for (const [formId, name] of Object.entries(BTL.forms)) {
    let after = null;
    do {
      const j = await hsFetch(`${API}/form-integrations/v1/submissions/forms/${formId}?limit=50${after ? `&after=${after}` : ""}`, { headers: H });
      for (const r of j.results || []) {
        if (r.submittedAt < since) continue;
        if (!(r.pageUrl || "").includes(BTL.pagePath)) continue;
        const email = ((r.values || []).find((v) => v.name === "email") || {}).value;
        // Skip our own test submissions.
        if (email && !/@getground\.co\.uk$/i.test(email.trim())) subs.push({ formId, form: name, ms: r.submittedAt, email: email.toLowerCase().trim() });
      }
      after = j.paging && j.paging.next && j.paging.next.after;
      // Results come newest first; stop paging once a whole page is older than the window.
      if ((j.results || []).length && j.results[j.results.length - 1].submittedAt < since) after = null;
    } while (after);
  }
  return subs;
}

function londonDay(ms) {
  return new Date(ms).toLocaleDateString("en-CA", { timeZone: "Europe/London" });
}

// Live Mixpanel via the Raw Event Export API (EU residency), authenticated with a read-only
// service account (MIXPANEL_SA_USERNAME / MIXPANEL_SA_SECRET Pages secrets). Three small exports
// per refresh; with the 10-minute cache that stays well inside the export rate limit.
const MP_PROJECT_ID = "3987900"; // New Production
// The secrets were first saved in Cloudflare with a leading space in their names; accept both.
function mpCreds(env) {
  const user = env.MIXPANEL_SA_USERNAME || env[" MIXPANEL_SA_USERNAME"];
  const secret = env.MIXPANEL_SA_SECRET || env[" MIXPANEL_SA_SECRET"];
  return user && secret ? { user: String(user).trim(), secret: String(secret).trim() } : null;
}
async function mpExport(env, { from, to, events, where }, attempt = 0) {
  const q = new URLSearchParams({ project_id: MP_PROJECT_ID, from_date: from, to_date: to });
  if (events) q.set("event", JSON.stringify(events));
  if (where) q.set("where", where);
  const r = await fetch(`https://data-eu.mixpanel.com/api/2.0/export?${q}`, {
    headers: { Authorization: "Basic " + btoa(`${mpCreds(env).user}:${mpCreds(env).secret}`), Accept: "text/plain" },
  });
  const text = await r.text();
  // Raw export allows ~3 queries/second and 60/hour; a short wait covers the per-second limit.
  if (r.status === 429 && attempt < 2) {
    await new Promise((res) => setTimeout(res, 2000 * (attempt + 1)));
    return mpExport(env, { from, to, events, where }, attempt + 1);
  }
  if (!r.ok) throw new Error(`Mixpanel export ${r.status}: ${text.slice(0, 200)}`);
  return text.split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

// Re-downloading every raw event since 8 Sep on each refresh got slow enough that the report
// never loaded (22 Oct). Days up to last Sunday are downloaded once and kept in the cache,
// trimmed to the properties the report reads; only the current week is fetched fresh.
const MP_KEEP = ["time", "distinct_id", "$device_id", "$user_id", "button_id", "page_section", "option_group"];
const addDay = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
async function mpExportCached(env, origin, opts) {
  const keep = opts.keep || MP_KEEP;
  const slim = (rows) => rows.map((e) => ({ event: e.event, properties: Object.fromEntries(keep.filter((k) => e.properties[k] !== undefined).map((k) => [k, e.properties[k]])) }));
  const today = opts.to;
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
  const lastSunday = addDay(today, -(dow || 7));
  const parts = [];
  // One request at a time: running them together hit Mixpanel's 3/second limit (22 Oct).
  if (opts.from <= lastSunday) {
    const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(JSON.stringify(opts.keep ? [opts.events, opts.where, keep] : [opts.events, opts.where, MP_KEEP])));
    const h = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const key = new Request(`${origin}/__cache/mp-export/${h}/${opts.from}_${lastSunday}`);
    const hit = await caches.default.match(key);
    if (hit) parts.push(await hit.json());
    else {
      const rows = slim(await mpExport(env, { ...opts, to: lastSunday }));
      await caches.default.put(key, new Response(JSON.stringify(rows), { headers: { "Content-Type": "application/json", "Cache-Control": "max-age=1209600" } }));
      parts.push(rows);
    }
  }
  const liveFrom = opts.from > lastSunday ? opts.from : addDay(lastSunday, 1);
  parts.push(slim(await mpExport(env, { ...opts, from: liveFrom })));
  return parts.flat();
}

async function btlMixpanelLive(env, out, launchMs, sinceMs, origin) {
  const today = londonDay(Date.now());
  const sinceDay = londonDay(sinceMs);
  // Raw export doesn't resolve identity: the landing is recorded against the anonymous
  // $device_id, the account creation against $user_id only. Events after sign-up on the
  // checkout path carry both, so use them to map device -> user.
  const page = await mpExportCached(env, origin, {
    from: londonDay(Date.parse(BTL.baselineStartIso) + 3600e3), to: today,
    where: `defined(properties["$current_url"]) and "getground.co.uk${BTL.pagePath}" in properties["$current_url"]`,
  });
  const landingEvents = await mpExportCached(env, origin, {
    from: sinceDay, to: today, events: ["page_viewed"],
    where: `defined(properties["$current_url"]) and "app.getground.co.uk/" in properties["$current_url"] and "plan_short_id" in properties["$current_url"] and "redirect=packs-and-plans" in properties["$current_url"]`,
  });
  const creations = await mpExportCached(env, origin, { from: sinceDay, to: today, events: ["user_creation_succeeded", "web_session_user_creation_succeeded"] });
  const linking = await mpExportCached(env, origin, {
    from: sinceDay, to: today,
    where: `defined(properties["$device_id"]) and defined(properties["$user_id"]) and defined(properties["$current_url"]) and "app.getground.co.uk/" in properties["$current_url"] and "packs-and-plans" in properties["$current_url"]`,
  });

  const ms = (e) => (e.properties.time || 0) * 1000;
  const days = {};
  const uniq = (d, k) => (days[d][k] = days[d][k] || new Set());
  const clicks = {};
  for (const e of page) {
    const p = e.properties, t = ms(e), d = londonDay(t);
    days[d] = days[d] || { pageViews: 0 };
    uniq(d, "visitors").add(p.distinct_id);
    if (e.event === "page_viewed") days[d].pageViews++;
    if (e.event === "option_selected" && p.option_group === "btl_tax_savings_calculator") uniq(d, "calc").add(p.distinct_id);
    if (e.event === "button_clicked") {
      const period = t < launchMs ? "before" : t >= sinceMs ? "after" : null;
      if (!period) continue; // between the relaunch and a later "since" start
      const k = `${btlButtonGroup(p.button_id)}|${p.page_section || "—"}`;
      clicks[k] = clicks[k] || { group: btlButtonGroup(p.button_id), section: p.page_section || "—", beforeSet: new Set(), afterSet: new Set(), beforeClicks: 0, afterClicks: 0 };
      clicks[k][`${period}Set`].add(p.distinct_id);
      clicks[k][`${period}Clicks`]++;
    }
  }
  out.daily = Object.keys(days).sort().map((d) => ({ date: d, visitors: days[d].visitors.size, pageViews: days[d].pageViews, calculatorUsers: days[d].calc ? days[d].calc.size : 0 }));
  out.clicks = Object.values(clicks).map((c) => ({ group: c.group, section: c.section, before: c.beforeSet.size, after: c.afterSet.size, beforeClicks: c.beforeClicks, afterClicks: c.afterClicks }))
    .sort((a, b) => (b.after + b.before) - (a.after + a.before));

  // Sign-ups: an account created (normal or web-session upgrade) by a device/user that landed
  // on this page's sign-up link, after that landing.
  const firstLanding = {};
  const landDays = {}, landUids = new Set();
  for (const e of landingEvents) {
    const p = e.properties, t = ms(e);
    if (t < sinceMs) continue;
    for (const id of [p.$device_id, p.$user_id].filter(Boolean)) firstLanding[id] = Math.min(firstLanding[id] ?? Infinity, t);
    const d = londonDay(t);
    (landDays[d] = landDays[d] || new Set()).add(p.$device_id || p.distinct_id);
    if (p.$user_id) landUids.add(String(p.$user_id));
  }
  out.signupLandings = Object.keys(landDays).sort().map((d) => ({ date: d, users: landDays[d].size, userIds: [] }));
  if (out.signupLandings.length) out.signupLandings[0].userIds = [...landUids];
  // user id -> earliest landing by any device that user was later seen on
  const userFirstLanding = {};
  for (const e of linking) {
    const p = e.properties, dev = p.$device_id, uid = String(p.$user_id);
    if (firstLanding[dev] !== undefined) userFirstLanding[uid] = Math.min(userFirstLanding[uid] ?? Infinity, firstLanding[dev]);
  }
  for (const uid of Object.keys(userFirstLanding)) landUids.add(uid);
  if (out.signupLandings.length) out.signupLandings[0].userIds = [...landUids];
  const signed = {}, signDaily = {};
  for (const e of creations) {
    const p = e.properties, t = ms(e);
    const first = Math.min(firstLanding[p.$device_id] ?? Infinity, firstLanding[p.$user_id] ?? Infinity, userFirstLanding[String(p.$user_id)] ?? Infinity);
    if (!(t >= first)) continue;
    const uid = String(p.$user_id || p.distinct_id);
    if (!signed[uid]) { signed[uid] = t; const d = londonDay(t); signDaily[d] = (signDaily[d] || 0) + 1; }
  }
  out.signups = { total: Object.keys(signed).length, daily: signDaily, userIds: Object.keys(signed).filter((u) => /^\d+$/.test(u)), plans: 0 };
  // Accounts seen after a landing on this page's link, for HubSpot to confirm as new sign-ups
  // (the app doesn't always send its account-created event to Mixpanel).
  out._linkedUsers = userFirstLanding;
  out.mixpanelLive = true;
}

async function btlCalcReport(url, env, ctx) {
  const cache = caches.default;
  // Versioned so a deploy that changes the response shape never serves a stale cached copy —
  // bump BTL_CACHE_VERSION whenever btlCalcReport's output changes.
  const sinceKey = BTL.periods[url.searchParams.get("since")] ? url.searchParams.get("since") : "forms";
  const cacheKey = new Request(`${url.origin}/__cache/btl-calc-${BTL_CACHE_VERSION}-${sinceKey}`);
  if (url.searchParams.get("refresh") !== "1") {
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  }
  const API = "https://api.hubapi.com";
  const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
  const nowMs = Date.now();
  const launchMs = Date.parse(BTL.launchIso), baseMs = Date.parse(BTL.baselineStartIso);
  const sinceMs = Date.parse(BTL.periods[sinceKey]);
  const out = {
    page: `https://www.getground.co.uk${BTL.pagePath}`,
    launchIso: BTL.launchIso, signupFirstIso: BTL.signupFirstIso, baselineStartIso: BTL.baselineStartIso,
    since: sinceKey, sinceIso: BTL.periods[sinceKey], periods: BTL.periods,
    generatedAt: new Date(nowMs).toISOString(),
    days: { before: (launchMs - baseMs) / 864e5, after: (nowMs - sinceMs) / 864e5 },
    errors: {},
  };

  let won = null;
  try { won = await btlWonStages(API, H); } catch (e) { out.errors.plans = String(e); }

  // --- HubSpot: form leads and the plans they went on to buy
  try {
    const subs = await btlFormLeads(API, H);
    const firstByEmail = {};
    for (const s of subs.sort((a, b) => a.ms - b.ms)) if (!firstByEmail[s.email]) firstByEmail[s.email] = s;
    const daily = {};
    for (const s of subs) {
      const d = londonDay(s.ms);
      daily[d] = daily[d] || { submissions: 0 };
      daily[d].submissions++;
    }
    out.formLeads = {
      daily,
      byForm: Object.values(BTL.forms).map((f) => ({
        form: f,
        before: subs.filter((s) => s.form === f && s.ms < launchMs).length,
        after: subs.filter((s) => s.form === f && s.ms >= sinceMs).length,
      })),
      people: {
        before: Object.values(firstByEmail).filter((s) => s.ms < launchMs).length,
        after: Object.values(firstByEmail).filter((s) => s.ms >= sinceMs).length,
      },
    };
    if (won) {
      const emails = Object.keys(firstByEmail);
      const contactSince = {};
      for (const c of chunk(emails, 100)) {
        const j = await hsFetch(`${API}/crm/v3/objects/contacts/batch/read`, {
          method: "POST", headers: H,
          body: JSON.stringify({ idProperty: "email", inputs: c.map((id) => ({ id })), properties: ["email"] }),
        });
        for (const r of j.results || []) contactSince[r.id] = firstByEmail[(r.properties.email || "").toLowerCase()].ms;
      }
      const plans = await btlPlansForContacts(API, H, contactSince, won);
      // Attribute each plan to when the person became a lead on this page, not when they bought,
      // so an old-page lead buying after the relaunch doesn't count as a relaunch result.
      out.formLeads.plans = {
        before: new Set(plans.filter((p) => p.leadMs < launchMs).map((p) => p.contactId)).size,
        after: new Set(plans.filter((p) => p.leadMs >= sinceMs).map((p) => p.contactId)).size,
      };
    }
  } catch (e) { out.errors.formLeads = String(e); }

  // Which Mixpanel source this deployment can use — presence only, never values.
  out.mixpanelSource = {
    serviceAccount: Boolean(mpCreds(env)),
    usernameSet: Boolean(env.MIXPANEL_SA_USERNAME || env[" MIXPANEL_SA_USERNAME"]),
    secretSet: Boolean(env.MIXPANEL_SA_SECRET || env[" MIXPANEL_SA_SECRET"]),
    bigQuery: Boolean(env.GCP_SA_EMAIL && env.GCP_SA_PRIVATE_KEY),
  };
  // --- Mixpanel: live via service account if configured, else BigQuery, else the snapshot
  if (mpCreds(env)) {
    // Keep the last good Mixpanel result so a refused export (rate limit) shows slightly older
    // numbers, labelled, instead of an error.
    const lastGoodKey = new Request(`${url.origin}/__cache/btl-mp-last-good-${BTL_CACHE_VERSION}-${sinceKey}`);
    const MP_FIELDS = ["daily", "clicks", "signupLandings", "signups", "_linkedUsers"];
    try {
      await btlMixpanelLive(env, out, launchMs, sinceMs, url.origin);
      const keep = Object.fromEntries(MP_FIELDS.map((k) => [k, out[k]]));
      keep.at = out.generatedAt;
      await cache.put(lastGoodKey, new Response(JSON.stringify(keep), { headers: { "Content-Type": "application/json", "Cache-Control": "max-age=604800" } }));
    } catch (e) {
      const hit = await cache.match(lastGoodKey);
      if (hit) {
        const keep = await hit.json();
        for (const k of MP_FIELDS) out[k] = keep[k];
        out.mixpanelStaleAt = keep.at;
      } else out.errors.mixpanel = String(e);
    }
  } else if (!env.GCP_SA_EMAIL || !env.GCP_SA_PRIVATE_KEY) {
    // No warehouse access on this Pages project yet: fall back to a Mixpanel snapshot pulled by
    // hand (btl-calculator-page/mixpanel-snapshot.json), clearly labelled as such on the page.
    try {
      const r = await env.ASSETS.fetch(new Request(`${url.origin}/btl-calculator-page/mixpanel-snapshot.json`));
      if (!r.ok) throw new Error(`snapshot ${r.status}`);
      const snap = await r.json();
      out.mixpanelSnapshotAt = snap.snapshotAt;
      out.daily = snap.daily;
      const clicks = {};
      for (const c of snap.clicks) {
        const g = btlButtonGroup(c.buttonId);
        const k = `${g}|${c.section || "—"}`;
        clicks[k] = clicks[k] || { group: g, section: c.section || "—", before: 0, after: 0, beforeClicks: 0, afterClicks: 0 };
        clicks[k][c.period] += c.users;
        clicks[k][`${c.period}Clicks`] += c.clicks;
      }
      out.clicks = Object.values(clicks).sort((a, b) => (b.after + b.before) - (a.after + a.before));
      // Snapshot click ranges are whole London days, so rate them over those days.
      const [bFrom, bTo] = snap.beforeRange.split("..");
      const aFrom = snap.afterRange.split("..")[0];
      out.clickDays = {
        before: (Date.parse(bTo) - Date.parse(bFrom)) / 864e5 + 1,
        after: (Date.parse(snap.snapshotAt) - Date.parse(`${aFrom}T00:00:00+01:00`)) / 864e5,
      };
      out.signupLandings = snap.signupLandings;
      out.signups = snap.signups;
    } catch (e) {
      out.errors.mixpanel = `BigQuery service account not configured, and no snapshot available (${e})`;
    }
  } else {
    try {
      const rows = await bqQuery(env, btlMixpanelSql(await mpTimeExpr(env)));
      const num = (v) => Number(v) || 0;
      out.daily = rows.filter((r) => r.kind === "daily").map((r) => ({ date: r.d, visitors: num(r.users), pageViews: num(r.events), calculatorUsers: num(r.extra) })).sort((a, b) => a.date.localeCompare(b.date));
      const clicks = {};
      for (const r of rows.filter((x) => x.kind === "click")) {
        const k = `${btlButtonGroup(r.bucket)}|${r.section || "—"}`;
        clicks[k] = clicks[k] || { group: btlButtonGroup(r.bucket), section: r.section || "—", before: 0, after: 0, beforeClicks: 0, afterClicks: 0 };
        clicks[k][r.d] += num(r.users);
        clicks[k][`${r.d}Clicks`] += num(r.events);
      }
      out.clicks = Object.values(clicks).sort((a, b) => (b.after + b.before) - (a.after + a.before));
      const clickDaily = {};
      for (const r of rows.filter((x) => x.kind === "clickday")) {
        const g = btlButtonGroup(r.bucket);
        clickDaily[r.d] = clickDaily[r.d] || {};
        clickDaily[r.d][g] = (clickDaily[r.d][g] || 0) + num(r.users);
      }
      out.clickDaily = clickDaily;
      out.signupLandings = rows.filter((r) => r.kind === "landing").map((r) => ({ date: r.d, users: num(r.users) }));
      const signupRows = rows.filter((r) => r.kind === "signup");
      const signupUids = [...new Set(signupRows.map((r) => r.bucket).filter((u) => /^\d+$/.test(u || "")))];
      const signupDaily = {};
      for (const r of signupRows) signupDaily[r.d] = (signupDaily[r.d] || 0) + 1;
      out.signups = { total: new Set(signupRows.map((r) => r.bucket)).size, daily: signupDaily, userIds: signupUids };
      out.signupLandings.push({ date: null, users: 0, userIds: rows.filter((r) => r.kind === "landinguid").map((r) => r.bucket) });
    } catch (e) { out.errors.mixpanel = String(e); }
  }

  // Confirm sign-ups Mixpanel missed: a user seen after landing on this page's sign-up link
  // whose HubSpot contact was created after that landing (excludes existing accounts logging in).
  try {
    const linked = out._linkedUsers || {};
    delete out._linkedUsers;
    const known = new Set((out.signups && out.signups.userIds) || []);
    const candidates = Object.keys(linked).filter((u) => /^\d+$/.test(u) && !known.has(u));
    for (const c of chunk(candidates, 100)) {
      const j = await hsFetch(`${API}/crm/v3/objects/contacts/search`, {
        method: "POST", headers: H,
        body: JSON.stringify({ filterGroups: [{ filters: [{ propertyName: "user_id", operator: "IN", values: c }] }], properties: ["user_id", "createdate"], limit: 100 }),
      });
      for (const r of j.results || []) {
        const uid = r.properties.user_id, created = Date.parse(r.properties.createdate);
        if (created >= linked[uid] - 5 * 60e3) {
          out.signups.userIds.push(uid);
          out.signups.total++;
          const d = londonDay(created);
          out.signups.daily[d] = (out.signups.daily[d] || 0) + 1;
        }
      }
    }
  } catch (e) { out.errors.signupConfirm = String(e); }

  // Funnel people: app user ids -> HubSpot contacts (name, or email if no name) so each step
  // lists who it was, same as the campaign cards' contact hovers.
  try {
    const landedUids = [...new Set((out.signupLandings || []).flatMap((l) => l.userIds || []))];
    const signedUids = (out.signups && out.signups.userIds) || [];
    const allUids = [...new Set([...landedUids, ...signedUids])];
    const uidToContact = {};
    for (const c of chunk(allUids, 100)) {
      const j = await hsFetch(`${API}/crm/v3/objects/contacts/search`, {
        method: "POST", headers: H,
        body: JSON.stringify({ filterGroups: [{ filters: [{ propertyName: "user_id", operator: "IN", values: c }] }], properties: ["user_id", "firstname", "lastname", "email"], limit: 100 }),
      });
      for (const r of j.results || []) {
        const p = r.properties;
        uidToContact[p.user_id] = { id: r.id, name: [p.firstname, p.lastname].filter(Boolean).join(" ").trim() || p.email || null };
      }
    }
    const person = (uid) => ({ userId: uid, contactId: uidToContact[uid] ? uidToContact[uid].id : null, name: uidToContact[uid] ? uidToContact[uid].name : null });
    out.funnelPeople = { landed: landedUids.map(person), signedUp: signedUids.map(person), boughtPlan: [] };
    if (won && out.signups) {
      const since = {};
      for (const p of out.funnelPeople.signedUp) if (p.contactId) since[p.contactId] = sinceMs;
      const c2d = Object.keys(since).length ? await batchAssociations(API, H, "contacts", "deals", Object.keys(since)) : {};
      const deals = await batchRead(API, H, "deals", [...new Set(Object.values(c2d).flat())], ["pipeline", "dealstage", "createdate"]);
      for (const p of out.funnelPeople.signedUp) {
        const bought = (c2d[p.contactId] || []).some((did) => { const d = deals[did]; return d && d.pipeline === BTL.plansPipeline && won.has(d.dealstage) && Date.parse(d.createdate) >= sinceMs - 3600e3; });
        if (bought) out.funnelPeople.boughtPlan.push(p);
      }
      out.signups.plans = out.funnelPeople.boughtPlan.length;
    }
  } catch (e) { out.errors.funnelPeople = String(e); }

  const res = json(out, 200);
  // Don't keep an errored result for 10 minutes — the next load should retry straight away.
  if (Object.keys(out.errors).length) return res;
  res.headers.set("Cache-Control", "max-age=600");
  if (ctx && ctx.waitUntil) ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}

// ---------------------------------------------------------------------------------------------
// ChatGPT ads – Ltd company report (/chatgpt-ltd-company/). Ads (utm_source=chatgpt,
// utm_campaign=ltd_company; an early test used chatgpt_LTDads) first pointed at /company, which
// redirects to /features/limited-company-set-up and drops the query string; the ad link was then
// switched to /features/limited-company-set-up directly. Mixpanel keeps UTMs as super
// properties, so every event from these visitors carries them even after the redirect.
const CHATGPT = {
  startDay: "2026-10-05",
  campaigns: ["ltd_company", "chatgpt_LTDads"],
  directLanding: "/features/limited-company-set-up",
};
const CHATGPT_CACHE_VERSION = "v2-counts";

function urlPath(u) {
  try { return new URL(u).pathname.replace(/\/$/, "") || "/"; } catch (_) { return "(unknown)"; }
}

async function chatgptLtdReport(url, env, ctx) {
  const cache = caches.default;
  const cacheKey = new Request(`${url.origin}/__cache/chatgpt-ltd-${CHATGPT_CACHE_VERSION}`);
  if (url.searchParams.get("refresh") !== "1") {
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  }
  const API = "https://api.hubapi.com";
  const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
  const today = londonDay(Date.now());
  const out = { campaigns: CHATGPT.campaigns, startDay: CHATGPT.startDay, generatedAt: new Date().toISOString(), errors: {} };
  if (!mpCreds(env)) { out.errors.mixpanel = "Mixpanel service account not configured"; return json(out, 200); }

  const campaignWhere = CHATGPT.campaigns.map((c) => `properties["utm_campaign"] == "${c}"`).join(" or ");
  try {
    const events = await mpExport(env, {
      from: CHATGPT.startDay, to: today,
      where: `properties["utm_source"] == "chatgpt" and (${campaignWhere})`,
    });
    const ms = (e) => (e.properties.time || 0) * 1000;
    events.sort((a, b) => ms(a) - ms(b));
    const web = events.filter((e) => (e.properties.$current_url || "").includes("www.getground.co.uk"));

    // Link switch: first ad visit that landed on the direct URL with the UTMs still in it.
    const firstDirect = web.find((e) => e.event === "page_viewed" && (e.properties.$current_url || "").includes(`${CHATGPT.directLanding}?`) && (e.properties.$current_url || "").includes("utm_source=chatgpt"));
    const switchMs = firstDirect ? ms(firstDirect) : null;
    out.switchIso = switchMs ? new Date(switchMs).toISOString() : null;
    const period = (t) => (switchMs && t >= switchMs ? "after" : "before");

    const days = {}, landings = {}, pages = {}, buttons = {}, firstSeen = {};
    for (const e of web) {
      const p = e.properties, t = ms(e), d = londonDay(t), who = p.distinct_id;
      days[d] = days[d] || { visitors: new Set(), pageViews: 0 };
      days[d].visitors.add(who);
      if (e.event === "page_viewed") {
        days[d].pageViews++;
        const path = urlPath(p.$current_url);
        if (!firstSeen[who]) {
          firstSeen[who] = t;
          const k = `${period(t)}|${path}`;
          landings[k] = (landings[k] || 0) + 1;
        }
        pages[path] = pages[path] || { before: new Set(), after: new Set(), views: 0 };
        pages[path][period(t)].add(who);
        pages[path].views++;
      }
      if (e.event === "button_clicked") {
        const label = (p.button_text || p.button_id || "(unlabelled)").trim();
        const k = `${label}|${urlPath(p.$current_url)}`;
        buttons[k] = buttons[k] || { label, page: urlPath(p.$current_url), before: new Set(), after: new Set(), clicks: 0 };
        buttons[k][period(t)].add(who);
        buttons[k].clicks++;
      }
    }
    out.daily = Object.keys(days).sort().map((d) => ({ date: d, visitors: days[d].visitors.size, pageViews: days[d].pageViews }));
    const visitors = { before: new Set(), after: new Set() };
    for (const [who, t] of Object.entries(firstSeen)) visitors[period(t)].add(who);
    out.visitors = { before: visitors.before.size, after: visitors.after.size };
    out.landings = Object.entries(landings).map(([k, n]) => { const [p, path] = k.split("|"); return { period: p, path, visitors: n }; }).sort((a, b) => b.visitors - a.visitors);
    out.pages = Object.entries(pages).map(([path, v]) => ({ path, before: v.before.size, after: v.after.size, views: v.views })).sort((a, b) => b.views - a.views).slice(0, 15);
    out.buttons = Object.values(buttons).map((b) => ({ label: b.label, page: b.page, before: b.before.size, after: b.after.size, clicks: b.clicks })).sort((a, b) => b.clicks - a.clicks).slice(0, 15);

    // App sign-ups: links into the app carry the UTMs (e.g. BTL calculator page "Set up today"),
    // so app events from these visitors carry utm_source=chatgpt too. Link device -> user via
    // app events carrying both ids, and confirm the account is new in HubSpot.
    const app = events.filter((e) => (e.properties.$current_url || "").includes("app.getground.co.uk"));
    const firstApp = {};
    for (const e of app) {
      const p = e.properties;
      for (const id of [p.$device_id, p.$user_id].filter(Boolean)) firstApp[String(id)] = Math.min(firstApp[String(id)] ?? Infinity, ms(e));
    }
    out.appVisitors = new Set(app.map((e) => e.properties.$device_id || e.properties.distinct_id)).size;
    const userIds = new Set(app.map((e) => e.properties.$user_id).filter(Boolean).map(String));
    const created = await mpExport(env, { from: CHATGPT.startDay, to: today, events: ["user_creation_succeeded", "web_session_user_creation_succeeded"] });
    for (const e of created) {
      const p = e.properties;
      if (firstApp[p.$device_id] !== undefined && p.$user_id) userIds.add(String(p.$user_id));
    }
    const people = [];
    for (const c of chunk([...userIds].filter((u) => /^\d+$/.test(u)), 100)) {
      const j = await hsFetch(`${API}/crm/v3/objects/contacts/search`, {
        method: "POST", headers: H,
        body: JSON.stringify({ filterGroups: [{ filters: [{ propertyName: "user_id", operator: "IN", values: c }] }], properties: ["user_id", "firstname", "lastname", "email", "createdate"], limit: 100 }),
      });
      for (const r of j.results || []) {
        const p = r.properties, first = firstApp[p.user_id] ?? Math.min(...Object.values(firstApp));
        if (Date.parse(p.createdate) >= Date.parse(`${CHATGPT.startDay}T00:00:00+01:00`) && Date.parse(p.createdate) >= first - 5 * 60e3) {
          people.push({ contactId: r.id, userId: p.user_id, name: [p.firstname, p.lastname].filter(Boolean).join(" ").trim() || p.email || null, createdMs: Date.parse(p.createdate) });
        }
      }
    }
    out.signups = { total: people.length, before: people.filter((x) => period(x.createdMs) === "before").length, after: people.filter((x) => period(x.createdMs) === "after").length, people };
    // Plans bought by those accounts
    const won = await btlWonStages(API, H);
    const c2d = people.length ? await batchAssociations(API, H, "contacts", "deals", people.map((x) => x.contactId)) : {};
    const deals = await batchRead(API, H, "deals", [...new Set(Object.values(c2d).flat())], ["pipeline", "dealstage", "createdate"]);
    out.plans = { people: people.filter((x) => (c2d[x.contactId] || []).some((id) => { const d = deals[id]; return d && d.pipeline === BTL.plansPipeline && won.has(d.dealstage) && Date.parse(d.createdate) >= x.createdMs - 3600e3; })) };
    out.plans.total = out.plans.people.length;
  } catch (e) { out.errors.mixpanel = String(e); }

  // Meetings booked with these UTMs. The formation page's "Talk to our team" link doesn't pass
  // UTMs yet, so this stays 0 until it does; clicks on it are counted above as the intent signal.
  try {
    const since = Date.parse(`${CHATGPT.startDay}T00:00:00+01:00`);
    const j = await hsFetch(`${API}/crm/v3/objects/meetings/search`, {
      method: "POST", headers: H,
      body: JSON.stringify({
        filterGroups: CHATGPT.campaigns.map((c) => ({ filters: [
          { propertyName: "utm_source_of_meeting", operator: "EQ", value: "chatgpt" },
          { propertyName: "utm_campaign_of_meeting", operator: "EQ", value: c },
          { propertyName: "hs_createdate", operator: "GTE", value: String(since) },
        ] })),
        properties: ["hs_createdate", "hs_meeting_outcome"], limit: 100,
      }),
    });
    const meetings = j.results || [];
    const m2c = meetings.length ? await batchAssociations(API, H, "meetings", "contacts", meetings.map((m) => m.id)) : {};
    const cids = [...new Set(Object.values(m2c).flat())];
    const contacts = await batchRead(API, H, "contacts", cids, ["firstname", "lastname", "email"]);
    out.meetings = {
      total: meetings.length,
      people: cids.map((id) => ({ contactId: id, name: [contacts[id] && contacts[id].firstname, contacts[id] && contacts[id].lastname].filter(Boolean).join(" ").trim() || (contacts[id] && contacts[id].email) || null })),
    };
  } catch (e) { out.errors.meetings = String(e); }

  const res = json(out, 200);
  if (Object.keys(out.errors).length) return res;
  res.headers.set("Cache-Control", "max-age=600");
  if (ctx && ctx.waitUntil) ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}

// ---------------------------------------------------------------------------------------------
// Black Friday pages report (/black-friday-pages/) — www.getground.co.uk/black-friday and
// /black-friday/cost-comparison. Funnel per page and per traffic source:
//   visitors (Mixpanel, consenting only) → clicked "Book a call" / "Claim online" →
//   meetings booked (HubSpot) → plans bought.
// Sources come from the visitor's UTMs (Mixpanel keeps them for the whole visit), else the
// referrer. "Site banner" = clicked the sitewide banner (button_id black_friday_banner) within
// 30 minutes before reaching the page; that wins over older UTMs.
// Meetings: the pages' booking buttons open the plan-ics link with utm_medium black_friday_page
// or bf_cost_comparison, plus the visitor's own utm_source / utm_campaign (utm_source "website"
// when they had none), so HubSpot's "UTM … of meeting" tells page and source apart.
// The "Claim online" path goes to app checkout with promo_code=BF26CORE50 in the URL; app events
// carrying the code are counted from any page that links with it, not only these two.
const BF_PAGES = {
  startDay: "2026-10-15",
  promoCode: "BF26CORE50",
  pages: [
    { key: "main", path: "/black-friday", label: "Black Friday page", utmMedium: "black_friday_page" },
    { key: "calc", path: "/black-friday/cost-comparison", label: "Cost comparison (calculator)", utmMedium: "bf_cost_comparison" },
  ],
  bannerButton: "black_friday_banner",
  // Meetings booked straight from the BF emails' own link (not via the page), shown for context.
  emailCampaigns: ["bf_reengage_1126", "bf"],
  // One-off WhatsApp send via Twilio (30 Nov 2026, 10:00 UK) to 2,000 BF reengage contacts, with a
  // "Book a free review" button to the plan-ics link tagged utm_source=whatsapp,
  // utm_medium=twilio_whatsapp, utm_campaign=bf26. Meetings are found live by that utm_medium.
  // The worker has no Twilio access, so the send figures are a hand-copied snapshot from the Twilio
  // API (aggregates only — this repo is public). Delivered includes read.
  whatsapp: {
    utmMedium: "twilio_whatsapp",
    sentAt: "2026-11-30T10:00:00Z",
    asOf: "2026-12-01",
    sent: 1997, delivered: 1704, read: 1038, awaitingReceipt: 80,
    undelivered: 213, notOnWhatsApp: 165, heldByMeta: 50,
    repliers: 22, costUsd: 108.05,
  },
};
const BF_CACHE_VERSION = "v2";
const BF_KEEP = ["time", "distinct_id", "$current_url", "$referrer", "$initial_referrer", "utm_source", "utm_medium", "utm_campaign", "button_id", "$user_id", "$device_id"];

function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (_) { return ""; } }

// [source, detail] for a visitor, from the properties on their first event on the page.
function bfSource(p) {
  const s = String(p.utm_source || "").toLowerCase(), m = String(p.utm_medium || "").toLowerCase(), c = p.utm_campaign || "";
  const ref = hostOf(p.$referrer) || hostOf(p.$initial_referrer);
  if (s || m) {
    if (s === "webinar" || (m === "qr" && s !== "direct_mail")) return ["Webinar QR code", c || null];
    if (s === "direct_mail" || m === "offline") return ["Direct mail QR code", c || null];
    if (/email|hubspot/.test(`${s} ${m}`)) return ["Email", c || null];
    if (/facebook|meta|^ig$|instagram/.test(s) || m === "paid social") return ["Paid social (Meta)", c || null];
    if (/cpc|paid_search|ppc/.test(m) || s === "google" || s === "chatgpt") return ["Paid search", [s, c].filter(Boolean).join(" · ") || null];
    return ["Other tagged link", [s, m, c].filter(Boolean).join(" · ")];
  }
  if (/facebook|instagram/.test(ref)) return ["Facebook / Instagram (untagged)", ref];
  if (/google|bing|duckduckgo|yahoo|ecosia/.test(ref)) return ["Search (organic)", ref];
  if (/getground\.co\.uk$/.test(ref)) return ["Other link on our site", null];
  if (ref) return ["Other website", ref];
  return ["Direct / unknown", null];
}
// Meetings only carry utm_source + utm_campaign from the visitor ("website" = no tags).
function bfMeetingSource(src) {
  const s = String(src || "").toLowerCase();
  if (!s || s === "website") return "Website / untagged (banner, search, direct)";
  return bfSource({ utm_source: s, utm_medium: s === "webinar" ? "qr" : "" })[0];
}
function bfButtonKind(id) {
  const b = String(id || "");
  if (/book|talk_to_team|consultation/.test(b) && !/learn_more/.test(b)) return "book";
  if (/claim/.test(b)) return "claim";
  return null;
}

async function bfPagesReport(url, env, ctx) {
  const cache = caches.default;
  const cacheKey = new Request(`${url.origin}/__cache/bf-pages-${BF_CACHE_VERSION}`);
  if (url.searchParams.get("refresh") !== "1") {
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  }
  const API = "https://api.hubapi.com";
  const H = { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" };
  const today = londonDay(Date.now());
  const out = { startDay: BF_PAGES.startDay, whatsapp: BF_PAGES.whatsapp, pages: BF_PAGES.pages.map((p) => ({ key: p.key, path: p.path, label: p.label, utmMedium: p.utmMedium })), generatedAt: new Date().toISOString(), errors: {} };
  const ms = (e) => (e.properties.time || 0) * 1000;
  const pageOf = (u) => {
    let path; try { path = new URL(u).pathname.replace(/\/$/, ""); } catch (_) { return null; }
    return BF_PAGES.pages.find((p) => p.path === path) || null;
  };

  if (!mpCreds(env)) out.errors.mixpanel = "Mixpanel service account not configured";
  else try {
    const base = { from: BF_PAGES.startDay, to: today, keep: BF_KEEP };
    const pageEvents = await mpExportCached(env, url.origin, { ...base, where: `properties["source"] == "marketing" and "/black-friday" in properties["$current_url"]` });
    const bannerClicks = await mpExportCached(env, url.origin, { ...base, events: ["button_clicked"], where: `properties["button_id"] == "${BF_PAGES.bannerButton}"` });
    const appEvents = await mpExportCached(env, url.origin, { ...base, where: `properties["source"] == "platform" and "${BF_PAGES.promoCode}" in properties["$current_url"]` });
    // The code is only in the link people land on; later checkout pages don't carry it.
    const checkoutViews = await mpExportCached(env, url.origin, { ...base, events: ["page_viewed"], where: `properties["source"] == "platform" and "/packs-and-plans/checkout" in properties["$current_url"]` });

    const bannerAt = {};
    for (const e of bannerClicks) (bannerAt[e.properties.distinct_id] = bannerAt[e.properties.distinct_id] || []).push(ms(e));
    out.bannerClicks = { clicks: bannerClicks.length, visitors: Object.keys(bannerAt).length };

    pageEvents.sort((a, b) => ms(a) - ms(b));
    const per = {}; // page key -> distinct_id -> visitor
    const daily = {};
    for (const e of pageEvents) {
      const page = pageOf(e.properties.$current_url);
      if (!page) continue;
      const who = e.properties.distinct_id, t = ms(e);
      per[page.key] = per[page.key] || {};
      let v = per[page.key][who];
      if (!v) {
        const banner = (bannerAt[who] || []).some((b) => b <= t + 60e3 && b >= t - 30 * 60e3);
        const [source, detail] = banner ? ["Site banner", null] : bfSource(e.properties);
        v = per[page.key][who] = { first: t, source, detail, book: 0, claim: 0 };
        const d = londonDay(t);
        daily[d] = daily[d] || { date: d };
        daily[d][page.key] = (daily[d][page.key] || 0) + 1;
        daily[d][source] = (daily[d][source] || 0) + 1;
      }
      if (e.event === "button_clicked") {
        const k = bfButtonKind(e.properties.button_id);
        if (k) v[k]++;
      }
    }
    out.daily = Object.values(daily).sort((a, b) => a.date.localeCompare(b.date));
    for (const page of out.pages) {
      const vs = Object.values(per[page.key] || {});
      const rows = {};
      for (const v of vs) {
        const r = rows[v.source] = rows[v.source] || { source: v.source, visitors: 0, book: 0, claim: 0, detail: {} };
        r.visitors++; if (v.book) r.book++; if (v.claim) r.claim++;
        const dk = v.detail || "(no campaign)";
        const d = r.detail[dk] = r.detail[dk] || { detail: dk, visitors: 0, book: 0, claim: 0 };
        d.visitors++; if (v.book) d.book++; if (v.claim) d.claim++;
      }
      page.visitors = vs.length;
      page.book = vs.filter((v) => v.book).length;
      page.claim = vs.filter((v) => v.claim).length;
      page.sources = Object.values(rows).map((r) => ({ ...r, detail: Object.values(r.detail).sort((a, b) => b.visitors - a.visitors) })).sort((a, b) => b.visitors - a.visitors);
    }

    // Claim online → app checkout with the code in the URL (any page linking with it).
    // One person = their app user id (an event carrying both ids links a device to it), else the
    // device id. Checkout pages count only from that person's first visit with the code.
    const pathOf = (u) => { try { return new URL(u).pathname.replace(/\/$/, ""); } catch (_) { return ""; } };
    const devUser = {};
    for (const e of [...appEvents, ...checkoutViews]) if (e.properties.$user_id && e.properties.$device_id) devUser[e.properties.$device_id] = String(e.properties.$user_id);
    const personOf = (p) => String(p.$user_id || devUser[p.$device_id] || p.$device_id || p.distinct_id);
    const firstWithCode = {};
    for (const e of appEvents) { const k = personOf(e.properties); firstWithCode[k] = Math.min(firstWithCode[k] ?? Infinity, ms(e)); }
    const checkout = new Set(), complete = new Set();
    for (const e of checkoutViews) {
      const k = personOf(e.properties);
      if (firstWithCode[k] === undefined || ms(e) < firstWithCode[k] - 60e3) continue;
      checkout.add(k);
      if (pathOf(e.properties.$current_url) === "/packs-and-plans/checkout/complete") complete.add(k);
    }
    const opened = { size: Object.keys(firstWithCode).length };
    const doneIds = [...complete].filter((u) => /^\d+$/.test(u));
    const people = [];
    for (const c of chunk(doneIds, 100)) {
      const j = await hsFetch(`${API}/crm/v3/objects/contacts/search`, {
        method: "POST", headers: H,
        body: JSON.stringify({ filterGroups: [{ filters: [{ propertyName: "user_id", operator: "IN", values: c }] }], properties: ["user_id", "firstname", "lastname", "email"], limit: 100 }),
      });
      for (const r of j.results || []) people.push({ contactId: r.id, name: [r.properties.firstname, r.properties.lastname].filter(Boolean).join(" ").trim() || r.properties.email || null });
    }
    out.checkout = { opened: opened.size, checkout: checkout.size, complete: complete.size, people };
  } catch (e) { out.errors.mixpanel = String(e); }

  // Meetings booked from the pages' booking buttons, and (for context) straight from BF emails.
  try {
    const since = String(Date.parse(`${BF_PAGES.startDay}T00:00:00+01:00`));
    const props = ["hs_createdate", "hs_meeting_start_time", "utm_source_of_meeting", "utm_medium_of_meeting", "utm_campaign_of_meeting"];
    const search = async (filterGroups) => {
      const res = []; let after;
      do {
        const j = await hsFetch(`${API}/crm/v3/objects/meetings/search`, { method: "POST", headers: H, body: JSON.stringify({ filterGroups, properties: props, limit: 100, ...(after ? { after } : {}) }) });
        res.push(...(j.results || [])); after = j.paging && j.paging.next && j.paging.next.after;
      } while (after);
      return res;
    };
    const pageMeetings = await search(BF_PAGES.pages.map((p) => ({ filters: [
      { propertyName: "utm_medium_of_meeting", operator: "EQ", value: p.utmMedium },
      { propertyName: "hs_createdate", operator: "GTE", value: since },
    ] })));
    const emailMeetings = await search([{ filters: [
      { propertyName: "utm_campaign_of_meeting", operator: "IN", values: BF_PAGES.emailCampaigns },
      { propertyName: "hs_createdate", operator: "GTE", value: since },
    ] }]);
    const waMeetings = await search([{ filters: [
      { propertyName: "utm_medium_of_meeting", operator: "EQ", value: BF_PAGES.whatsapp.utmMedium },
      { propertyName: "hs_createdate", operator: "GTE", value: since },
    ] }]);
    const pageIds = new Set(pageMeetings.map((m) => m.id));
    const waIds = new Set(waMeetings.map((m) => m.id));
    const emailOnly = emailMeetings.filter((m) => !pageIds.has(m.id) && !waIds.has(m.id));
    const waOnly = waMeetings.filter((m) => !pageIds.has(m.id));
    const all = [...pageMeetings, ...emailOnly, ...waOnly];
    const m2c = all.length ? await batchAssociations(API, H, "meetings", "contacts", all.map((m) => m.id)) : {};
    const cids = [...new Set(Object.values(m2c).flat())];
    const contacts = await batchRead(API, H, "contacts", cids, ["firstname", "lastname", "email"]);
    const nameOf = (id) => { const c = contacts[id] || {}; return [c.firstname, c.lastname].filter(Boolean).join(" ").trim() || c.email || null; };
    // Plans bought: a Closed won Plans-pipeline deal on the contact, created from an hour before the booking.
    const won = await btlWonStages(API, H);
    const c2d = cids.length ? await batchAssociations(API, H, "contacts", "deals", cids) : {};
    const deals = await batchRead(API, H, "deals", [...new Set(Object.values(c2d).flat())], ["pipeline", "dealstage", "createdate", "dealname"]);
    const bought = (cid, atMs) => (c2d[cid] || []).some((id) => { const d = deals[id]; return d && d.pipeline === BTL.plansPipeline && won.has(d.dealstage) && Date.parse(d.createdate) >= atMs - 3600e3; });
    const row = (m) => {
      const p = m.properties, at = Date.parse(p.hs_createdate), cid = (m2c[m.id] || [])[0] || null;
      return { id: m.id, bookedAt: p.hs_createdate, startsAt: p.hs_meeting_start_time, utmSource: p.utm_source_of_meeting, utmCampaign: p.utm_campaign_of_meeting, utmMedium: p.utm_medium_of_meeting,
        source: bfMeetingSource(p.utm_source_of_meeting), contactId: cid, name: cid ? nameOf(cid) : null, plan: cid ? bought(cid, at) : false };
    };
    out.meetings = pageMeetings.map(row).sort((a, b) => b.bookedAt.localeCompare(a.bookedAt));
    out.emailMeetings = emailOnly.map(row).sort((a, b) => b.bookedAt.localeCompare(a.bookedAt));
    // WhatsApp bookings also list every deal opened on the contact from an hour before booking,
    // so the campaign page can count deals opened (any stage), not only Plans bought.
    const stageInfo = waOnly.length ? await dealStageInfo(API, H) : { pipelines: {}, stages: {} };
    out.whatsappMeetings = waOnly.map((m) => {
      const r = row(m), at = Date.parse(r.bookedAt);
      r.deals = (c2d[r.contactId] || []).map((id) => deals[id] && { ...deals[id], id }).filter((d) => d && Date.parse(d.createdate) >= at - 3600e3)
        .map((d) => { const st = stageInfo.stages[d.dealstage] || {};
          return { id: d.id, name: d.dealname, createdate: d.createdate, pipeline: stageInfo.pipelines[d.pipeline] || d.pipeline, stage: st.label || d.dealstage, status: st.won ? "won" : st.lost ? "lost" : "open" }; });
      return r;
    }).sort((a, b) => b.bookedAt.localeCompare(a.bookedAt));
  } catch (e) { out.errors.meetings = String(e); }

  const res = json(out, 200);
  if (Object.keys(out.errors).length) return res;
  res.headers.set("Cache-Control", "max-age=600");
  if (ctx && ctx.waitUntil) ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}

// ---- Tools tab (18 Nov): the always-on tools, computed here with this site's HubSpot token.
// Logic copied from beth-watchlist/cf-deploy/_worker.js (evaluateTool / evaluateCompletePP);
// config in /tools/tools.json. Ticket-tool usage needs CTT_USAGE_KEY (n8n) — fails soft without.
const TOOLS_LIB = (() => {
const API = "https://api.hubapi.com";
const PORTAL = "25516403";
const AUTH_COOKIE = "bw";

const CONTACT_PROPS = [
  "firstname", "lastname", "email", "partner___name", "p_p___plan_type", "hubspot_owner_id",
  "recent_conversion_date", "recent_conversion_event_name", "hs_analytics_last_visit_timestamp",
  "hs_sales_email_last_replied", "hs_email_optout", "hs_email_last_open_date", "hs_email_last_click_date",
];

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
async function hs(env, path, opts = {}, attempt = 0) {
  const r = await fetch(API + path, { ...opts, headers: { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" } });
  if ((r.status === 429 || r.status >= 500) && attempt < 5) {
    await new Promise((res) => setTimeout(res, (Number(r.headers.get("Retry-After")) || 1) * 1000 * (attempt + 1)));
    return hs(env, path, opts, attempt + 1);
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`HubSpot ${r.status} on ${path}: ${j.message || JSON.stringify(j)}`);
  return j;
}
const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

async function listMembers(env, listId) {
  const ids = []; let after = null;
  do {
    const j = await hs(env, `/crm/v3/lists/${listId}/memberships?limit=250${after ? `&after=${after}` : ""}`);
    for (const r of j.results || []) ids.push(String(r.recordId));
    after = j.paging?.next?.after || null;
  } while (after);
  return ids;
}
async function assoc(env, from, to, ids) {
  const map = {};
  for (const c of chunk(ids, 100)) {
    const j = await hs(env, `/crm/v4/associations/${from}/${to}/batch/read`, { method: "POST", body: JSON.stringify({ inputs: c.map((id) => ({ id })) }) });
    for (const r of j.results || []) map[r.from.id] = (r.to || []).map((t) => String(t.toObjectId));
  }
  return map;
}
async function batchRead(env, type, ids, properties) {
  const map = {};
  for (const c of chunk([...new Set(ids)], 100)) {
    const j = await hs(env, `/crm/v3/objects/${type}/batch/read`, { method: "POST", body: JSON.stringify({ properties, inputs: c.map((id) => ({ id })) }) });
    for (const r of j.results || []) map[r.id] = r.properties || {};
  }
  return map;
}
let ownersCache = null, stagesCache = null;
async function owners(env) {
  if (ownersCache) return ownersCache;
  const j = await hs(env, `/crm/v3/owners?limit=500`);
  ownersCache = Object.fromEntries((j.results || []).map((o) => [String(o.id), `${o.firstName || ""} ${o.lastName || ""}`.trim()]));
  return ownersCache;
}
async function dealStages(env) {
  if (stagesCache) return stagesCache;
  const j = await hs(env, `/crm/v3/pipelines/deals`);
  const s = {};
  for (const p of j.results || []) for (const st of p.stages || []) {
    s[st.id] = { pipeline: p.label, stage: st.label, closed: st.metadata?.isClosed === "true", won: Number(st.metadata?.probability) === 1 };
  }
  stagesCache = s;
  return s;
}
const ms = (v) => { if (!v) return null; const n = /^\d+$/.test(v) ? Number(v) : Date.parse(v); return Number.isFinite(n) ? n : null; };
const contactUrl = (id) => `https://app-eu1.hubspot.com/contacts/${PORTAL}/record/0-1/${id}`;
const dealUrl = (id) => `https://app-eu1.hubspot.com/contacts/${PORTAL}/record/0-3/${id}`;
const name = (p) => `${p.firstname || ""} ${p.lastname || ""}`.trim() || p.email || "(no name)";

// ---------- one watch item ----------
async function evaluate(env, item, sinceOverrideMs) {
  const startMs = Date.parse(item.start.length > 10 ? item.start : item.start + "T00:00:00Z");
  const sinceMs = Math.max(startMs, sinceOverrideMs || 0);
  const ownerIds = new Set((item.owners || []).map((o) => String(o.id)));

  const cohortMembers = {};
  for (const c of item.cohorts) cohortMembers[c.label] = await listMembers(env, c.listId);
  const all = [...new Set(Object.values(cohortMembers).flat())];
  const inCohorts = (cid) => item.cohorts.filter((c) => cohortMembers[c.label].includes(cid)).map((c) => c.label);

  const [contacts, own, stages] = await Promise.all([batchRead(env, "contacts", all, CONTACT_PROPS), owners(env), dealStages(env)]);
  const [cMeet, cDeal, cCall] = await Promise.all([
    assoc(env, "contacts", "meetings", all), assoc(env, "contacts", "deals", all), assoc(env, "contacts", "calls", all),
  ]);
  const [meetings, deals, calls] = await Promise.all([
    batchRead(env, "meetings", Object.values(cMeet).flat(), ["hs_createdate", "hs_meeting_start_time", "hs_meeting_outcome", "hubspot_owner_id", "hs_meeting_title"]),
    batchRead(env, "deals", Object.values(cDeal).flat(), ["dealname", "createdate", "closedate", "dealstage", "pipeline", "amount", "hubspot_owner_id"]),
    batchRead(env, "calls", Object.values(cCall).flat(), ["hs_timestamp", "hubspot_owner_id", "hs_call_title", "hs_call_disposition"]),
  ]);

  const events = [];
  const add = (cid, type, at, text, extra = {}) => {
    if (at == null || at < sinceMs) return;
    const p = contacts[cid] || {};
    events.push({ type, at, contactId: cid, contact: name(p), contactUrl: contactUrl(cid), partner: (p.partner___name || "").trim(),
      plan: p.p_p___plan_type || "", cohorts: inCohorts(cid), text, ...extra });
  };
  const seenDeal = new Set(), seenMeet = new Set();
  for (const cid of all) {
    const p = contacts[cid] || {};
    for (const mid of cMeet[cid] || []) {
      if (seenMeet.has(mid)) continue; seenMeet.add(mid);
      const m = meetings[mid]; if (!m) continue;
      const o = String(m.hubspot_owner_id || "");
      add(cid, "meeting", ms(m.hs_createdate), `Meeting booked with ${own[o] || "unknown owner"}${m.hs_meeting_start_time ? ` for ${new Date(ms(m.hs_meeting_start_time)).toISOString().slice(0, 10)}` : ""}${m.hs_meeting_outcome ? ` (${m.hs_meeting_outcome.toLowerCase()})` : ""}`,
        { owner: own[o] || "", ownerMatch: ownerIds.has(o) });
    }
    for (const did of cDeal[cid] || []) {
      if (seenDeal.has(did)) continue; seenDeal.add(did);
      const d = deals[did]; if (!d) continue;
      const st = stages[d.dealstage] || {}; const o = String(d.hubspot_owner_id || "");
      add(cid, "deal", ms(d.createdate), `Deal opened: ${d.dealname || "(unnamed)"} · ${st.pipeline || ""} / ${st.stage || d.dealstage}${d.amount ? ` · £${Number(d.amount).toLocaleString("en-GB")}` : ""}`,
        { owner: own[o] || "", ownerMatch: ownerIds.has(o), url: dealUrl(did) });
      if (st.won) add(cid, "won", ms(d.closedate), `Closed won: ${d.dealname || "(unnamed)"} (${st.pipeline || ""})`, { owner: own[o] || "", ownerMatch: ownerIds.has(o), url: dealUrl(did) });
    }
    for (const kid of cCall[cid] || []) {
      const c = calls[kid]; if (!c) continue;
      const o = String(c.hubspot_owner_id || "");
      if (!ownerIds.has(o)) continue; // only calls by the watched owners
      add(cid, "call", ms(c.hs_timestamp), `Call logged by ${own[o] || ""}${c.hs_call_title ? `: ${c.hs_call_title}` : ""}`, { owner: own[o] || "", ownerMatch: true });
    }
    add(cid, "form", ms(p.recent_conversion_date), `Form fill: ${p.recent_conversion_event_name || "unknown form"}`);
    add(cid, "reply", ms(p.hs_sales_email_last_replied), "Replied to a sales email");
    add(cid, "visit", ms(p.hs_analytics_last_visit_timestamp), "Visited the website");
  }
  events.sort((a, b) => b.at - a.at);

  const count = (t, pred = () => true) => events.filter((e) => e.type === t && pred(e)).length;
  const uniq = (t) => new Set(events.filter((e) => e.type === t).map((e) => e.contactId)).size;
  const plans = {};
  for (const cid of all) { const pl = contacts[cid]?.p_p___plan_type || "None"; plans[pl] = (plans[pl] || 0) + 1; }

  // Emails: HubSpot's own all-time stats per email (not range-filtered).
  const emailStats = [];
  for (const e of item.emails || []) {
    try {
      const j = await hs(env, `/marketing/v3/emails/${e.id}?includeStats=true`);
      const c = j.stats?.counters || {};
      emailStats.push({ label: e.label, id: e.id, sent: c.sent || 0, delivered: c.delivered || 0, opens: c.open || 0, clicks: c.click || 0,
        unsubscribed: c.unsubscribed || 0, url: `https://app-eu1.hubspot.com/email/${PORTAL}/details/${e.id}/performance` });
    } catch (err) { emailStats.push({ label: e.label, id: e.id, error: String(err.message || err) }); }
  }

  // Call tasks: matched on subject text, created since start. Null until the tasks exist.
  let callTasks = null;
  if (item.callTasks?.subjectContains) {
    const tasks = []; let after = null;
    do {
      const j = await hs(env, `/crm/v3/objects/tasks/search`, { method: "POST", body: JSON.stringify({
        filterGroups: [{ filters: [
          { propertyName: "hs_task_subject", operator: "CONTAINS_TOKEN", value: item.callTasks.subjectContains },
          { propertyName: "hs_createdate", operator: "GTE", value: String(startMs) }] }],
        properties: ["hs_task_status", "hubspot_owner_id"], limit: 200, ...(after ? { after } : {}) }) });
      tasks.push(...(j.results || []));
      after = j.paging?.next?.after || null;
    } while (after && tasks.length < 2000);
    const byOwner = {};
    for (const t of tasks) {
      const o = own[String(t.properties.hubspot_owner_id || "")] || "Unassigned";
      byOwner[o] = byOwner[o] || { done: 0, open: 0 };
      t.properties.hs_task_status === "COMPLETED" ? byOwner[o].done++ : byOwner[o].open++;
    }
    callTasks = { total: tasks.length, done: tasks.filter((t) => t.properties.hs_task_status === "COMPLETED").length,
      byOwner: Object.entries(byOwner).map(([name, c]) => ({ name, ...c })) };
  }

  return {
    ...item,
    sinceMs, generatedAt: Date.now(),
    emailStats: emailStats.filter((e) => e.error || e.sent > 0), callTasks: item.callTasks ? callTasks : undefined, callTasksNote: item.callTasks?.note || null,
    cohortSizes: Object.fromEntries(item.cohorts.map((c) => [c.label, cohortMembers[c.label].length])),
    totalContacts: all.length,
    plans,
    unsubscribed: all.filter((cid) => contacts[cid]?.hs_email_optout === "true").length,
    summary: {
      meetings: count("meeting"), meetingsWithOwners: count("meeting", (e) => e.ownerMatch),
      deals: count("deal"), won: count("won"), calls: count("call"),
      formFills: uniq("form"), replies: uniq("reply"), visitors: uniq("visit"),
    },
    events,
  };
}

// ---------- tools: tickets via the Gmail add-on vs the manual Ops Request Form ----------
// The add-on (n8n "Create Ticket") submits the same HubSpot form through the API, so its
// submissions have no pageUrl and ticket_requested_by is the consultant's verified email.
// Manual fills come from the share-eu1 form link and have a typed name.
function consultantName(v) {
  const s = String(v || "").trim().toLowerCase().split("@")[0].split(/[.\s]/)[0];
  return s ? s[0].toUpperCase() + s.slice(1) : "Unknown";
}
async function evaluateTool(env, tool, sinceOverrideMs) {
  const startMs = Date.parse(tool.start.length > 10 ? tool.start : tool.start + "T00:00:00Z");
  const sinceMs = Math.max(startMs, sinceOverrideMs || 0);
  const subs = []; let after = null;
  do {
    const j = await hs(env, `/form-integrations/v1/submissions/forms/${tool.formId}?limit=50${after ? `&after=${after}` : ""}`);
    const page = j.results || [];
    subs.push(...page);
    after = j.paging?.next?.after || null;
    if (page.length && page[page.length - 1].submittedAt < sinceMs) break; // newest first
  } while (after);
  const byPerson = {};
  let viaTool = 0, manual = 0;
  const toolSubs = [];
  for (const s of subs) {
    if (s.submittedAt < sinceMs) continue;
    const v = Object.fromEntries((s.values || []).map((x) => [x.name, x.value]));
    const isTool = !s.pageUrl;
    const who = consultantName(v.ticket_requested_by);
    byPerson[who] = byPerson[who] || { tool: 0, manual: 0 };
    if (isTool) { viaTool++; byPerson[who].tool++; toolSubs.push({ at: s.submittedAt, who, subject: v.subject || "(no subject)", email: (v.email || "").toLowerCase(), urgency: v.urgency_level || "", type: v.ops_request__request_type || "" }); }
    else { manual++; byPerson[who].manual++; }
  }
  // Link each tool submission to its ticket: contact (by email) -> associated tickets. The token can't read
  // ticket properties, so pick the newest associated ticket id (ids increase over time) as the one created.
  const tickets = [];
  if (toolSubs.length) {
    const emails = [...new Set(toolSubs.map((t) => t.email).filter(Boolean))];
    const byEmail = {};
    for (const c of chunk(emails, 100)) {
      const j = await hs(env, `/crm/v3/objects/contacts/batch/read`, { method: "POST", body: JSON.stringify({ idProperty: "email", properties: ["email", "firstname", "lastname"], inputs: c.map((id) => ({ id })) }) });
      for (const r of j.results || []) byEmail[(r.properties.email || "").toLowerCase()] = { id: r.id, name: name(r.properties) };
    }
    const cT = await assoc(env, "contacts", "tickets", Object.values(byEmail).map((c) => c.id)).catch(() => ({}));
    for (const t of toolSubs) {
      const c = byEmail[t.email];
      const tids = (c && cT[c.id]) || [];
      const tid = tids.length ? tids.map(Number).sort((x, y) => y - x)[0] : null;
      tickets.push({ at: t.at, who: t.who, subject: t.subject, type: t.type, urgency: t.urgency, customer: c ? c.name : t.email,
        contactUrl: c ? contactUrl(c.id) : null, ticketUrl: tid ? `https://app-eu1.hubspot.com/contacts/${PORTAL}/record/0-5/${tid}` : null });
    }
  }
  // Usage log from n8n (every Suggest run and Create attempt, by verified consultant email).
  let usage = null;
  if (tool.usageUrl && env.CTT_USAGE_KEY) {
    try {
      const r = await fetch(tool.usageUrl, { headers: { "x-usage-key": env.CTT_USAGE_KEY } });
      const j = await r.json();
      const skip = new Set((tool.excludeUsers || []).map((e) => e.toLowerCase()));
      const rows = (j.rows || []).filter((x) => !skip.has(String(x.email).toLowerCase()) && Date.parse(x.at) >= sinceMs);
      const per = {};
      for (const x of rows) {
        const n = consultantName(x.email);
        per[n] = per[n] || { name: n, suggestions: 0, created: 0, rejected: 0, last: 0 };
        if (x.action === "suggest") per[n].suggestions++;
        else if (x.action === "create") per[n].created++;
        else if (x.action === "create_rejected" || x.action === "create_failed") per[n].rejected++;
        per[n].last = Math.max(per[n].last, Date.parse(x.at));
      }
      usage = { suggestions: rows.filter((x) => x.action === "suggest").length, users: Object.values(per).sort((a, b) => b.last - a.last) };
    } catch (e) { usage = { error: String(e.message || e) }; }
  }
  return {
    ...tool, sinceMs, viaTool, manual, tickets, usage,
    adoption: viaTool + manual ? Math.round((100 * viaTool) / (viaTool + manual)) : 0,
    people: Object.entries(byPerson).map(([name, c]) => ({ name, ...c })).sort((a, b) => b.tool - a.tool || b.manual - a.manual),
  };
}

// ---------- Complete post-purchase: are buyers getting set up via email/Lettings/Support, not their IC? ----------
// Buyers = Packs & Plans payment events with a Complete plan + upgrade events into Complete.
// For each buyer we look at the first `windowDays` after purchase: did their L&M deal reach Form Received,
// and who touched them (calls/meetings/emails/notes by owner group, tickets, emails they sent in).
// Baseline = buyers between baselineFrom and launch; "Since launch" = buyers after launch.
async function hsEvents(env, eventType, sinceIso) {
  const out = []; let after = null;
  do {
    const q = new URLSearchParams({ eventType, occurredAfter: sinceIso, limit: "100" });
    if (after) q.set("after", after);
    const j = await hs(env, `/events/v3/events?${q}`);
    out.push(...(j.results || []));
    after = j.paging?.next?.after || null;
  } while (after);
  return out;
}
async function evaluateCompletePP(env, t) {
  const launch = Date.parse(t.launch), from = Date.parse(t.baselineFrom), W = (t.windowDays || 14) * 86400000, now = Date.now();
  const [pays, ups, own] = await Promise.all([
    hsEvents(env, "pe25516403_packs_and_plans___payment", t.baselineFrom),
    hsEvents(env, "pe25516403_packs_and_plans___upgrade", t.baselineFrom),
    owners(env),
  ]);
  const buyers = {};
  const addBuyer = (cid, at, how) => { if (!buyers[cid] || at < buyers[cid].at) buyers[cid] = { at, how }; };
  for (const e of pays) {
    const p = e.properties || {};
    if (/complete/i.test(p.pack_plan_type || "") && (p.payment_status || "paid") === "paid" && String(p.is_migration).toLowerCase() !== "true")
      addBuyer(String(e.objectId), Date.parse(e.occurredAt), "checkout");
  }
  for (const e of ups) {
    const p = e.properties || {};
    if (/complete/i.test(p.new_plan_type || "") && !/complete/i.test(p.previous_plan_type || "")) addBuyer(String(e.objectId), Date.parse(e.occurredAt), "upgrade");
  }
  const ids = Object.keys(buyers);
  const groupOf = {};
  for (const [g, names] of Object.entries(t.groups || {})) for (const n of names) groupOf[n.toLowerCase()] = g;
  const ownerGroup = (oid) => groupOf[(own[String(oid || "")] || "").toLowerCase()] || "Other";

  const [cDeal, cCall, cMeet, cEmail, cTicket] = await Promise.all(["deals", "calls", "meetings", "emails", "tickets"].map((o) => assoc(env, "contacts", o, ids)));
  const fr = t.formReceivedStages || [];
  const [deals, calls, meets, emails, tickets] = await Promise.all([
    batchRead(env, "deals", Object.values(cDeal).flat(), ["pipeline", "createdate", ...fr.map((s) => `hs_v2_date_entered_${s}`)]),
    batchRead(env, "calls", Object.values(cCall).flat(), ["hs_timestamp", "hubspot_owner_id"]),
    batchRead(env, "meetings", Object.values(cMeet).flat(), ["hs_timestamp", "hubspot_owner_id"]),
    batchRead(env, "emails", Object.values(cEmail).flat(), ["hs_timestamp", "hubspot_owner_id", "hs_email_direction"]),
    batchRead(env, "tickets", Object.values(cTicket).flat(), ["createdate"]).catch(() => ({})), // token lacks tickets scope: fail soft
  ]);

  const rows = ids.map((cid) => {
    const b = buyers[cid], end = b.at + W;
    const inWin = (v) => { const x = ms(v); return x != null && x >= b.at && x <= end; };
    let formAt = null;
    for (const did of cDeal[cid] || []) {
      const d = deals[did]; if (!d || String(d.pipeline) !== String(t.lmPipeline)) continue;
      for (const s of fr) { const x = ms(d[`hs_v2_date_entered_${s}`]); if (x != null && x >= b.at - 86400000 && (formAt == null || x < formAt)) formAt = x; }
    }
    const touch = { IC: 0, Lettings: 0, Support: 0, Other: 0 };
    for (const id of cCall[cid] || []) if (calls[id] && inWin(calls[id].hs_timestamp)) touch[ownerGroup(calls[id].hubspot_owner_id)]++;
    for (const id of cMeet[cid] || []) if (meets[id] && inWin(meets[id].hs_timestamp)) touch[ownerGroup(meets[id].hubspot_owner_id)]++;
    let emailedIn = 0;
    for (const id of cEmail[cid] || []) {
      const e = emails[id]; if (!e || !inWin(e.hs_timestamp)) continue;
      if (e.hs_email_direction === "INCOMING_EMAIL") emailedIn++;
      else touch[ownerGroup(e.hubspot_owner_id)]++;
    }
    const tix = (cTicket[cid] || []).filter((id) => tickets[id] && inWin(tickets[id].createdate)).length;
    return { at: b.at, how: b.how, full: now >= end, form: formAt != null && formAt <= end, formDays: formAt != null ? Math.max(0, (formAt - b.at) / 86400000) : null,
      icTouch: touch.IC > 0, icTouches: touch.IC, lettingsTouch: touch.Lettings > 0, supportTouch: touch.Support > 0 || tix > 0, emailedIn: emailedIn > 0, tickets: tix };
  });

  const summarise = (rs) => {
    const n = rs.length, pct = (k) => (n ? Math.round((100 * rs.filter((r) => r[k]).length) / n) : null);
    const days = rs.map((r) => r.formDays).filter((x) => x != null).sort((a, b) => a - b);
    return { buyers: n, upgrades: rs.filter((r) => r.how === "upgrade").length, stillInWindow: rs.filter((r) => !r.full).length,
      formPct: pct("form"), medianDaysToForm: days.length ? Math.round(days[Math.floor(days.length / 2)] * 10) / 10 : null,
      icTouchPct: pct("icTouch"), icTouchesPerBuyer: n ? Math.round((10 * rs.reduce((a, r) => a + r.icTouches, 0)) / n) / 10 : null,
      lettingsTouchPct: pct("lettingsTouch"), supportTouchPct: pct("supportTouch"), emailedInPct: pct("emailedIn") };
  };
  const emailStats = [];
  for (const e of t.emails || []) {
    try {
      const j = await hs(env, `/marketing/v3/emails/${e.id}?includeStats=true`); const c = j.stats?.counters || {};
      emailStats.push({ label: e.label, sent: c.sent || 0, delivered: c.delivered || 0, opens: c.open || 0, clicks: c.click || 0 });
    } catch (err) { emailStats.push({ label: e.label, error: String(err.message || err) }); }
  }
  return { ...t, sinceMs: launch, baseline: summarise(rows.filter((r) => r.at >= from && r.at < launch)), current: summarise(rows.filter((r) => r.at >= launch)), emailStats: emailStats.filter((e) => e.error || e.sent > 0) };
}

async function toolsApi(url, env) {
  try {
    const cfg = await (await env.ASSETS.fetch(new Request(new URL("/tools/tools.json", url)))).json();
    const live = (cfg.tools || []).filter((i) => i.status !== "archived");
    if (url.searchParams.has("index")) return json({ items: [], tools: live.map((i) => ({ key: i.key, title: i.title, tab: i.tab || i.title })) });
    const days = Number(url.searchParams.get("days")) || 0;
    const sinceOverride = days ? Date.now() - days * 86400000 : 0;
    const only = url.searchParams.get("item");
    const tools = [];
    for (const t of live.filter((i) => !only || i.key === only)) {
      try {
        // 8 Dec: Complete post-purchase needs well over Cloudflare's 50 subrequests (every Complete buyer
        // since Aug + their calls/emails/meetings), so the live site serves a snapshot built locally by
        // scripts/build-tools-snapshot.mjs. Aggregates only (counts/percentages), no personal data.
        if (t.snapshot && !(env.SNAPSHOT_BUILD && url.searchParams.get("live") === "1")) {
          const snap = await (await env.ASSETS.fetch(new Request(new URL(`/tools/${t.snapshot}`, url)))).json();
          tools.push({ ...t, ...snap.result, snapshotAt: snap.snapshotAt });
        } else tools.push(t.type === "complete-post-purchase" ? await evaluateCompletePP(env, t) : await evaluateTool(env, t, sinceOverride));
      }
      catch (e) { tools.push({ ...t, error: String(e.message || e) }); }
    }
    return json({ generatedAt: Date.now(), days: days || null, items: [], tools });
  } catch (e) { return json({ error: String(e.message || e) }, 500); }
}
function json(o, s = 200) { return new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } }); }
return { toolsApi };
})();


// ---------------------------------------------------------------------------------------------
// Twilio WhatsApp (marketing number +44 7863 781489, subaccount "GetGround Marketing WhatsApp").
// POST /api/twilio-wa?key=TWILIO_WA_KEY            → Messaging Service inbound URL
//   - auto-reply (max once per 24h per number) pointing to the main GetGround WhatsApp (+44 7407 837450,
//     which feeds the HubSpot help desk)
//   - logs the incoming message as a WhatsApp activity on the contact's HubSpot timeline
// POST /api/twilio-wa?key=TWILIO_WA_KEY&kind=status → Messaging Service status callback
//   - logs each outbound message once (on "sent") as a WhatsApp activity on the contact's timeline
// debug=1 runs inline and returns the result; dry=1 skips the auto-reply send and HubSpot writes.
// ---------------------------------------------------------------------------------------------
const WA_SERVICE_SID = "MG05cb5285413091e1b053f1c71472bd0b";
const WA_AUTO_REPLY = "Thanks for your message! This number can't receive replies.\n\nPlease message our team on WhatsApp here and we'll help: https://wa.me/447407837450";
const WA_HS = "https://api.hubapi.com";
const WA_COUNTRY_CODES = ["852", "853", "886", "971", "44", "86", "65", "60", "61", "1"];

async function twilioWhatsApp(request, url, env, ctx) {
  if (!env.TWILIO_WA_KEY || url.searchParams.get("key") !== env.TWILIO_WA_KEY) return json({ error: "bad key" }, 401);
  if (request.method !== "POST") return json({ ok: true });
  const f = Object.fromEntries(await request.formData());
  if (env.TWILIO_WA_AC && f.AccountSid && f.AccountSid !== env.TWILIO_WA_AC) return json({ error: "wrong account" }, 403);
  const dry = url.searchParams.get("dry") === "1";
  const run = url.searchParams.get("kind") === "status" ? waStatus(f, env, dry)
    : Promise.all([waAutoReply(f, env, dry), waLogInbound(f, env, dry)]);
  if (url.searchParams.get("debug") === "1") {
    try { return json({ ok: true, result: await run }); } catch (e) { return json({ ok: false, error: String(e) }, 500); }
  }
  ctx.waitUntil(run.catch((e) => console.log("twilio-wa error", String(e))));
  return new Response("<Response/>", { headers: { "content-type": "text/xml" } });
}

function waTwAuth(env) { return { Authorization: "Basic " + btoa(`${env.TWILIO_WA_SID}:${env.TWILIO_WA_SECRET}`) }; }
function waHsHeaders(env) { return { Authorization: `Bearer ${env.HUBSPOT_TOKEN}`, "Content-Type": "application/json" }; }

async function waAutoReply(f, env, dry) {
  const from = String(f.From || "");
  if (!from.startsWith("whatsapp:")) return "skip: not whatsapp";
  const base = `https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_WA_AC}/Messages.json`;
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 10);
  const r = await fetch(`${base}?${new URLSearchParams({ To: from, "DateSent>": since, PageSize: "50" })}`, { headers: waTwAuth(env) });
  if (!r.ok) throw new Error(`twilio list ${r.status}`);
  const cutoff = Date.now() - 24 * 3600 * 1000;
  const recent = ((await r.json()).messages || []).some((m) =>
    m.direction !== "inbound" && (m.body || "").startsWith("Thanks for your message!") && Date.parse(m.date_created) >= cutoff);
  if (recent) return "auto-reply: skipped (sent in last 24h)";
  if (dry) return "auto-reply: would send";
  const s = await fetch(base, { method: "POST", headers: { ...waTwAuth(env), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ MessagingServiceSid: WA_SERVICE_SID, To: from, Body: WA_AUTO_REPLY }) });
  if (!s.ok) throw new Error(`twilio send ${s.status} ${await s.text()}`);
  return "auto-reply: sent";
}

async function waFindContact(env, phone) {
  const e164 = String(phone || "").replace(/^whatsapp:/, "").trim();
  const digits = e164.replace(/\D/g, "");
  if (!digits) return null;
  const cc = WA_COUNTRY_CODES.find((c) => digits.startsWith(c));
  const national = cc ? digits.slice(cc.length).replace(/^0/, "") : digits.slice(-10);
  const eq = (p, v) => ({ filters: [{ propertyName: p, operator: "EQ", value: v }] });
  const body = {
    filterGroups: [eq("phone", e164), eq("mobilephone", e164), eq("hs_whatsapp_phone_number", e164),
      eq("hs_searchable_calculated_mobile_number", national), eq("hs_searchable_calculated_phone_number", national)],
    properties: ["firstname"], sorts: [{ propertyName: "lastmodifieddate", direction: "DESCENDING" }], limit: 1,
  };
  const r = await fetch(`${WA_HS}/crm/v3/objects/contacts/search`, { method: "POST", headers: waHsHeaders(env), body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`contact search ${r.status}`);
  return (await r.json()).results?.[0]?.id || null;
}

// One activity per Twilio message: the SID goes in the body and is checked first, so Twilio retries
// and the backfill never double-log.
async function waLogActivity(env, { sid, phone, text, inbound, at, dry }) {
  const contactId = await waFindContact(env, phone);
  if (!contactId) return `timeline: no HubSpot contact for ${String(phone).slice(0, -4)}xxxx`;
  const dup = await fetch(`${WA_HS}/crm/v3/objects/communications/search`, { method: "POST", headers: waHsHeaders(env),
    body: JSON.stringify({ filterGroups: [{ filters: [{ propertyName: "hs_communication_body", operator: "CONTAINS_TOKEN", value: sid }] }], limit: 1 }) });
  if (dup.ok && (await dup.json()).total > 0) return "timeline: already logged";
  if (dry) return `timeline: would log on contact ${contactId}`;
  const label = inbound ? "⬅️ Reply received on our Twilio marketing number (+44 7863 781489)" : "➡️ Sent from our Twilio marketing number (+44 7863 781489)";
  const payload = {
    properties: {
      hs_communication_channel_type: "WHATS_APP",
      hs_communication_logged_from: "CRM",
      hs_communication_body: `<p>${waEsc(text || "(no text: media or reaction)").replace(/\n/g, "<br>")}</p><p style="color:#888;font-size:12px">${label} · Twilio ${sid}</p>`,
      hs_timestamp: at || new Date().toISOString(),
    },
    associations: [{ to: { id: contactId }, types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: 81 }] }],
  };
  const r = await fetch(`${WA_HS}/crm/v3/objects/communications`, { method: "POST", headers: waHsHeaders(env), body: JSON.stringify(payload) });
  if (!r.ok) throw new Error(`communication ${r.status} ${(await r.text()).slice(0, 200)}`);
  return `timeline: logged on contact ${contactId}`;
}
function waEsc(s) { return String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }

async function waLogInbound(f, env, dry) {
  if (!String(f.From || "").startsWith("whatsapp:") || !f.MessageSid) return "timeline: skip";
  const media = Number(f.NumMedia) > 0 ? `\n[${f.NumMedia} attachment(s): see Twilio console]` : "";
  return waLogActivity(env, { sid: f.MessageSid, phone: f.From, text: String(f.Body || "") + media, inbound: true, dry });
}

async function waStatus(f, env, dry) {
  const status = f.MessageStatus || f.SmsStatus;
  if (status !== "sent" || !String(f.To || "").startsWith("whatsapp:") || !f.MessageSid) return `status ${status}: skip`;
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_WA_AC}/Messages/${f.MessageSid}.json`, { headers: waTwAuth(env) });
  if (!r.ok) throw new Error(`twilio fetch ${r.status}`);
  const m = await r.json();
  return waLogActivity(env, { sid: m.sid, phone: m.to, text: m.body, inbound: false,
    at: m.date_sent ? new Date(m.date_sent).toISOString() : undefined, dry });
}

// ---- Google Ads spend (Adam, 4 Dec) ---------------------------------------------------------
// No Google Cloud project, so no Google Ads API: a Google Ads script in account 321-550-2268 sends
// spend per campaign per day (last 90 days) every hour. Each upload replaces its date window.
const GOOGLE_SPEND_KEY = "google-spend";
async function sameSecret(a, b) {
  const e = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest("SHA-256", e.encode(a)), crypto.subtle.digest("SHA-256", e.encode(b))]);
  const u = new Uint8Array(x), v = new Uint8Array(y);
  let d = 0; for (let i = 0; i < u.length; i++) d |= u[i] ^ v[i];
  return d === 0;
}
async function googleSpendIngest(request, env) {
  if (request.method !== "POST") return json({ error: "POST only" }, 405);
  if (!env.GOOGLE_INGEST_KEY || !(await sameSecret(request.headers.get("x-ingest-key") || "", env.GOOGLE_INGEST_KEY))) return json({ error: "bad key" }, 401);
  if (!env.SPEND_KV) return json({ error: "SPEND_KV not bound" }, 500);
  let body; try { body = await request.json(); } catch { return json({ error: "bad json" }, 400); }
  const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
  const from = String(body.from || ""), to = String(body.to || "");
  if (!isDay(from) || !isDay(to) || from > to) return json({ error: "from / to (YYYY-MM-DD) required" }, 400);
  if (!Array.isArray(body.rows) || body.rows.length > 50000) return json({ error: "rows missing or too many" }, 400);
  const fresh = [];
  for (const r of body.rows) {
    const date = String(r.date || ""), spend = Number(r.spend);
    if (!isDay(date) || date < from || date > to || !isFinite(spend) || spend < 0) continue;
    fresh.push({ date, campaignId: String(r.campaignId || "").slice(0, 30), campaign: String(r.campaign || "").slice(0, 200), spend: Math.round(spend * 100) / 100,
      clicks: Math.max(0, Number(r.clicks) || 0), impressions: Math.max(0, Number(r.impressions) || 0), conversions: Math.round((Number(r.conversions) || 0) * 100) / 100 });
  }
  const prev = (await env.SPEND_KV.get(GOOGLE_SPEND_KEY, "json")) || { rows: [] };
  const kept = (prev.rows || []).filter((r) => r.date < from || r.date > to);
  const out = { updatedAt: new Date().toISOString(), account: String(body.account || "").slice(0, 20), currency: String(body.currency || "").slice(0, 5),
    rows: kept.concat(fresh).sort((a, b) => a.date.localeCompare(b.date) || b.spend - a.spend) };
  await env.SPEND_KV.put(GOOGLE_SPEND_KEY, JSON.stringify(out));
  return json({ ok: true, received: fresh.length, stored: out.rows.length });
}
// Liquidity v2 (Adam, 8 Dec): who's off, from the team's Google Calendars. A Google Apps Script in Adam's
// account (scripts/liquidity-calendar.js, hourly, read-only calendar access) posts, per HubSpot owner id,
// the days they're off (1 = all day, 0.5 = half day) — Out-of-office events and all-day "holiday / leave /
// sick" events only. No event titles, times or emails are sent or stored. Header X-Ingest-Key = CAL_INGEST_KEY.
const CAL_OFF_KEY = "cal-off-v1";
async function calendarIngest(request, env) {
  if (request.method !== "POST") return json({ error: "POST only" }, 405);
  if (!env.CAL_INGEST_KEY || !(await sameSecret(request.headers.get("x-ingest-key") || "", env.CAL_INGEST_KEY))) return json({ error: "bad key" }, 401);
  if (!env.SPEND_KV) return json({ error: "SPEND_KV not bound" }, 500);
  let body; try { body = await request.json(); } catch { return json({ error: "bad json" }, 400); }
  const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
  const from = String(body.from || ""), to = String(body.to || "");
  if (!isDay(from) || !isDay(to) || from > to) return json({ error: "from / to (YYYY-MM-DD) required" }, 400);
  const people = {};
  for (const [id, days] of Object.entries(body.people || {}).slice(0, 40)) {
    if (!/^\d+$/.test(id) || typeof days !== "object" || !days) continue;
    const o = {};
    for (const [d, v] of Object.entries(days)) { const f = Number(v); if (isDay(d) && d >= from && d <= to && (f === 0.5 || f === 1)) o[d] = f; }
    people[id] = o;
  }
  const noAccess = (Array.isArray(body.noAccess) ? body.noAccess : []).map(String).filter((x) => /^\d+$/.test(x)).slice(0, 40);
  const out = { updatedAt: new Date().toISOString(), from, to, people, noAccess };
  await env.SPEND_KV.put(CAL_OFF_KEY, JSON.stringify(out));
  return json({ ok: true, people: Object.keys(people).length, offDays: Object.values(people).reduce((n, o) => n + Object.keys(o).length, 0), noAccess: noAccess.length });
}
// Days off logged by hand on Liquidity v2 (Adam, 8 Dec) — SPEND_KV "manual-off-v1": { ownerId: { date: 1 | 0.5 } }.
// Merged over the calendar feed (manual wins), so the page reads one list either way.
const MANUAL_OFF_KEY = "manual-off-v1";
async function calendarOff(env) {
  const d = env.SPEND_KV ? await env.SPEND_KV.get(CAL_OFF_KEY, "json") : null;
  const m = env.SPEND_KV ? (await env.SPEND_KV.get(MANUAL_OFF_KEY, "json")) || {} : {};
  const people = { ...((d && d.people) || {}) };
  for (const [id, days] of Object.entries(m)) people[id] = { ...(people[id] || {}), ...days };
  for (const id of Object.keys(people)) for (const k of Object.keys(people[id])) if (!people[id][k]) delete people[id][k];
  const out = { connected: !!d || Object.keys(m).length > 0, calendar: !!d, ...(d || {}), people, manual: m };
  return new Response(JSON.stringify(out), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
async function daysOff(request, env) {
  if (!env.SPEND_KV) return json({ error: "SPEND_KV not bound" }, 500);
  if (request.method === "GET") return json((await env.SPEND_KV.get(MANUAL_OFF_KEY, "json")) || {});
  if (request.method !== "POST") return json({ error: "GET or POST" }, 405);
  let b; try { b = await request.json(); } catch { return json({ error: "bad json" }, 400); }
  const id = String(b.ownerId || ""), date = String(b.date || ""), v = Number(b.value);
  if (!/^\d+$/.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || ![0, 0.5, 1].includes(v)) return json({ error: "ownerId, date and value (0, 0.5 or 1) required" }, 400);
  const m = (await env.SPEND_KV.get(MANUAL_OFF_KEY, "json")) || {};
  m[id] = m[id] || {};
  // 0 = working: kept as an explicit 0 so it also overrides a calendar day off.
  m[id][date] = v;
  await env.SPEND_KV.put(MANUAL_OFF_KEY, JSON.stringify(m));
  return json({ ok: true });
}
async function googleSpend(url, env) {
  const since = url.searchParams.get("since") || "", until = url.searchParams.get("until") || "9999-12-31";
  if (!env.SPEND_KV) return json({ connected: false, rows: [] });
  const d = await env.SPEND_KV.get(GOOGLE_SPEND_KEY, "json");
  if (!d) return json({ connected: false, rows: [] });
  return new Response(JSON.stringify({ connected: true, updatedAt: d.updatedAt, currency: d.currency, rows: (d.rows || []).filter((r) => r.date >= since && r.date <= until) }),
    { headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
