/* ============================================================
   What's Working — "where is this actually earning its keep?"
   Playbook effectiveness and cost per cure sit above the fold.
   Calibration and lift charts are real evidence, but they are
   evidence for a claim, so they collapse underneath it.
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

function calibrationSvg() {
  const w = 360, h = 210, pad = 28;
  const x = (v) => pad + v * (w - pad * 2);
  const y = (v) => h - pad - v * (h - pad * 2);
  const pts = MODEL_HEALTH.calibration.map((p) =>
    `<circle class="pt" cx="${x(p.predicted).toFixed(1)}" cy="${y(p.observed).toFixed(1)}" r="3.4"/>`).join("");
  return `<svg class="scatter" viewBox="0 0 ${w} ${h}">
    <line class="axis" x1="${pad}" y1="${h - pad}" x2="${w - pad}" y2="${h - pad}"/>
    <line class="axis" x1="${pad}" y1="${pad}" x2="${pad}" y2="${h - pad}"/>
    <line class="ideal" x1="${x(0)}" y1="${y(0)}" x2="${x(1)}" y2="${y(1)}"/>
    ${pts}
    <text class="lbl" x="${w / 2 - 30}" y="${h - 8}">predicted</text>
    <text class="lbl" x="6" y="${pad - 8}">observed</text>
  </svg>`;
}

function renderMeasure() {
  const d = derive();
  const k = d.kpis;

  const maxCost = Math.max.apply(null, COST_PER_CURE.map((c) => c.cost));
  const costRows = COST_PER_CURE.map((c) => `
    <div class="barrow">
      <span class="lab">${esc(c.channel)}</span>
      <span class="track"><span class="fill ${c.cost > 2000 ? "hbar-red" : c.cost > 500 ? "hbar-amber" : "hbar-green"}"
        style="width:${((c.cost / maxCost) * 100).toFixed(1)}%"></span></span>
      <span class="val">${moneyExact(c.cost)}</span>
    </div>
    <div class="cellsub" style="margin:-4px 0 4px 200px">${esc(c.note)} · ${c.cures} cures</div>`).join("");

  const mixEntries = Object.keys(d.reasonMix)
    .map((r) => ({ r, n: d.reasonMix[r] }))
    .sort((a, b) => b.n - a.n);
  const maxMix = mixEntries[0] ? mixEntries[0].n : 1;
  const mixRows = mixEntries.map((m) => `
    <div class="barrow">
      <span class="lab" title="${esc(m.r)}">${esc(REASONS[m.r] ? REASONS[m.r].plain : m.r)}</span>
      <span class="track"><span class="fill ${REASONS[m.r] && REASONS[m.r].cat === "operational" ? "hbar-green" : REASONS[m.r] && REASONS[m.r].cat === "credit" ? "hbar-amber" : "hbar-blue"}"
        style="width:${((m.n / maxMix) * 100).toFixed(1)}%"></span></span>
      <span class="val">${m.n}</span>
    </div>`).join("");

  const mh = MODEL_HEALTH;
  const maxDec = Math.max.apply(null, mh.liftByDecile);

  document.getElementById("view").innerHTML = `
    ${sectionTitle("What's Working", "Cure rates, cost per cure and coverage — the numbers that decide whether this programme gets renewed")}
    ${note("The measurement question is not 'did treated accounts pay more'. Treated accounts are the ones we chose to treat. Everything below is within-cell against a held-out control in the same tier × archetype, and recovery is reported per 1,000 accounts assigned, not per 1,000 contacted.")}

    <div class="kpis">
      <div class="kpi"><div class="kpi-label">Roll-rate delta</div>
        <div class="kpi-value kpi-good">${PROGRAMME.rollRateDelta}pp</div>
        <div class="kpi-sub">${PROGRAMME.rollRateTreated}% treated vs ${PROGRAMME.rollRateControl}% control</div></div>
      <div class="kpi"><div class="kpi-label">Incremental recovery</div>
        <div class="kpi-value">${money(PROGRAMME.incrementalRecoveryPer1000)}</div>
        <div class="kpi-sub">per 1,000 accounts <b>assigned</b></div></div>
      <div class="kpi"><div class="kpi-label">Promises kept</div>
        <div class="kpi-value kpi-accent">${pct(PROGRAMME.promisesKept)}</div>
        <div class="kpi-sub">vs ${pct(PROGRAMME.promisesKeptControl)} control</div></div>
      <div class="kpi"><div class="kpi-label">Archetype coverage</div>
        <div class="kpi-value">${pct(k.coverage)}</div>
        <div class="kpi-sub">ceiling is RPC ${pct(k.rpcRate)}</div>
        ${sparkline(COVERAGE_TREND, 74, 28)}</div>
      <div class="kpi"><div class="kpi-label">Cures this programme</div>
        <div class="kpi-value kpi-good">${k.curedCount}</div>
        <div class="kpi-sub">${k.rolledCount} rolled · ${k.breachedHandoffs} recommendations stuck</div></div>
    </div>

    <div class="two">
      <div class="card">
        <div class="card-head"><h3>Playbook effectiveness</h3><span>cure rate by archetype × action · click a cell to filter the Worklist</span></div>
        ${playbookGrid()}
        ${note("The bottom-left cell is the one worth arguing about: collections pressure on a disputing customer cures 9%, routing the dispute cures 66%. That single difference is the case for extracting a reason code at all.")}
      </div>

      <div class="card">
        <div class="card-head"><h3>Cost per cure by channel</h3><span>loaded cost ÷ cures</span></div>
        <div class="barchart">${costRows}</div>
        ${note("This is the number that justifies the capacity meters on Today. A field visit is roughly 70× a bot touch. It is only defensible where exposure and curability are both high.")}
      </div>
    </div>

    <div class="two" style="margin-top:14px">
      <div class="card">
        <div class="card-head"><h3>Reason mix across the live book</h3><span>${d.accounts.length} accounts</span></div>
        <div class="barchart">${mixRows}</div>
        <div class="legend">
          <span><i style="background:var(--green)"></i>Operational — fixable without credit judgement</span>
          <span><i style="background:var(--amber)"></i>Credit — capacity or willingness</span>
          <span><i style="background:var(--accent)"></i>Not reached</span>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>Archetype coverage trend</h3><span>8 weeks</span></div>
        <div style="color:var(--accent);margin:8px 0">${sparkline(COVERAGE_TREND, 420, 90)}</div>
        <div class="dim" style="font-size:12px;line-height:1.6">
          Coverage rose from ${COVERAGE_TREND[0]}% to ${COVERAGE_TREND[COVERAGE_TREND.length - 1]}% as call volume grew.
          It cannot exceed right-party contact, which runs 25–35% on this book. The remaining ${100 - COVERAGE_TREND[COVERAGE_TREND.length - 1]}%
          runs on tier-default treatment, and the product says so rather than inventing an archetype.
        </div>
      </div>
    </div>

    <div style="margin-top:18px">
      <div class="collapse-head" id="mh-toggle">
        <h2>Model health</h2>
        <span class="muted" style="font-size:12px">Extraction quality, calibration and within-cell lift — the three gates before any of the above is believable</span>
        <span class="chev">${STATE.modelHealthOpen ? "▲ hide" : "▼ show"}</span>
      </div>
      ${STATE.modelHealthOpen ? `<div class="collapse-body">
        ${note("Demoted deliberately. A collections manager does not open a console to inspect a reliability diagram — but they do need it to exist before they trust a cure rate.")}
        <div class="three">
          <div class="card">
            <div class="card-head"><h3>Gate 1 · Extraction quality</h3><span>precision and honest nulls</span></div>
            <div class="barchart">
              ${mh.extraction.map((e) => `<div class="barrow">
                <span class="lab mono">${esc(e.field)}</span>
                <span class="track"><span class="fill hbar-green" style="width:${(e.precision * 100).toFixed(0)}%"></span></span>
                <span class="val">${pct(e.precision)}</span></div>
                <div class="cellsub" style="margin:-4px 0 4px 200px">null rate ${pct(e.nullRate)} — left blank rather than guessed</div>`).join("")}
            </div>
          </div>
          <div class="card">
            <div class="card-head"><h3>Gate 2 · Calibration</h3><span>predicted vs observed</span></div>
            ${calibrationSvg()}
            <div class="dim" style="font-size:11.5px">Points hug the diagonal, so a 0.7 means 0.7. Without this, ranking a worklist by score is theatre.</div>
          </div>
          <div class="card">
            <div class="card-head"><h3>Gate 3 · Lift by credibility decile</h3><span>defeats cream-skimming</span></div>
            <div class="barchart">
              ${mh.liftByDecile.map((v, i) => `<div class="barrow" style="grid-template-columns:60px 1fr 46px">
                <span class="lab">D${i + 1}</span>
                <span class="track"><span class="fill hbar-blue" style="width:${((v / maxDec) * 100).toFixed(0)}%"></span></span>
                <span class="val">${v.toFixed(1)}pp</span></div>`).join("")}
            </div>
            <div class="dim" style="font-size:11.5px;margin-top:8px">Lift concentrates in deciles 4–7, not in the easiest decile. If it clustered in D1 we would be taking credit for accounts that would have paid anyway.</div>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3>Within-cell lift · tier × archetype</h3><span>pp reduction in 0 → 1+ roll rate vs held-out control</span></div>
          <table class="cellgrid">
            <thead><tr><th style="text-align:left">Tier</th>
              ${mh.liftByCell.archetypes.map((a) => `<th>${a}</th>`).join("")}</tr></thead>
            <tbody>${mh.liftByCell.tiers.map((t) => `<tr><td class="rowhead">${t}</td>
              ${mh.liftByCell.archetypes.map((a) => {
                const v = mh.liftByCell.values[t][a];
                if (v == null) return `<td class="na" title="Contact suppressed — no treatment arm exists">n/a</td>`;
                const int = Math.min(1, v / 7);
                return `<td style="background:rgba(62,207,142,${(0.08 + int * 0.3).toFixed(2)});color:var(--green)"><b>${v.toFixed(1)}</b></td>`;
              }).join("")}</tr>`).join("")}</tbody>
          </table>
          <div class="dim" style="font-size:11.5px;margin-top:8px">Archetype D is n/a by construction: we suppress contact on open disputes, so there is no treatment arm to measure. An empty cell is a design decision, not missing data.</div>
        </div>
      </div>` : ""}
    </div>`;

  document.getElementById("mh-toggle").onclick = () =>
    mutate((S) => { S.modelHealthOpen = !S.modelHealthOpen; });

  document.querySelectorAll("[data-pb]").forEach((td) => {
    td.onclick = () => {
      const arch = td.getAttribute("data-pb");
      mutate((S) => {
        S.tab = "worklist";
        S.view = "all";
        S.search = "";
        S.selection = new Set(derive().accounts.filter((a) => a.archetype === arch).map((a) => a.id));
      });
      toast(`Filtered to archetype ${arch} — ${ARCHETYPES[arch].name}`, "info",
        `${STATE.selection.size} accounts selected on the Worklist. ${esc(ARCHETYPES[arch].blurb)}`);
    };
  });
}
