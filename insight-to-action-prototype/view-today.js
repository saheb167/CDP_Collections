/* ============================================================
   Today — "what do I do this morning?"
   Every tile and every card is derived from the same pass as the
   Worklist and the Queue, so the numbers cannot disagree.
   ============================================================ */

function runCardAction(card) {
  switch (card.act) {
    case "queue": {
      const r = ACTIONS.queueRecommended(card.ids);
      toast(`${r.created.length} recommendations written`, r.created.length ? "good" : "warn",
        r.created.length
          ? `Now open in the Action Queue and aging against an SLA. The platform cannot execute them — it can only make the delay visible.`
          : "Already queued.");
      break;
    }
    case "queue-suppress": {
      const r = ACTIONS.queueType(card.ids, "suppress_crosssell");
      toast(`${r.created.length} cross-sell suppressions written`, "good",
        `Sent to ${TEAMS.campaign.label}. Conduct risk, and it costs nothing to avoid.`);
      break;
    }
    case "nudge-breached": {
      const r = ACTIONS.nudge(card.ids);
      toast(`Nudged ${r.n} owners`, r.n ? "info" : "warn",
        r.n ? "Nudging is not executing. Watch whether the age keeps climbing tomorrow." : "All already nudged.");
      break;
    }
    case "escalate-disputes": {
      const r = ACTIONS.escalate(card.ids);
      toast(`Escalated ${r.n} disputes to ${TEAMS.service.owner}`, "warn",
        "Contact stays suppressed until they close. Pressure on a disputing customer cures 9%.");
      break;
    }
    case "assign-bot": applyAssign(card.ids, "bot"); break;
    case "assign-human": applyAssign(card.ids, "human"); break;
    case "auto-allocate": {
      const c = ACTIONS.autoAllocate();
      const cost = c.bot * POLICY.costPerTouch.bot + c.human * POLICY.costPerTouch.human + c.field * POLICY.costPerTouch.field;
      toast(`Allocated ${c.bot} bot · ${c.human} human · ${c.field} field`, "good",
        `Highest ₹ at risk × curability first, compliance-blocked accounts excluded. Today's committed spend ${moneyExact(cost)}.`);
      break;
    }
    default: break;
  }
}

function renderToday() {
  const d = derive();
  const k = d.kpis;
  const cap = d.capacity;

  const kpis = [
    { l: "Rolling this week", v: k.rollingCount, s: `${money(k.rollingAmount)} exposure · 0 → 1+ DPD`, c: "kpi-bad" },
    { l: "Recommendations past SLA", v: k.breachedHandoffs, s: `${money(k.loopCost)} at risk in other teams' systems`, c: k.breachedHandoffs ? "kpi-bad" : "kpi-good" },
    { l: "Promises due today", v: k.promisesDueToday, s: `${k.promisesOverdue} already overdue`, c: "kpi-warn" },
    { l: "Archetype coverage", v: pct(k.coverage), s: `RPC ${pct(k.rpcRate)} — the honest ceiling`, c: "kpi-accent", spark: COVERAGE_TREND },
    { l: "Committed spend today", v: money(k.spendToday), s: `${cap.bot.used} bot · ${cap.human.used} human · ${cap.field.used} field`, c: "" },
  ];

  const cards = d.cards.map((c) => `
    <div class="deck deck-sev${c.severity}">
      <div class="deck-rail"></div>
      <div class="deck-body">
        <div class="deck-title">${esc(c.title)}</div>
        <div class="deck-mech">${esc(c.mechanism)}</div>
        <div class="deck-meta">
          <span>₹ at risk <b>${money(c.amount)}</b></span>
          ${c.ids.length ? `<span>Affects <b>${c.ids.length}</b> ${c.kind === "breach" || c.kind === "compliance" ? "recommendations" : "accounts"}</span>` : ""}
          <span>${c.severity === 1 ? "Act today" : c.severity === 2 ? "Act this cycle" : "Structural"}</span>
        </div>
      </div>
      <div class="deck-act">
        ${c.ids.length && c.kind !== "capacity" ? `<button class="btn btn-sm btn-ghost" data-cardview="${c.id}">Show me</button>` : ""}
        <button class="btn btn-primary btn-sm" data-card="${c.id}">${esc(c.cta)}</button>
      </div>
    </div>`).join("");

  const planTotal = cap.bot.used + cap.human.used + cap.field.used;

  document.getElementById("view").innerHTML = `
    ${sectionTitle("Today", `Day ${STATE.day} · ${d.accounts.length} accounts · ${money(k.bookExposure)} book · ${k.unassigned} still unassigned`)}

    <div class="kpis">
      ${kpis.map((t) => `<div class="kpi">
        <div class="kpi-label">${esc(t.l)}</div>
        <div class="kpi-value ${t.c}">${esc(t.v)}</div>
        <div class="kpi-sub">${esc(t.s)}</div>
        ${t.spark ? sparkline(t.spark, 74, 28) : ""}
      </div>`).join("")}
    </div>

    ${note("An ops manager does not want a feed of insights. They want a ranked list of decisions with the money attached. Each card below is computed from the live book — queue something and the card shrinks or disappears.")}

    ${sectionTitle("Decisions waiting on you", "Derived from the book, ranked by severity then ₹ at risk. Maximum five — a list of thirty is a list of none.")}
    <div class="decks">${cards || emptyState("Nothing needs a decision", "Every cluster is queued, no recommendation is past SLA and capacity is within budget.")}</div>

    <div class="two" style="margin-top:18px">
      <div class="card">
        <div class="card-head"><h3>Today's plan</h3><span>${planTotal} accounts allocated · ${moneyExact(k.spendToday)} committed</span></div>
        ${note("Cost asymmetry is the whole allocation problem: ₹4 a bot touch, ₹180 a human, ₹950 a field visit before commission. The meters are hard limits, not guidance.")}
        <div class="grid" style="gap:12px">
          ${meter(`Bot voice · ₹${POLICY.costPerTouch.bot}/touch`, cap.bot.used, cap.bot.cap, "bot")}
          ${meter(`Human agents · ₹${POLICY.costPerTouch.human}/touch`, cap.human.used, cap.human.cap, "human")}
          ${meter(`Field visits · ₹${POLICY.costPerTouch.field}/visit`, cap.field.used, cap.field.cap, "field")}
        </div>
        <div style="margin-top:14px;display:flex;gap:8px">
          <button class="btn btn-primary btn-sm" data-card="__alloc">Auto-allocate today</button>
          <button class="btn btn-sm" id="t-clear">Clear allocation</button>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>Compliance rail</h3><span>Target: zero exceptions</span></div>
        ${note("Compliance exceptions are the metric that gets a collections programme shut down. They are shown on the landing screen, not buried in a report.")}
        <div class="constraints">
          <div class="cons"><b>${k.exceptions}</b> &nbsp;contact-policy exceptions this programme
            ${k.exceptions === 0 ? pill("clean", "good") : pill("investigate", "bad")}</div>
          <div class="cons"><b>${k.suppressedCount}</b> &nbsp;accounts suppressed — dispute open, collections contact withheld</div>
          <div class="cons"><b>${k.cappedCount}</b> &nbsp;accounts at the ${POLICY.frequencyCapPerWeek}-per-week frequency cap</div>
          <div class="cons">Calling window <b>${esc(POLICY.contactWindow)}</b> · enforced at assignment, not at dial time</div>
        </div>
        <div class="legend"><span>Assignment attempts that breach either rule are refused by the platform, with the reason shown to the operator.</span></div>
      </div>
    </div>`;

  document.querySelectorAll("[data-card]").forEach((b) => {
    b.onclick = () => {
      const id = b.getAttribute("data-card");
      if (id === "__alloc") return runCardAction({ act: "auto-allocate", ids: [] });
      const card = d.cards.find((c) => c.id === id);
      if (card) runCardAction(card);
    };
  });

  document.querySelectorAll("[data-cardview]").forEach((b) => {
    b.onclick = () => {
      const card = d.cards.find((c) => c.id === b.getAttribute("data-cardview"));
      if (!card) return;
      if (card.kind === "breach" || card.kind === "compliance") return go("queue");
      mutate((S) => {
        S.selection = new Set(card.ids);
        S.view = "all";
        S.search = "";
        S.tab = "worklist";
      });
    };
  });

  document.getElementById("t-clear").onclick = () => {
    const d2 = derive();
    ACTIONS.unassign(d2.accounts.filter((a) => a.assignedTo).map((a) => a.id));
    toast("Allocation cleared", "info");
  };
}
