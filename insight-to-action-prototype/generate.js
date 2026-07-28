/* ============================================================
   Deterministic book generation.
   Seeded PRNG so the portfolio is byte-identical on every reload —
   a prototype whose numbers move on refresh cannot be trusted.
   ============================================================ */

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SURNAMES = ["Sharma", "Iyer", "Reddy", "Khan", "Das", "Nair", "Patel", "Bose", "Menon", "Gupta",
  "Joshi", "Rao", "Verma", "Pillai", "Sinha", "Kaur", "Shetty", "Mehta", "Ghosh", "Bhat"];
const INITIALS = "ARSKMPVNTDJLGH".split("");

/* Which reasons plausibly sit under each archetype */
const ARCH_REASONS = {
  A: ["income_timing_mismatch", "mandate_failure", "amount_confusion", "technical_error", "forgot"],
  B: ["competing_obligation", "income_delay"],
  C: ["job_loss", "medical"],
  D: ["dispute"],
  E: ["wilful", "unknown"],
  unknown: ["unknown"],
};

/* Real books are concentrated, not uniform. A handful of operational
   mechanisms explain most of archetype A, which is precisely why a
   cluster is worth naming on the Today screen. A flat distribution
   would scatter the book into groups too small to act on. */
const ARCH_REASON_WEIGHTS = {
  A: [0.44, 0.25, 0.13, 0.10, 0.08],
  B: [0.62, 0.38],
  C: [0.55, 0.45],
  D: [1],
  E: [0.55, 0.45],
  unknown: [1],
};

function pickWeighted(list, weights, r) {
  let acc = 0;
  for (let i = 0; i < list.length; i++) {
    acc += weights[i];
    if (r <= acc) return list[i];
  }
  return list[list.length - 1];
}

function pickReason(archetype, r) {
  return pickWeighted(ARCH_REASONS[archetype], ARCH_REASON_WEIGHTS[archetype], r);
}

const HERO_SEEDS = [
  { id: "LEAD-10482", name: "R. Sharma", tier: "T2", archetype: "A", reason: "income_timing_mismatch", conf: 0.9,
    exposure: 184000, emi: 8000, daysToDue: 3, dpd: 0, archAge: 2, attempts: 1, weekAttempts: 1,
    promise: { amount: 8000, date: "8 Aug", status: "pending" }, lastOutcome: "RPC \u00b7 salary date disclosed", window: "18:00\u201319:00" },
  { id: "LEAD-10214", name: "A. Iyer", tier: "T1", archetype: "A", reason: "mandate_failure", conf: 0.88,
    exposure: 412000, emi: 17400, daysToDue: 2, dpd: 0, archAge: 1, attempts: 1, weekAttempts: 1,
    promise: null, lastOutcome: "RPC \u00b7 mandate failure disclosed", window: "11:00\u201313:00" },
  { id: "LEAD-10201", name: "S. Reddy", tier: "T2", archetype: "B", reason: "competing_obligation", conf: 0.81,
    exposure: 96000, emi: 5200, daysToDue: null, dpd: 8, archAge: 3, attempts: 3, weekAttempts: 2,
    promise: { amount: 5200, date: "11 Aug", status: "pending" }, lastOutcome: "RPC \u00b7 hedged commitment", window: "17:00\u201319:00" },
  { id: "LEAD-10617", name: "M. Khan", tier: "T1", archetype: "C", reason: "job_loss", conf: 0.93,
    exposure: 338000, emi: 14100, daysToDue: null, dpd: 12, archAge: 6, attempts: 3, weekAttempts: 1,
    promise: { amount: 14100, date: "24 Jul", status: "broken" }, lastOutcome: "RPC \u00b7 hardship disclosed", window: "14:00\u201316:00" },
  { id: "LEAD-10739", name: "P. Das", tier: "T3", archetype: "D", reason: "dispute", conf: 0.95,
    exposure: 42000, emi: 2900, daysToDue: null, dpd: 22, archAge: 4, attempts: 3, weekAttempts: 0,
    promise: null, lastOutcome: "RPC \u00b7 dispute raised", window: "09:00\u201311:00" },
  { id: "LEAD-10233", name: "K. Nair", tier: "T3", archetype: "E", reason: "unknown", conf: 0.18,
    exposure: 58000, emi: 3600, daysToDue: null, dpd: 34, archAge: 9, attempts: 4, weekAttempts: 3,
    promise: null, lastOutcome: "4 attempts \u00b7 no right-party contact", window: "\u2014" },
];

function buildBook() {
  const rnd = mulberry32(20260727);
  const accounts = [];

  HERO_SEEDS.forEach((h) => {
    accounts.push({
      id: h.id, name: h.name, tier: h.tier, exposure: h.exposure, emi: h.emi,
      dpd: h.dpd, daysToDue: h.daysToDue, archetype: h.archetype, archetypeAgeDays: h.archAge,
      reason: h.reason, confidence: h.conf, contactAttempts: h.attempts, attemptsThisWeek: h.weekAttempts,
      /* Copy, never share: runDay() mutates promise.status, and a reference
         back into HERO_SEEDS would make Reset return to whatever day the
         evaluator happened to stop on. */
      promise: h.promise ? Object.assign({}, h.promise) : null,
      lastOutcome: h.lastOutcome, bestWindow: h.window,
      suppressed: h.archetype === "D", assignedTo: null, rolled: false, cured: false,
      overridden: false, snoozed: false, hero: true,
    });
  });

  const pickTier = (r) => (r < 0.15 ? "T1" : r < 0.75 ? "T2" : "T3");

  for (let i = 0; i < 814; i++) {
    const r = rnd();
    const tier = pickTier(rnd());

    // Bucket: 35% pre-due, then a decaying delinquency tail
    let dpd = 0, daysToDue = null;
    const b = rnd();
    if (b < 0.35) daysToDue = 1 + Math.floor(rnd() * 7);
    else if (b < 0.6) dpd = 1 + Math.floor(rnd() * 15);
    else if (b < 0.8) dpd = 16 + Math.floor(rnd() * 15);
    else if (b < 0.93) dpd = 31 + Math.floor(rnd() * 30);
    else dpd = 61 + Math.floor(rnd() * 40);

    // Archetype coverage stays at the honest ceiling set by right-party contact
    const live = rnd() < 0.33;
    let archetype = "unknown";
    if (live) {
      const a = rnd();
      archetype = a < 0.35 ? "A" : a < 0.6 ? "B" : a < 0.78 ? "C" : a < 0.86 ? "D" : "E";
    }
    const reason = pickReason(archetype, rnd());

    const exposure = Math.round((18000 + rnd() * rnd() * 460000) / 1000) * 1000;
    const tenor = 12 + Math.floor(rnd() * 24);
    const emi = Math.round((exposure / tenor) * (1 + rnd() * 0.15) / 100) * 100;

    const attempts = Math.floor(rnd() * 5);
    const weekAttempts = Math.min(3, Math.floor(rnd() * 4));

    let promise = null;
    if (live && rnd() < 0.45) {
      const st = rnd();
      promise = {
        amount: emi,
        date: `${1 + Math.floor(rnd() * 28)} Aug`,
        status: st < 0.5 ? "pending" : st < 0.78 ? "kept" : "broken",
      };
    }

    const outcomes = live
      ? ["RPC \u00b7 commitment given", "RPC \u00b7 reason disclosed", "RPC \u00b7 refused to commit", "RPC \u00b7 callback requested"]
      : ["No answer", "Switched off", "Disconnected after opening", "Wrong number", "Ringing, no pickup"];

    accounts.push({
      id: `LEAD-${10800 + i * 7}`,
      name: `${INITIALS[Math.floor(rnd() * INITIALS.length)]}. ${SURNAMES[Math.floor(rnd() * SURNAMES.length)]}`,
      tier, exposure, emi, dpd, daysToDue,
      archetype,
      archetypeAgeDays: live ? Math.floor(rnd() * 12) : null,
      reason,
      confidence: live ? Math.round((0.62 + rnd() * 0.36) * 100) / 100 : Math.round(rnd() * 0.4 * 100) / 100,
      contactAttempts: attempts,
      attemptsThisWeek: weekAttempts,
      promise,
      lastOutcome: outcomes[Math.floor(rnd() * outcomes.length)],
      bestWindow: live && rnd() < 0.7 ? ["09:00\u201311:00", "11:00\u201313:00", "14:00\u201316:00", "17:00\u201319:00"][Math.floor(rnd() * 4)] : "\u2014",
      suppressed: archetype === "D",
      assignedTo: null,
      rolled: false, cured: false, overridden: false, snoozed: false, hero: false,
    });
  }

  /* ---- Handoffs: recommendations already sitting in someone else's system ---- */
  const handoffs = [];
  let hid = 4100;

  // Hero handoffs are hand-set so the queue always has vivid, evidenced breaches
  const heroHandoffs = [
    { accountId: "LEAD-10482", type: "due_date_change", age: 6, status: "queued" },
    { accountId: "LEAD-10214", type: "mandate_reregister", age: 4, status: "acknowledged" },
    { accountId: "LEAD-10739", type: "dispute_route", age: 9, status: "queued" },
    { accountId: "LEAD-10617", type: "forbearance_review", age: 3, status: "queued" },
  ];
  heroHandoffs.forEach((h) => {
    handoffs.push({
      id: `H-${hid++}`, accountId: h.accountId, type: h.type,
      team: ACTION_TYPES[h.type].team, ageDays: h.age, status: h.status,
      nudged: false, createdDay: 1,
    });
  });

  accounts.forEach((a) => {
    if (a.hero) return;
    const fix = REASONS[a.reason] && REASONS[a.reason].fix;
    if (!fix) return;
    /* Only a minority of deterministic fixes have actually been queued.
       The rest are the operator's job this morning — which is the point. */
    if (rnd() > 0.25) return;
    const st = rnd();
    handoffs.push({
      id: `H-${hid++}`,
      accountId: a.id,
      type: fix,
      team: ACTION_TYPES[fix].team,
      ageDays: Math.floor(rnd() * 10),
      status: st < 0.62 ? "queued" : st < 0.85 ? "acknowledged" : "executed",
      nudged: false,
      createdDay: 1,
    });
  });

  return { accounts, handoffs };
}
