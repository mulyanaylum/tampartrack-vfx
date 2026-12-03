(function (global) {
  "use strict";

  const U = global.Tracker.Utils;
  const Store = global.Tracker.Store;

  const viewState = {
    filterType: "all",
    filterStatus: "all"
  };

  function render(container, ctx) {
    const isGuest = Store.isGuest();
    const q = (ctx.searchQuery || "").trim().toLowerCase();
    const assets = Store.getAssets().filter((a) => {
      if (viewState.filterType !== "all" && a.type !== viewState.filterType) return false;
      if (viewState.filterStatus !== "all" && a.status !== viewState.filterStatus) return false;
      if (q) {
        const hay = [a.code, a.type, a.description, ...(a.tags || [])].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const shots = Store.getShots();
    const tasks = Store.getTasks().filter((t) => t.entityType === "asset");

    container.innerHTML = `
      <div class="view-toolbar">
        <div class="toolbar-left">
          <h2 class="view-title">Assets <span class="count-pill">${assets.length}</span></h2>
          <select class="filter-select" id="astFilterType">
            <option value="all">All Types</option>
            ${U.ASSET_TYPES.map((t) => `<option value="${U.esc(t)}" ${viewState.filterType === t ? "selected" : ""}>${U.esc(t)}</option>`).join("")}
          </select>
          <select class="filter-select" id="astFilterStatus">
            <option value="all">All Statuses</option>
            ${U.STATUSES.map((st) => `<option value="${st.code}" ${viewState.filterStatus === st.code ? "selected" : ""}>${U.esc(st.full)}</option>`).join("")}
          </select>
        </div>
        <div class="toolbar-right">
          ${isGuest ? "" : `<button class="btn btn-sm btn-primary" id="astAddBtn">+ Asset</button>`}
        </div>
      </div>

      <div class="grid-scroll">
        <table class="prod-table">
          <thead>
            <tr>
              <th style="width:82px;">Thumb</th>
              <th>Asset Code</th>
              <th>Type</th>
              <th>Status</th>
              ${U.ASSET_STEPS.map((st) => `<th>${U.esc(st.short)}</th>`).join("")}
              <th>Used In Shots</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>
            ${assets.length === 0 ? `
              <tr><td colspan="9"><div class="empty-state">No assets found.</div></td></tr>
            ` : assets.map((asset) => {
              const thumb = asset.thumbnail || U.generateSlateThumb(asset.code, asset.type, asset.id);
              const linkedShots = shots.filter((s) => (s.assetIds || []).includes(asset.id));
              const assetTasks = tasks.filter((t) => t.entityId === asset.id);

              return `
                <tr class="data-row">
                  <td><img class="shot-thumb" src="${thumb}" alt="${U.esc(asset.code)}" data-inspect-asset="${U.esc(asset.id)}" /></td>
                  <td>
                    <button class="entity-link mono" data-inspect-asset="${U.esc(asset.id)}">${U.esc(asset.code)}</button>
                    <div>${(asset.tags || []).map((tg) => `<span class="tag-chip">${U.esc(tg)}</span>`).join("")}</div>
                  </td>
                  <td><span class="count-pill">${U.esc(asset.type)}</span></td>
                  <td>${U.renderStatusSelect(asset.status, `data-asset-status="${U.esc(asset.id)}" ${isGuest ? "disabled" : ""}`)}</td>
                  ${U.ASSET_STEPS.map((step) => {
                    const stTasks = assetTasks.filter((t) => t.step === step.id);
                    if (!stTasks.length) {
                      if (isGuest) return `<td><span class="text-muted">—</span></td>`;
                      return `<td><button class="pipe-empty" data-quick-asset-task="${U.esc(asset.id)}" data-step="${U.esc(step.id)}">+ ${U.esc(step.short)}</button></td>`;
                    }
                    return `<td><div class="pipe-cell">${stTasks.map((t) => {
                      const st = U.getStatus(t.status);
                      const m = Store.getMember(t.assigneeId);
                      return `
                        <div class="pipe-chip" data-inspect-task="${U.esc(t.id)}">
                          <span style="display:flex; align-items:center; gap:5px;">
                            <span class="pipe-dot" style="background:${st.color};"></span>
                            <span class="pipe-assignee">${U.esc(m ? m.name.split(" ")[0] : st.label)}</span>
                          </span>
                          <span class="mono text-muted" style="font-size:10px;">${U.esc(st.code)}</span>
                        </div>
                      `;
                    }).join("")}</div></td>`;
                  }).join("")}
                  <td>
                    ${linkedShots.map((s) => `<span class="asset-chip mono" data-inspect-shot="${U.esc(s.id)}">${U.esc(s.sequence)} ${U.esc(s.code)}</span>`).join("") || `<span class="text-muted">Unused</span>`}
                  </td>
                  <td class="text-secondary" style="max-width:260px;">${U.esc(asset.description || "—")}</td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    `;

    container.querySelector("#astFilterType")?.addEventListener("change", (e) => {
      viewState.filterType = e.target.value;
      render(container, ctx);
    });
    container.querySelector("#astFilterStatus")?.addEventListener("change", (e) => {
      viewState.filterStatus = e.target.value;
      render(container, ctx);
    });
    container.querySelector("#astAddBtn")?.addEventListener("click", () => ctx.openModal("asset"));

    container.querySelectorAll("[data-asset-status]").forEach((sel) => {
      sel.addEventListener("change", () => {
        Store.updateAsset(sel.getAttribute("data-asset-status"), { status: sel.value });
        U.toast("Asset status updated", "success");
      });
    });

    container.querySelectorAll("[data-quick-asset-task]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const assetId = btn.getAttribute("data-quick-asset-task");
        const step = btn.getAttribute("data-step");
        try {
          const task = Store.createTask({
            entityType: "asset",
            entityId: assetId,
            step,
            name: U.getDept(step).label,
            status: "rdy"
          });
          if (!task) {
            U.toast("Unable to create task. Check project access and try again.", "error");
            return;
          }
          ctx.openInspector("task", task.id);
        } catch (error) {
          U.toast(error instanceof Error ? error.message : "Unable to create task.", "error");
        }
      });
    });

    container.querySelectorAll("[data-inspect-asset]").forEach((el) => {
      el.addEventListener("click", () => ctx.openInspector("asset", el.getAttribute("data-inspect-asset")));
    });
    container.querySelectorAll("[data-inspect-shot]").forEach((el) => {
      el.addEventListener("click", () => ctx.openInspector("shot", el.getAttribute("data-inspect-shot")));
    });
    container.querySelectorAll("[data-inspect-task]").forEach((el) => {
      el.addEventListener("click", () => ctx.openInspector("task", el.getAttribute("data-inspect-task")));
    });
  }

  global.Tracker.Views = global.Tracker.Views || {};
  global.Tracker.Views.assets = { render };
})(window);
