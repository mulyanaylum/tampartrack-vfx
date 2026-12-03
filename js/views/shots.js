(function (global) {
  "use strict";

  const U = global.Tracker.Utils;
  const Store = global.Tracker.Store;

  const viewState = {
    groupBy: "sequence", // "sequence" | "status" | "none"
    filterSeq: "all",
    filterStatus: "all",
    filterPriority: "all",
    showPipelineCols: true,
    sortBy: "code",
    sortDir: 1,
    collapsedGroups: new Set(),
    selectedIds: new Set()
  };

  function getFilteredShots(searchQuery) {
    const q = (searchQuery || "").trim().toLowerCase();
    return Store.getShots()
      .filter((s) => {
        if (viewState.filterSeq !== "all" && s.sequence !== viewState.filterSeq) return false;
        if (viewState.filterStatus !== "all" && s.status !== viewState.filterStatus) return false;
        if (viewState.filterPriority !== "all" && s.priority !== viewState.filterPriority) return false;
        if (q) {
          const hay = [s.sequence, s.code, s.description, ...(s.tags || [])].join(" ").toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const av = a[viewState.sortBy] ?? "";
        const bv = b[viewState.sortBy] ?? "";
        if (typeof av === "number" && typeof bv === "number") return (av - bv) * viewState.sortDir;
        return String(av).localeCompare(String(bv)) * viewState.sortDir;
      });
  }

  function exportShotsCsv(shots) {
    const headers = ["Sequence", "Shot Code", "Status", "Cut In", "Cut Out", "Frames", "FPS", "Priority", "Due Date", "Assets", "Description"];
    const rows = shots.map((s) => {
      const assets = (s.assetIds || []).map((id) => Store.getAsset(id)?.code).filter(Boolean).join("; ");
      return [
        s.sequence,
        s.code,
        U.getStatus(s.status).full,
        s.cutIn,
        s.cutOut,
        U.frameCount(s.cutIn, s.cutOut),
        s.fps,
        s.priority,
        s.dueDate,
        assets,
        s.description
      ].map(U.csvEscape).join(",");
    });
    const proj = Store.getActiveProject();
    U.downloadFile(`${proj.code || "show"}_shots_${U.todayISO()}.csv`, [headers.join(","), ...rows].join("\n"), "text/csv;charset=utf-8");
    U.toast(`Exported ${shots.length} shots to CSV`, "success");
  }

  function render(container, ctx) {
    const isGuest = Store.isGuest();
    const allShots = Store.getShots();
    const tasks = Store.getTasks().filter((t) => t.entityType === "shot");
    const sequences = Array.from(new Set(allShots.map((s) => s.sequence))).sort();
    const shots = getFilteredShots(ctx.searchQuery);

    // Prune stale selections
    const visibleIds = new Set(shots.map((s) => s.id));
    Array.from(viewState.selectedIds).forEach((id) => {
      if (!visibleIds.has(id)) viewState.selectedIds.delete(id);
    });

    const totalFrames = shots.reduce((acc, s) => acc + U.frameCount(s.cutIn, s.cutOut), 0);

    // Build groups
    let groups = [];
    if (viewState.groupBy === "sequence") {
      const map = new Map();
      shots.forEach((s) => {
        if (!map.has(s.sequence)) map.set(s.sequence, []);
        map.get(s.sequence).push(s);
      });
      groups = Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([key, items]) => ({
        key,
        title: key,
        items
      }));
    } else if (viewState.groupBy === "status") {
      U.STATUSES.forEach((st) => {
        const items = shots.filter((s) => s.status === st.code);
        if (items.length) groups.push({ key: st.code, title: st.full, items, statusColor: st.color });
      });
    } else {
      groups = [{ key: "_all", title: null, items: shots }];
    }

    const activeDepts = U.DEPARTMENTS;
    const colCount = 8 + (viewState.showPipelineCols ? activeDepts.length : 0);

    container.innerHTML = `
      <div class="view-toolbar">
        <div class="toolbar-left">
          <h2 class="view-title">
            Shots
            <span class="count-pill">${shots.length}</span>
            <span class="count-pill">${totalFrames.toLocaleString()} frames</span>
          </h2>

          <select class="filter-select" id="shFilterSeq" title="Filter by Sequence">
            <option value="all">All Sequences (${sequences.length})</option>
            ${sequences.map((sq) => `<option value="${U.esc(sq)}" ${viewState.filterSeq === sq ? "selected" : ""}>${U.esc(sq)}</option>`).join("")}
          </select>

          <select class="filter-select" id="shFilterStatus" title="Filter by Status">
            <option value="all">All Statuses</option>
            ${U.STATUSES.map((st) => `<option value="${st.code}" ${viewState.filterStatus === st.code ? "selected" : ""}>${U.esc(st.full)}</option>`).join("")}
          </select>

          <select class="filter-select" id="shFilterPrio" title="Filter by Priority">
            <option value="all">All Priorities</option>
            ${U.PRIORITIES.map((p) => `<option value="${p.id}" ${viewState.filterPriority === p.id ? "selected" : ""}>${U.esc(p.label)}</option>`).join("")}
          </select>
        </div>

        <div class="toolbar-right">
          <div class="segmented-control" title="Group rows">
            <button class="segmented-btn ${viewState.groupBy === "sequence" ? "active" : ""}" data-group="sequence">Sequence</button>
            <button class="segmented-btn ${viewState.groupBy === "status" ? "active" : ""}" data-group="status">Status</button>
            <button class="segmented-btn ${viewState.groupBy === "none" ? "active" : ""}" data-group="none">Flat</button>
          </div>

          <button class="btn btn-sm ${viewState.showPipelineCols ? "btn-primary" : ""}" id="shTogglePipe" title="Toggle Pipeline Step Matrix columns">
            Pipeline Steps
          </button>
          ${Store.getRole() !== "artist" ? '<button class="btn btn-sm" id="shExportCsv">CSV</button>' : ""}
          ${Store.isAdmin() ? `
            <button class="btn btn-sm" id="shBatchBtn">+ Batch</button>
            <button class="btn btn-sm btn-primary" id="shAddBtn">+ Shot</button>
          ` : ""}
        </div>
      </div>

      ${!isGuest && viewState.selectedIds.size > 0 ? `
        <div class="bulk-bar">
          <div style="display:flex; align-items:center; gap:10px;">
            <strong>${viewState.selectedIds.size} selected</strong>
            <button class="btn btn-xs" id="bulkClearBtn">Clear</button>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <span class="text-secondary" style="font-size:12px;">Set Status:</span>
            <select id="bulkStatusSelect" class="filter-select">
              <option value="">Choose...</option>
              ${U.STATUSES.map((st) => `<option value="${st.code}">${U.esc(st.full)}</option>`).join("")}
            </select>
            <button class="btn btn-xs btn-danger" id="bulkDeleteBtn">Delete Selected</button>
          </div>
        </div>
      ` : ""}

      <div class="grid-scroll">
        <table class="prod-table">
          <thead>
            <tr>
              <th style="width:32px; text-align:center;">
                <input type="checkbox" id="shSelectAll" ${shots.length && viewState.selectedIds.size === shots.length ? "checked" : ""} ${isGuest ? "disabled" : ""} />
              </th>
              <th style="width:82px;">Thumb</th>
              <th class="sortable" data-sort="code">Shot Code</th>
              <th class="sortable" data-sort="status">Status</th>
              <th class="sortable" data-sort="cutOut">Cut Range / Frames</th>
              ${viewState.showPipelineCols ? activeDepts.map((d) => `
                <th title="${U.esc(d.label)} Pipeline Step">
                  <span style="display:inline-flex; align-items:center; gap:4px;">
                    <span style="width:6px; height:6px; border-radius:50%; background:${d.color};"></span>
                    ${U.esc(d.short)}
                  </span>
                </th>
              `).join("") : ""}
              <th>Assets</th>
              <th class="sortable" data-sort="priority">Priority</th>
              <th class="sortable" data-sort="dueDate">Due</th>
            </tr>
          </thead>
          <tbody>
            ${shots.length === 0 ? `
              <tr>
                <td colspan="${colCount}">
                  <div class="empty-state">
                    No shots match your filters. Try clearing filters${Store.isAdmin() ? ` or click <strong>+ Shot</strong> / <strong>+ Batch</strong>` : ""}.
                  </div>
                </td>
              </tr>
            ` : groups.map((grp) => {
              const collapsed = grp.title && viewState.collapsedGroups.has(grp.key);
              const grpFrames = grp.items.reduce((acc, s) => acc + U.frameCount(s.cutIn, s.cutOut), 0);
              const grpDone = grp.items.filter((s) => s.status === "apr" || s.status === "fin").length;

              const headerRow = grp.title ? `
                <tr class="group-row" data-group-toggle="${U.esc(grp.key)}">
                  <td colspan="${colCount}">
                    <div class="group-header-inner">
                      <div class="group-title-left">
                        <span class="mono" style="font-size:11px; color:var(--text-muted);">${collapsed ? "▶" : "▼"}</span>
                        ${grp.statusColor ? `<span style="width:9px; height:9px; border-radius:2px; background:${grp.statusColor};"></span>` : ""}
                        <span>${U.esc(grp.title)}</span>
                        <span class="count-pill">${grp.items.length} shots</span>
                      </div>
                      <div class="group-stats">
                        <span class="mono">${grpFrames.toLocaleString()} frames</span>
                        <span>${grpDone}/${grp.items.length} approved</span>
                      </div>
                    </div>
                  </td>
                </tr>
              ` : "";

              if (collapsed) return headerRow;

              const rowsHtml = grp.items.map((shot) => {
                const frames = U.frameCount(shot.cutIn, shot.cutOut);
                const thumbSrc = shot.thumbnail || U.generateSlateThumb(`${shot.sequence} ${shot.code}`, `${frames}f · ${shot.fps}fps`, shot.id);
                const shotTasks = tasks.filter((t) => t.entityId === shot.id);
                const isSelected = viewState.selectedIds.has(shot.id);
                const isInspected = ctx.inspector && ctx.inspector.type === "shot" && ctx.inspector.id === shot.id;

                return `
                  <tr class="data-row ${isSelected ? "selected" : ""}" style="${isInspected ? "outline:1px solid var(--accent-primary);" : ""}">
                    <td style="text-align:center;">
                      <input type="checkbox" class="sh-row-check" data-id="${U.esc(shot.id)}" ${isSelected ? "checked" : ""} ${isGuest ? "disabled" : ""} />
                    </td>
                    <td>
                      <img class="shot-thumb" src="${thumbSrc}" alt="${U.esc(shot.code)}" data-inspect-shot="${U.esc(shot.id)}" />
                    </td>
                    <td>
                      <button class="entity-link mono" data-inspect-shot="${U.esc(shot.id)}" style="font-size:13px;">
                        ${U.esc(shot.code)}
                      </button>
                      <div class="text-muted mono" style="font-size:10.5px;">${U.esc(shot.sequence)}</div>
                      ${(shot.tags || []).slice(0, 2).map((tg) => `<span class="tag-chip">${U.esc(tg)}</span>`).join("")}
                    </td>
                    <td>
                      ${U.renderStatusSelect(shot.status, `data-shot-status="${U.esc(shot.id)}" ${isGuest ? "disabled" : ""}`)}
                    </td>
                    <td>
                      <div class="mono" style="font-size:12px; color:#fff;">${shot.cutIn} – ${shot.cutOut}</div>
                      <div class="mono text-secondary" style="font-size:11px;">${frames}f (${U.framesToTimecode(frames, shot.fps)})</div>
                    </td>
                    ${viewState.showPipelineCols ? activeDepts.map((dept) => {
                      const deptTasks = shotTasks.filter((t) => t.step === dept.id);
                      if (deptTasks.length === 0) {
                        if (isGuest) return `<td><span class="text-muted">—</span></td>`;
                        return `<td><button class="pipe-empty" data-quick-task-shot="${U.esc(shot.id)}" data-quick-task-step="${U.esc(dept.id)}" title="Add ${U.esc(dept.label)} task">+ ${U.esc(dept.short)}</button></td>`;
                      }
                      return `
                        <td>
                          <div class="pipe-cell">
                            ${deptTasks.map((t) => {
                              const st = U.getStatus(t.status);
                              const member = Store.getMember(t.assigneeId);
                              return `
                                <div class="pipe-chip" data-inspect-task="${U.esc(t.id)}" title="${U.esc(t.name)} — ${U.esc(st.full)}${member ? " (" + U.esc(member.name) + ")" : ""}">
                                  <span style="display:flex; align-items:center; gap:5px; min-width:0;">
                                    <span class="pipe-dot" style="background:${st.color};"></span>
                                    <span class="pipe-assignee">${U.esc(member ? member.name.split(" ")[0] : st.label)}</span>
                                  </span>
                                  <span class="mono text-muted" style="font-size:10px;">${U.esc(st.code)}</span>
                                </div>
                              `;
                            }).join("")}
                          </div>
                        </td>
                      `;
                    }).join("") : ""}
                    <td style="max-width:170px;">
                      ${(shot.assetIds || []).map((aid) => {
                        const ast = Store.getAsset(aid);
                        return ast ? `<span class="asset-chip" data-inspect-asset="${U.esc(ast.id)}">${U.esc(ast.code)}</span>` : "";
                      }).join("") || `<span class="text-muted">—</span>`}
                    </td>
                    <td>
                      <span class="prio-badge prio-${U.esc(shot.priority || "normal")}">${U.esc(shot.priority || "normal")}</span>
                    </td>
                    <td class="mono text-secondary" style="white-space:nowrap;">
                      ${U.formatDate(shot.dueDate)}
                    </td>
                  </tr>
                `;
              }).join("");

              return headerRow + rowsHtml;
            }).join("")}
          </tbody>
        </table>
      </div>
    `;

    // Bind toolbar controls
    container.querySelector("#shFilterSeq")?.addEventListener("change", (e) => {
      viewState.filterSeq = e.target.value;
      render(container, ctx);
    });
    container.querySelector("#shFilterStatus")?.addEventListener("change", (e) => {
      viewState.filterStatus = e.target.value;
      render(container, ctx);
    });
    container.querySelector("#shFilterPrio")?.addEventListener("change", (e) => {
      viewState.filterPriority = e.target.value;
      render(container, ctx);
    });

    container.querySelectorAll("[data-group]").forEach((btn) => {
      btn.addEventListener("click", () => {
        viewState.groupBy = btn.getAttribute("data-group");
        render(container, ctx);
      });
    });

    container.querySelector("#shTogglePipe")?.addEventListener("click", () => {
      viewState.showPipelineCols = !viewState.showPipelineCols;
      render(container, ctx);
    });

    container.querySelector("#shAddBtn")?.addEventListener("click", () => ctx.openModal("shot"));
    container.querySelector("#shBatchBtn")?.addEventListener("click", () => ctx.openModal("batch-shots"));
    container.querySelector("#shExportCsv")?.addEventListener("click", () => exportShotsCsv(shots));

    // Sorting
    container.querySelectorAll("th.sortable").forEach((th) => {
      th.addEventListener("click", () => {
        const key = th.getAttribute("data-sort");
        if (viewState.sortBy === key) viewState.sortDir *= -1;
        else { viewState.sortBy = key; viewState.sortDir = 1; }
        render(container, ctx);
      });
    });

    // Group collapse
    container.querySelectorAll("[data-group-toggle]").forEach((row) => {
      row.addEventListener("click", () => {
        const k = row.getAttribute("data-group-toggle");
        if (viewState.collapsedGroups.has(k)) viewState.collapsedGroups.delete(k);
        else viewState.collapsedGroups.add(k);
        render(container, ctx);
      });
    });

    // Selection checkboxes
    container.querySelector("#shSelectAll")?.addEventListener("change", (e) => {
      if (e.target.checked) shots.forEach((s) => viewState.selectedIds.add(s.id));
      else viewState.selectedIds.clear();
      render(container, ctx);
    });

    container.querySelectorAll(".sh-row-check").forEach((cb) => {
      cb.addEventListener("change", (e) => {
        const id = cb.getAttribute("data-id");
        if (e.target.checked) viewState.selectedIds.add(id);
        else viewState.selectedIds.delete(id);
        render(container, ctx);
      });
    });

    // Bulk actions
    container.querySelector("#bulkClearBtn")?.addEventListener("click", () => {
      viewState.selectedIds.clear();
      render(container, ctx);
    });
    container.querySelector("#bulkStatusSelect")?.addEventListener("change", (e) => {
      const code = e.target.value;
      if (!code) return;
      viewState.selectedIds.forEach((id) => Store.updateShot(id, { status: code }));
      U.toast(`Updated ${viewState.selectedIds.size} shots to ${U.getStatus(code).full}`, "success");
      viewState.selectedIds.clear();
    });
    container.querySelector("#bulkDeleteBtn")?.addEventListener("click", () => {
      if (!confirm(`Delete ${viewState.selectedIds.size} selected shots and their tasks?`)) return;
      Array.from(viewState.selectedIds).forEach((id) => Store.deleteShot(id));
      viewState.selectedIds.clear();
      U.toast("Deleted selected shots", "success");
    });

    // Inline Shot status
    container.querySelectorAll("[data-shot-status]").forEach((sel) => {
      sel.addEventListener("change", () => {
        const id = sel.getAttribute("data-shot-status");
        Store.updateShot(id, { status: sel.value });
        U.toast("Shot status updated", "success");
      });
    });

    // Quick add task in empty pipeline cell
    container.querySelectorAll("[data-quick-task-shot]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const shotId = btn.getAttribute("data-quick-task-shot");
        const step = btn.getAttribute("data-quick-task-step");
        const shot = Store.getShot(shotId);
        try {
          const task = Store.createTask({
            entityType: "shot",
            entityId: shotId,
            step,
            name: U.getDept(step).label,
            status: "rdy",
            endDate: shot ? shot.dueDate : U.addDaysISO(U.todayISO(), 7)
          });
          if (!task) {
            U.toast("Unable to create task. Check project access and try again.", "error");
            return;
          }
          ctx.openInspector("task", task.id);
          U.toast(`Created ${U.getDept(step).label} task`, "success");
        } catch (error) {
          U.toast(error instanceof Error ? error.message : "Unable to create task.", "error");
        }
      });
    });

    // Inspect Shot / Task / Asset
    container.querySelectorAll("[data-inspect-shot]").forEach((el) => {
      el.addEventListener("click", () => ctx.openInspector("shot", el.getAttribute("data-inspect-shot")));
    });
    container.querySelectorAll("[data-inspect-task]").forEach((el) => {
      el.addEventListener("click", () => ctx.openInspector("task", el.getAttribute("data-inspect-task")));
    });
    container.querySelectorAll("[data-inspect-asset]").forEach((el) => {
      el.addEventListener("click", () => ctx.openInspector("asset", el.getAttribute("data-inspect-asset")));
    });
  }

  global.Tracker.Views = global.Tracker.Views || {};
  global.Tracker.Views.shots = { render, exportShotsCsv, getFilteredShots };
})(window);
