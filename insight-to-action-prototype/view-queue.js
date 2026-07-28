/* ============================================================
   Action Queue — the surface the first build was missing entirely.

   Voice is the only channel this platform owns. Every other
   recommendation is a row in somebody else's system. Until that row
   is executed the insight has produced nothing, and the account keeps
   aging. This screen exists to make that gap expensive to ignore.
   ============================================================ */

function renderQueue() {
  const d = derive();
  const open = d.handoffs.filter((h) => h.open);
  const breached = open.filter((h) => h.breached);
  const executed = d.handoffs.filter((h) => h.status === "executed");
  const agingBehindBreach = d.agingBehindBreach;

  const oldest = breached.slice().sort((x, y) => y.ageDays - x.ageDays)[0];

  const groupsHtml = Object.keys(TEAMS).map((teamKey) => {
    const rows = d.groups[teamKey].filter((h) => h.open);
    if (!rows.length) return "";
    const team = TEAMS[teamKey];
    const b = rows.filter((h) => h.breached).length;
    const risk = rows.reduce((t, h) => t + h.atRisk, 0);

    return `<div class="qgroup">
      <div class="qgroup-head">
        <h3>${esc(team.label)}</h3>
        <span class="owner">${esc(team.owner)} · ${esc(team.contact)}</span>
        <span class="spacer"></span>
        ${b ? pill(`${b} past SLA`, "bad") : pill("all within SLA", "good")}
        <span class="muted">${rows.length} open · ${money(risk)} at risk</span>
        <button class="btn btn-sm" data-gnudge="${teamKey}">Nudge all</button>
      </div>
      <div class="tablewrap"><table>
        <thead><tr>
          <th>Account</th><th>Recommendation</th><th>Age</th><th>SLA</th>
          <th>Lifecycle</th><th class="num">₹ at risk</th><th>Act</th>
        </tr></thead>
        <tbody>${rows.map((h) => {
          const a = h.account;
          return `<tr class="${h.breached ? "" : ""}">
            <td class="clickable" data-open="${esc(h.accountId)}">
              <div class="acctname">${a ? esc(a.name) : esc(h.accountId)}</div>
              <div class="acctid">${esc(h.accountId)}${a ? ` · ${a.daysToDue !== null ? "due in " + a.daysToDue + "d" : a.dpd + " DPD"}` : ""}</div>
            </td>
            <td>
              <div>${esc(h.meta.label)}</div>
              <div class="cellsub">${esc(h.meta.tier)} mechanism${h.nudged ? " · nudged" : ""}${h.escalated ? " · escalated" : ""}</div>
            </td>
            <td>${h.ageDays}d</td>
            <td>${slaPill(h)}</td>
            <td>${stepper(h.status)}</td>
            <td class="num">${money(h.atRisk)}</td>
            <td style="white-space:nowrap">
              <button class="btn btn-primary btn-sm" data-h="exec" data-hid="${h.id}">Mark executed</button>
              <button class="btn btn-sm" data-h="nudge" data-hid="${h.id}" ${h.nudged ? "disabled" : ""}>Nudge owner</button>
              <button class="btn btn-sm btn-ghost" data-h="withdraw" data-hid="${h.id}">Withdraw</button>
            </td>
          </tr>`;
        }).join("")}</tbody>
      </table></div>
    </div>`;
  }).join("");

  document.getElementById("view").innerHTML = `
    ${sectionTitle("Action Queue", "Recommendations the platform has made into other teams' systems. Nothing here is executed by us.")}
    ${note("This is the whole thesis. The platform's only execution channel is voice; every structural fix is a request to servicing, payments, service or the floor. If nobody watches the handoff, conversation intelligence produces reports instead of recoveries.")}

    <div class="loopcost">
      <div>
        <div class="lc-label">Recommendations past SLA</div>
        <div class="lc-value">${breached.length}<span class="muted" style="font-size:14px">/${open.length} open</span></div>
        <div class="lc-sub">${oldest ? `Oldest: ${esc(oldest.meta.label)} with ${esc(TEAMS[oldest.team].label)}, ${oldest.ageDays}d against a ${oldest.sla}d SLA` : "Nothing breached"}</div>
      </div>
      <div>
        <div class="lc-label">₹ at risk behind the breach</div>
        <div class="lc-value">${money(d.kpis.loopCost)}</div>
        <div class="lc-sub">Exposure × roll probability on breached items only</div>
      </div>
      <div>
        <div class="lc-label">Delinquent behind a breach</div>
        <div class="lc-value">${agingBehindBreach.length}</div>
        <div class="lc-sub">${agingBehindBreach.length
          ? "Already 1+ DPD with an unexecuted recommendation past SLA sitting on them. The loop is open while the balance ages."
          : "No delinquent account is behind a breached recommendation. That is the target state."}</div>
      </div>
      <div>
        <div class="lc-label">Executed this programme</div>
        <div class="lc-value">${executed.length}</div>
        <div class="lc-sub">Closed loops. These are the ones that earn the fee.</div>
      </div>
    </div>

    ${agingBehindBreach.length ? `<div class="card" style="margin-bottom:16px">
      <div class="card-head"><h3>Attribution — delinquent accounts behind an unexecuted recommendation</h3>
      <span>The honest version of "insight to action"</span></div>
      <div class="attrib">
        ${agingBehindBreach.slice(0, 6).map((h) => `<div class="arow">
          <span><b>${esc(h.account.name)}</b> <span class="acctid">${esc(h.accountId)}</span> at ${h.account.dpd} DPD — ${esc(h.meta.label)} sat ${h.ageDays}d with ${esc(TEAMS[h.team].label)} against a ${h.sla}d SLA</span>
          <span>${money(h.atRisk)}</span>
        </div>`).join("")}
      </div>
    </div>` : ""}

    ${open.length ? groupsHtml : emptyState("Queue is empty", "Every recommendation has been executed or withdrawn. Queue some from Today or the Worklist.")}

    <div class="footer-note">Executed and withdrawn items are hidden. ${executed.length} executed, ${d.handoffs.filter((h) => h.status === "withdrawn").length} withdrawn.</div>`;

  document.querySelectorAll("[data-open]").forEach((td) => {
    td.onclick = () => openDrawer(td.getAttribute("data-open"));
  });

  document.querySelectorAll("[data-gnudge]").forEach((b) => {
    b.onclick = () => {
      const t = b.getAttribute("data-gnudge");
      const ids = d.groups[t].filter((h) => h.open && !h.nudged).map((h) => h.id);
      const r = ACTIONS.nudge(ids);
      toast(r.n ? `Nudged ${TEAMS[t].label} on ${r.n} items` : "Everything already nudged",
        r.n ? "info" : "warn",
        r.n ? "A nudge changes nothing on its own. The items keep aging until the owning team executes." : "");
    };
  });

  document.querySelectorAll("[data-h]").forEach((b) => {
    b.onclick = () => {
      const hid = b.getAttribute("data-hid");
      const act = b.getAttribute("data-h");
      const h = d.handoffs.find((x) => x.id === hid);
      if (act === "nudge") { ACTIONS.nudge([hid]); toast(`Nudged ${TEAMS[h.team].label}`, "info"); }
      if (act === "exec") {
        ACTIONS.markExecuted([hid]);
        toast(`${h.meta.label} marked executed`, "good",
          `Loop closed on ${esc(h.accountId)}. This account now counts toward cures rather than roll risk.`);
      }
      if (act === "withdraw") { ACTIONS.withdraw([hid]); toast("Recommendation withdrawn", "warn"); }
    };
  });
}
