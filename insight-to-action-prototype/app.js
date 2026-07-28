/* ============================================================
   Router and shell. Deliberately thin: one render() that redraws
   the active view from derive(), so no surface can hold a stale count.
   ============================================================ */

const VIEWS = {
  dashboard: renderDashboard,
  worklist: renderWorklist,
};

function go(tab) {
  if (!VIEWS[tab]) tab = "dashboard";
  mutate((S) => { S.tab = tab; });
  if (location.hash !== "#" + tab) location.hash = tab;
}

function renderShell() {
  document.querySelectorAll(".tab").forEach((t) => {
    t.classList.toggle("active", t.getAttribute("data-tab") === STATE.tab);
  });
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
    const map = { 1: "dashboard", 2: "worklist" };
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
