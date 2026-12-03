(function (global) {
  "use strict";

  const U = global.Tracker.Utils;
  const Store = global.Tracker.Store;

  let activeTab = "details";

  function render(drawerEl, contentEl, target, ctx) {
    if (!target || !target.type || !target.id) {
      drawerEl.classList.add("hidden");
      contentEl.innerHTML = "";
      return;
    }

    let entity = null;
    if (target.type === "shot") entity = Store.getShot(target.id);
    else if (target.type === "asset") entity = Store.getAsset(target.id);
    else if (target.type === "task") entity = Store.getTask(target.id);

    if (!entity) {
      drawerEl.classList.add("hidden");
      contentEl.innerHTML = "";
      return;
    }

    drawerEl.classList.remove("hidden");

    if (target.type === "shot") renderShotInspector(contentEl, entity, ctx);
    else if (target.type === "asset") renderAssetInspector(contentEl, entity, ctx);
    else if (target.type === "task") renderTaskInspector(contentEl, entity, ctx);

    if (Store.isGuest()) {
      contentEl.querySelectorAll(".inspector-body input, .inspector-body textarea, .inspector-body select, .inspector-header select")
        .forEach((control) => { control.disabled = true; });
      contentEl.querySelectorAll("#inspSaveShotBtn, #inspDeleteShotBtn, #inspSaveAssetBtn, #inspDeleteAssetBtn, #inspDeleteTaskBtn, #inspSaveTaskBtn, #inspAddTaskBtn, #inspHeaderPublishBtn, #inspPublishFromTaskBtn, #inspPostNoteBtn")
        .forEach((button) => button.classList.add("hidden"));
      contentEl.querySelectorAll("#inspShotThumbInput, #inspAssetThumbInput")
        .forEach((input) => input.closest("label")?.classList.add("hidden"));
    }
  }

  function renderShotInspector(el, shot, ctx) {
    const tasks = Store.getTasks().filter((t) => t.entityType === "shot" && t.entityId === shot.id);
    const versions = Store.getVersions().filter((v) => v.entityType === "shot" && v.entityId === shot.id);
    const notes = Store.getNotes().filter((n) => n.entityType === "shot" && n.entityId === shot.id);
    const allAssets = Store.getAssets();
    const frames = U.frameCount(shot.cutIn, shot.cutOut);
    const thumb = shot.thumbnail || U.generateSlateThumb(`${shot.sequence} ${shot.code}`, `${frames}f · ${shot.fps}fps`, shot.id);

    el.innerHTML = `
      <div class="inspector-header">
        <div>
          <div class="inspector-eyebrow">Shot · ${U.esc(shot.sequence)}</div>
          <h3 class="inspector-title mono">${U.esc(shot.code)}</h3>
        </div>
        <div style="display:flex; align-items:center; gap:6px;">
          ${U.renderStatusSelect(shot.status, `id="inspShotStatus"`)}
          <button class="btn btn-xs btn-primary" id="inspHeaderPublishBtn" type="button">+ Publish</button>
          <button class="btn btn-xs btn-ghost" id="inspCloseBtn" title="Close (Esc)">✕</button>
        </div>
      </div>

      <div class="inspector-tabs">
        <button class="inspector-tab ${activeTab === "details" ? "active" : ""}" data-itab="details">Details</button>
        <button class="inspector-tab ${activeTab === "tasks" ? "active" : ""}" data-itab="tasks">Tasks (${tasks.length})</button>
        <button class="inspector-tab ${activeTab === "versions" ? "active" : ""}" data-itab="versions">Versions (${versions.length})</button>
        <button class="inspector-tab ${activeTab === "notes" ? "active" : ""}" data-itab="notes">Notes (${notes.length})</button>
      </div>

      <div class="inspector-body">
        ${activeTab === "details" ? `
          <div style="position:relative; margin-bottom:14px;">
            <img class="shot-thumb-lg" src="${thumb}" alt="${U.esc(shot.code)}" />
            <label class="btn btn-xs" style="position:absolute; right:8px; bottom:8px; background:rgba(15,17,22,0.85);">
              Upload Frame
              <input type="file" id="inspShotThumbInput" accept="image/*" class="hidden" />
            </label>
          </div>

          <div class="form-grid">
            <div class="form-field">
              <label class="form-label">Sequence</label>
              <input class="input mono" id="inspShSeq" value="${U.esc(shot.sequence)}" />
            </div>
            <div class="form-field">
              <label class="form-label">Shot Code</label>
              <input class="input mono" id="inspShCode" value="${U.esc(shot.code)}" />
            </div>
            <div class="form-field">
              <label class="form-label">Cut In</label>
              <input class="input mono" type="number" id="inspShIn" value="${shot.cutIn}" />
            </div>
            <div class="form-field">
              <label class="form-label">Cut Out (${frames}f)</label>
              <input class="input mono" type="number" id="inspShOut" value="${shot.cutOut}" />
            </div>
            <div class="form-field">
              <label class="form-label">Handles (In / Out)</label>
              <div style="display:flex; gap:6px;">
                <input class="input mono" type="number" id="inspShHIn" value="${shot.handleIn ?? 8}" />
                <input class="input mono" type="number" id="inspShHOut" value="${shot.handleOut ?? 8}" />
              </div>
            </div>
            <div class="form-field">
              <label class="form-label">Priority</label>
              <select class="select" id="inspShPrio">
                ${U.PRIORITIES.map((p) => `<option value="${p.id}" ${shot.priority === p.id ? "selected" : ""}>${U.esc(p.label)}</option>`).join("")}
              </select>
            </div>
            <div class="form-field">
              <label class="form-label">FPS</label>
              <input class="input mono" type="number" id="inspShFps" value="${shot.fps || 24}" />
            </div>
            <div class="form-field">
              <label class="form-label">Due Date</label>
              <input class="input mono" type="date" id="inspShDue" value="${U.esc(shot.dueDate || "")}" />
            </div>
            <div class="form-field full">
              <label class="form-label">Tags (comma separated)</label>
              <input class="input" id="inspShTags" value="${U.esc((shot.tags || []).join(", "))}" />
            </div>
            <div class="form-field full">
              <label class="form-label">VFX Breakdown / Description</label>
              <textarea class="textarea" id="inspShDesc">${U.esc(shot.description || "")}</textarea>
            </div>
            <div class="form-field full">
              <label class="form-label">Linked Assets</label>
              <div style="display:flex; flex-wrap:wrap; gap:6px; padding:8px; background:var(--bg-input); border:1px solid var(--border-subtle); border-radius:4px;">
                ${allAssets.length === 0 ? `<span class="text-muted">No assets in project</span>` : allAssets.map((a) => {
                  const checked = (shot.assetIds || []).includes(a.id);
                  return `
                    <label style="display:inline-flex; align-items:center; gap:5px; font-size:12px; cursor:pointer; padding:2px 6px; border-radius:3px; background:${checked ? "rgba(6,182,212,0.16)" : "transparent"};">
                      <input type="checkbox" class="insp-shot-asset-cb" value="${U.esc(a.id)}" ${checked ? "checked" : ""} />
                      <span class="mono">${U.esc(a.code)}</span>
                    </label>
                  `;
                }).join("")}
              </div>
            </div>
          </div>

          <div style="display:flex; justify-content:space-between; margin-top:16px; padding-top:12px; border-top:1px solid var(--border-subtle);">
            <button class="btn btn-sm btn-danger" id="inspDeleteShotBtn">Delete Shot</button>
            <button class="btn btn-sm btn-primary" id="inspSaveShotBtn">Save Changes</button>
          </div>
        ` : activeTab === "tasks" ? renderEntityTasksTab("shot", shot, tasks, ctx)
          : activeTab === "versions" ? renderEntityVersionsTab(versions)
          : renderEntityNotesTab("shot", shot.id, notes)}
      </div>
    `;

    bindCommonInspectorEvents(el, ctx);
    el.querySelector("#inspShotStatus")?.addEventListener("change", (e) => {
      Store.updateShot(shot.id, { status: e.target.value });
      U.toast("Shot status updated", "success");
    });
    el.querySelector("#inspHeaderPublishBtn")?.addEventListener("click", () => {
      ctx.openModal("version", { entityType: "shot", entityId: shot.id });
    });
    el.querySelector("#inspShotThumbInput")?.addEventListener("change", async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const dataUrl = await U.readImageFileAsDataUrl(file, 640);
      Store.updateShot(shot.id, { thumbnail: dataUrl });
      U.toast("Shot thumbnail updated", "success");
    });
    el.querySelector("#inspSaveShotBtn")?.addEventListener("click", () => {
      const assetIds = Array.from(el.querySelectorAll(".insp-shot-asset-cb:checked")).map((c) => c.value);
      const tags = el.querySelector("#inspShTags").value.split(",").map((s) => s.trim()).filter(Boolean);
      Store.updateShot(shot.id, {
        sequence: el.querySelector("#inspShSeq").value.trim().toUpperCase(),
        code: el.querySelector("#inspShCode").value.trim().toUpperCase(),
        cutIn: Number(el.querySelector("#inspShIn").value),
        cutOut: Number(el.querySelector("#inspShOut").value),
        handleIn: Number(el.querySelector("#inspShHIn").value),
        handleOut: Number(el.querySelector("#inspShHOut").value),
        priority: el.querySelector("#inspShPrio").value,
        fps: Number(el.querySelector("#inspShFps").value),
        dueDate: el.querySelector("#inspShDue").value,
        tags,
        description: el.querySelector("#inspShDesc").value,
        assetIds
      });
      U.toast("Shot saved", "success");
    });
    el.querySelector("#inspDeleteShotBtn")?.addEventListener("click", () => {
      if (!confirm(`Delete ${shot.sequence} ${shot.code} and all linked tasks?`)) return;
      Store.deleteShot(shot.id);
      ctx.closeInspector();
      U.toast("Shot deleted", "success");
    });

    bindEntitySubtabEvents(el, "shot", shot.id, ctx);
  }

  function renderAssetInspector(el, asset, ctx) {
    const tasks = Store.getTasks().filter((t) => t.entityType === "asset" && t.entityId === asset.id);
    const versions = Store.getVersions().filter((v) => v.entityType === "asset" && v.entityId === asset.id);
    const notes = Store.getNotes().filter((n) => n.entityType === "asset" && n.entityId === asset.id);
    const linkedShots = Store.getShots().filter((s) => (s.assetIds || []).includes(asset.id));
    const thumb = asset.thumbnail || U.generateSlateThumb(asset.code, asset.type, asset.id);

    el.innerHTML = `
      <div class="inspector-header">
        <div>
          <div class="inspector-eyebrow">Asset · ${U.esc(asset.type)}</div>
          <h3 class="inspector-title mono">${U.esc(asset.code)}</h3>
        </div>
        <div style="display:flex; align-items:center; gap:6px;">
          ${U.renderStatusSelect(asset.status, `id="inspAssetStatus"`)}
          <button class="btn btn-xs btn-primary" id="inspHeaderPublishBtn" type="button">+ Publish</button>
          <button class="btn btn-xs btn-ghost" id="inspCloseBtn">✕</button>
        </div>
      </div>

      <div class="inspector-tabs">
        <button class="inspector-tab ${activeTab === "details" ? "active" : ""}" data-itab="details">Details</button>
        <button class="inspector-tab ${activeTab === "tasks" ? "active" : ""}" data-itab="tasks">Tasks (${tasks.length})</button>
        <button class="inspector-tab ${activeTab === "versions" ? "active" : ""}" data-itab="versions">Versions (${versions.length})</button>
        <button class="inspector-tab ${activeTab === "notes" ? "active" : ""}" data-itab="notes">Notes (${notes.length})</button>
      </div>

      <div class="inspector-body">
        ${activeTab === "details" ? `
          <div style="position:relative; margin-bottom:14px;">
            <img class="shot-thumb-lg" src="${thumb}" alt="${U.esc(asset.code)}" />
            <label class="btn btn-xs" style="position:absolute; right:8px; bottom:8px; background:rgba(15,17,22,0.85);">
              Upload Preview
              <input type="file" id="inspAssetThumbInput" accept="image/*" class="hidden" />
            </label>
          </div>
          <div class="form-grid">
            <div class="form-field">
              <label class="form-label">Asset Code</label>
              <input class="input mono" id="inspAstCode" value="${U.esc(asset.code)}" />
            </div>
            <div class="form-field">
              <label class="form-label">Type</label>
              <select class="select" id="inspAstType">
                ${U.ASSET_TYPES.map((t) => `<option value="${U.esc(t)}" ${asset.type === t ? "selected" : ""}>${U.esc(t)}</option>`).join("")}
              </select>
            </div>
            <div class="form-field full">
              <label class="form-label">Tags</label>
              <input class="input" id="inspAstTags" value="${U.esc((asset.tags || []).join(", "))}" />
            </div>
            <div class="form-field full">
              <label class="form-label">Description</label>
              <textarea class="textarea" id="inspAstDesc">${U.esc(asset.description || "")}</textarea>
            </div>
            <div class="form-field full">
              <label class="form-label">Used In Shots (${linkedShots.length})</label>
              <div>
                ${linkedShots.map((s) => `<span class="asset-chip mono" data-jump-entity="shot" data-jump-id="${U.esc(s.id)}">${U.esc(s.sequence)} ${U.esc(s.code)}</span>`).join("") || `<span class="text-muted">No shots linked yet.</span>`}
              </div>
            </div>
          </div>
          <div style="display:flex; justify-content:space-between; margin-top:16px; padding-top:12px; border-top:1px solid var(--border-subtle);">
            <button class="btn btn-sm btn-danger" id="inspDeleteAssetBtn">Delete Asset</button>
            <button class="btn btn-sm btn-primary" id="inspSaveAssetBtn">Save Changes</button>
          </div>
        ` : activeTab === "tasks" ? renderEntityTasksTab("asset", asset, tasks, ctx)
          : activeTab === "versions" ? renderEntityVersionsTab(versions)
          : renderEntityNotesTab("asset", asset.id, notes)}
      </div>
    `;

    bindCommonInspectorEvents(el, ctx);
    el.querySelector("#inspAssetStatus")?.addEventListener("change", (e) => {
      Store.updateAsset(asset.id, { status: e.target.value });
      U.toast("Asset status updated", "success");
    });
    el.querySelector("#inspHeaderPublishBtn")?.addEventListener("click", () => {
      ctx.openModal("version", { entityType: "asset", entityId: asset.id });
    });
    el.querySelector("#inspAssetThumbInput")?.addEventListener("change", async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const dataUrl = await U.readImageFileAsDataUrl(file, 640);
      Store.updateAsset(asset.id, { thumbnail: dataUrl });
      U.toast("Asset thumbnail updated", "success");
    });
    el.querySelector("#inspSaveAssetBtn")?.addEventListener("click", () => {
      Store.updateAsset(asset.id, {
        code: el.querySelector("#inspAstCode").value.trim(),
        type: el.querySelector("#inspAstType").value,
        tags: el.querySelector("#inspAstTags").value.split(",").map((s) => s.trim()).filter(Boolean),
        description: el.querySelector("#inspAstDesc").value
      });
      U.toast("Asset saved", "success");
    });
    el.querySelector("#inspDeleteAssetBtn")?.addEventListener("click", () => {
      if (!confirm(`Delete asset ${asset.code}?`)) return;
      Store.deleteAsset(asset.id);
      ctx.closeInspector();
      U.toast("Asset deleted", "success");
    });
    bindEntitySubtabEvents(el, "asset", asset.id, ctx);
  }

  function renderTaskInspector(el, task, ctx) {
    const entLabel = Store.entityLabel(task.entityType, task.entityId);
    const team = Store.getTeam();
    const allSteps = U.DEPARTMENTS.concat(U.ASSET_STEPS);
    const notes = Store.getNotes().filter((n) => n.entityType === task.entityType && n.entityId === task.entityId);
    const isAdmin = Store.isAdmin();
    const isGuest = Store.isGuest();
    const disAttr = isGuest ? "disabled" : "";

    el.innerHTML = `
      <div class="inspector-header">
        <div>
          <div class="inspector-eyebrow">
            Task · <button class="entity-link text-secondary mono" data-jump-entity="${U.esc(task.entityType)}" data-jump-id="${U.esc(task.entityId)}">${U.esc(entLabel)}</button>
            ${isGuest ? `<span class="count-pill" style="margin-left:6px;">Guest Mode: Read-only</span>` : ""}
          </div>
          <h3 class="inspector-title">${U.esc(task.name)}</h3>
        </div>
        <div style="display:flex; align-items:center; gap:6px;">
          ${U.renderStatusSelect(task.status, `id="inspTaskStatus" ${disAttr}`)}
          <button class="btn btn-xs btn-ghost" id="inspCloseBtn">✕</button>
        </div>
      </div>

      <div class="inspector-body">
        <div class="form-grid">
          <div class="form-field full">
            <label class="form-label">Task Name</label>
            <input class="input" id="inspTskName" value="${U.esc(task.name)}" ${disAttr} />
          </div>
          <div class="form-field">
            <label class="form-label">Pipeline Step</label>
            <select class="select" id="inspTskStep" ${disAttr}>
              ${allSteps.map((s) => `<option value="${U.esc(s.id)}" ${task.step === s.id ? "selected" : ""}>${U.esc(s.label)}</option>`).join("")}
            </select>
          </div>
          <div class="form-field">
            <label class="form-label">Assigned Artist</label>
            <select class="select" id="inspTskAssignee" ${isAdmin ? "" : "disabled"} title="${isAdmin ? "Change assigned artist" : "Admin/Lead or Superuser role required"}">
              <option value="">Unassigned</option>
              ${team.map((m) => `<option value="${U.esc(m.id)}" ${task.assigneeId === m.id ? "selected" : ""}>${U.esc(m.name)}</option>`).join("")}
            </select>
          </div>
          <div class="form-field">
            <label class="form-label">Priority</label>
            <select class="select" id="inspTskPrio" ${disAttr}>
              ${U.PRIORITIES.map((p) => `<option value="${p.id}" ${task.priority === p.id ? "selected" : ""}>${U.esc(p.label)}</option>`).join("")}
            </select>
          </div>
          <div class="form-field">
            <label class="form-label">Bid / Logged Hours</label>
            <div style="display:flex; gap:6px;">
              <input class="input mono" type="number" id="inspTskBid" value="${task.bidHours || 0}" title="Bid Hours" ${disAttr} />
              <input class="input mono" type="number" id="inspTskLog" value="${task.loggedHours || 0}" title="Logged Hours" ${disAttr} />
            </div>
          </div>
          <div class="form-field">
            <label class="form-label">Start Date</label>
            <input class="input mono" type="date" id="inspTskStart" value="${U.esc(task.startDate || "")}" ${disAttr} />
          </div>
          <div class="form-field">
            <label class="form-label">End Date</label>
            <input class="input mono" type="date" id="inspTskEnd" value="${U.esc(task.endDate || "")}" ${disAttr} />
          </div>
        </div>

        <div style="display:flex; justify-content:space-between; gap:8px; margin-top:14px; padding-bottom:14px; border-bottom:1px solid var(--border-subtle);">
          <button class="btn btn-sm btn-danger" id="inspDeleteTaskBtn" ${isAdmin ? "" : "disabled"}>Delete</button>
          <div style="display:flex; gap:8px;">
            <button class="btn btn-sm" id="inspPublishFromTaskBtn">+ Publish Version</button>
            <button class="btn btn-sm btn-primary" id="inspSaveTaskBtn" ${disAttr}>Save</button>
          </div>
        </div>

        <div style="margin-top:16px;">
          <div class="form-label" style="margin-bottom:8px;">Entity Notes (${notes.length})</div>
          ${renderEntityNotesTab(task.entityType, task.entityId, notes)}
        </div>
      </div>
    `;

    el.querySelector("#inspCloseBtn")?.addEventListener("click", () => ctx.closeInspector());
    el.querySelectorAll("[data-jump-entity]").forEach((btn) => {
      btn.addEventListener("click", () => ctx.openInspector(btn.getAttribute("data-jump-entity"), btn.getAttribute("data-jump-id")));
    });
    el.querySelector("#inspTaskStatus")?.addEventListener("change", (e) => {
      if (Store.updateTask(task.id, { status: e.target.value })) {
        U.toast("Task status updated", "success");
      }
    });
    el.querySelector("#inspSaveTaskBtn")?.addEventListener("click", () => {
      const patch = {
        name: el.querySelector("#inspTskName").value.trim(),
        step: el.querySelector("#inspTskStep").value,
        priority: el.querySelector("#inspTskPrio").value,
        bidHours: Number(el.querySelector("#inspTskBid").value),
        loggedHours: Number(el.querySelector("#inspTskLog").value),
        startDate: el.querySelector("#inspTskStart").value,
        endDate: el.querySelector("#inspTskEnd").value
      };
      if (Store.isAdmin()) patch.assigneeId = el.querySelector("#inspTskAssignee").value;
      const updated = Store.updateTask(task.id, patch);
      if (updated) U.toast("Task saved", "success");
    });
    el.querySelector("#inspDeleteTaskBtn")?.addEventListener("click", () => {
      if (!Store.isAdmin()) {
        U.toast("Permission denied: only Admin can delete tasks.", "error");
        return;
      }
      if (!confirm(`Delete task "${task.name}"?`)) return;
      if (Store.deleteTask(task.id)) {
        ctx.closeInspector();
        U.toast("Task deleted", "success");
      }
    });
    el.querySelector("#inspPublishFromTaskBtn")?.addEventListener("click", () => {
      ctx.openModal("version", { entityType: task.entityType, entityId: task.entityId, taskId: task.id });
    });
    bindEntitySubtabEvents(el, task.entityType, task.entityId, ctx);
  }

  function renderEntityTasksTab(entityType, entity, tasks, ctx) {
    const isAdmin = Store.isAdmin();
    return `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
        <span class="text-secondary" style="font-size:12px;">Pipeline steps for ${U.esc(entity.code)}</span>
        <button class="btn btn-xs btn-primary" id="inspAddTaskBtn" ${isAdmin ? "" : "disabled"} title="${isAdmin ? "Add task" : "Admin role required"}">+ Add Task</button>
      </div>
      ${tasks.length === 0 ? `<div class="empty-state" style="padding:24px;">No tasks yet.</div>` : tasks.map((t) => {
        const dept = U.getDept(t.step);
        const m = Store.getMember(t.assigneeId);
        return `
          <div class="note-item" style="cursor:pointer;" data-jump-task="${U.esc(t.id)}">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <div>
                <span style="color:${dept.color}; font-weight:700; font-size:11px;">${U.esc(dept.short)}</span>
                <strong style="margin-left:5px;">${U.esc(t.name)}</strong>
              </div>
              ${U.renderStatusPill(t.status)}
            </div>
            <div class="text-muted mono" style="font-size:11px; margin-top:5px; display:flex; justify-content:space-between;">
              <span>${U.esc(m ? m.name : "Unassigned")}</span>
              <span>${t.loggedHours || 0}/${t.bidHours || 0}h · Due ${U.formatDate(t.endDate)}</span>
            </div>
          </div>
        `;
      }).join("")}
    `;
  }

  function renderEntityVersionsTab(versions) {
    return `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
        <span class="text-secondary" style="font-size:12px;">Published renders & playblasts</span>
      </div>
      ${versions.length === 0 ? `<div class="empty-state" style="padding:24px;">No versions published yet.</div>` : versions.map((v) => {
        const m = Store.getMember(v.authorId);
        return `
          <div class="note-item" style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <div style="min-width:0;">
              <div style="display:flex; align-items:center; gap:6px;">
                <span class="mono" style="font-weight:600; color:#fff;">${U.esc(v.code)}</span>
                ${U.renderStatusPill(v.status)}
              </div>
              <div class="text-secondary" style="font-size:11.5px; margin-top:3px;">${U.esc(v.description || "")}</div>
              <div class="text-muted" style="font-size:11px;">${U.esc(m ? m.name : "Artist")} · ${U.relativeTime(v.createdAt)}</div>
            </div>
            <button class="btn btn-xs btn-primary" data-play-version="${U.esc(v.id)}">Review</button>
          </div>
        `;
      }).join("")}
    `;
  }

  function renderEntityNotesTab(entityType, entityId, notes) {
    const team = Store.getTeam();
    return `
      <div style="margin-bottom:12px;">
        <textarea class="textarea" id="inspNoteBody" rows="2" placeholder="Write a production note..."></textarea>
        <div style="display:flex; gap:6px; margin-top:6px; align-items:center;">
          <input class="input mono" id="inspNoteFrame" type="number" placeholder="Frame #" style="width:95px;" />
          <select class="select" id="inspNoteAuthor" style="flex:1;">
            ${team.map((m) => `<option value="${U.esc(m.id)}">${U.esc(m.name)}</option>`).join("")}
          </select>
          <button class="btn btn-sm btn-primary" id="inspPostNoteBtn">Post</button>
        </div>
      </div>
      ${notes.map((n) => {
        const m = Store.getMember(n.authorId);
        return `
          <div class="note-item">
            <div class="note-meta">
              <span><strong>${U.esc(m ? m.name : "Supervisor")}</strong> ${n.frame ? `<span class="tag-chip mono">f${n.frame}</span>` : ""}</span>
              <span class="text-muted">${U.relativeTime(n.createdAt)}</span>
            </div>
            <div style="font-size:12.5px; white-space:pre-wrap;">${U.esc(n.body)}</div>
            ${n.sketchDataUrl ? `<img class="note-sketch-preview" src="${n.sketchDataUrl}" alt="Draw-over" />` : ""}
          </div>
        `;
      }).join("") || `<div class="empty-state" style="padding:18px;">No notes yet.</div>`}
    `;
  }

  function bindCommonInspectorEvents(el, ctx) {
    el.querySelector("#inspCloseBtn")?.addEventListener("click", () => ctx.closeInspector());
    el.querySelectorAll("[data-itab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeTab = btn.getAttribute("data-itab");
        ctx.rerenderInspector();
      });
    });
  }

  function bindEntitySubtabEvents(el, entityType, entityId, ctx) {
    el.querySelector("#inspAddTaskBtn")?.addEventListener("click", () => {
      ctx.openModal("task", { entityType, entityId });
    });
    el.querySelectorAll("[data-jump-task]").forEach((card) => {
      card.addEventListener("click", () => ctx.openInspector("task", card.getAttribute("data-jump-task")));
    });
    el.querySelectorAll("[data-jump-entity]").forEach((btn) => {
      btn.addEventListener("click", () => ctx.openInspector(btn.getAttribute("data-jump-entity"), btn.getAttribute("data-jump-id")));
    });
    el.querySelectorAll("[data-play-version]").forEach((btn) => {
      btn.addEventListener("click", () => ctx.openPlayer(btn.getAttribute("data-play-version")));
    });
    el.querySelector("#inspPostNoteBtn")?.addEventListener("click", () => {
      const body = el.querySelector("#inspNoteBody").value.trim();
      if (!body) return;
      Store.createNote({
        entityType,
        entityId,
        frame: el.querySelector("#inspNoteFrame").value,
        authorId: el.querySelector("#inspNoteAuthor").value,
        body
      });
      U.toast("Note posted", "success");
    });
  }

  global.Tracker.Components = global.Tracker.Components || {};
  global.Tracker.Components.Inspector = { render };
})(window);
