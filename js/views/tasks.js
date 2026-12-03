(function (global) {
  "use strict";

  const U = global.Tracker.Utils;
  const Store = global.Tracker.Store;

  const viewState = {
    mode: "grid", // "grid" | "board"
    filterAssignee: "all",
    filterDept: "all",
    filterStatus: "all"
  };

  function getFilteredTasks(searchQuery) {
    const q = (searchQuery || "").trim().toLowerCase();
    return Store.getTasks().filter((t) => {
      if (viewState.filterAssignee !== "all") {
        if (viewState.filterAssignee === "_unassigned" && t.assigneeId) return false;
        if (viewState.filterAssignee !== "_unassigned" && t.assigneeId !== viewState.filterAssignee) return false;
      }
      if (viewState.filterDept !== "all" && t.step !== viewState.filterDept) return false;
      if (viewState.filterStatus !== "all" && t.status !== viewState.filterStatus) return false;
      if (q) {
        const entLabel = Store.entityLabel(t.entityType, t.entityId);
        const member = Store.getMember(t.assigneeId);
        const hay = [t.name, t.step, entLabel, member ? member.name : ""].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function render(container, ctx) {
    const tasks = getFilteredTasks(ctx.searchQuery);
    const team = Store.getTeam();
    const allDepts = U.DEPARTMENTS.concat(U.ASSET_STEPS);
    const totalBid = tasks.reduce((a, t) => a + (Number(t.bidHours) || 0), 0);
    const totalLog = tasks.reduce((a, t) => a + (Number(t.loggedHours) || 0), 0);
    const isAdmin = Store.isAdmin();
    const isGuest = Store.isGuest();
    const canEditTasks = !isGuest;

    container.innerHTML = `
      <div class="view-toolbar">
        <div class="toolbar-left">
          <h2 class="view-title">
            Tasks
            <span class="count-pill">${tasks.length}</span>
            <span class="count-pill mono">${totalLog}h / ${totalBid}h</span>
          </h2>
          ${isAdmin
            ? `<span class="tag-chip">Admin Mode: Task editing enabled</span>`
            : `<span class="count-pill">${isGuest ? "Guest Mode: Read-only" : "Artist Mode: Task editing enabled"}</span>`
          }

          <select class="filter-select" id="tskFilterAssignee">
            <option value="all">All Artists</option>
            <option value="_unassigned" ${viewState.filterAssignee === "_unassigned" ? "selected" : ""}>Unassigned</option>
            ${team.map((m) => `<option value="${U.esc(m.id)}" ${viewState.filterAssignee === m.id ? "selected" : ""}>${U.esc(m.name)}</option>`).join("")}
          </select>

          <select class="filter-select" id="tskFilterDept">
            <option value="all">All Steps / Depts</option>
            ${allDepts.map((d) => `<option value="${U.esc(d.id)}" ${viewState.filterDept === d.id ? "selected" : ""}>${U.esc(d.label)}</option>`).join("")}
          </select>

          <select class="filter-select" id="tskFilterStatus">
            <option value="all">All Statuses</option>
            ${U.STATUSES.map((s) => `<option value="${s.code}" ${viewState.filterStatus === s.code ? "selected" : ""}>${U.esc(s.full)}</option>`).join("")}
          </select>
        </div>

        <div class="toolbar-right">
          <button class="btn btn-sm" id="tskToggleRoleBtn">${isAdmin ? "Switch to Artist Role" : "Switch to Admin Role"}</button>
          <div class="segmented-control">
            <button class="segmented-btn ${viewState.mode === "grid" ? "active" : ""}" data-tsk-mode="grid">Grid</button>
            <button class="segmented-btn ${viewState.mode === "board" ? "active" : ""}" data-tsk-mode="board">Kanban Board</button>
          </div>
          ${isGuest ? "" : `<button class="btn btn-sm btn-primary" id="tskAddBtn" ${isAdmin ? "" : "disabled"} title="${isAdmin ? "Create task" : "Admin role required to add tasks"}">+ Task</button>`}
        </div>
      </div>

      ${viewState.mode === "grid" ? renderGrid(tasks, team, canEditTasks, isAdmin) : renderBoard(tasks, canEditTasks)}
    `;

    // Filters
    container.querySelector("#tskFilterAssignee")?.addEventListener("change", (e) => {
      viewState.filterAssignee = e.target.value;
      render(container, ctx);
    });
    container.querySelector("#tskFilterDept")?.addEventListener("change", (e) => {
      viewState.filterDept = e.target.value;
      render(container, ctx);
    });
    container.querySelector("#tskFilterStatus")?.addEventListener("change", (e) => {
      viewState.filterStatus = e.target.value;
      render(container, ctx);
    });
    container.querySelectorAll("[data-tsk-mode]").forEach((b) => {
      b.addEventListener("click", () => {
        viewState.mode = b.getAttribute("data-tsk-mode");
        render(container, ctx);
      });
    });
    container.querySelector("#tskToggleRoleBtn")?.addEventListener("click", () => {
      if (isAdmin) {
        ctx.openModal("project-auth", { targetRole: "artist" });
      } else {
        ctx.openModal("admin-auth");
      }
    });
    container.querySelector("#tskAddBtn")?.addEventListener("click", () => {
      if (!Store.isAdmin()) return;
      ctx.openModal("task");
    });

    // Inline task edits are available to Admin and Artist roles.
    container.querySelectorAll("[data-task-status]").forEach((sel) => {
      sel.addEventListener("change", () => {
        if (Store.updateTask(sel.getAttribute("data-task-status"), { status: sel.value })) {
          U.toast("Task status updated", "success");
        }
      });
    });
    container.querySelectorAll("[data-task-assignee]").forEach((sel) => {
      sel.addEventListener("change", () => {
        if (Store.updateTask(sel.getAttribute("data-task-assignee"), { assigneeId: sel.value })) {
          U.toast("Assignee updated", "success");
        }
      });
    });
    container.querySelectorAll("[data-log-hour]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.getAttribute("data-log-hour");
        const t = Store.getTask(id);
        if (t && Store.updateTask(id, { loggedHours: (Number(t.loggedHours) || 0) + 1 })) {
          U.toast(`Logged +1h on ${t.name}`, "success");
        }
      });
    });

    // Inspector opens
    container.querySelectorAll("[data-inspect-task]").forEach((el) => {
      el.addEventListener("click", () => ctx.openInspector("task", el.getAttribute("data-inspect-task")));
    });
    container.querySelectorAll("[data-inspect-entity]").forEach((el) => {
      el.addEventListener("click", () => {
        ctx.openInspector(el.getAttribute("data-entity-type"), el.getAttribute("data-inspect-entity"));
      });
    });

    // Drag & Drop for Kanban is available to Admin and Artist roles.
    if (viewState.mode === "board" && canEditTasks) {
      let draggedTaskId = null;
      container.querySelectorAll(".kanban-card").forEach((card) => {
        card.addEventListener("dragstart", () => {
          draggedTaskId = card.getAttribute("data-task-id");
          card.classList.add("dragging");
        });
        card.addEventListener("dragend", () => {
          card.classList.remove("dragging");
          draggedTaskId = null;
        });
      });

      container.querySelectorAll(".kanban-col").forEach((col) => {
        col.addEventListener("dragover", (e) => {
          e.preventDefault();
          col.classList.add("drag-over");
        });
        col.addEventListener("dragleave", () => col.classList.remove("drag-over"));
        col.addEventListener("drop", (e) => {
          e.preventDefault();
          col.classList.remove("drag-over");
          const newStatus = col.getAttribute("data-col-status");
          if (draggedTaskId && newStatus) {
            if (Store.updateTask(draggedTaskId, { status: newStatus })) {
              U.toast(`Moved task to ${U.getStatus(newStatus).full}`, "success");
            }
          }
        });
      });
    }
  }

  function renderGrid(tasks, team, canEditTasks, canAssignTasks) {
    return `
      <div class="grid-scroll">
        <table class="prod-table">
          <thead>
            <tr>
              <th>Entity (Shot / Asset)</th>
              <th>Step</th>
              <th>Task Name</th>
              <th>Status</th>
              <th>Assigned To</th>
              <th>Priority</th>
              <th>Bid vs. Logged</th>
              <th>Dates</th>
            </tr>
          </thead>
          <tbody>
            ${tasks.length === 0 ? `<tr><td colspan="8"><div class="empty-state">No tasks match your filters.</div></td></tr>` : tasks.map((t) => {
              const dept = U.getDept(t.step);
              const entLabel = Store.entityLabel(t.entityType, t.entityId);
              const pct = t.bidHours ? Math.min(100, Math.round(((t.loggedHours || 0) / t.bidHours) * 100)) : 0;
              const over = (t.loggedHours || 0) > (t.bidHours || 0);

              return `
                <tr class="data-row">
                  <td>
                    <button class="entity-link mono" data-inspect-entity="${U.esc(t.entityId)}" data-entity-type="${U.esc(t.entityType)}">
                      ${U.esc(entLabel)}
                    </button>
                  </td>
                  <td>
                    <span class="count-pill" style="border-color:${dept.color}44; color:#fff;">
                      <span style="display:inline-block; width:6px; height:6px; border-radius:50%; background:${dept.color}; margin-right:4px;"></span>
                      ${U.esc(dept.label)}
                    </span>
                  </td>
                  <td>
                    <button class="entity-link" data-inspect-task="${U.esc(t.id)}">${U.esc(t.name)}</button>
                  </td>
                  <td>${U.renderStatusSelect(t.status, `data-task-status="${U.esc(t.id)}" ${canEditTasks ? "" : "disabled"}`)}</td>
                  <td>
                    <select class="filter-select" data-task-assignee="${U.esc(t.id)}" ${canAssignTasks ? "" : "disabled"} title="${canAssignTasks ? "Change assignee" : "Admin/Lead or Superuser role required"}">
                      <option value="">Unassigned</option>
                      ${team.map((m) => `<option value="${U.esc(m.id)}" ${t.assigneeId === m.id ? "selected" : ""}>${U.esc(m.name)}</option>`).join("")}
                    </select>
                  </td>
                  <td><span class="prio-badge prio-${U.esc(t.priority || "normal")}">${U.esc(t.priority || "normal")}</span></td>
                  <td style="min-width:140px;">
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; font-size:11.5px;">
                      <span class="mono ${over ? "text-danger" : ""}">${t.loggedHours || 0}h / ${t.bidHours || 0}h</span>
                      <button class="btn btn-xs" data-log-hour="${U.esc(t.id)}" ${canEditTasks ? "" : "disabled"} title="${canEditTasks ? "Log +1 hour" : "Read-only"}">+1h</button>
                    </div>
                    <div class="progress-bar" style="margin-top:4px; height:4px;">
                      <div class="progress-fill" style="width:${pct}%; background:${over ? "#ef4444" : "#3b82f6"};"></div>
                    </div>
                  </td>
                  <td class="mono text-secondary" style="white-space:nowrap; font-size:11.5px;">
                    ${U.formatDate(t.startDate)} → ${U.formatDate(t.endDate)}
                  </td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderBoard(tasks, canEditTasks) {
    const boardCols = U.STATUSES.filter((s) => s.code !== "omt");
    return `
      <div class="kanban-board">
        ${boardCols.map((st) => {
          const colTasks = tasks.filter((t) => t.status === st.code);
          return `
            <div class="kanban-col" data-col-status="${st.code}">
              <div class="kanban-col-header">
                <span style="display:flex; align-items:center; gap:7px;">
                  <span style="width:9px; height:9px; border-radius:2px; background:${st.color};"></span>
                  ${U.esc(st.full)}
                </span>
                <span class="count-pill">${colTasks.length}</span>
              </div>
              <div class="kanban-cards">
                ${colTasks.map((t) => {
                  const dept = U.getDept(t.step);
                  const member = Store.getMember(t.assigneeId);
                  const entLabel = Store.entityLabel(t.entityType, t.entityId);
                  return `
                    <div class="kanban-card" draggable="${canEditTasks ? "true" : "false"}" style="${canEditTasks ? "" : "cursor:pointer;"}" data-task-id="${U.esc(t.id)}" data-inspect-task="${U.esc(t.id)}">
                      <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; margin-bottom:4px;">
                        <span class="mono text-secondary" style="font-size:11px;">${U.esc(entLabel)}</span>
                        <span class="prio-badge prio-${U.esc(t.priority || "normal")}">${U.esc(t.priority || "normal")}</span>
                      </div>
                      <div style="font-weight:600; color:#fff; margin-bottom:6px;">${U.esc(t.name)}</div>
                      <div style="display:flex; align-items:center; justify-content:space-between; font-size:11px;">
                        <span style="color:${dept.color}; font-weight:600;">${U.esc(dept.short)}</span>
                        <span class="text-secondary">${U.esc(member ? member.name : "Unassigned")}</span>
                      </div>
                      <div style="display:flex; align-items:center; justify-content:space-between; margin-top:6px; font-size:10.5px;" class="mono text-muted">
                        <span>${t.loggedHours || 0}/${t.bidHours || 0}h</span>
                        <span>Due ${U.formatDate(t.endDate)}</span>
                      </div>
                    </div>
                  `;
                }).join("") || `<div class="text-muted" style="text-align:center; padding:18px 6px; font-size:11.5px;">Drop tasks here</div>`}
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  global.Tracker.Views = global.Tracker.Views || {};
  global.Tracker.Views.tasks = { render };
})(window);
