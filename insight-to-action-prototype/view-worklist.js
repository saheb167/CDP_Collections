/* ============================================================
   Worklist — "who do I work today?"
   Ranked by ₹ at risk × curability, never by account number.
   Voice is the only channel we own; compliance is refused loudly,
   because a queue that silently accepts a suppressed account is
   lying to its user.
   ============================================================ */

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

/* Reason-category vocabulary shared with What's Working's reason mix,
   so a chip here reads the same colour as the bar there. */
const CAT_LABEL = { operational: "Operational", credit: "Credit", unknown: "Not reached" };
const CAT_KIND = { operational: "good", credit: "warn", unknown: "info" };
const CAT_BAR = { operational: "green", credit: "amber", unknown: "blue" };

/* Action filter vocabulary — collapses every recommendation down to the
   handful of action keys enrichAccount() assigns via actionKeyFor(). */
const ACTION_FILTER_ORDER = ["voice", ...Object.keys(ACTION_TYPES), "none"];
function actionFilterLabel(key) {
  return ACTION_FILTER_LABELS[key] || ACTION_TYPES[key].label;
}

const STATUS_ORDER = ["Pre-due", "1–15 DPD", "16–30 DPD", "31–60 DPD", "61+ DPD"];

function renderWorklist() {
  const d = derive();
  const rows = applyView(d.accounts);
  const counts = viewCounts(d.accounts);
  const pg = paginate(rows);
  const shown = pg.pageRows;
  const f = STATE.filters || {};
  const anyFilter = !!(f.arch || f.tier || f.cat || f.action || f.status);

  /* Book composition, so each chip tells the manager how much is behind it */
  const archCounts = {}, tierCounts = {}, catCounts = {}, actionCounts = {}, statusCounts = {};
  d.accounts.forEach((a) => {
    archCounts[a.archetype] = (archCounts[a.archetype] || 0) + 1;
    tierCounts[a.tier] = (tierCounts[a.tier] || 0) + 1;
    catCounts[a.reasonCat] = (catCounts[a.reasonCat] || 0) + 1;
    actionCounts[a.actionKey] = (actionCounts[a.actionKey] || 0) + 1;
    statusCounts[a.bucket] = (statusCounts[a.bucket] || 0) + 1;
  });

  const railHtml = SAVED_VIEWS.map((v) => `
    <button class="viewtab ${STATE.view === v.id ? "on" : ""}" data-view="${v.id}" title="${esc(v.hint)}">
      ${esc(v.label)}<span class="cnt">${counts[v.id]}</span>
    </button>`).join("");

  const ALL_LABEL = { arch: "archetypes", tier: "tiers", cat: "reasons", action: "actions", status: "statuses" };
  const select = (key, options, labelFn, counts2) => `
    <select class="fselect" data-fselect="${key}">
      <option value="">All ${ALL_LABEL[key]}</option>
      ${options.map((x) => `<option value="${x}" ${f[key] === x ? "selected" : ""}>${esc(labelFn(x))} (${counts2[x] || 0})</option>`).join("")}
    </select>`;

  const filterHtml = `
    <div class="wl-filters">
      <span class="chiplabel">Archetype</span>
      ${select("arch", ["A", "B", "C", "D", "E"], (x) => ARCHETYPES[x].name, archCounts)}
      <span class="chiplabel">Tier</span>
      ${select("tier", ["T1", "T2", "T3"], (x) => x, tierCounts)}
      <span class="chiplabel">Reason</span>
      ${select("cat", ["operational", "credit", "unknown"], (x) => CAT_LABEL[x], catCounts)}
      <span class="chiplabel">Action</span>
      ${select("action", ACTION_FILTER_ORDER, actionFilterLabel, actionCounts)}
      <span class="chiplabel">Status</span>
      ${select("status", STATUS_ORDER, (x) => x, statusCounts)}
      ${anyFilter ? `<button class="chip chip-clear" data-fclear="1">Clear filters ✕</button>` : ""}
    </div>`;

  const body = shown.map((a) => {
    const selected = STATE.selection.has(a.id);
    const rec = a.rec;
    return `<tr class="clickable ${selected ? "sel" : ""}" data-id="${a.id}">
      <td class="acct">
        <div class="acctname">${esc(a.name)} ${a.hero ? pill("evidenced", "violet") : ""}</div>
        <div class="acctid">${esc(a.id)}</div>
      </td>
      <td>${tierPill(a.tier)}</td>
      <td>${archPill(a.archetype)}</td>
      <td class="num">
        <div>${money(a.exposure)}</div>
        <div class="cellsub">${hbar(a.exposureAtRisk, a.exposure, "red")} ${money(a.exposureAtRisk)} at risk</div>
      </td>
      <td>${bucketPill(a)}</td>
      <td>
        <div>${esc(a.plain)}</div>
        <div class="cellsub"><span class="pill pill-${CAT_KIND[a.reasonCat]}">${CAT_LABEL[a.reasonCat]}</span></div>
      </td>
      <td>
        <div>${hbar(a.curability, 1, CAT_BAR[a.reasonCat])} <b>${pct(a.curability)}</b> curable</div>
      </td>
      <td>
        <div>${esc(rec.label)}</div>
        <div class="cellsub">${rec.kind === "queue" ? "queue → " : rec.kind === "chase" ? "waiting on " : ""}${esc(rec.who)}</div>
      </td>
      <td>
        <div>${esc(a.lastOutcome)}</div>
        ${a.promise ? `<div class="cellsub">promise ${moneyExact(a.promise.amount)} ${esc(a.promise.date)} · ${esc(a.promise.status)}</div>` : ""}
      </td>
    </tr>`;
  }).join("");

  const pager = pg.total === 0 ? "" : `
    <div class="pager">
      <button class="btn btn-sm" data-page="prev" ${pg.page === 0 ? "disabled" : ""}>‹ Prev</button>
      <span class="muted">Rows ${pg.start + 1}–${pg.start + shown.length} of ${pg.total} · page ${pg.page + 1} of ${pg.pages}</span>
      <button class="btn btn-sm" data-page="next" ${pg.page >= pg.pages - 1 ? "disabled" : ""}>Next ›</button>
    </div>`;

  document.getElementById("view").innerHTML = `
    ${sectionTitle("Worklist", `${rows.length} accounts in this view · ranked by ₹ at risk × curability, not by account number`)}
    ${note("Ranking by exposure alone sends agents at accounts nobody can cure. Ranking by curability alone sends them at trivial balances. The product ranks on the product of the two, and shows both — so the operator can disagree. Filter by the same two axes What's Working scores: archetype (treatment) and reason category (the mix).")}
    <div class="wl-viewbar">${railHtml}</div>
    ${filterHtml}
    <div class="wl-toolbar">
      <input class="search" id="wl-search" placeholder="Search name, account, reason…" value="${esc(STATE.search)}">
      <span class="muted">${pg.total} row${pg.total === 1 ? "" : "s"} match${anyFilter ? " (filtered)" : ""}</span>
    </div>
    ${rows.length === 0
      ? emptyState("Nothing in this view", "No account matches this view and filter combination. Clear a filter to widen it.")
      : `<div class="tablewrap"><table>
      <thead><tr>
        <th>Account</th><th>Tier</th><th>Archetype</th><th class="num">Exposure</th><th>Status</th>
        <th>Reason</th><th>Curability<br><span class="muted" style="font-weight:400;font-size:11px">(depends on archetype and due date)</span></th><th>Recommended action</th><th>Last outcome</th>
      </tr></thead>
      <tbody>${body}</tbody></table></div>
      ${pager}`}`;

  /* rail — changing the view resets to page 1 */
  document.querySelectorAll("[data-view]").forEach((b) => {
    b.onclick = () => setWorklist({ view: b.getAttribute("data-view") });
  });

  /* filter dropdowns — reset to page 1 */
  document.querySelectorAll("[data-fselect]").forEach((sel) => {
    sel.onchange = () => {
      const key = sel.getAttribute("data-fselect");
      setWorklist({ filters: { [key]: sel.value || null } });
    };
  });
  const clearBtn = document.querySelector("[data-fclear]");
  if (clearBtn) clearBtn.onclick = () => setWorklist({ filters: { arch: null, tier: null, cat: null, action: null, status: null } });

  /* pager */
  document.querySelectorAll("[data-page]").forEach((b) => {
    b.onclick = () => {
      if (b.hasAttribute("disabled")) return;
      const dir = b.getAttribute("data-page");
      setWorklist({ page: dir === "next" ? pg.page + 1 : pg.page - 1 });
    };
  });

  /* search — keep focus and caret across the re-render, reset to page 1 */
  const s = document.getElementById("wl-search");
  s.oninput = (e) => {
    const v = e.target.value;
    const pos = e.target.selectionStart;
    mutate((S) => { S.search = v; S.page = 0; });
    const again = document.getElementById("wl-search");
    if (again) { again.focus(); again.setSelectionRange(pos, pos); }
  };

  document.querySelectorAll("tr[data-id]").forEach((tr) => {
    tr.onclick = () => openDrawer(tr.getAttribute("data-id"));
  });
}

/* The Worklist has no bulk-action UI — recommendations and assignment
   happen from the drawer, one account at a time. This stays a no-op so
   app.js's unconditional call after every render has nothing to break. */
function renderBulkBar() {
  const bar = document.getElementById("bulkbar");
  bar.classList.remove("show");
  bar.innerHTML = "";
}
