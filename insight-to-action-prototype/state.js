/* ============================================================
   State, mutation and derivation.

   One rule, enforced everywhere: nothing aggregate is ever stored.
   Counts, sums, capacity, SLA breaches and decision cards are all
   recomputed by derive() from the account and handoff arrays.
   A prototype that lets its tiles drift out of step with its tables
   is worse than no prototype at all.
   ============================================================ */

let STATE = null;
let _derived = null;
let _onChange = null;

function initState() {
  const book = buildBook();
  STATE = {
    day: 1,
    tab: "today",
    accounts: book.accounts,
    handoffs: book.handoffs,
    selection: new Set(),
    drawerId: null,
    annotate: false,
    view: "all",
    search: "",
    modelHealthOpen: false,
    dayLog: [],
    lastDaySummary: null,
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

const CHANNEL_LABEL = { bot: "Bot voice", human: "Human agent", field: "Field visit", none: "No contact" };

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
  const verb = ch === "bot" ? "Bot voice reminder" : ch === "human" ? "Human negotiation call" : "Field visit";
  return { kind: "contact", label: verb, who: ch === "field" ? "Field vendor" : TEAMS.floor.label, channel: ch };
}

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
    rec: recommendFor(a, R.fix, open),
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

/* ---------- decision cards ---------- */

function clusterNeedingQueue(accounts, reason) {
  return accounts.filter(
    (a) => a.reason === reason && !a.cured && !a.snoozed && !a.openHandoff && REASONS[reason].fix
  );
}

function buildCards(accounts, handoffs, cap) {
  const cards = [];
  const sum = (arr) => arr.reduce((t, a) => t + a.exposureAtRisk, 0);

  /* 1 — Tier 1 deterministic clusters that nobody has queued yet */
  [["income_timing_mismatch", "due_date_change"], ["mandate_failure", "mandate_reregister"],
   ["amount_confusion", "amount_shortfall"]].forEach(([reason, fix]) => {
    const g = clusterNeedingQueue(accounts, reason);
    if (g.length < 3) return;
    cards.push({
      id: `cluster-${reason}`,
      severity: 2,
      kind: "cluster",
      title: `${g.length} accounts — ${REASONS[reason].plain}`,
      mechanism: ACTION_TYPES[fix].mechanism,
      amount: sum(g),
      cta: `Queue ${ACTION_TYPES[fix].label.toLowerCase()} → ${TEAMS[ACTION_TYPES[fix].team].label}`,
      act: "queue",
      ids: g.map((a) => a.id),
    });
  });

  /* 2 — Recommendations sitting past SLA in someone else's system */
  const breached = handoffs.filter((h) => h.breached);
  if (breached.length) {
    cards.push({
      id: "breached",
      severity: 1,
      kind: "breach",
      title: `${breached.length} recommendations past SLA in other teams' systems`,
      mechanism: "The platform can only recommend. An unexecuted recommendation is a roll waiting to happen — this is the loop staying open.",
      amount: breached.reduce((t, h) => t + h.atRisk, 0),
      cta: "Nudge every breached owner",
      act: "nudge-breached",
      ids: breached.map((h) => h.id),
    });
  }

  /* 3 — Disputes: contact suppressed, clock running, nobody resolving */
  const disputesOpen = accounts.filter((a) => a.suppressed && !a.cured);
  const disputesBreached = disputesOpen.filter((a) => a.openHandoff && a.openHandoff.ageDays > POLICY.sla.dispute_route);
  if (disputesBreached.length >= 2) {
    cards.push({
      id: "disputes",
      severity: 1,
      kind: "compliance",
      title: `${disputesBreached.length} disputes past SLA — contact suppressed, balance aging`,
      mechanism: "Collections pressure cures 9% of disputing customers. Resolving the dispute cures 66%. Until service closes it we cannot legitimately call.",
      amount: disputesBreached.reduce((t, a) => t + a.exposureAtRisk, 0),
      cta: "Escalate to Customer Service",
      act: "escalate-disputes",
      ids: disputesBreached.filter((a) => a.openHandoff).map((a) => a.openHandoff.id),
    });
  }

  /* 4 — Promises falling due today */
  const promises = accounts.filter((a) => a.promiseDueToday);
  if (promises.length >= 3) {
    cards.push({
      id: "promises",
      severity: 2,
      kind: "promise",
      title: `${promises.length} promises fall due today`,
      mechanism: "A promise kept is the cheapest cure available. A same-day bot confirmation lifts kept-rate without spending an agent.",
      amount: promises.reduce((t, a) => t + (a.promise ? a.promise.amount : 0), 0),
      cta: "Assign to bot voice for same-day confirmation",
      act: "assign-bot",
      ids: promises.map((a) => a.id),
    });
  }

  /* 5 — Broken promises need a human, not another bot call */
  const brokenP = accounts.filter((a) => a.promise && a.promise.status === "broken" && !a.cured && !a.assignedTo && a.contactable);
  if (brokenP.length >= 3) {
    cards.push({
      id: "broken",
      severity: 2,
      kind: "promise",
      title: `${brokenP.length} broken promises still on bot treatment`,
      mechanism: "A second automated reminder after a broken promise adds cost and no cure. Human negotiation converts at 51% for capable-but-deprioritising accounts.",
      amount: brokenP.reduce((t, a) => t + a.exposureAtRisk, 0),
      cta: "Move to human agents",
      act: "assign-human",
      ids: brokenP.map((a) => a.id),
    });
  }

  /* 6 — Capacity truth-telling */
  const wantHuman = accounts.filter((a) => !a.cured && a.contactable && a.rec.channel === "human");
  if (wantHuman.length > cap.human.cap) {
    cards.push({
      id: "capacity",
      severity: 2,
      kind: "capacity",
      title: `Human capacity ${cap.human.used}/${cap.human.cap} — ${wantHuman.length} accounts recommended for a human`,
      mechanism: `A human touch costs ₹${POLICY.costPerTouch.human} against ₹${POLICY.costPerTouch.bot} for bot voice. Capacity has to go to the highest ₹ at risk × curability, not the loudest queue.`,
      amount: wantHuman.reduce((t, a) => t + a.exposureAtRisk, 0),
      cta: "Auto-allocate today's capacity",
      act: "auto-allocate",
      ids: [],
    });
  }

  /* 7 — Cross-sell suppression: conduct risk, cheap to fix */
  const stretched = accounts.filter(
    (a) => !a.cured && (a.archetype === "C" || a.reason === "competing_obligation") && !a.openHandoff
  );
  if (stretched.length >= 5) {
    cards.push({
      id: "crosssell",
      severity: 3,
      kind: "cluster",
      title: `${stretched.length} stretched customers still inside cross-sell campaigns`,
      mechanism: ACTION_TYPES.suppress_crosssell.mechanism,
      amount: stretched.reduce((t, a) => t + a.exposureAtRisk, 0),
      cta: `Suppress in ${TEAMS.campaign.label}`,
      act: "queue-suppress",
      ids: stretched.map((a) => a.id),
    });
  }

  cards.sort((x, y) => x.severity - y.severity || y.amount - x.amount);
  return cards.slice(0, 5);
}

/* ---------- the one derivation pass ---------- */

function derive() {
  if (_derived) return _derived;

  const accounts = STATE.accounts.map(enrichAccount);
  const byId = {};
  accounts.forEach((a) => { byId[a.id] = a; });
  const handoffs = STATE.handoffs.map((h) => enrichHandoff(h, byId));

  const used = { human: 0, field: 0, bot: 0 };
  accounts.forEach((a) => { if (a.assignedTo && used[a.assignedTo] !== undefined) used[a.assignedTo]++; });
  const capacity = {
    human: { used: used.human, cap: CAPACITY_BASE.human },
    field: { used: used.field, cap: CAPACITY_BASE.field },
    bot: { used: used.bot, cap: CAPACITY_BASE.bot },
  };

  const live = accounts.filter((a) => a.archetype !== "unknown");
  const contacted = accounts.filter((a) => a.contactAttempts > 0);
  const rolling = accounts.filter((a) => a.rolling);
  const openH = handoffs.filter((h) => h.open);
  const breachedH = openH.filter((h) => h.breached);
  const rolled = accounts.filter((a) => a.rolled);

  const spendToday =
    used.bot * POLICY.costPerTouch.bot +
    used.human * POLICY.costPerTouch.human +
    used.field * POLICY.costPerTouch.field;

  const kpis = {
    rollingCount: rolling.length,
    rollingAmount: rolling.reduce((t, a) => t + a.exposure, 0),
    promisesDueToday: accounts.filter((a) => a.promiseDueToday).length,
    promisesOverdue: accounts.filter((a) => a.promiseOverdue).length,
    rpcRate: contacted.length ? live.length / contacted.length : 0,
    coverage: accounts.length ? live.length / accounts.length : 0,
    bookExposure: accounts.reduce((t, a) => t + a.exposure, 0),
    openHandoffs: openH.length,
    breachedHandoffs: breachedH.length,
    loopCost: breachedH.reduce((t, h) => t + h.atRisk, 0),
    rolledCount: rolled.length,
    curedCount: accounts.filter((a) => a.cured).length,
    spendToday,
    unassigned: accounts.filter((a) => !a.assignedTo && !a.cured && a.contactable).length,
    suppressedCount: accounts.filter((a) => a.suppressed).length,
    cappedCount: accounts.filter((a) => a.attemptsThisWeek >= POLICY.frequencyCapPerWeek).length,
    exceptions: STATE.complianceExceptions,
  };

  const groups = {};
  Object.keys(TEAMS).forEach((t) => { groups[t] = []; });
  handoffs.forEach((h) => { if (groups[h.team]) groups[h.team].push(h); });
  Object.keys(groups).forEach((t) => {
    groups[t].sort((x, y) => (y.breached ? 1 : 0) - (x.breached ? 1 : 0) || y.atRisk - x.atRisk);
  });

  const reasonMix = {};
  accounts.forEach((a) => { reasonMix[a.reason] = (reasonMix[a.reason] || 0) + 1; });

  _derived = { accounts, byId, handoffs, groups, capacity, kpis, reasonMix,
    cards: buildCards(accounts, handoffs, capacity) };
  return _derived;
}

/* ---------- saved views ---------- */

const SAVED_VIEWS = [
  { id: "all", label: "Whole book", hint: "Everything assigned to me" },
  { id: "rolling", label: "Rolling this week", hint: "Pre-due, ≤7 days, uncured" },
  { id: "unassigned", label: "Unassigned & high value", hint: "No channel picked, ₹1L+" },
  { id: "broken", label: "Broken promises", hint: "Committed, then did not pay" },
  { id: "waiting", label: "Waiting on another team", hint: "Recommendation queued elsewhere" },
  { id: "suppressed", label: "Contact suppressed", hint: "Disputes and frequency caps" },
];

function applyView(accounts) {
  const q = STATE.search.trim().toLowerCase();
  let out = accounts;
  switch (STATE.view) {
    case "rolling": out = out.filter((a) => a.rolling); break;
    case "unassigned": out = out.filter((a) => !a.assignedTo && !a.cured && a.exposure >= 100000); break;
    case "broken": out = out.filter((a) => a.promise && a.promise.status === "broken"); break;
    case "waiting": out = out.filter((a) => !!a.openHandoff); break;
    case "suppressed": out = out.filter((a) => a.blocked.length > 0); break;
    default: break;
  }
  if (q) out = out.filter((a) => (a.id + " " + a.name + " " + a.plain).toLowerCase().includes(q));
  return out.slice().sort((x, y) => y.priority - x.priority);
}

/* ---------- actions ----------
   Each returns a plain result the view turns into a toast.
   Capacity and compliance are refused here, not in the UI, so
   every entry point obeys the same rules. */

const ACTIONS = {
  assign(ids, channel) {
    return mutate((S) => {
      const d = derive();
      const cap = CAPACITY_BASE[channel];
      let used = d.accounts.filter((a) => a.assignedTo === channel).length;
      const wanted = ids.map((id) => d.byId[id]).filter(Boolean).sort((x, y) => y.priority - x.priority);

      const refusedCompliance = [];
      const refusedCapacity = [];
      const done = [];

      wanted.forEach((a) => {
        if (a.assignedTo === channel) return;
        if (channel !== "none" && a.blocked.length) { refusedCompliance.push(a); return; }
        if (used >= cap) { refusedCapacity.push(a); return; }
        const raw = S.accounts.find((x) => x.id === a.id);
        if (raw.assignedTo !== channel) used++;
        raw.assignedTo = channel;
        raw.snoozed = false;
        done.push(a);
      });

      /* A swap is only worth suggesting if the refused account genuinely
         outranks the weakest one already seated. Recommending a trade that
         makes the day's allocation worse is not help. */
      let swap = null;
      if (refusedCapacity.length) {
        const seated = d.accounts
          .filter((a) => a.assignedTo === channel && !ids.includes(a.id))
          .sort((x, y) => x.priority - y.priority);
        const best = refusedCapacity.slice().sort((x, y) => y.priority - x.priority)[0];
        if (seated.length && best.priority > seated[0].priority) swap = { out: seated[0], in: best };
      }
      return { done, refusedCompliance, refusedCapacity, swap, channel, cap };
    });
  },

  unassign(ids) {
    return mutate((S) => {
      let n = 0;
      ids.forEach((id) => {
        const a = S.accounts.find((x) => x.id === id);
        if (a && a.assignedTo) { a.assignedTo = null; n++; }
      });
      return { n };
    });
  },

  queueRecommended(ids) {
    return mutate((S) => {
      const d = derive();
      const created = [];
      const skipped = [];
      ids.forEach((id) => {
        const a = d.byId[id];
        if (!a) return;
        const type = a.rec.kind === "queue" ? a.rec.type : null;
        if (!type) { skipped.push(a); return; }
        S.handoffs.push({
          id: `H-${9000 + S.handoffs.length}`,
          accountId: a.id,
          type,
          team: ACTION_TYPES[type].team,
          ageDays: 0,
          status: "queued",
          nudged: false,
          createdDay: S.day,
        });
        created.push({ account: a, type });
      });
      return { created, skipped };
    });
  },

  queueType(ids, type) {
    return mutate((S) => {
      const created = [];
      ids.forEach((id) => {
        const already = S.handoffs.some(
          (h) => h.accountId === id && h.type === type && (h.status === "queued" || h.status === "acknowledged")
        );
        if (already) return;
        S.handoffs.push({
          id: `H-${9000 + S.handoffs.length}`,
          accountId: id, type, team: ACTION_TYPES[type].team,
          ageDays: 0, status: "queued", nudged: false, createdDay: S.day,
        });
        created.push(id);
      });
      return { created, type };
    });
  },

  snooze(ids) {
    return mutate((S) => {
      ids.forEach((id) => {
        const a = S.accounts.find((x) => x.id === id);
        if (a) { a.snoozed = true; a.assignedTo = null; }
      });
      return { n: ids.length };
    });
  },

  suppress(ids) {
    return mutate((S) => {
      ids.forEach((id) => {
        const a = S.accounts.find((x) => x.id === id);
        if (a) { a.suppressed = true; a.assignedTo = null; }
      });
      return { n: ids.length };
    });
  },

  overrideArchetype(id, archetype) {
    return mutate((S) => {
      const a = S.accounts.find((x) => x.id === id);
      if (!a) return { ok: false };
      a.archetype = archetype;
      a.archetypeAgeDays = 0;
      a.overridden = true;
      a.suppressed = archetype === "D";
      return { ok: true, archetype };
    });
  },

  /* ---- handoff lifecycle ---- */
  nudge(hids) {
    return mutate((S) => {
      let n = 0;
      hids.forEach((hid) => {
        const h = S.handoffs.find((x) => x.id === hid);
        if (h && (h.status === "queued" || h.status === "acknowledged") && !h.nudged) { h.nudged = true; n++; }
      });
      return { n };
    });
  },

  escalate(hids) {
    return mutate((S) => {
      let n = 0;
      hids.forEach((hid) => {
        const h = S.handoffs.find((x) => x.id === hid);
        if (h) { h.escalated = true; h.nudged = true; n++; }
      });
      return { n };
    });
  },

  markExecuted(hids) {
    return mutate((S) => {
      let n = 0;
      hids.forEach((hid) => {
        const h = S.handoffs.find((x) => x.id === hid);
        if (h && h.status !== "executed") { h.status = "executed"; h.executedDay = S.day; n++; }
      });
      return { n };
    });
  },

  withdraw(hids) {
    return mutate((S) => {
      let n = 0;
      hids.forEach((hid) => {
        const h = S.handoffs.find((x) => x.id === hid);
        if (h) { h.status = "withdrawn"; n++; }
      });
      return { n };
    });
  },

  convertToHuman(hids) {
    return mutate((S) => {
      const d = derive();
      let moved = 0, refused = 0;
      let used = d.accounts.filter((a) => a.assignedTo === "human").length;
      hids.forEach((hid) => {
        const h = S.handoffs.find((x) => x.id === hid);
        if (!h) return;
        const a = S.accounts.find((x) => x.id === h.accountId);
        if (!a) return;
        if (used >= CAPACITY_BASE.human) { refused++; return; }
        h.status = "withdrawn";
        a.assignedTo = "human";
        used++; moved++;
      });
      return { moved, refused };
    });
  },

  /* ---- allocation ---- */
  autoAllocate() {
    return mutate((S) => {
      const d = derive();
      const pool = d.accounts
        .filter((a) => !a.cured && !a.snoozed && a.contactable)
        .sort((x, y) => y.priority - x.priority);

      const counts = { human: 0, field: 0, bot: 0 };
      S.accounts.forEach((a) => { if (a.assignedTo) a.assignedTo = null; });

      pool.forEach((a) => {
        const raw = S.accounts.find((x) => x.id === a.id);
        const want = a.rec.channel || ARCHETYPES[a.archetype].channel;
        const order = want === "field" ? ["field", "human", "bot"]
          : want === "human" ? ["human", "bot"]
          : ["bot"];
        for (const ch of order) {
          if (counts[ch] < CAPACITY_BASE[ch]) { raw.assignedTo = ch; counts[ch]++; return; }
        }
      });
      return counts;
    });
  },
};
