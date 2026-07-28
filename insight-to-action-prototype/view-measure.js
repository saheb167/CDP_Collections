/* ============================================================
   Dashboard — "is this book earning its keep?"
   Point-in-time snapshot: recovered value, promises on the table,
   connectivity and the reason-code mix sit above the fold, backed
   by the playbook effectiveness grid and reason mix below.
   ============================================================ */

function cureColour(v) {
  if (v == null) return "na";
  if (v >= 0.6) return "good";
  if (v >= 0.4) return "warn";
  if (v >= 0.2) return "warn2";
  return "bad";
}

function playbookGrid() {
  const actions = [];
  PLAYBOOK.forEach((p) => { if (actions.indexOf(p.action) < 0) actions.push(p.action); });
  const archs = ["A", "B", "C", "D", "E"];
  const label = (act) => (ACTION_TYPES[act] ? ACTION_TYPES[act].label
    : act === "human_touch" ? "Human negotiation"
    : act === "field_visit" ? "Field visit"
    : act === "retime_to_salary" ? "Retime to salary credit"
    : act === "collections_pressure" ? "Collections pressure" : act);

  const cell = (arch, act) => {
    const p = PLAYBOOK.find((x) => x.archetype === arch && x.action === act);
    if (!p) return `<td class="na">·</td>`;
    const k = cureColour(p.cure);
    const bg = { good: "var(--green-soft)", warn: "var(--amber-soft)", warn2: "rgba(242,150,75,.15)", bad: "var(--red-soft)" }[k];
    const fg = { good: "var(--green)", warn: "var(--amber)", warn2: "#f2964b", bad: "#ff8b78" }[k];
    return `<td class="clickable" style="background:${bg};color:${fg};cursor:pointer"
      data-pb="${arch}" title="${esc(label(act))} on archetype ${arch} — n=${p.n}">
      <b>${pct(p.cure)}</b><div style="font-size:9.5px;opacity:.75">n=${p.n}</div></td>`;
  };

  return `<table class="cellgrid">
    <thead><tr><th style="text-align:left">Action \\ Archetype</th>
      ${archs.map((a) => `<th>${a} · ${esc(ARCHETYPES[a].name)}</th>`).join("")}</tr></thead>
    <tbody>${actions.map((act) => `<tr>
      <td class="rowhead">${esc(label(act))}</td>
      ${archs.map((a) => cell(a, act)).join("")}
    </tr>`).join("")}</tbody></table>`;
}

function renderDashboard() {
  const d = derive();
  const k = d.kpis;

  /* Amount recovered: promises already kept, against the whole book's
     exposure — the honest "how much of this book is actually closed out". */
  const bookExposure = d.accounts.reduce((t, a) => t + a.exposure, 0);
  const recoveredAmount = d.accounts.reduce(
    (t, a) => t + (a.promise && a.promise.status === "kept" ? a.promise.amount : 0), 0);
  const recoveredPct = bookExposure ? recoveredAmount / bookExposure : 0;

  /* Amount promised this week: pending promises falling due within the
     next 7 days of the book's point-in-time "today". */
  const weekStart = TODAY_DOM(), weekEnd = weekStart + 7;
  const promisedThisWeek = d.accounts.filter((a) => {
    if (!a.promise || a.promise.status !== "pending") return false;
    const pd = promiseDom(a.promise);
    return pd !== null && pd >= weekStart && pd < weekEnd;
  });
  const promisedThisWeekAmount = promisedThisWeek.reduce((t, a) => t + a.promise.amount, 0);

  /* Operational vs credit split, of the accounts we've actually reached
     and categorised — "not reached" is excluded from the split itself. */
  const operationalCount = d.accounts.filter((a) => a.reasonCat === "operational").length;
  const creditCount = d.accounts.filter((a) => a.reasonCat === "credit").length;
  const categorised = operationalCount + creditCount;
  const operationalShare = categorised ? operationalCount / categorised : 0;

  const mixEntries = Object.keys(d.reasonMix)
    .map((r) => ({ r, n: d.reasonMix[r] }))
    .sort((a, b) => b.n - a.n);
  const maxMix = mixEntries[0] ? mixEntries[0].n : 1;
  const mixRows = mixEntries.map((m) => {
    const cat = REASONS[m.r] ? REASONS[m.r].cat : "unknown";
    return `
    <div class="barrow clickable" data-cat="${cat}" title="Filter the Worklist to ${esc(CAT_LABEL[cat] || cat)} reasons">
      <span class="lab">${esc(REASONS[m.r] ? REASONS[m.r].plain : m.r)}</span>
      <span class="track"><span class="fill ${cat === "operational" ? "hbar-green" : cat === "credit" ? "hbar-amber" : "hbar-blue"}"
        style="width:${((m.n / maxMix) * 100).toFixed(1)}%"></span></span>
      <span class="val">${m.n}</span>
    </div>`;
  }).join("");

  document.getElementById("view").innerHTML = `
    ${sectionTitle("Dashboard", "Amount recovered, promises on the table, connectivity and the reason-code mix — a point-in-time read of one voice book")}

    <div class="kpis">
      <div class="kpi"><div class="kpi-label">Amount recovered</div>
        <div class="kpi-value kpi-good">${money(recoveredAmount)}</div>
        <div class="kpi-sub">${pct(recoveredPct, 1)} of overall book exposure</div></div>
      <div class="kpi"><div class="kpi-label">Amount promised this week</div>
        <div class="kpi-value kpi-accent">${money(promisedThisWeekAmount)}</div>
        <div class="kpi-sub">${promisedThisWeek.length} pending promise${promisedThisWeek.length === 1 ? "" : "s"}</div></div>
      <div class="kpi"><div class="kpi-label">Connectivity</div>
        <div class="kpi-value">${pct(k.rpcRate)}</div>
        <div class="kpi-sub">right-party contact · ${pct(k.coverage)} archetyped</div></div>
      <div class="kpi"><div class="kpi-label">Operational vs credit</div>
        <div class="kpi-value">${pct(operationalShare)} <span style="font-size:14px;font-weight:500">operational</span></div>
        <div class="kpi-sub">${pct(1 - operationalShare)} credit · of ${categorised} reached accounts</div></div>
    </div>

    <div class="two">
      <div class="card">
        <div class="card-head"><h3>Playbook effectiveness</h3><span>cure rate by archetype × action · click a cell to filter the Worklist</span></div>
        ${playbookGrid()}
        ${note("The bottom-left cell is the one worth arguing about: collections pressure on a disputing customer cures 9%, routing the dispute cures 66%. That single difference is the case for extracting a reason code at all.")}
      </div>

      <div class="card">
        <div class="card-head"><h3>Reason mix across the live book</h3><span>${d.accounts.length} accounts</span></div>
        <div class="barchart">${mixRows}</div>
        <div class="legend">
          <span><i style="background:var(--green)"></i>Operational — fixable without credit judgement</span>
          <span><i style="background:var(--amber)"></i>Credit — capacity or willingness</span>
          <span><i style="background:var(--accent)"></i>Not reached</span>
        </div>
      </div>
    </div>`;

  document.querySelectorAll("[data-pb]").forEach((td) => {
    td.onclick = () => {
      const arch = td.getAttribute("data-pb");
      const n = derive().accounts.filter((a) => a.archetype === arch).length;
      mutate((S) => {
        S.tab = "worklist";
        S.view = "all";
        S.search = "";
        S.page = 0;
        S.filters = { arch, tier: null, cat: null };
      });
      toast(`Worklist filtered to archetype ${arch} — ${ARCHETYPES[arch].name}`, "info",
        `${n} accounts. ${esc(ARCHETYPES[arch].blurb)}`);
    };
  });

  document.querySelectorAll("[data-cat]").forEach((row) => {
    row.onclick = () => {
      const cat = row.getAttribute("data-cat");
      const n = derive().accounts.filter((a) => a.reasonCat === cat).length;
      mutate((S) => {
        S.tab = "worklist";
        S.view = "all";
        S.search = "";
        S.page = 0;
        S.filters = { arch: null, tier: null, cat };
      });
      toast(`Worklist filtered to ${CAT_LABEL[cat] || cat} reasons`, "info",
        `${n} accounts in this reason category.`);
    };
  });
}
