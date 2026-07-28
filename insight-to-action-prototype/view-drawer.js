/* ============================================================
   Account drawer.
   This is where the extraction → CDP → decision pipeline lives now.
   It is not a tab, because nobody's job is "look at a pipeline".
   Its only purpose is to justify one recommendation on one account.
   ============================================================ */

function openDrawer(id) { mutate((S) => { S.drawerId = id; }); }
function closeDrawer() { mutate((S) => { S.drawerId = null; }); }

/* Accounts without a hand-authored transcript still get honest evidence:
   what was typed, what was left null, and why. */
function evidenceFor(a) {
  if (HERO_EVIDENCE[a.id]) return HERO_EVIDENCE[a.id];

  const live = a.archetype !== "unknown";
  if (!live) {
    return {
      transcript: "[No right-party contact. Nothing was said, so nothing is written.]",
      callMeta: `${a.contactAttempts} attempt${a.contactAttempts === 1 ? "" : "s"} · last outcome: ${a.lastOutcome}`,
      fields: [
        { field: "reason_code", value: null, conf: a.confidence },
        { field: "rpc_flag", value: "false", conf: 0.97 },
        { field: "attempts_since_rpc", value: String(a.contactAttempts), conf: 0.99 },
        { field: "stated_amount", value: null, conf: 0 },
        { field: "stated_date", value: null, conf: 0 },
      ],
      history: [{ day: "recent", what: a.lastOutcome, ok: false }],
      synthetic: true,
    };
  }

  const fields = [
    { field: "reason_code", value: a.reason, conf: a.confidence },
    { field: "archetype", value: a.archetype, conf: Math.max(0.6, a.confidence - 0.04) },
    { field: "best_contact_window", value: a.bestWindow === "—" ? null : a.bestWindow, conf: a.bestWindow === "—" ? 0.31 : 0.76 },
    a.promise
      ? { field: "stated_amount", value: String(a.promise.amount), conf: 0.8 }
      : { field: "stated_amount", value: null, conf: 0.38 },
    a.promise
      ? { field: "stated_date", value: a.promise.date, conf: 0.77 }
      : { field: "stated_date", value: null, conf: 0.29 },
  ];
  return {
    transcript: `[Summarised] Customer disclosed: ${REASONS[a.reason].plain.toLowerCase()}.`,
    callMeta: `${a.lastOutcome} · archetype ${a.archetypeAgeDays} day${a.archetypeAgeDays === 1 ? "" : "s"} old`,
    fields,
    history: [{ day: "recent", what: a.lastOutcome, ok: a.lastOutcome.indexOf("RPC") === 0 }],
    synthetic: true,
  };
}

function drawerFields(ev) {
  return `<div class="fields">` + ev.fields.map((f) => {
    const isNull = f.value === null || f.value === undefined;
    return `<div class="frow ${isNull ? "isnull" : ""}">
      <span class="fname">${esc(f.field)}</span>
      <span class="fval">${isNull ? "null" : esc(f.value)}</span>
      ${confDot(f.conf)}
    </div>`;
  }).join("") + `</div>`;
}

function renderDrawer() {
  const el = document.getElementById("drawer");
  const scrim = document.getElementById("drawer-scrim");
  if (!STATE.drawerId) {
    el.classList.remove("show"); scrim.classList.remove("show");
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = "";
    return;
  }

  const d = derive();
  const a = d.byId[STATE.drawerId];
  if (!a) { el.classList.remove("show"); scrim.classList.remove("show"); return; }

  const ev = evidenceFor(a);
  const R = REASONS[a.reason];
  const arch = ARCHETYPES[a.archetype];
  const rec = a.rec;
  const h = a.openHandoff;

  const why = rec.kind === "queue" && rec.type
    ? ACTION_TYPES[rec.type].mechanism
    : rec.kind === "chase"
      ? `${ACTION_TYPES[rec.type].mechanism} It has been sitting with ${TEAMS[h.team].label} for ${h.ageDays} day${h.ageDays === 1 ? "" : "s"} against a ${POLICY.sla[h.type]}-day SLA.`
      : rec.kind === "contact"
        ? `${arch.blurb} ${arch.name} runs on a ${arch.tone.toLowerCase()} script.`
        : "Nothing compliant and useful to do on this account today.";

  el.innerHTML = `
    <div class="dr-head">
      <div class="row1">
        <h2>${esc(a.name)}</h2>
        ${tierPill(a.tier)} ${archPill(a.archetype)} ${bucketPill(a)}
        ${a.overridden ? pill("overridden", "violet") : ""}
        <button class="dr-close" id="dr-x" title="Close (Esc)">&times;</button>
      </div>
      <div class="dr-sub">
        <span class="acctid">${esc(a.id)}</span>
        <span>Exposure <b>${moneyExact(a.exposure)}</b></span>
        <span>EMI <b>${moneyExact(a.emi)}</b></span>
        <span>${a.daysToDue !== null ? `Due in ${a.daysToDue} days` : `${a.dpd} days past due`}</span>
        <span>${a.contactAttempts} attempts · ${a.attemptsThisWeek} this week</span>
      </div>
    </div>

    <div class="dr-body">
      ${note("The old prototype made the extraction pipeline a destination. It is not one. It belongs here, underneath a recommendation, answering the only question an operator asks: why should I believe this?")}

      <div class="dr-sec">
        <h4>Recommendation</h4>
        <div class="reco">
          <div class="big">${esc(rec.label)}</div>
          <div class="who">${rec.kind === "queue" ? "Would be written into" : rec.kind === "chase" ? "Currently sitting with" : "Executed by"} ${esc(rec.who)}${rec.channel ? ` · ${CHANNEL_LABEL[rec.channel]} at ₹${POLICY.costPerTouch[rec.channel]}/touch` : ""}</div>
          <div class="why">${esc(why)}</div>
        </div>
      </div>

      <div class="dr-sec">
        <h4>Why — what the customer actually said</h4>
        <div class="quote">${esc(ev.transcript)}
          <div class="quote-meta">${esc(ev.callMeta)}</div>
        </div>
      </div>

      <div class="dr-sec">
        <h4>What was written to the CDP <span class="muted" style="text-transform:none;letter-spacing:0">— typed, versioned, null below threshold</span></h4>
        ${drawerFields(ev)}
        <div class="legend">
          <span>Confidence: <span class="confdot lvl-3"><i></i><i></i><i></i></span> ≥0.85 &nbsp; <span class="confdot lvl-2"><i></i><i></i><i></i></span> 0.65–0.85 &nbsp; <span class="confdot lvl-1"><i></i><i></i><i></i></span> below</span>
          <span>A <i style="background:none"></i><em class="muted">null</em> is a deliberate refusal to guess, not a gap in the model.</span>
        </div>
      </div>

      <div class="dr-sec">
        <h4>Contact history</h4>
        <div class="hist">
          ${ev.history.map((x) => `<div class="hrow">
            <span class="hd">${esc(x.day)}</span>
            <span class="hdot ${x.ok ? "ok" : "no"}"></span>
            <span>${esc(x.what)}</span></div>`).join("")}
        </div>
      </div>

      ${h ? `<div class="dr-sec">
        <h4>Open recommendation with another team</h4>
        <div class="cons ${h.ageDays > POLICY.sla[h.type] ? "block" : ""}">
          <span>${esc(ACTION_TYPES[h.type].label)} → <b>${esc(TEAMS[h.team].label)}</b></span>
          <span style="margin-left:auto">${stepper(h.status)}</span>
          ${slaPill(d.handoffs.find((x) => x.id === h.id))}
        </div>
      </div>` : ""}

      <div class="dr-sec">
        <h4>Policy constraints</h4>
        <div class="constraints">
          ${a.blocked.length
            ? a.blocked.map((b) => `<div class="cons block">⛔ ${esc(b)}</div>`).join("")
            : `<div class="cons">✓ Contactable — inside window and under the frequency cap</div>`}
          <div class="cons">Contact window ${esc(POLICY.contactWindow)} · best window for this account <b>${esc(a.bestWindow)}</b></div>
          <div class="cons">Tier ${esc(a.tier)} cost allowance · field visit ${a.tier === "T1" ? "permitted" : a.tier === "T2" ? "permitted above ₹1L exposure" : "not economic"}</div>
        </div>
      </div>

      <div class="dr-sec">
        <h4>Act</h4>
        <div class="dr-actions">
          ${rec.kind === "queue" ? `<button class="btn btn-primary btn-sm" data-dract="queue">Queue → ${esc(rec.who)}</button>` : ""}
          ${h ? `<button class="btn btn-sm" data-dract="nudge">Nudge ${esc(TEAMS[h.team].label)}</button>` : ""}
          <button class="btn btn-sm" data-dract="assign-bot">Assign bot</button>
          <button class="btn btn-sm" data-dract="assign-human">Assign human</button>
          <button class="btn btn-sm" data-dract="assign-field">Assign field</button>
          <button class="btn btn-sm" data-dract="snooze">Snooze</button>
          <label class="muted" style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px">
            Override archetype
            <select class="sel-inline" id="dr-arch">
              ${Object.keys(ARCHETYPES).map((k) => `<option value="${k}" ${k === a.archetype ? "selected" : ""}>${k === "unknown" ? "unknown" : k + " — " + ARCHETYPES[k].name}</option>`).join("")}
            </select>
          </label>
        </div>
        ${note("Every override is logged as a label. Disagreement between the operator and the model is the cheapest training data this system will ever get.")}
      </div>
    </div>`;

  el.classList.add("show");
  el.setAttribute("aria-hidden", "false");
  scrim.classList.add("show");

  el.querySelector("#dr-x").onclick = closeDrawer;
  const archSel = el.querySelector("#dr-arch");
  archSel.onchange = (e) => {
    const v = e.target.value;
    ACTIONS.overrideArchetype(a.id, v);
    toast(`Archetype overridden to ${v === "unknown" ? "unknown" : v + " — " + ARCHETYPES[v].name}`, "info",
      "Logged as a label. Treatment and recommendation recomputed.");
  };

  el.querySelectorAll("[data-dract]").forEach((b) => {
    b.onclick = () => {
      const act = b.getAttribute("data-dract");
      if (act === "queue") {
        const r = ACTIONS.queueRecommended([a.id]);
        if (r.created.length) toast(`Queued ${ACTION_TYPES[r.created[0].type].label} → ${TEAMS[ACTION_TYPES[r.created[0].type].team].label}`, "good",
          `SLA ${POLICY.sla[r.created[0].type]} days. It now appears in the Action Queue and starts aging.`);
        else toast("Nothing to queue on this account", "warn");
      } else if (act === "nudge") {
        ACTIONS.nudge([h.id]);
        toast(`Nudged ${TEAMS[h.team].label}`, "info", "A nudge is not execution. The item keeps aging until they act.");
      } else if (act === "snooze") {
        ACTIONS.snooze([a.id]);
        toast("Snoozed to next cycle", "info");
      } else if (act.indexOf("assign-") === 0) {
        applyAssign([a.id], act.slice(7));
      }
    };
  });
}
