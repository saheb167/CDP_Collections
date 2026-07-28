/* ============================================================
   Shared render helpers. Pure string builders plus a toast layer.
   No template engine, no dependencies — the prototype has to open
   from a bare file path.
   ============================================================ */

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/* ₹ in the units an Indian collections manager actually speaks */
function money(n) {
  if (n == null) return "—";
  const v = Math.round(n);
  if (Math.abs(v) >= 10000000) return "₹" + (v / 10000000).toFixed(2) + " Cr";
  if (Math.abs(v) >= 100000) return "₹" + (v / 100000).toFixed(1) + " L";
  if (Math.abs(v) >= 1000) return "₹" + (v / 1000).toFixed(0) + "k";
  return "₹" + v;
}

function moneyExact(n) {
  if (n == null) return "—";
  return "₹" + Math.round(n).toLocaleString("en-IN");
}

function pct(x, dp) {
  if (x == null) return "—";
  return (x * 100).toFixed(dp === undefined ? 0 : dp) + "%";
}

function pill(text, kind) {
  return `<span class="pill pill-${kind || "neutral"}">${esc(text)}</span>`;
}

function tierPill(t) {
  return `<span class="pill pill-tier pill-${t.toLowerCase()}">${esc(t)}</span>`;
}

function archPill(a) {
  const meta = ARCHETYPES[a];
  const cls = a === "unknown" ? "muted" : "arch-" + a;
  return `<span class="pill pill-${cls}" title="${esc(meta.name)} — ${esc(meta.blurb)}">${a === "unknown" ? "—" : a}</span>`;
}

function bucketPill(a) {
  const kind = a.bucket === "Pre-due" ? "info" : a.dpd <= 15 ? "warn" : a.dpd <= 30 ? "warn2" : "bad";
  const label = a.daysToDue !== null ? `Due in ${a.daysToDue}d` : `${a.dpd} DPD`;
  return `<span class="pill pill-${kind}">${esc(label)}</span>`;
}

function channelPill(ch) {
  if (!ch) return `<span class="muted">—</span>`;
  const map = { bot: "info", human: "warn", field: "bad", none: "muted" };
  const label = { bot: "Bot voice", human: "Human", field: "Field", none: "No contact" }[ch] || ch;
  return `<span class="pill pill-${map[ch] || "neutral"}">${esc(label)}</span>`;
}

/* Confidence as a filled dot rather than a number — operators read shape faster */
function confDot(c) {
  const lvl = c == null ? 0 : c >= 0.85 ? 3 : c >= 0.65 ? 2 : 1;
  return `<span class="confdot lvl-${lvl}" title="confidence ${c == null ? "—" : c.toFixed(2)}">
    <i></i><i></i><i></i></span>`;
}

/* Horizontal proportion bar */
function hbar(value, max, kind) {
  const w = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return `<span class="hbar"><span class="hbar-fill hbar-${kind || "blue"}" style="width:${w.toFixed(1)}%"></span></span>`;
}

/* Capacity meter — used in the header and on Today */
function meter(label, used, cap, kind) {
  const p = cap > 0 ? Math.min(100, (used / cap) * 100) : 0;
  const over = used > cap;
  return `<div class="meter ${over ? "meter-over" : ""}">
    <div class="meter-top"><span>${esc(label)}</span><b>${used}<span class="muted">/${cap}</span></b></div>
    <div class="meter-track"><div class="meter-fill meter-${kind}" style="width:${p.toFixed(1)}%"></div></div>
  </div>`;
}

/* Inline SVG sparkline — no chart library */
function sparkline(values, w, h) {
  w = w || 160; h = h || 36;
  const min = Math.min.apply(null, values), max = Math.max.apply(null, values);
  const span = max - min || 1;
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * (w - 4) + 2;
    const y = h - 3 - ((v - min) / span) * (h - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  const last = values[values.length - 1];
  const lx = w - 2, ly = h - 3 - ((last - min) / span) * (h - 8);
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
    <polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="2.6" fill="currentColor"/>
  </svg>`;
}

/* Lifecycle stepper for a recommendation's journey out of our hands */
const LIFECYCLE = ["queued", "acknowledged", "executed"];
function stepper(status) {
  if (status === "withdrawn") {
    return `<span class="stepper stepper-dead">withdrawn</span>`;
  }
  const at = LIFECYCLE.indexOf(status);
  return `<span class="stepper">` + LIFECYCLE.map((s, i) => {
    const cls = i < at ? "done" : i === at ? "now" : "todo";
    return `<i class="step step-${cls}" title="${s}"></i>`;
  }).join("") + `<em>${esc(status)}</em></span>`;
}

function slaPill(h) {
  if (!h.open) return pill(h.status === "executed" ? "closed" : "withdrawn", h.status === "executed" ? "good" : "muted");
  if (h.breached) return pill(`${h.ageDays - h.sla}d past SLA`, "bad");
  if (h.daysLeft <= 1) return pill(`${h.daysLeft}d left`, "warn");
  return pill(`${h.daysLeft}d left`, "neutral");
}

/* ---- toasts ---- */
function toast(msg, kind, detail) {
  const layer = document.getElementById("toasts");
  if (!layer) return;
  const el = document.createElement("div");
  el.className = "toast toast-" + (kind || "info");
  el.innerHTML = `<div class="toast-msg">${esc(msg)}</div>` +
    (detail ? `<div class="toast-detail">${detail}</div>` : "");
  layer.appendChild(el);
  setTimeout(() => { el.classList.add("out"); }, kind === "bad" ? 6200 : 4200);
  setTimeout(() => { el.remove(); }, kind === "bad" ? 6800 : 4800);
}

/* ---- annotation captions ---- */
function note(text) {
  return `<div class="annot">${esc(text)}</div>`;
}

function emptyState(title, body) {
  return `<div class="empty"><b>${esc(title)}</b><p>${esc(body)}</p></div>`;
}

function sectionTitle(title, sub) {
  return `<div class="sec-head"><h2>${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ""}</div>`;
}
