/* ============================================================
   Run day — deterministic advance of the book.

   The point of the simulation is not realism. It is attribution:
   at the end of the day the operator is told which accounts rolled
   and which unexecuted recommendation was sitting on them when they did.
   ============================================================ */

function runDay() {
  const summary = mutate((S) => {
    const rnd = mulberry32(50000 + S.day * 977);
    const before = {
      coverage: S.accounts.filter((a) => a.archetype !== "unknown").length / S.accounts.length,
      breached: S.handoffs.filter(
        (h) => (h.status === "queued" || h.status === "acknowledged") && h.ageDays > POLICY.sla[h.type]
      ).length,
    };

    const out = {
      spend: 0, touches: { bot: 0, human: 0, field: 0 },
      cures: [], rolls: [], executed: [], newBreaches: 0, newArchetypes: 0,
      promisesKept: 0, promisesBroken: 0,
    };

    /* ---- 1. Spend the capacity that was allocated ---- */
    S.accounts.forEach((a) => {
      if (!a.assignedTo) return;
      out.touches[a.assignedTo]++;
      out.spend += POLICY.costPerTouch[a.assignedTo];
      a.contactAttempts++;
      a.attemptsThisWeek++;
    });

    /* ---- 2. Contact produces labels, but only at the real RPC rate ---- */
    S.accounts.forEach((a) => {
      if (!a.assignedTo || a.cured) return;
      const rpcRate = a.assignedTo === "human" ? 0.46 : a.assignedTo === "field" ? 0.72 : 0.29;
      if (rnd() > rpcRate) {
        a.lastOutcome = rnd() < 0.5 ? "No answer" : "Ringing, no pickup";
        return;
      }
      if (a.archetype === "unknown") {
        const r = rnd();
        const arch = r < 0.34 ? "A" : r < 0.58 ? "B" : r < 0.76 ? "C" : r < 0.85 ? "D" : "E";
        a.archetype = arch;
        a.reason = pickReason(arch, rnd());
        a.archetypeAgeDays = 0;
        a.confidence = Math.round((0.66 + rnd() * 0.3) * 100) / 100;
        a.suppressed = arch === "D";
        out.newArchetypes++;
        a.lastOutcome = "RPC · reason disclosed";
      } else {
        a.lastOutcome = "RPC · contact made";
      }

      /* A contacted, correctly-treated account sometimes just pays */
      const cureP = REASONS[a.reason].curability * (a.assignedTo === "human" ? 0.22 : a.assignedTo === "field" ? 0.26 : 0.12);
      if (rnd() < cureP) {
        a.cured = true;
        a.lastOutcome = "Paid — cured";
        out.cures.push({ id: a.id, name: a.name, how: CHANNEL_LABEL[a.assignedTo], amount: a.emi });
      }
    });

    /* ---- 3. Other teams work their queues, slowly ---- */
    S.handoffs.forEach((h) => {
      if (h.status !== "queued" && h.status !== "acknowledged") return;
      h.ageDays++;
      const push = (h.nudged ? 0.18 : 0) + (h.escalated ? 0.2 : 0);
      if (h.status === "queued" && rnd() < 0.3 + push) h.status = "acknowledged";
      else if (h.status === "acknowledged" && rnd() < 0.34 + push) {
        h.status = "executed";
        h.executedDay = S.day;
        out.executed.push(h);
        const a = S.accounts.find((x) => x.id === h.accountId);
        if (a && !a.cured) {
          if (h.type === "dispute_route") { a.suppressed = false; a.lastOutcome = "Dispute closed by service"; }
          if (rnd() < (REASONS[a.reason] ? REASONS[a.reason].curability : 0.5) * 0.72) {
            a.cured = true;
            a.lastOutcome = `Cured by ${ACTION_TYPES[h.type].label.toLowerCase()}`;
            out.cures.push({ id: a.id, name: a.name, how: ACTION_TYPES[h.type].label, amount: a.emi });
          }
        }
      }
      if ((h.status === "queued" || h.status === "acknowledged") && h.ageDays === POLICY.sla[h.type] + 1) out.newBreaches++;
    });

    /* ---- 4. Promises resolve ---- */
    const dom = 7 + S.day;
    S.accounts.forEach((a) => {
      if (!a.promise || a.promise.status !== "pending") return;
      const pd = parseInt(a.promise.date, 10);
      if (isNaN(pd) || pd > dom) return;
      const keptP = a.archetype === "A" ? 0.78 : a.archetype === "B" ? 0.49 : a.archetype === "C" ? 0.34 : 0.4;
      if (rnd() < keptP) {
        a.promise.status = "kept"; out.promisesKept++;
        if (!a.cured) { a.cured = true; a.lastOutcome = "Promise kept — paid"; }
      } else {
        a.promise.status = "broken"; out.promisesBroken++;
        a.lastOutcome = "Promise broken";
      }
    });

    /* ---- 5. The clock moves, and inaction has a price ---- */
    S.accounts.forEach((a) => {
      if (a.cured) return;

      if (a.daysToDue !== null) {
        a.daysToDue--;
        if (a.daysToDue < 0) {
          const openH = S.handoffs.find(
            (h) => h.accountId === a.id && (h.status === "queued" || h.status === "acknowledged")
          );
          const breachedH = openH && openH.ageDays > POLICY.sla[openH.type];
          const savedByContact = a.assignedTo && rnd() < 0.55;
          if (savedByContact && !breachedH) {
            a.cured = true;
            a.lastOutcome = "Paid on due date after contact";
            out.cures.push({ id: a.id, name: a.name, how: CHANNEL_LABEL[a.assignedTo], amount: a.emi });
            return;
          }
          a.daysToDue = null;
          a.dpd = 1;
          a.rolled = true;
          /* Only a roll that happened while a recommendation was sitting
             unexecuted can honestly be charged to the broken loop. Everything
             else rolled for ordinary reasons and must not be claimed. */
          a.rollAttributed = !!openH;
          a.rollCause = breachedH
            ? `${ACTION_TYPES[openH.type].label} sat ${openH.ageDays} days with ${TEAMS[openH.team].label} against a ${POLICY.sla[openH.type]}-day SLA`
            : openH
              ? `${ACTION_TYPES[openH.type].label} still unexecuted with ${TEAMS[openH.team].label}`
              : a.assignedTo
                ? `Contacted on ${CHANNEL_LABEL[a.assignedTo].toLowerCase()} but no commitment obtained`
                : `No action taken — ${REASONS[a.reason].plain.toLowerCase()}, no recommendation raised`;
          out.rolls.push({ id: a.id, name: a.name, exposure: a.exposure, cause: a.rollCause, attributed: !!openH });
        }
      } else {
        a.dpd++;
      }

      if (a.archetypeAgeDays !== null) {
        a.archetypeAgeDays++;
        if (a.archetypeAgeDays > 12 && a.archetype !== "unknown" && !a.overridden) {
          a.archetype = "unknown";
          a.reason = "unknown";
          a.confidence = 0.2;
          a.suppressed = false;
          a.archetypeAgeDays = null;
        }
      }
    });

    /* ---- 6. New day: capacity resets, weekly caps roll over ---- */
    S.accounts.forEach((a) => {
      a.assignedTo = null;
      a.snoozed = false;
      if ((S.day + 1) % 7 === 1) a.attemptsThisWeek = 0;
    });
    S.selection = new Set();
    S.drawerId = null;
    S.day++;

    const after = {
      coverage: S.accounts.filter((x) => x.archetype !== "unknown").length / S.accounts.length,
      breached: S.handoffs.filter(
        (h) => (h.status === "queued" || h.status === "acknowledged") && h.ageDays > POLICY.sla[h.type]
      ).length,
    };
    out.coverageBefore = before.coverage;
    out.coverageAfter = after.coverage;
    out.breachedBefore = before.breached;
    out.breachedAfter = after.breached;
    S.lastDaySummary = out;
    return out;
  });

  showDaySummary(summary);
}

function showDaySummary(s) {
  const d = derive();
  const attributed = s.rolls.filter((r) => r.attributed);
  const cureValue = s.cures.reduce((t, c) => t + c.amount, 0);
  const rollValue = s.rolls.reduce((t, r) => t + r.exposure, 0);

  showModal(`
    <div class="md-head">
      <h2>End of day ${STATE.day - 1}</h2>
      ${pill(`now day ${STATE.day}`, "info")}
      <button class="dr-close" style="margin-left:auto" data-md="x">&times;</button>
    </div>
    <div class="md-body">
      <div class="md-stats">
        <div class="md-stat"><div class="l">Cured</div><div class="v kpi-good">${s.cures.length}</div>
          <div class="kpi-sub">${moneyExact(cureValue)} collected</div></div>
        <div class="md-stat"><div class="l">Rolled 0 → 1+ DPD</div><div class="v kpi-bad">${s.rolls.length}</div>
          <div class="kpi-sub">${money(rollValue)} moved bucket</div></div>
        <div class="md-stat"><div class="l">Spend</div><div class="v">${moneyExact(s.spend)}</div>
          <div class="kpi-sub">${s.touches.bot} bot · ${s.touches.human} human · ${s.touches.field} field</div></div>
      </div>

      ${attributed.length ? `
      <div>
        <h4 style="font-size:11px;text-transform:uppercase;letter-spacing:.6px;color:var(--text-faint);margin:0 0 8px">
          ${attributed.length} of today's ${s.rolls.length} rolls had an unexecuted recommendation sitting on them</h4>
        <div class="attrib">
          ${attributed.slice(0, 5).map((r) => `<div class="arow">
            <span><b>${esc(r.name)}</b> <span class="acctid">${esc(r.id)}</span><br>
            <span class="dim" style="font-size:11.5px">${esc(r.cause)}</span></span>
            <span>${money(r.exposure)}</span></div>`).join("")}
        </div>
      </div>` : `<div class="cons">No roll today was attributable to an unexecuted recommendation. That is the target state.</div>`}

      <div class="md-stats">
        <div class="md-stat"><div class="l">Recommendations executed</div><div class="v">${s.executed.length}</div>
          <div class="kpi-sub">by other teams, on their own clock</div></div>
        <div class="md-stat"><div class="l">Past SLA</div>
          <div class="v ${s.breachedAfter > s.breachedBefore ? "kpi-bad" : "kpi-good"}">${s.breachedAfter}</div>
          <div class="kpi-sub">was ${s.breachedBefore} · ${s.newBreaches} newly breached</div></div>
        <div class="md-stat"><div class="l">Archetype coverage</div><div class="v kpi-accent">${pct(s.coverageAfter)}</div>
          <div class="kpi-sub">was ${pct(s.coverageBefore)} · ${s.newArchetypes} new from RPC</div></div>
      </div>

      <div class="cons">Promises: <b>${s.promisesKept} kept</b>, ${s.promisesBroken} broken. Capacity has reset; nothing is allocated for day ${STATE.day}.</div>
      ${note("These numbers are the same derivation the tiles use. Close this and check the Today tiles — ₹ at risk, breach count and coverage will all reconcile.")}
    </div>
    <div class="md-foot">
      <button class="btn" data-md="queue">Open Action Queue</button>
      <button class="btn btn-primary" data-md="x">Start day ${STATE.day}</button>
    </div>`);
}

/* ---- modal plumbing ---- */
function showModal(html) {
  const m = document.getElementById("modal");
  const sc = document.getElementById("modal-scrim");
  m.innerHTML = html;
  m.classList.add("show");
  m.setAttribute("aria-hidden", "false");
  sc.classList.add("show");
  m.querySelectorAll("[data-md]").forEach((b) => {
    b.onclick = () => {
      const a = b.getAttribute("data-md");
      closeModal();
      if (a === "queue") go("queue");
    };
  });
}

function closeModal() {
  const m = document.getElementById("modal");
  const sc = document.getElementById("modal-scrim");
  m.classList.remove("show");
  m.setAttribute("aria-hidden", "true");
  sc.classList.remove("show");
}
