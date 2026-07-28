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

  document.getElementById("head-meters").innerHTML =
    meter("Bot", d.capacity.bot.used, d.capacity.bot.cap, "bot") +
    meter("Human", d.capacity.human.used, d.capacity.human.cap, "human") +
    meter("Field", d.capacity.field.used, d.capacity.field.cap, "field");

  document.getElementById("daypill").textContent = "Day " + STATE.day;
  document.getElementById("btn-annotate").classList.toggle("on", STATE.annotate);
  document.body.classList.toggle("annotate", STATE.annotate);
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

  document.getElementById("btn-runday").onclick = () => runDay();

  document.getElementById("btn-annotate").onclick = () => {
    mutate((S) => { S.annotate = !S.annotate; });
    toast(STATE.annotate ? "Annotations on" : "Annotations off", "info",
      STATE.annotate ? "Each surface now explains what it is for and why it is built that way." : "");
  };

  document.getElementById("btn-reset").onclick = () => {
    resetAll();
    toast("Reset to day 1", "info", "Same seed, so the book is byte-identical to the first load.");
  };

  document.getElementById("drawer-scrim").onclick = closeDrawer;
  document.getElementById("modal-scrim").onclick = closeModal;

  window.addEventListener("hashchange", () => {
    const t = location.hash.replace("#", "");
    if (VIEWS[t] && t !== STATE.tab) mutate((S) => { S.tab = t; });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (document.getElementById("modal").classList.contains("show")) return closeModal();
      if (STATE.drawerId) return closeDrawer();
      if (STATE.selection.size) return mutate((S) => S.selection.clear());
    }
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    const map = { 1: "today", 2: "worklist", 3: "queue", 4: "measure" };
    if (map[e.key]) go(map[e.key]);
    if (e.key === "r" || e.key === "R") runDay();
    if (e.key === "a" || e.key === "A") document.getElementById("btn-annotate").click();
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
