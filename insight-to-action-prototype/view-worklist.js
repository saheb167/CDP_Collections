/* ============================================================
   Worklist — "who do I work today, and with whom?"
   Ranked by ₹ at risk × curability, never by account number.
   Capacity and compliance are refused loudly, with a swap suggestion,
   because a queue that silently accepts 300 human assignments against
   45 agents is lying to its user.
   ============================================================ */

/* Shared by the drawer, the decision cards and the bulk bar */
function applyAssign(ids, channel) {
  const r = ACTIONS.assign(ids, channel);
  const chLabel = CHANNEL_LABEL[channel];

  if (r.done.length) {
    const cost = r.done.length * POLICY.costPerTouch[channel];
    toast(`${r.done.length} assigned to ${chLabel.toLowerCase()}`, "good",
      `Committed spend ${moneyExact(cost)} at ₹${POLICY.costPerTouch[channel]}/touch.`);
  }

  if (r.refusedCompliance.length) {
    toast(`${r.refusedCompliance.length} refused on compliance`, "bad",
      `${esc(r.refusedCompliance[0].name)} and ${r.refusedCompliance.length - 1} other${r.refusedCompliance.length === 2 ? "" : "s"}: ${esc(r.refusedCompliance[0].blocked[0])}. The platform will not let you contact these.`);
  }

  if (r.refusedCapacity.length) {
    const rank = (a) => `${money(a.exposureAtRisk)} at risk × ${pct(a.curability)} cure`;
    const swap = r.swap
      ? `Best refusal is ${esc(r.swap.in.name)} (${rank(r.swap.in)}). Consider dropping ${esc(r.swap.out.name)} (${rank(r.swap.out)}) to make room.`
      : "Nothing currently seated ranks below the refused accounts, so there is no swap worth making.";
    toast(`${r.refusedCapacity.length} refused — ${chLabel.toLowerCase()} capacity is full at ${r.cap}`, "bad", swap);
  }

  if (!r.done.length && !r.refusedCompliance.length && !r.refusedCapacity.length) {
    toast("Nothing changed — already on that channel", "warn");
  }
  return r;
}

function toggleSel(id) {
  mutate((S) => { S.selection.has(id) ? S.selection.delete(id) : S.selection.add(id); });
}

function viewCounts(all) {
  return {
    all: all.length,
    rolling: all.filter((a) => a.rolling).length,
    unassigned: all.filter((a) => !a.assignedTo && !a.cured && a.exposure >= 100000).length,
    broken: all.filter((a) => a.promise && a.promise.status === "broken").length,
    waiting: all.filter((a) => !!a.openHandoff).length,
    suppressed: all.filter((a) => a.blocked.length > 0).length,
  };
}

function renderWorklist() {
  const d = derive();
  const rows = applyView(d.accounts);
  const counts = viewCounts(d.accounts);
  const shown = rows.slice(0, 60);

  const railHtml = SAVED_VIEWS.map((v) => `
    <button class="viewbtn ${STATE.view === v.id ? "on" : ""}" data-view="${v.id}">
      <b>${esc(v.label)}<span class="cnt muted">${counts[v.id]}</span></b>
      <span>${esc(v.hint)}</span>
    </button>`).join("");

  const body = shown.map((a) => {
    const selected = STATE.selection.has(a.id);
    const rec = a.rec;
    return `<tr class="clickable ${selected ? "sel" : ""}" data-id="${a.id}">
      <td class="checkcol"><input type="checkbox" data-check="${a.id}" ${selected ? "checked" : ""}></td>
      <td class="acct">
        <div class="acctname">${esc(a.name)} ${a.hero ? pill("evidenced", "violet") : ""}</div>
        <div class="acctid">${esc(a.id)} ${tierPill(a.tier)} ${archPill(a.archetype)}</div>
      </td>
      <td class="num">
        <div>${money(a.exposure)}</div>
        <div class="cellsub">${money(a.exposureAtRisk)} at risk</div>
      </td>
      <td>${bucketPill(a)}</td>
      <td>
        <div>${esc(a.plain)}</div>
        <div class="cellsub">${a.reasonCat === "unknown" ? "no right-party contact" : a.reasonCat + " · cure " + pct(a.curability)}</div>
      </td>
      <td>
        <div>${esc(rec.label)}</div>
        <div class="cellsub">${rec.kind === "queue" ? "queue → " : rec.kind === "chase" ? "waiting on " : ""}${esc(rec.who)}</div>
      </td>
      <td>${a.assignedTo ? channelPill(a.assignedTo) : `<span class="muted">unassigned</span>`}</td>
      <td>
        <div>${esc(a.bestWindow)}</div>
        <div class="cellsub">${a.blocked.length ? `<span style="color:#ff8b78">blocked</span>` : `${a.attemptsThisWeek}/${POLICY.frequencyCapPerWeek} this week`}</div>
      </td>
      <td>
        <div>${esc(a.lastOutcome)}</div>
        ${a.promise ? `<div class="cellsub">promise ${moneyExact(a.promise.amount)} ${esc(a.promise.date)} · ${esc(a.promise.status)}</div>` : ""}
      </td>
    </tr>`;
  }).join("");

  document.getElementById("view").innerHTML = `
    ${sectionTitle("Worklist", `${rows.length} accounts in this view · ranked by ₹ at risk × curability, not by account number`)}
    ${note("Ranking by exposure alone sends agents at accounts nobody can cure. Ranking by curability alone sends them at trivial balances. The product ranks on the product of the two, and shows both numbers so the operator can disagree.")}
    <div class="wl-layout">
      <div class="views">${railHtml}</div>
      <div>
        <div class="wl-toolbar">
          <input class="search" id="wl-search" placeholder="Search name, account, reason…" value="${esc(STATE.search)}">
          <span class="muted">${shown.length < rows.length ? `showing top ${shown.length} of ${rows.length}` : `${rows.length} rows`}</span>
          <span style="margin-left:auto"></span>
          <button class="btn btn-sm" id="wl-selall">Select all shown</button>
          <button class="btn btn-sm" id="wl-clear">Clear selection</button>
        </div>
        ${rows.length === 0
          ? emptyState("Nothing in this view", "Every account matching this filter has been actioned, cured or suppressed.")
          : `<div class="tablewrap"><table>
          <thead><tr>
            <th class="checkcol"></th>
            <th>Account</th><th class="num">Exposure</th><th>Status</th>
            <th>What's wrong</th><th>Recommended action</th><th>Assigned</th>
            <th>Contact window</th><th>Last outcome</th>
          </tr></thead>
          <tbody>${body}</tbody></table></div>`}
      </div>
    </div>`;

  /* rail */
  document.querySelectorAll("[data-view]").forEach((b) => {
    b.onclick = () => mutate((S) => { S.view = b.getAttribute("data-view"); });
  });

  /* search — keep focus and caret across the re-render */
  const s = document.getElementById("wl-search");
  s.oninput = (e) => {
    const v = e.target.value;
    const pos = e.target.selectionStart;
    mutate((S) => { S.search = v; });
    const again = document.getElementById("wl-search");
    if (again) { again.focus(); again.setSelectionRange(pos, pos); }
  };

  document.getElementById("wl-selall").onclick = () =>
    mutate((S) => { shown.forEach((a) => S.selection.add(a.id)); });
  document.getElementById("wl-clear").onclick = () =>
    mutate((S) => { S.selection.clear(); });

  document.querySelectorAll("[data-check]").forEach((c) => {
    c.onclick = (e) => { e.stopPropagation(); toggleSel(c.getAttribute("data-check")); };
  });
  document.querySelectorAll("tr[data-id]").forEach((tr) => {
    tr.onclick = () => openDrawer(tr.getAttribute("data-id"));
  });

  renderBulkBar();
}

function renderBulkBar() {
  const bar = document.getElementById("bulkbar");
  const ids = Array.from(STATE.selection);
  if (STATE.tab !== "worklist" || ids.length === 0) {
    bar.classList.remove("show");
    bar.innerHTML = "";
    return;
  }
  const d = derive();
  const sel = ids.map((i) => d.byId[i]).filter(Boolean);
  const atRisk = sel.reduce((t, a) => t + a.exposureAtRisk, 0);
  const queueable = sel.filter((a) => a.rec.kind === "queue").length;
  const blocked = sel.filter((a) => a.blocked.length).length;

  bar.innerHTML = `
    <b>${sel.length} selected</b>
    <span class="muted">${money(atRisk)} at risk${blocked ? ` · ${blocked} contact-blocked` : ""}</span>
    <span class="sep"></span>
    <button class="btn btn-sm" data-bulk="assign-bot">Bot voice</button>
    <button class="btn btn-sm" data-bulk="assign-human">Human</button>
    <button class="btn btn-sm" data-bulk="assign-field">Field</button>
    <span class="sep"></span>
    <button class="btn btn-primary btn-sm" data-bulk="queue" ${queueable ? "" : "disabled"}>Queue recommendation${queueable ? ` (${queueable})` : ""}</button>
    <button class="btn btn-sm" data-bulk="snooze">Snooze</button>
    <button class="btn btn-sm btn-danger" data-bulk="suppress">Suppress</button>
    <span class="sep"></span>
    <button class="btn btn-sm btn-ghost" data-bulk="clear">Clear</button>`;
  bar.classList.add("show");

  bar.querySelectorAll("[data-bulk]").forEach((b) => {
    b.onclick = () => {
      const act = b.getAttribute("data-bulk");
      if (act === "clear") return mutate((S) => S.selection.clear());
      if (act.indexOf("assign-") === 0) return applyAssign(ids, act.slice(7));
      if (act === "queue") {
        const r = ACTIONS.queueRecommended(ids);
        const byTeam = {};
        r.created.forEach((c) => {
          const t = ACTION_TYPES[c.type].team;
          byTeam[t] = (byTeam[t] || 0) + 1;
        });
        const detail = Object.keys(byTeam).map((t) => `${byTeam[t]} → ${TEAMS[t].label}`).join(" · ");
        toast(`${r.created.length} recommendations written`, r.created.length ? "good" : "warn",
          r.created.length
            ? `${detail}. They are now other people's work, and they start aging today.`
            : "None of the selected accounts have a deterministic fix available.");
        return mutate((S) => S.selection.clear());
      }
      if (act === "snooze") { ACTIONS.snooze(ids); toast(`${ids.length} snoozed`, "info"); return mutate((S) => S.selection.clear()); }
      if (act === "suppress") { ACTIONS.suppress(ids); toast(`${ids.length} suppressed from contact`, "warn", "Use this when a dispute or a hardship policy hold applies."); return mutate((S) => S.selection.clear()); }
    };
  });
}
