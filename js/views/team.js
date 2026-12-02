(function (global) {
  "use strict";

  const U = global.Tracker.Utils;
  const Store = global.Tracker.Store;

  function render(container, ctx) {
    const team = Store.getTeam();
    const tasks = Store.getTasks();
    const isAdmin = Store.isAdmin();
    const isGuest = Store.isGuest();

    container.innerHTML = `
      <div class="view-toolbar">
        <div class="toolbar-left">
          <h2 class="view-title">Team & Crew Capacity <span class="count-pill">${team.length}</span></h2>
          ${isAdmin
            ? `<span class="tag-chip">Admin Mode: Edit & Remove enabled</span>`
            : `<span class="count-pill" title="Team editing is restricted to Admin">${isGuest ? "Guest Mode: Read-only" : "Artist Mode: Name/Position & Remove locked (Admin only)"}</span>`
          }
        </div>
        <div class="toolbar-right">
          <button class="btn btn-sm" id="teamToggleRoleBtn">${isAdmin ? "Switch to Artist Role" : "Switch to Admin Role"}</button>
          ${isAdmin ? `<button class="btn btn-sm btn-primary" id="teamAddBtn">+ Add Artist</button>` : ""}
        </div>
      </div>

      <div class="team-grid">
        ${team.map((m) => {
          const dept = U.getDept(m.department);
          const mTasks = tasks.filter((t) => t.assigneeId === m.id);
          const openTasks = mTasks.filter((t) => !["apr", "fin", "omt"].includes(t.status));
          const remainingHrs = openTasks.reduce((a, t) => a + Math.max(0, (Number(t.bidHours) || 0) - (Number(t.loggedHours) || 0)), 0);
          const cap = Number(m.capacityHours) || 40;
          const loadPct = Math.min(100, Math.round((remainingHrs / cap) * 100));
          const overloaded = remainingHrs > cap;

          return `
            <div class="team-card">
              <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:8px; margin-bottom:10px;">
                <div style="display:flex; align-items:center; gap:11px; min-width:0;">
                  <div class="avatar-circle" style="background:${U.avatarColor(m.name)};">${U.initials(m.name)}</div>
                  <div style="min-width:0;">
                    <div style="display:flex; align-items:center; gap:6px; min-width:0;">
                      <span style="font-weight:600; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${U.esc(m.name)}</span>
                      ${m.accessRole === "admin" ? `<span class="tag-chip" style="margin:0; font-size:9.5px;">ADMIN</span>` : ""}
                    </div>
                    <div class="text-secondary" style="font-size:12px;">${U.esc(m.role)}</div>
                  </div>
                </div>
                <div style="display:flex; align-items:center; gap:2px; flex-shrink:0;">
                  <button
                    class="btn btn-xs btn-ghost"
                    data-edit-member="${U.esc(m.id)}"
                    ${isAdmin ? "" : "disabled"}
                    title="${isAdmin ? "Edit artist name & position" : "Admin role required to change name or position"}"
                  >Edit</button>
                  <button
                    class="btn btn-xs btn-ghost text-danger"
                    data-remove-member="${U.esc(m.id)}"
                    ${isAdmin ? "" : "disabled"}
                    title="${isAdmin ? "Remove artist" : "Admin role required to remove artist"}"
                  >Remove</button>
                </div>
              </div>

              <div style="display:flex; align-items:center; justify-content:space-between; font-size:11.5px; margin-bottom:6px;">
                <span class="count-pill" style="border-color:${dept.color}55;">${U.esc(dept.label)}</span>
                <span class="mono text-secondary">${openTasks.length} active · ${mTasks.length} total</span>
              </div>

              <div style="margin-top:8px;">
                <div style="display:flex; justify-content:space-between; font-size:11.5px; margin-bottom:4px;">
                  <span class="text-muted">Remaining Bid Load</span>
                  <span class="mono ${overloaded ? "text-danger" : ""}">${remainingHrs}h / ${cap}h wk</span>
                </div>
                <div class="progress-bar">
                  <div class="progress-fill" style="width:${loadPct}%; background:${overloaded ? "#ef4444" : dept.color};"></div>
                </div>
              </div>

              <div style="margin-top:10px; display:flex; flex-direction:column; gap:4px; max-height:110px; overflow-y:auto;">
                ${openTasks.slice(0, 4).map((t) => `
                  <div class="pipe-chip" data-inspect-task="${U.esc(t.id)}">
                    <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                      <span class="mono text-muted">${U.esc(Store.entityLabel(t.entityType, t.entityId))}</span> · ${U.esc(t.name)}
                    </span>
                    ${U.renderStatusPill(t.status)}
                  </div>
                `).join("") || `<div class="text-muted" style="font-size:11.5px;">No open tasks assigned</div>`}
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;

    container.querySelector("#teamAddBtn")?.addEventListener("click", () => ctx.openModal("member"));
    container.querySelector("#teamToggleRoleBtn")?.addEventListener("click", () => {
      if (isAdmin) {
        ctx.openModal("project-auth", { targetRole: "artist" });
      } else {
        ctx.openModal("admin-auth");
      }
    });

    container.querySelectorAll("[data-edit-member]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!Store.isAdmin()) {
          U.toast("Only Admin can change artist name or position.", "error");
          return;
        }
        ctx.openModal("member", { memberId: btn.getAttribute("data-edit-member") });
      });
    });

    container.querySelectorAll("[data-remove-member]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!Store.isAdmin()) {
          U.toast("Only Admin can remove artists.", "error");
          return;
        }
        const id = btn.getAttribute("data-remove-member");
        const member = Store.getMember(id);
        if (!member) return;
        const assignedCount = Store.getTasks().filter((t) => t.assigneeId === id).length;
        const msg = assignedCount
          ? `Remove ${member.name} from the team? Their ${assignedCount} assigned task(s) will become unassigned.`
          : `Remove ${member.name} from the team?`;
        if (!confirm(msg)) return;
        Store.removeMember(id);
        U.toast(`Removed ${member.name}`, "success");
      });
    });

    container.querySelectorAll("[data-inspect-task]").forEach((el) => {
      el.addEventListener("click", () => ctx.openInspector("task", el.getAttribute("data-inspect-task")));
    });
  }

  global.Tracker.Views = global.Tracker.Views || {};
  global.Tracker.Views.team = { render };
})(window);
