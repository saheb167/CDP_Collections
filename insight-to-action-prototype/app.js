/* ============================================================
   Router and shell. Deliberately thin: one render() that redraws
   the active view from derive(), so no surface can hold a stale count.
   ============================================================ */

const VIEWS = {
  today: renderToday,
  worklist: renderWorklist,
  queue: renderQueue,
  measure: renderMeasure,
};

function go(tab) {
  if (!VIEWS[tab]) tab = "today";
  mutate((S) => { S.tab = tab; });
  if (location.hash !== "#" + tab) location.hash = tab;
}

function renderShell() {
  const d = derive();

  document.querySelectorAll(".tab").forEach((t) => {
    t.classList.toggle("active", t.getAttribute("data-tab") === STATE.tab);
  });

  const badge = document.getElementById("badge-queue");
  badge.textContent = d.kpis.breachedHandoffs ? String(d.kpis.breachedHandoffs) : "";
  badge.title = d.kpis.breachedHandoffs ? `${d.kpis.breachedHandoffs} recommendations past SLA` : "";
}

function render() {
  renderShell();
  VIEWS[STATE.tab]();
  renderDrawer();
  renderBulkBar();
}

function bindShell() {
  document.querySelectorAll(".tab").forEach((t) => {
    t.onclick = () => go(t.getAttribute("data-tab"));
  });

  document.getElementById("drawer-scrim").onclick = closeDrawer;

  window.addEventListener("hashchange", () => {
    const t = location.hash.replace("#", "");
    if (VIEWS[t] && t !== STATE.tab) mutate((S) => { S.tab = t; });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (STATE.drawerId) return closeDrawer();
      if (STATE.selection.size) return mutate((S) => S.selection.clear());
    }
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    const map = { 1: "today", 2: "worklist", 3: "queue", 4: "measure" };
    if (map[e.key]) go(map[e.key]);
  });
}

(function boot() {
  initState();
  onStateChange(render);
  bindShell();
  const t = location.hash.replace("#", "");
  if (VIEWS[t]) STATE.tab = t;
  render();
})();
