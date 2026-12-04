(function (global) {
  "use strict";

  const U = global.Tracker.Utils;
  const Store = global.Tracker.Store;

  function open(kind, prefill) {
    const backdrop = document.getElementById("modalBackdrop");
    const container = document.getElementById("modalContainer");
    const opts = prefill || {};
    if (Store.isGuest() && kind !== "admin-auth" && kind !== "project-auth" && kind !== "role-select" && kind !== "project-select") {
      U.toast("Guest role is read-only. Tracker changes are disabled.", "error");
      return;
    }
    if (kind === "shot") renderShotModal(container, close);
    else if (kind === "batch-shots") renderBatchShotsModal(container, close);
    else if (kind === "task") renderTaskModal(container, opts, close);
    else if (kind === "asset") renderAssetModal(container, close);
    else if (kind === "version") renderVersionModal(container, opts, close);
    else if (kind === "project") renderProjectModal(container, close);
    else if (kind === "member") renderMemberModal(container, opts, close);
    else if (kind === "admin-auth") renderAdminAuthModal(container, opts, close);
    else if (kind === "project-auth") renderProjectAuthModal(container, opts, close);
    else if (kind === "role-select") renderRoleSelectModal(container, opts, close);
    else if (kind === "project-select") renderProjectSelectModal(container, opts, close);
    else return;

    backdrop.classList.remove("hidden");

    let pointerDownOnBackdrop = false;

    function onBackdropMouseDown(e) {
      pointerDownOnBackdrop = e.target === backdrop;
    }
    function onBackdropClick(e) {
      const hasSelection = Boolean(window.getSelection && window.getSelection().toString());
      if (pointerDownOnBackdrop && e.target === backdrop && !hasSelection) {
        if (["admin-auth", "project-auth", "project-select", "version"].includes(kind) && opts.onCancel) opts.onCancel();
        close();
      }
      pointerDownOnBackdrop = false;
    }
    function onKey(e) {
      if (e.key === "Escape") {
        if (["admin-auth", "project-auth", "project-select", "version"].includes(kind) && opts.onCancel) opts.onCancel();
        close();
      }
    }
    backdrop.addEventListener("mousedown", onBackdropMouseDown);
    backdrop.addEventListener("click", onBackdropClick);
    window.addEventListener("keydown", onKey);

    function close() {
      backdrop.classList.add("hidden");
      container.innerHTML = "";
      backdrop.removeEventListener("mousedown", onBackdropMouseDown);
      backdrop.removeEventListener("click", onBackdropClick);
      window.removeEventListener("keydown", onKey);
    }
  }

  function renderShotModal(el, close) {
    const proj = Store.getActiveProject();
    el.innerHTML = `
      <div class="modal-header">
        <h3 class="modal-title">New Shot</h3>
        <button class="btn btn-xs btn-ghost" id="mClose">✕</button>
      </div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="form-field">
            <label class="form-label">Sequence</label>
            <input class="input mono" id="mShSeq" value="SQ010_ORBIT" />
          </div>
          <div class="form-field">
            <label class="form-label">Shot Code</label>
            <input class="input mono" id="mShCode" value="SH040" />
          </div>
          <div class="form-field">
            <label class="form-label">Cut In</label>
            <input class="input mono" type="number" id="mShIn" value="1001" />
          </div>
          <div class="form-field">
            <label class="form-label">Cut Out</label>
            <input class="input mono" type="number" id="mShOut" value="1120" />
          </div>
          <div class="form-field">
            <label class="form-label">Priority</label>
            <select class="select" id="mShPrio">
              ${U.PRIORITIES.map((p) => `<option value="${p.id}" ${p.id === "normal" ? "selected" : ""}>${U.esc(p.label)}</option>`).join("")}
            </select>
          </div>
          <div class="form-field">
            <label class="form-label">Due Date</label>
            <input class="input mono" type="date" id="mShDue" value="${U.addDaysISO(U.todayISO(), 14)}" />
          </div>
          <div class="form-field full">
            <label class="form-label">Auto-create Pipeline Tasks</label>
            <div style="display:flex; flex-wrap:wrap; gap:10px; padding:8px; background:var(--bg-input); border:1px solid var(--border-subtle); border-radius:4px;">
              ${U.DEPARTMENTS.map((d) => `
                <label style="display:inline-flex; align-items:center; gap:5px; font-size:12px; cursor:pointer;">
                  <input type="checkbox" class="m-sh-step" value="${U.esc(d.id)}" ${["layout", "anim", "lighting", "comp"].includes(d.id) ? "checked" : ""} />
                  <span>${U.esc(d.label)}</span>
                </label>
              `).join("")}
            </div>
          </div>
          <div class="form-field full">
            <label class="form-label">VFX Breakdown / Notes</label>
            <textarea class="textarea" id="mShDesc" placeholder="Plate description, FX requirements..."></textarea>
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-sm" id="mCancel">Cancel</button>
        <button class="btn btn-sm btn-primary" id="mSave">Create Shot</button>
      </div>
    `;
    el.querySelector("#mClose").onclick = close;
    el.querySelector("#mCancel").onclick = close;
    el.querySelector("#mSave").onclick = () => {
      const steps = Array.from(el.querySelectorAll(".m-sh-step:checked")).map((c) => c.value);
      try {
        const shot = Store.createShot({
          sequence: el.querySelector("#mShSeq").value,
          code: el.querySelector("#mShCode").value,
          cutIn: Number(el.querySelector("#mShIn").value),
          cutOut: Number(el.querySelector("#mShOut").value),
          fps: proj ? proj.fps : 24,
          priority: el.querySelector("#mShPrio").value,
          dueDate: el.querySelector("#mShDue").value,
          description: el.querySelector("#mShDesc").value,
          defaultSteps: steps
        });
        if (!shot) {
          U.toast("Unable to create shot. Check project access and try again.", "error");
          return;
        }
        U.toast("Shot created", "success");
        close();
      } catch (error) {
        U.toast(error instanceof Error ? error.message : "Unable to create shot.", "error");
      }
    };
  }

  function renderBatchShotsModal(el, close) {
    el.innerHTML = `
      <div class="modal-header">
        <h3 class="modal-title">Batch Create Shots</h3>
        <button class="btn btn-xs btn-ghost" id="mClose">✕</button>
      </div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="form-field">
            <label class="form-label">Sequence</label>
            <input class="input mono" id="mbSeq" value="SQ040_FINALE" />
          </div>
          <div class="form-field">
            <label class="form-label">Shot Prefix</label>
            <input class="input mono" id="mbPrefix" value="SH" />
          </div>
          <div class="form-field">
            <label class="form-label">Start Number</label>
            <input class="input mono" type="number" id="mbStart" value="10" />
          </div>
          <div class="form-field">
            <label class="form-label">Increment Step</label>
            <input class="input mono" type="number" id="mbStep" value="10" />
          </div>
          <div class="form-field">
            <label class="form-label">How Many Shots</label>
            <input class="input mono" type="number" id="mbCount" value="5" min="1" max="50" />
          </div>
          <div class="form-field">
            <label class="form-label">Cut Range (In / Out)</label>
            <div style="display:flex; gap:6px;">
              <input class="input mono" type="number" id="mbIn" value="1001" />
              <input class="input mono" type="number" id="mbOut" value="1100" />
            </div>
          </div>
          <div class="form-field full">
            <label class="form-label">Pipeline Tasks per Shot</label>
            <div style="display:flex; flex-wrap:wrap; gap:10px; padding:8px; background:var(--bg-input); border:1px solid var(--border-subtle); border-radius:4px;">
              ${U.DEPARTMENTS.map((d) => `
                <label style="display:inline-flex; align-items:center; gap:5px; font-size:12px; cursor:pointer;">
                  <input type="checkbox" class="mb-step" value="${U.esc(d.id)}" ${["layout", "anim", "lighting", "comp"].includes(d.id) ? "checked" : ""} />
                  <span>${U.esc(d.label)}</span>
                </label>
              `).join("")}
            </div>
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-sm" id="mCancel">Cancel</button>
        <button class="btn btn-sm btn-primary" id="mSave">Create Batch</button>
      </div>
    `;
    el.querySelector("#mClose").onclick = close;
    el.querySelector("#mCancel").onclick = close;
    el.querySelector("#mSave").onclick = () => {
      const defaultSteps = Array.from(el.querySelectorAll(".mb-step:checked")).map((c) => c.value);
      try {
        const created = Store.batchCreateShots({
          sequence: el.querySelector("#mbSeq").value,
          prefix: el.querySelector("#mbPrefix").value,
          startNum: Number(el.querySelector("#mbStart").value),
          stepNum: Number(el.querySelector("#mbStep").value),
          count: Number(el.querySelector("#mbCount").value),
          cutIn: Number(el.querySelector("#mbIn").value),
          cutOut: Number(el.querySelector("#mbOut").value),
          defaultSteps
        });
        U.toast(`Created ${created.length} shots`, "success");
        close();
      } catch (error) {
        U.toast(error instanceof Error ? error.message : "Unable to create batch shots.", "error");
      }
    };
  }

  function renderTaskModal(el, opts, close) {
    if (!Store.isAdmin()) {
      U.toast("Permission denied: only Admin can create tasks.", "error");
      close();
      return;
    }
    const shots = Store.getShots();
    const assets = Store.getAssets();
    const team = Store.getTeam();
    const allSteps = U.DEPARTMENTS.concat(U.ASSET_STEPS);
    const defaultVal = opts.entityId ? `${opts.entityType}:${opts.entityId}` : (shots[0] ? `shot:${shots[0].id}` : "");

    el.innerHTML = `
      <div class="modal-header">
        <h3 class="modal-title">New Pipeline Task</h3>
        <button class="btn btn-xs btn-ghost" id="mClose">✕</button>
      </div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="form-field full">
            <label class="form-label">Linked Shot or Asset</label>
            <select class="select" id="mtEntity">
              <optgroup label="Shots">
                ${shots.map((s) => `<option value="shot:${U.esc(s.id)}" ${defaultVal === "shot:" + s.id ? "selected" : ""}>${U.esc(s.sequence)} / ${U.esc(s.code)}</option>`).join("")}
              </optgroup>
              <optgroup label="Assets">
                ${assets.map((a) => `<option value="asset:${U.esc(a.id)}" ${defaultVal === "asset:" + a.id ? "selected" : ""}>${U.esc(a.code)} (${U.esc(a.type)})</option>`).join("")}
              </optgroup>
            </select>
          </div>
          <div class="form-field">
            <label class="form-label">Pipeline Step</label>
            <select class="select" id="mtStep">
              ${allSteps.map((s) => `<option value="${U.esc(s.id)}">${U.esc(s.label)}</option>`).join("")}
            </select>
          </div>
          <div class="form-field">
            <label class="form-label">Task Name</label>
            <input class="input" id="mtName" placeholder="e.g. Cloth Sim Pass" />
          </div>
          <div class="form-field">
            <label class="form-label">Assignee</label>
            <select class="select" id="mtAssignee">
              <option value="">Unassigned</option>
              ${team.map((m) => `<option value="${U.esc(m.id)}">${U.esc(m.name)}</option>`).join("")}
            </select>
          </div>
          <div class="form-field">
            <label class="form-label">Bid Hours</label>
            <input class="input mono" type="number" id="mtBid" value="16" />
          </div>
          <div class="form-field">
            <label class="form-label">Start Date</label>
            <input class="input mono" type="date" id="mtStart" value="${U.todayISO()}" />
          </div>
          <div class="form-field">
            <label class="form-label">End Date</label>
            <input class="input mono" type="date" id="mtEnd" value="${U.addDaysISO(U.todayISO(), 5)}" />
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-sm" id="mCancel">Cancel</button>
        <button class="btn btn-sm btn-primary" id="mSave">Create Task</button>
      </div>
    `;
    el.querySelector("#mClose").onclick = close;
    el.querySelector("#mCancel").onclick = close;
    el.querySelector("#mSave").onclick = () => {
      const [entityType, entityId] = el.querySelector("#mtEntity").value.split(":");
      const step = el.querySelector("#mtStep").value;
      const name = el.querySelector("#mtName").value.trim() || U.getDept(step).label;
      try {
        const task = Store.createTask({
          entityType,
          entityId,
          step,
          name,
          assigneeId: el.querySelector("#mtAssignee").value,
          bidHours: Number(el.querySelector("#mtBid").value),
          startDate: el.querySelector("#mtStart").value,
          endDate: el.querySelector("#mtEnd").value
        });
        if (!task) {
          U.toast("Unable to create task. Check project access and try again.", "error");
          return;
        }
        U.toast("Task created", "success");
        close();
      } catch (error) {
        U.toast(error instanceof Error ? error.message : "Unable to create task.", "error");
      }
    };
  }

  function renderAssetModal(el, close) {
    el.innerHTML = `
      <div class="modal-header">
        <h3 class="modal-title">New Asset</h3>
        <button class="btn btn-xs btn-ghost" id="mClose">✕</button>
      </div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="form-field">
            <label class="form-label">Asset Code</label>
            <input class="input mono" id="maCode" placeholder="CHR_HeroDrone" />
          </div>
          <div class="form-field">
            <label class="form-label">Asset Type</label>
            <select class="select" id="maType">
              ${U.ASSET_TYPES.map((t) => `<option value="${U.esc(t)}">${U.esc(t)}</option>`).join("")}
            </select>
          </div>
          <div class="form-field full">
            <label class="form-label">Auto-create Asset Tasks</label>
            <div style="display:flex; gap:12px; padding:8px; background:var(--bg-input); border:1px solid var(--border-subtle); border-radius:4px;">
              ${U.ASSET_STEPS.map((s) => `
                <label style="display:inline-flex; align-items:center; gap:5px; font-size:12px; cursor:pointer;">
                  <input type="checkbox" class="ma-step" value="${U.esc(s.id)}" checked />
                  <span>${U.esc(s.label)}</span>
                </label>
              `).join("")}
            </div>
          </div>
          <div class="form-field full">
            <label class="form-label">Description</label>
            <textarea class="textarea" id="maDesc"></textarea>
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-sm" id="mCancel">Cancel</button>
        <button class="btn btn-sm btn-primary" id="mSave">Create Asset</button>
      </div>
    `;
    el.querySelector("#mClose").onclick = close;
    el.querySelector("#mCancel").onclick = close;
    el.querySelector("#mSave").onclick = () => {
      const code = el.querySelector("#maCode").value.trim() || "AST_Untitled";
      const defaultSteps = Array.from(el.querySelectorAll(".ma-step:checked")).map((c) => c.value);
      try {
        const asset = Store.createAsset({
          code,
          type: el.querySelector("#maType").value,
          description: el.querySelector("#maDesc").value,
          defaultSteps
        });
        if (!asset) {
          U.toast("Unable to create asset. Check project access and try again.", "error");
          return;
        }
        U.toast("Asset created", "success");
        close();
      } catch (error) {
        U.toast(error instanceof Error ? error.message : "Unable to create asset.", "error");
      }
    };
  }

  function renderVersionModal(el, opts, close) {
    const shots = Store.getShots();
    const assets = Store.getAssets();
    const team = Store.getTeam();
    const uploadLimitMB = U.R2_MAX_UPLOAD_BYTES / (1000 * 1000);
    const defaultVal = opts.entityId ? `${opts.entityType}:${opts.entityId}` : (shots[0] ? `shot:${shots[0].id}` : "");

    let mediaUrl = "";
    let mediaType = "";
    let mediaKey = "";
    let mediaStoragePath = "";
    let mediaStorageProvider = "";
    let thumbUrl = "";
    let mediaGeneration = 0;
    let mediaProcessing = false;
    let mediaError = null;
    let published = false;

    el.innerHTML = `
      <div class="modal-header">
        <h3 class="modal-title">Publish Version for Dailies</h3>
        <button class="btn btn-xs btn-ghost" id="mClose">✕</button>
      </div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="form-field full">
            <label class="form-label">Target Shot or Asset</label>
            <select class="select" id="mvEntity">
              <optgroup label="Shots">
                ${shots.map((s) => `<option value="shot:${U.esc(s.id)}" ${defaultVal === "shot:" + s.id ? "selected" : ""}>${U.esc(s.sequence)} / ${U.esc(s.code)}</option>`).join("")}
              </optgroup>
              <optgroup label="Assets">
                ${assets.map((a) => `<option value="asset:${U.esc(a.id)}" ${defaultVal === "asset:" + a.id ? "selected" : ""}>${U.esc(a.code)}</option>`).join("")}
              </optgroup>
            </select>
          </div>
          <div class="form-field">
            <label class="form-label">Version Name</label>
            <input class="input mono" id="mvCode" value="SQ010_SH010_comp_v001" />
          </div>
          <div class="form-field">
            <label class="form-label">Artist</label>
            <select class="select" id="mvAuthor">
              ${team.map((m) => `<option value="${U.esc(m.id)}">${U.esc(m.name)}</option>`).join("")}
            </select>
          </div>
          <div class="form-field">
            <label class="form-label">Frame Start</label>
            <input class="input mono" type="number" id="mvStart" value="1001" />
          </div>
          <div class="form-field">
            <label class="form-label">Frame End</label>
            <input class="input mono" type="number" id="mvEnd" value="1100" />
          </div>
          <div class="form-field full">
            <label class="form-label">Optional Render / Playblast (MP4, max ${uploadLimitMB} MB)</label>
            <input class="input" type="file" id="mvMediaFile" accept="video/mp4,.mp4" />
            <div class="text-muted" id="mvFileNote" style="font-size:11px; margin-top:3px;">Upload an MP4 video up to ${uploadLimitMB} MB to Cloudflare R2. Leave blank to use interactive VFX slate proxy.</div>
          </div>
          <div class="form-field full">
            <label class="form-label">Publish Notes</label>
            <textarea class="textarea" id="mvDesc" placeholder="What changed in this take..."></textarea>
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-sm" id="mCancel">Cancel</button>
        <button class="btn btn-sm btn-primary" id="mSave">Publish Version</button>
      </div>
    `;

    // Suggest smart version code based on selected shot
    const entitySel = el.querySelector("#mvEntity");
    const codeInput = el.querySelector("#mvCode");
    function updateSuggested() {
      const [et, eid] = entitySel.value.split(":");
      if (et === "shot") {
        const s = Store.getShot(eid);
        if (s) {
          codeInput.value = `${s.sequence}_${s.code}_comp_v00${Store.getVersions().filter(v => v.entityId === eid).length + 1}`;
          el.querySelector("#mvStart").value = s.cutIn;
          el.querySelector("#mvEnd").value = s.cutOut;
        }
      } else if (et === "asset") {
        const a = Store.getAsset(eid);
        if (a) codeInput.value = `${a.code}_lkd_v00${Store.getVersions().filter(v => v.entityId === eid).length + 1}`;
      }
    }
    entitySel.addEventListener("change", updateSuggested);
    updateSuggested();

    const mediaInput = el.querySelector("#mvMediaFile");
    const fileNote = el.querySelector("#mvFileNote");
    const saveButton = el.querySelector("#mSave");
    opts.onCancel = () => {
      mediaGeneration += 1;
      if (published) return;
      const key = mediaKey;
      const storagePath = mediaStoragePath;
      const storageProvider = mediaStorageProvider;
      mediaKey = "";
      mediaStoragePath = "";
      mediaStorageProvider = "";
      if (key) {
        U.deleteStoredVideo(key).catch((error) => {
          console.error("Could not remove the cancelled version's saved video:", error);
        });
      }
      if (storagePath) {
        U.deleteCloudMedia(storagePath, storageProvider).catch((error) => {
          console.error("Could not remove the cancelled version's uploaded media:", error);
        });
      }
    };

    mediaInput.addEventListener("change", (e) => {
      const file = e.target.files[0];
      const generation = ++mediaGeneration;
      const previousMediaKey = mediaKey;
      const previousStoragePath = mediaStoragePath;
      const previousStorageProvider = mediaStorageProvider;
      mediaKey = "";
      mediaStoragePath = "";
      mediaStorageProvider = "";
      mediaUrl = "";
      mediaType = "";
      thumbUrl = "";
      mediaError = null;
      mediaProcessing = false;
      saveButton.disabled = false;
      if (previousMediaKey) {
        U.deleteStoredVideo(previousMediaKey).catch((error) => {
          console.error("Could not remove the replaced video:", error);
        });
      }
      if (previousStoragePath) {
        U.deleteCloudMedia(previousStoragePath, previousStorageProvider).catch((error) => {
          console.error("Could not remove replaced media from cloud storage:", error);
        });
      }
      if (!file) {
        fileNote.textContent = `Upload an MP4 video up to ${uploadLimitMB} MB to Cloudflare R2. Leave blank to use interactive VFX slate proxy.`;
        return;
      }

      const project = Store.getActiveProject();
      if (!project) {
        mediaInput.value = "";
        mediaError = null;
        fileNote.textContent = "Could not upload media: Select a project before uploading.";
        U.toast("Select a project before uploading media.", "error");
        return;
      }
      const storagePath = `${project.id}/versions/${U.uid("media")}`;
      try {
        U.validateR2MediaUpload(file, storagePath);
      } catch (error) {
        mediaInput.value = "";
        mediaError = null;
        fileNote.textContent = `Upload rejected: ${error.message}`;
        U.toast(`Upload rejected: ${error.message}`, "error");
        return;
      }

      mediaType = file.type;
      mediaProcessing = true;
      saveButton.disabled = true;
      fileNote.textContent = "Uploading to Cloudflare R2: 0%";
      const uploadFile = () => U.uploadMediaFile(file, storagePath, (percent) => {
        if (generation === mediaGeneration) {
          fileNote.textContent = `Uploading to Cloudflare R2: ${percent}%`;
        }
      });
      const saveMedia = uploadFile().then((uploadedMedia) => ({
        mediaUrl: uploadedMedia.url,
        mediaStoragePath: uploadedMedia.path,
        mediaStorageProvider: "r2",
        mediaType: file.type
      }));

      saveMedia.then((savedMedia) => {
        if (generation !== mediaGeneration) {
          if (savedMedia.mediaKey) {
            U.deleteStoredVideo(savedMedia.mediaKey).catch((error) => {
              console.error("Could not remove a replaced video upload:", error);
            });
          }
          if (savedMedia.mediaStoragePath) {
            U.deleteCloudMedia(savedMedia.mediaStoragePath, savedMedia.mediaStorageProvider).catch((error) => {
              console.error("Could not remove a replaced cloud media upload:", error);
            });
          }
          return;
        }
        mediaUrl = savedMedia.mediaUrl || "";
        mediaType = savedMedia.mediaType;
        mediaKey = savedMedia.mediaKey || "";
        mediaStoragePath = savedMedia.mediaStoragePath || "";
        mediaStorageProvider = savedMedia.mediaStorageProvider || "";
        thumbUrl = savedMedia.thumbnail || "";
        fileNote.textContent = `Uploaded to Cloudflare R2: ${file.name}`;
      }).catch((error) => {
        if (generation !== mediaGeneration) return;
        mediaError = error;
        mediaType = "";
        fileNote.textContent = `Could not upload media to Cloudflare R2: ${error.message}`;
      }).finally(() => {
        if (generation !== mediaGeneration) return;
        mediaProcessing = false;
        saveButton.disabled = false;
      });
    });

    el.querySelector("#mClose").onclick = () => {
      opts.onCancel();
      close();
    };
    el.querySelector("#mCancel").onclick = () => {
      opts.onCancel();
      close();
    };
    saveButton.onclick = () => {
      if (mediaProcessing) return;
      if (mediaError) {
        U.toast(`Could not publish version: ${mediaError.message}`, "error");
        return;
      }
      const [entityType, entityId] = entitySel.value.split(":");
      const version = Store.createVersion({
        entityType,
        entityId,
        taskId: opts.taskId || "",
        code: codeInput.value.trim(),
        authorId: el.querySelector("#mvAuthor").value,
        frameStart: Number(el.querySelector("#mvStart").value),
        frameEnd: Number(el.querySelector("#mvEnd").value),
        description: el.querySelector("#mvDesc").value,
        mediaUrl,
        mediaType,
        mediaKey,
        mediaStoragePath,
        mediaStorageProvider,
        thumbnail: thumbUrl
      });
      if (!version) {
        U.toast("Version could not be published. Check your role and project access.", "error");
        opts.onCancel();
        return;
      }
      published = true;
      U.toast("Version published for review", "success");
      close();
    };
  }

  function renderProjectModal(el, close) {
    el.innerHTML = `
      <div class="modal-header">
        <h3 class="modal-title">New Production / Show</h3>
        <button class="btn btn-xs btn-ghost" id="mClose">✕</button>
      </div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="form-field full">
            <label class="form-label">Project / Show Name</label>
            <input class="input" id="mpName" placeholder="e.g. Neon Ronin — Feature" />
          </div>
          <div class="form-field">
            <label class="form-label">Show Code</label>
            <input class="input mono" id="mpCode" value="NRN" maxlength="6" />
          </div>
          <div class="form-field">
            <label class="form-label">FPS</label>
            <input class="input mono" type="number" id="mpFps" value="24" />
          </div>
          <div class="form-field full">
            <label class="form-label">Delivery Resolution</label>
            <input class="input mono" id="mpRes" value="3840x2160" />
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-sm" id="mCancel">Cancel</button>
        <button class="btn btn-sm btn-primary" id="mSave">Create Project</button>
      </div>
    `;
    el.querySelector("#mClose").onclick = close;
    el.querySelector("#mCancel").onclick = close;
    el.querySelector("#mSave").onclick = () => {
      const project = Store.createProject({
        name: el.querySelector("#mpName").value.trim() || "New Show",
        code: el.querySelector("#mpCode").value.trim() || "SHOW",
        fps: Number(el.querySelector("#mpFps").value) || 24,
        resolution: el.querySelector("#mpRes").value.trim() || "1920x1080"
      });
      if (!project) {
        U.toast("That project code is already in use.", "error");
        return;
      }
      U.toast("Project created", "success");
      close();
    };
  }

  function renderMemberModal(el, opts, close) {
    const existing = opts && opts.memberId ? Store.getMember(opts.memberId) : null;
    const isEdit = Boolean(existing);
    const isAdmin = Store.isAdmin();

    if (isEdit && !isAdmin) {
      U.toast("Only Admin can change artist name or position.", "error");
      close();
      return;
    }

    el.innerHTML = `
      <div class="modal-header">
        <h3 class="modal-title">${isEdit ? "Edit Artist (Admin)" : "Add Crew Member"}</h3>
        <button class="btn btn-xs btn-ghost" id="mClose">✕</button>
      </div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="form-field full">
            <label class="form-label">Artist Name</label>
            <input class="input" id="mmName" value="${U.esc(existing ? existing.name : "")}" placeholder="e.g. Sari Wijaya" ${isEdit && !isAdmin ? "disabled" : ""} />
          </div>
          <div class="form-field">
            <label class="form-label">Position / Title</label>
            <input class="input" id="mmRole" value="${U.esc(existing ? existing.role : "Senior Lighter")}" ${isEdit && !isAdmin ? "disabled" : ""} />
          </div>
          <div class="form-field">
            <label class="form-label">Department</label>
            <select class="select" id="mmDept">
              ${U.DEPARTMENTS.concat(U.ASSET_STEPS).map((d) => `<option value="${U.esc(d.id)}" ${existing && existing.department === d.id ? "selected" : ""}>${U.esc(d.label)}</option>`).join("")}
            </select>
          </div>
          <div class="form-field">
            <label class="form-label">Weekly Capacity (Hours)</label>
            <input class="input mono" type="number" id="mmCap" value="${existing ? (existing.capacityHours || 40) : 40}" />
          </div>
          <div class="form-field">
            <label class="form-label">Access Role</label>
            <select class="select" id="mmAccess" ${!isAdmin ? "disabled" : ""}>
              <option value="artist" ${!existing || existing.accessRole !== "admin" ? "selected" : ""}>Artist</option>
              <option value="admin" ${existing && existing.accessRole === "admin" ? "selected" : ""}>Admin</option>
            </select>
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-sm" id="mCancel">Cancel</button>
        <button class="btn btn-sm btn-primary" id="mSave">${isEdit ? "Save Changes" : "Add Member"}</button>
      </div>
    `;
    el.querySelector("#mClose").onclick = close;
    el.querySelector("#mCancel").onclick = close;
    el.querySelector("#mSave").onclick = () => {
      const payload = {
        name: el.querySelector("#mmName").value.trim() || "New Artist",
        role: el.querySelector("#mmRole").value.trim() || "VFX Artist",
        department: el.querySelector("#mmDept").value,
        capacityHours: Number(el.querySelector("#mmCap").value) || 40,
        accessRole: isAdmin ? el.querySelector("#mmAccess").value : "artist"
      };
      if (isEdit) {
        if (Store.updateMember(existing.id, payload)) {
          U.toast("Artist updated", "success");
        }
      } else {
        Store.addMember(payload);
        U.toast("Crew member added", "success");
      }
      close();
    };
  }

  function renderProjectAuthModal(el, opts, close) {
    const targetRole = opts.targetRole === "artist" ? "artist" : "guest";
    const targetLabel = targetRole === "artist" ? "Artist" : "Guest";
    el.innerHTML = `
      <div class="modal-header">
        <h3 class="modal-title">Select Project</h3>
        <button class="btn btn-xs btn-ghost" id="mClose">✕</button>
      </div>
      <div class="modal-body">
        <p class="text-secondary" style="margin:0 0 12px; font-size:12.5px;">
          Enter the project code to continue as ${targetLabel}. This selects the project you can access.
        </p>
        <div class="form-field">
          <label class="form-label">Project Code</label>
          <input class="input mono" type="password" id="mProjectCode" placeholder="Enter project code" autocomplete="off" />
          <div id="mProjectCodeErr" class="text-danger hidden" style="font-size:12px; margin-top:4px;">Enter a project code to continue.</div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-sm" id="mCancel">Cancel</button>
        <button class="btn btn-sm btn-primary" id="mSave">Continue as ${targetLabel}</button>
      </div>
    `;

    const codeInput = el.querySelector("#mProjectCode");
    const errEl = el.querySelector("#mProjectCodeErr");
    const saveButton = el.querySelector("#mSave");
    const cancel = () => {
      if (opts.onCancel) opts.onCancel();
      close();
    };
    const submit = async () => {
      if (saveButton.disabled) return;
      saveButton.disabled = true;
      errEl.classList.add("hidden");
      try {
        const ok = await Store.setRole(targetRole, codeInput.value);
        if (!ok) {
          errEl.classList.remove("hidden");
          codeInput.select();
          codeInput.focus();
          return;
        }
        if (Store.hasProjectAccess()) {
          U.toast(`Switched to ${targetLabel} role`, "success");
        } else {
          U.toast(`Switched to ${targetLabel} role, but no project matches that code.`, "error");
        }
        close();
        if (opts.onSuccess) opts.onSuccess();
      } catch (error) {
        errEl.textContent = `Could not verify project access: ${error.message}`;
        errEl.classList.remove("hidden");
      } finally {
        saveButton.disabled = false;
      }
    };

    codeInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submit();
      }
    });
    el.querySelector("#mClose").onclick = cancel;
    el.querySelector("#mCancel").onclick = cancel;
    saveButton.onclick = submit;
    setTimeout(() => codeInput.focus(), 20);
  }

  function renderRoleSelectModal(el, opts, close) {
    el.innerHTML = `
      <div class="modal-header">
        <h3 class="modal-title">Enter Role</h3>
        <button class="btn btn-xs btn-ghost" id="mClose" type="button">✕</button>
      </div>
      <div class="modal-body">
        <p class="text-secondary" style="margin:0 0 12px; font-size:12.5px;">
          Choose your role first. You will select a project in the next step.
        </p>
        <div class="form-field">
          <label class="form-label" for="mRoleSelect">Role</label>
          <select class="select" id="mRoleSelect">
            <option value="artist">Artist</option>
            <option value="guest">Guest (Read-only)</option>
            <option value="admin">Admin / Lead</option>
            <option value="superuser">Superuser</option>
          </select>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-sm" id="mCancel" type="button">Cancel</button>
        <button class="btn btn-sm btn-primary" id="mContinue" type="button">Continue</button>
      </div>
    `;

    el.querySelector("#mClose").onclick = close;
    el.querySelector("#mCancel").onclick = close;
    el.querySelector("#mContinue").onclick = () => {
      const role = el.querySelector("#mRoleSelect").value;
      close();
      if (opts.onSelect) opts.onSelect(role);
    };
  }

  function renderProjectSelectModal(el, opts, close) {
    if (!Store.isAdmin()) {
      U.toast("Admin access is required to select a project this way.", "error");
      close();
      return;
    }

    const projects = Store.getState().projects;
    el.innerHTML = `
      <div class="modal-header">
        <h3 class="modal-title">Select Project</h3>
        <button class="btn btn-xs btn-ghost" id="mClose" type="button">✕</button>
      </div>
      <div class="modal-body">
        <p class="text-secondary" style="margin:0 0 12px; font-size:12.5px;">
          Choose the project you want to open.
        </p>
        <div class="form-field">
          <label class="form-label" for="mProjectSelect">Project</label>
          <select class="select" id="mProjectSelect">
            ${projects.map((project) => `
              <option value="${U.esc(project.id)}" ${project.id === Store.getActiveProject()?.id ? "selected" : ""}>
                ${U.esc(project.name)} (${U.esc(project.code)})
              </option>
            `).join("")}
          </select>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-sm" id="mCancel" type="button">Cancel</button>
        <button class="btn btn-sm btn-primary" id="mSave" type="button" ${projects.length ? "" : "disabled"}>Open Project</button>
      </div>
    `;

    const cancel = () => {
      if (opts.onCancel) opts.onCancel();
      close();
    };
    el.querySelector("#mClose").onclick = cancel;
    el.querySelector("#mCancel").onclick = cancel;
    el.querySelector("#mSave").onclick = () => {
      if (!Store.setActiveProject(el.querySelector("#mProjectSelect").value)) {
        U.toast("Could not open the selected project.", "error");
        return;
      }
      close();
      if (opts.onSuccess) opts.onSuccess();
    };
  }

  function renderAdminAuthModal(el, opts, close) {
    const targetRole = opts.targetRole || "admin";
    const targetLabel = targetRole === "superuser" ? "Superuser" : "Admin / Lead";
    const passwordLabel = targetRole === "superuser" ? "Superuser Password" : "Admin Password";
    const passwordDescription = targetRole === "superuser"
      ? "Enter the password to switch to the Superuser role."
      : "Enter the Admin password to switch to the Admin / Lead role.";
    const passwordPlaceholder = targetRole === "superuser" ? "Enter password" : "Enter admin password";
    el.innerHTML = `
      <div class="modal-header">
        <h3 class="modal-title">${targetLabel} Role Authentication</h3>
        <button class="btn btn-xs btn-ghost" id="mClose">✕</button>
      </div>
      <div class="modal-body">
        <p class="text-secondary" style="margin:0 0 12px; font-size:12.5px;">
          ${passwordDescription}
        </p>
        <div class="form-field">
          <label class="form-label">${passwordLabel}</label>
          <div style="display:flex; gap:6px;">
            <input class="input" type="password" id="mAdminPwd" placeholder="${passwordPlaceholder}" autocomplete="off" />
            <button class="btn btn-sm" type="button" id="mTogglePwd" title="Show/hide password">Show</button>
          </div>
          <div id="mAdminErr" class="text-danger hidden" style="font-size:12px; margin-top:4px;">Incorrect password. Please try again.</div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-sm" id="mCancel">Cancel</button>
        <button class="btn btn-sm btn-primary" id="mSave">${targetRole === "superuser" ? "Unlock Superuser" : "Unlock Admin / Lead"}</button>
      </div>
    `;

    const pwdInput = el.querySelector("#mAdminPwd");
    const errEl = el.querySelector("#mAdminErr");
    const toggleBtn = el.querySelector("#mTogglePwd");
    const saveButton = el.querySelector("#mSave");

    const cancel = () => {
      if (opts && opts.onCancel) opts.onCancel();
      close();
    };

    const submit = async () => {
      if (saveButton.disabled) return;
      saveButton.disabled = true;
      errEl.classList.add("hidden");
      try {
        const ok = await Store.setRole(targetRole, pwdInput.value);
        if (ok) {
          U.toast(`Switched to ${targetLabel} role`, "success");
          close();
          if (opts && opts.onSuccess) opts.onSuccess();
        } else {
          errEl.classList.remove("hidden");
          pwdInput.select();
          pwdInput.focus();
        }
      } catch (error) {
        errEl.textContent = `Could not verify credentials: ${error.message}`;
        errEl.classList.remove("hidden");
      } finally {
        saveButton.disabled = false;
      }
    };

    toggleBtn.onclick = () => {
      const showing = pwdInput.type === "text";
      pwdInput.type = showing ? "password" : "text";
      toggleBtn.textContent = showing ? "Show" : "Hide";
      pwdInput.focus();
    };

    pwdInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submit();
      }
    });

    el.querySelector("#mClose").onclick = cancel;
    el.querySelector("#mCancel").onclick = cancel;
    saveButton.onclick = submit;
    setTimeout(() => pwdInput.focus(), 20);
  }

  global.Tracker.Components = global.Tracker.Components || {};
  global.Tracker.Components.Modals = { open };
})(window);
