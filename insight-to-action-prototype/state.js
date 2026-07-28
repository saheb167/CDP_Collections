/* ============================================================
   State, mutation and derivation.

   One rule, enforced everywhere: nothing aggregate is ever stored.
   Counts, sums, SLA breaches and decision cards are all recomputed
   by derive() from the account and handoff arrays. A prototype that
   lets its tiles drift out of step with its tables is worse than no
   prototype at all.

   This is a point-in-time view of one voice book: the numbers come
   straight from the seed and never move.
   ============================================================ */

let STATE = null;
let _derived = null;
let _onChange = null;

function initState() {
  const book = buildBook();
  STATE = {
    day: 1,
    tab: "dashboard",
    accounts: book.accounts,
    handoffs: book.handoffs,
    selection: new Set(),
    drawerId: null,
    view: "all",
    search: "",
    filters: { arch: null, tier: null, cat: null, action: null, status: null },
    page: 0,
    complianceExceptions: 0,
  };
  _derived = null;
}

function onStateChange(fn) { _onChange = fn; }

function mutate(fn) {
  const out = fn(STATE);
  _derived = null;
  if (_onChange) _onChange();
  return out;
}

function resetAll() {
  initState();
  if (_onChange) _onChange();
}

/* ---------- helpers ---------- */

const TODAY_DOM = () => 7 + STATE.day; // day-of-month the book thinks it is

function promiseDom(p) {
  if (!p) return null;
  const n = parseInt(p.date, 10);
  return isNaN(n) ? null : n;
}

function bucketOf(a) {
  if (a.daysToDue !== null) return "Pre-due";
  if (a.dpd <= 15) return "1–15 DPD";
  if (a.dpd <= 30) return "16–30 DPD";
  if (a.dpd <= 60) return "31–60 DPD";
  return "61+ DPD";
}

/* Probability the account gets materially worse this cycle if nobody acts.
   Pre-due accounts carry the roll-rate metric the programme is judged on. */
function riskWeight(a) {
  if (a.cured) return 0;
  if (a.daysToDue !== null) return Math.min(0.6, 0.62 - a.daysToDue * 0.05);
  if (a.dpd <= 15) return 0.55;
  if (a.dpd <= 30) return 0.42;
  if (a.dpd <= 60) return 0.3;
  return 0.18;
}

const CHANNEL_LABEL = { voice: "Voice", none: "No contact" };

function openHandoffFor(id) {
  return STATE.handoffs.find(
    (h) => h.accountId === id && (h.status === "queued" || h.status === "acknowledged")
  ) || null;
}

/* What the platform recommends, and — crucially — who has to execute it.
   Voice is the only channel we own. Everything else is a handoff. */
function recommendFor(a, fix, open) {
  if (a.cured) return { kind: "none", label: "Cured this cycle", who: "—", channel: null };
  if (a.snoozed) return { kind: "none", label: "Snoozed to next cycle", who: "—", channel: null };

  if (a.suppressed) {
    if (open && open.type === "dispute_route") {
      return { kind: "chase", type: "dispute_route", label: "Chase dispute resolution",
        who: TEAMS.service.label, channel: null, handoff: open };
    }
    return { kind: "queue", type: "dispute_route", label: "Route dispute, suppress contact",
      who: TEAMS.service.label, channel: null };
  }

  if (fix) {
    if (open) {
      return { kind: "chase", type: open.type, label: `Chase ${ACTION_TYPES[open.type].label.toLowerCase()}`,
        who: TEAMS[open.team].label, channel: null, handoff: open };
    }
    return { kind: "queue", type: fix, label: ACTION_TYPES[fix].label,
      who: TEAMS[ACTION_TYPES[fix].team].label, channel: null };
  }

  const ch = ARCHETYPES[a.archetype].channel;
  if (ch === "none") return { kind: "none", label: "Hold — no compliant action", who: "—", channel: null };
  return { kind: "contact", label: `Voice — ${ARCHETYPES[a.archetype].tone.toLowerCase()}`, who: TEAMS.floor.label, channel: "voice" };
}

/* A stable key for the Worklist's Action filter — collapses the many
   possible recommendation labels down to the handful an operator filters by. */
function actionKeyFor(rec) {
  if (rec.kind === "contact") return "voice";
  if (rec.kind === "queue" || rec.kind === "chase") return rec.type;
  return "none";
}

const ACTION_FILTER_LABELS = { voice: "Voice outreach", none: "No action needed" };

function enrichAccount(a) {
  const R = REASONS[a.reason] || REASONS.unknown;
  const open = openHandoffFor(a.id);
  const rw = riskWeight(a);
  const blocked = [];
  if (a.suppressed) blocked.push("Dispute open — collections contact suppressed");
  if (a.attemptsThisWeek >= POLICY.frequencyCapPerWeek)
    blocked.push(`Frequency cap reached (${POLICY.frequencyCapPerWeek} contacts this week)`);

  const pd = promiseDom(a.promise);
  const promiseDueToday = !!(a.promise && a.promise.status === "pending" && pd === TODAY_DOM());
  const promiseOverdue = !!(a.promise && a.promise.status === "pending" && pd !== null && pd < TODAY_DOM());
  const rec = recommendFor(a, R.fix, open);

  return Object.assign({}, a, {
    plain: R.plain,
    reasonCat: R.cat,
    curability: R.curability,
    fix: R.fix,
    openHandoff: open,
    bucket: bucketOf(a),
    rolling: !a.cured && a.daysToDue !== null && a.daysToDue <= 7,
    riskWeight: rw,
    exposureAtRisk: Math.round(a.exposure * rw),
    blocked,
    contactable: blocked.length === 0,
    rec,
    actionKey: actionKeyFor(rec),
    promiseDueToday,
    promiseOverdue,
    priority: Math.round(a.exposure * R.curability * rw),
    archetypeStale: a.archetypeAgeDays !== null && a.archetypeAgeDays > 7,
  });
}

function enrichHandoff(h, byId) {
  const a = byId[h.accountId];
  const sla = POLICY.sla[h.type];
  const open = h.status === "queued" || h.status === "acknowledged";
  return Object.assign({}, h, {
    account: a || null,
    meta: ACTION_TYPES[h.type],
    sla,
    open,
    breached: open && h.ageDays > sla,
    daysLeft: sla - h.ageDays,
    atRisk: a ? a.exposureAtRisk : 0,
  });
}

/* ---------- the one derivation pass ---------- */

function derive() {
  if (_derived) return _derived;

  const accounts = STATE.accounts.map(enrichAccount);
  const byId = {};
  accounts.forEach((a) => { byId[a.id] = a; });
  const handoffs = STATE.handoffs.map((h) => enrichHandoff(h, byId));

  const live = accounts.filter((a) => a.archetype !== "unknown");
  const contacted = accounts.filter((a) => a.contactAttempts > 0);

  const kpis = {
    rpcRate: contacted.length ? live.length / contacted.length : 0,
    coverage: accounts.length ? live.length / accounts.length : 0,
  };

  const reasonMix = {};
  accounts.forEach((a) => { reasonMix[a.reason] = (reasonMix[a.reason] || 0) + 1; });

  _derived = { accounts, byId, handoffs, kpis, reasonMix };
  return _derived;
}

/* ---------- saved views ---------- */

const SAVED_VIEWS = [
  { id: "all", label: "Whole book", hint: "Everything assigned to me" },
  { id: "rolling", label: "Rolling this week", hint: "Pre-due, ≤7 days, uncured" },
  { id: "unassigned", label: "Unassigned & high value", hint: "Not yet assigned to voice, ₹1L+" },
  { id: "broken", label: "Broken promises", hint: "Committed, then did not pay" },
  { id: "waiting", label: "Waiting on another team", hint: "Recommendation queued elsewhere" },
  { id: "suppressed", label: "Contact suppressed", hint: "Disputes and frequency caps" },
];

function applyView(accounts) {
  const q = STATE.search.trim().toLowerCase();
  const f = STATE.filters || {};
  let out = accounts;
  switch (STATE.view) {
    case "rolling": out = out.filter((a) => a.rolling); break;
    case "unassigned": out = out.filter((a) => !a.assignedTo && !a.cured && a.exposure >= 100000); break;
    case "broken": out = out.filter((a) => a.promise && a.promise.status === "broken"); break;
    case "waiting": out = out.filter((a) => !!a.openHandoff); break;
    case "suppressed": out = out.filter((a) => a.blocked.length > 0); break;
    default: break;
  }
  if (f.arch) out = out.filter((a) => a.archetype === f.arch);
  if (f.tier) out = out.filter((a) => a.tier === f.tier);
  if (f.cat) out = out.filter((a) => a.reasonCat === f.cat);
  if (f.action) out = out.filter((a) => a.actionKey === f.action);
  if (f.status) out = out.filter((a) => a.bucket === f.status);
  if (q) out = out.filter((a) => (a.id + " " + a.name + " " + a.plain).toLowerCase().includes(q));
  return out.slice().sort((x, y) => y.priority - x.priority);
}

/* Page a sorted row set for the Worklist. Every count on the pager is
   derived from the same array the table renders, so they cannot drift. */
const WORKLIST_PAGE_SIZE = 25;

function paginate(rows) {
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / WORKLIST_PAGE_SIZE));
  const page = Math.min(Math.max(0, STATE.page || 0), pages - 1);
  const start = page * WORKLIST_PAGE_SIZE;
  const pageRows = rows.slice(start, start + WORKLIST_PAGE_SIZE);
  return { pageRows, page, pages, total, start, size: WORKLIST_PAGE_SIZE };
}

/* Any control that changes the row set must reset paging to the first
   page, or the manager lands on an empty page after narrowing a filter. */
function setWorklist(patch) {
  mutate((S) => {
    if (patch.view !== undefined) S.view = patch.view;
    if (patch.search !== undefined) S.search = patch.search;
    if (patch.filters !== undefined) S.filters = Object.assign({}, S.filters, patch.filters);
    if (patch.page !== undefined) { S.page = patch.page; return; }
    S.page = 0;
  });
}

