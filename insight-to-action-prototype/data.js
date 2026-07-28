/* ============================================================
   Insight-to-Action — static seed data
   Loaded as a plain script (no ES modules) so the prototype also
   works when index.html is opened directly over file://
   All figures are illustrative. No real customer data.
   ============================================================ */

/* ---- Operating policy the platform must respect ---- */
const POLICY = {
  contactWindow: "09:00 – 19:00",
  frequencyCapPerWeek: 3,
  costPerTouch: { bot: 4, human: 180, field: 950 },
  // How long each receiving team has before the recommendation is breached
  sla: {
    due_date_change: 5,
    mandate_reregister: 3,
    amount_shortfall: 2,
    dispute_route: 7,
    forbearance_review: 2,
    suppress_crosssell: 2,
  },
};

/* ---- Who receives each recommendation. The platform only speaks;
        everything else is a handoff into somebody else's system. ---- */
const TEAMS = {
  lms: { label: "Client LMS", owner: "Servicing Ops", contact: "servicing-ops@lender" },
  mandate: { label: "Mandate / NACH", owner: "Payments Ops", contact: "payments-ops@lender" },
  service: { label: "Service queue", owner: "Customer Service", contact: "service-desk@lender" },
  campaign: { label: "Campaign engine", owner: "Martech", contact: "martech@lender" },
  floor: { label: "Human agents", owner: "In-house floor", contact: "collections-floor@lender" },
};

const ACTION_TYPES = {
  due_date_change: {
    label: "Due-date realignment",
    team: "lms",
    tier: "Tier 1",
    mechanism: "Capacity exists; the calendar is wrong. Shift the EMI date and the auto-debit retry past salary credit.",
  },
  mandate_reregister: {
    label: "Mandate repair",
    team: "mandate",
    tier: "Tier 1",
    mechanism: "A dead mandate turns a willing payer into a delinquent account. Re-register and add a second retry.",
  },
  amount_shortfall: {
    label: "Shortfall confirmation",
    team: "floor",
    tier: "Tier 1",
    mechanism: "Customer believes they have paid. Confirm the real instalment and request the balance as a part-payment.",
  },
  dispute_route: {
    label: "Dispute routing",
    team: "service",
    tier: "Tier 1",
    mechanism: "They will not pay until the dispute clears. Route with an SLA and suppress collections contact meanwhile.",
  },
  forbearance_review: {
    label: "Forbearance review",
    team: "floor",
    tier: "Tier 2",
    mechanism: "Genuine hardship disclosed pre-90-day. Surface part-payment, deferral or step-down before it rolls.",
  },
  suppress_crosssell: {
    label: "Cross-sell suppression",
    team: "campaign",
    tier: "Tier 2",
    mechanism: "Do not push a top-up at a customer who has just said they are stretched. Conduct risk.",
  },
};

/* ---- The closed 12-item reason taxonomy, with the operator-facing
        plain-English phrasing and the fix each one implies ---- */
const REASONS = {
  income_timing_mismatch: { plain: "Salary arrives after the EMI date", cat: "operational", fix: "due_date_change", curability: 0.86 },
  mandate_failure: { plain: "Auto-debit mandate is dead", cat: "operational", fix: "mandate_reregister", curability: 0.82 },
  amount_confusion: { plain: "Paid the wrong amount — thinks they are settled", cat: "operational", fix: "amount_shortfall", curability: 0.74 },
  forgot: { plain: "Simply forgot", cat: "operational", fix: null, curability: 0.79 },
  dispute: { plain: "Withholding over a service dispute", cat: "operational", fix: "dispute_route", curability: 0.58 },
  technical_error: { plain: "Payment failed in the app", cat: "operational", fix: "mandate_reregister", curability: 0.7 },
  competing_obligation: { plain: "Paying another lender first", cat: "credit", fix: null, curability: 0.52 },
  income_delay: { plain: "Salary delayed this month", cat: "credit", fix: null, curability: 0.49 },
  job_loss: { plain: "Lost their job", cat: "credit", fix: "forbearance_review", curability: 0.24 },
  medical: { plain: "Medical emergency", cat: "credit", fix: "forbearance_review", curability: 0.28 },
  wilful: { plain: "Refusing to pay", cat: "credit", fix: null, curability: 0.12 },
  unknown: { plain: "Not reached — nothing disclosed", cat: "unknown", fix: null, curability: 0.35 },
};

/* ---- Archetypes: conversation-derived treatment, not risk ---- */
const ARCHETYPES = {
  A: { name: "Operational fix", tone: "Service", channel: "bot", blurb: "Something is broken in the plumbing, not the wallet." },
  B: { name: "Capable, deprioritising", tone: "Firm, specific", channel: "human", blurb: "Has the money; is paying someone else first." },
  C: { name: "Genuine hardship", tone: "Empathetic, forbearance-led", channel: "human", blurb: "Pressure does not create capacity. Policy conversation." },
  D: { name: "Disputing", tone: "Service, SLA-bound", channel: "none", blurb: "Contact is suppressed until the dispute closes." },
  E: { name: "Evasive", tone: "Formal, compliance-forward", channel: "field", blurb: "No commitment across attempts; escalate within tier allowance." },
  unknown: { name: "No live archetype", tone: "Tier default", channel: "bot", blurb: "TTL expired or never reached. Runs on tier-default treatment." },
};

/* ---- Daily capacity the ops manager is spending ---- */
const CAPACITY_BASE = { human: 45, field: 10, bot: 500 };

/* ---- Hero accounts: fully evidenced, used to prove the drawer ---- */
const HERO_EVIDENCE = {
  "LEAD-10482": {
    transcript: "My salary lands on the 7th every month\u2026 I also have another EMI to pay this month, so things are a bit tight right now.",
    callMeta: "T-3 reminder call \u00b7 2m 14s \u00b7 14 Jul, 10:32",
    fields: [
      { field: "reason_code", value: "income_timing_mismatch", conf: 0.9 },
      { field: "salary_credit_date", value: "7", conf: 0.9 },
      { field: "competing_obligation_count", value: "2", conf: 0.85 },
      { field: "best_contact_window", value: "18:00\u201319:00", conf: 0.78 },
      { field: "stated_amount", value: null, conf: 0.42 },
      { field: "hedge_score", value: "0.35 (low hedge)", conf: 0.9 },
    ],
    history: [
      { day: "14 Jul", what: "Bot voice \u00b7 RPC \u00b7 disclosed salary date", ok: true },
      { day: "12 Jun", what: "Bot voice \u00b7 RPC \u00b7 paid 4 days late", ok: true },
      { day: "13 May", what: "Bot voice \u00b7 no answer", ok: false },
    ],
  },
  "LEAD-10617": {
    transcript: "I lost my job last month\u2026 I want to pay, I just don\u2019t have it right now. Is there any way to restructure?",
    callMeta: "Early-bucket call \u00b7 3m 40s \u00b7 18 Jul, 14:05",
    fields: [
      { field: "reason_code", value: "job_loss", conf: 0.93 },
      { field: "hardship_disclosure", value: "true", conf: 0.93 },
      { field: "severity", value: "high", conf: 0.71 },
      { field: "best_contact_window", value: "afternoons", conf: 0.6 },
      { field: "stated_amount", value: null, conf: 0.3 },
      { field: "stated_date", value: null, conf: 0.25 },
    ],
    history: [
      { day: "18 Jul", what: "Bot voice \u00b7 RPC \u00b7 hardship disclosed", ok: true },
      { day: "09 Jul", what: "Bot voice \u00b7 RPC \u00b7 promise given, then broken", ok: false },
      { day: "02 Jul", what: "Bot voice \u00b7 no answer", ok: false },
    ],
  },
  "LEAD-10739": {
    transcript: "I\u2019m not paying until you sort out that mis-sold insurance premium you added without telling me.",
    callMeta: "16\u201330 DPD call \u00b7 1m 52s \u00b7 20 Jul, 09:47",
    fields: [
      { field: "reason_code", value: "dispute", conf: 0.95 },
      { field: "dispute_flag", value: "true", conf: 0.95 },
      { field: "dispute_type", value: "mis-sold_premium", conf: 0.88 },
      { field: "hedge_score", value: "0.10 (very low hedge)", conf: 0.95 },
      { field: "stated_amount", value: null, conf: 0.2 },
      { field: "stated_date", value: null, conf: 0.15 },
    ],
    history: [
      { day: "20 Jul", what: "Bot voice \u00b7 RPC \u00b7 dispute raised", ok: true },
      { day: "16 Jul", what: "Bot voice \u00b7 RPC \u00b7 refused to discuss", ok: false },
      { day: "11 Jul", what: "Bot voice \u00b7 RPC \u00b7 dispute first mentioned", ok: true },
    ],
  },
  "LEAD-10214": {
    transcript: "I changed my bank account last month. I didn\u2019t know the auto-debit had stopped \u2014 nobody told me.",
    callMeta: "T-2 reminder call \u00b7 1m 38s \u00b7 22 Jul, 11:20",
    fields: [
      { field: "reason_code", value: "mandate_failure", conf: 0.88 },
      { field: "mandate_health_flag", value: "dead", conf: 0.88 },
      { field: "alt_account_available", value: "true", conf: 0.81 },
      { field: "best_contact_window", value: "11:00\u201313:00", conf: 0.74 },
      { field: "stated_amount", value: null, conf: 0.51 },
    ],
    history: [
      { day: "22 Jul", what: "Bot voice \u00b7 RPC \u00b7 mandate failure disclosed", ok: true },
      { day: "21 Jun", what: "Auto-debit bounced \u00b7 no contact attempted", ok: false },
    ],
  },
  "LEAD-10201": {
    transcript: "I\u2019ll pay after the 10th \u2014 I have my credit card bill and another loan going out first.",
    callMeta: "8 DPD call \u00b7 2m 02s \u00b7 21 Jul, 17:44",
    fields: [
      { field: "reason_code", value: "competing_obligation", conf: 0.81 },
      { field: "competing_obligation_count", value: "3", conf: 0.79 },
      { field: "salary_credit_date", value: "10", conf: 0.83 },
      { field: "stated_date", value: "11 Jul", conf: 0.77 },
      { field: "hedge_score", value: "0.62 (hedged)", conf: 0.81 },
      { field: "stated_amount", value: null, conf: 0.44 },
    ],
    history: [
      { day: "21 Jul", what: "Bot voice \u00b7 RPC \u00b7 commitment given (hedged)", ok: true },
      { day: "15 Jul", what: "Bot voice \u00b7 RPC \u00b7 promise given, then broken", ok: false },
    ],
  },
  "LEAD-10233": {
    transcript: "[No right-party contact across four attempts. Two disconnects after the opening line.]",
    callMeta: "Attempt 4 \u00b7 0m 11s \u00b7 23 Jul, 18:52",
    fields: [
      { field: "reason_code", value: null, conf: 0.18 },
      { field: "rpc_flag", value: "false", conf: 0.97 },
      { field: "attempts_since_rpc", value: "4", conf: 0.99 },
      { field: "stated_amount", value: null, conf: 0.0 },
      { field: "stated_date", value: null, conf: 0.0 },
    ],
    history: [
      { day: "23 Jul", what: "Bot voice \u00b7 disconnected after opening", ok: false },
      { day: "20 Jul", what: "Bot voice \u00b7 no answer", ok: false },
      { day: "17 Jul", what: "Bot voice \u00b7 no answer", ok: false },
      { day: "14 Jul", what: "Bot voice \u00b7 disconnected after opening", ok: false },
    ],
  },
};

/* ---- Playbook effectiveness: archetype \u00d7 action \u2192 cure rate ---- */
const PLAYBOOK = [
  { archetype: "A", action: "due_date_change", cure: 0.71, n: 412 },
  { archetype: "A", action: "mandate_reregister", cure: 0.68, n: 297 },
  { archetype: "A", action: "amount_shortfall", cure: 0.63, n: 154 },
  { archetype: "B", action: "retime_to_salary", cure: 0.44, n: 388 },
  { archetype: "B", action: "human_touch", cure: 0.51, n: 226 },
  { archetype: "C", action: "forbearance_review", cure: 0.38, n: 173 },
  { archetype: "C", action: "human_touch", cure: 0.31, n: 141 },
  { archetype: "D", action: "dispute_route", cure: 0.66, n: 98 },
  { archetype: "D", action: "collections_pressure", cure: 0.09, n: 61 },
  { archetype: "E", action: "field_visit", cure: 0.22, n: 87 },
  { archetype: "E", action: "human_touch", cure: 0.14, n: 132 },
];

/* ---- Cost per cure by channel (loaded cost \u00f7 cures) ---- */
const COST_PER_CURE = [
  { channel: "Bot voice", cost: 61, cures: 512, note: "\u20b94/touch \u00b7 high volume, low intensity" },
  { channel: "Human agent", cost: 890, cures: 288, note: "\u20b9180/touch \u00b7 reserve for B, C and broken promises" },
  { channel: "Field visit", cost: 4260, cures: 41, note: "\u20b9950/visit + commission \u00b7 last resort" },
];

/* ---- Archetype coverage, last 8 weeks (honest ceiling: RPC 25\u201335%) ---- */
const COVERAGE_TREND = [22, 24, 23, 27, 29, 28, 30, 31];

/* ---- Model health (Gate 1\u20133 evidence, kept but subordinated) ---- */
const MODEL_HEALTH = {
  liftByCell: {
    tiers: ["T1", "T2", "T3"],
    archetypes: ["A", "B", "C", "D", "E"],
    values: {
      T1: { A: 6.1, B: 4.8, C: 3.2, D: null, E: 1.1 },
      T2: { A: 5.4, B: 6.7, C: 2.9, D: null, E: 0.8 },
      T3: { A: 3.0, B: 2.2, C: 1.6, D: null, E: 0.4 },
    },
  },
  liftByDecile: [0.3, 0.9, 2.1, 4.8, 6.5, 6.9, 5.7, 3.4, 1.2, 0.2],
  calibration: [
    { predicted: 0.06, observed: 0.08 }, { predicted: 0.14, observed: 0.12 },
    { predicted: 0.22, observed: 0.24 }, { predicted: 0.31, observed: 0.29 },
    { predicted: 0.40, observed: 0.43 }, { predicted: 0.49, observed: 0.47 },
    { predicted: 0.58, observed: 0.61 }, { predicted: 0.68, observed: 0.65 },
    { predicted: 0.78, observed: 0.80 }, { predicted: 0.89, observed: 0.86 },
  ],
  extraction: [
    { field: "reason_code", precision: 0.91, nullRate: 0.14 },
    { field: "salary_credit_date", precision: 0.88, nullRate: 0.31 },
    { field: "stated_amount", precision: 0.79, nullRate: 0.46 },
    { field: "stated_date", precision: 0.84, nullRate: 0.38 },
  ],
};

/* ---- Programme-level outcome metrics (vs. control, within-cell) ---- */
const PROGRAMME = {
  rollRateDelta: -3.4,
  rollRateTreated: 8.9,
  rollRateControl: 12.3,
  incrementalRecoveryPer1000: 184000,
  promisesKept: 0.63,
  promisesKeptControl: 0.51,
};
