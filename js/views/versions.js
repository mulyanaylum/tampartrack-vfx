(function (global) {
  "use strict";

  const U = global.Tracker.Utils;
  const Store = global.Tracker.Store;

  const viewState = {
    filterStatus: "all"
  };

  function render(container, ctx) {
    const isGuest = Store.isGuest();
    const isReadOnly = !Store.isAdmin();
    const q = (ctx.searchQuery || "").trim().toLowerCase();
    const versions = Store.getVersions().filter((v) => {
      if (viewState.filterStatus !== "all" && v.status !== viewState.filterStatus) return false;
      if (q) {
        const entLabel = Store.entityLabel(v.entityType, v.entityId);
        const hay = [v.code, v.description, entLabel].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    container.innerHTML = `
      <div class="view-toolbar">
        <div class="toolbar-left">
          <h2 class="view-title">Versions & Dailies <span class="count-pill">${versions.length}</span></h2>
          <select class="filter-select" id="verFilterStatus">
            <option value="all">All Statuses</option>
            ${U.STATUSES.map((s) => `<option value="${s.code}" ${viewState.filterStatus === s.code ? "selected" : ""}>${U.esc(s.full)}</option>`).join("")}
          </select>
          <button class="btn btn-xs ${viewState.filterStatus === "rev" ? "btn-primary" : ""}" id="verQuickPlaylist">
            Dailies Playlist (${Store.getVersions().filter(v => v.status === "rev").length} Pending)
          </button>
        </div>
        <div class="toolbar-right">
          ${isGuest ? "" : `<button class="btn btn-sm btn-primary" id="verAddBtn">+ Publish Version</button>`}
        </div>
      </div>

      ${versions.length === 0 ? `<div class="empty-state">No published versions match your filters.</div>` : `
        <div class="versions-grid">
          ${versions.map((v) => {
            const author = Store.getMember(v.authorId);
            const entLabel = Store.entityLabel(v.entityType, v.entityId);
            const thumb = v.thumbnail || U.generateSlateThumb(v.code, `${v.frameStart}-${v.frameEnd}`, v.id);
            const noteCount = Store.getNotes().filter((n) => n.versionId === v.id).length;
            return `
              <div class="version-card">
                <div class="version-thumb-wrap" data-play-version="${U.esc(v.id)}">
                  <img src="${thumb}" alt="${U.esc(v.code)}" />
                  <span class="version-code-overlay">${U.esc(v.frameStart)}–${U.esc(v.frameEnd)}</span>
                  <div class="version-play-badge">
                    <span class="btn btn-primary btn-sm">▶ Open Screening Room</span>
                    ${Store.isAdmin() ? `<button class="btn btn-sm btn-danger" type="button" data-delete-version="${U.esc(v.id)}" aria-label="Delete version ${U.esc(v.code)}">Delete</button>` : ""}
                  </div>
                </div>
                <div class="version-card-body">
                  <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                    <button class="entity-link mono" data-play-version="${U.esc(v.id)}" style="font-size:12.5px;">${U.esc(v.code)}</button>
                    ${U.renderStatusSelect(v.status, `data-ver-status="${U.esc(v.id)}" ${isReadOnly ? "disabled" : ""}`)}
                  </div>
                  <div class="text-secondary" style="font-size:11.5px;">
                    <button class="entity-link text-secondary" data-inspect-entity="${U.esc(v.entityId)}" data-entity-type="${U.esc(v.entityType)}">${U.esc(entLabel)}</button>
                  </div>
                  <div style="font-size:12px; color:var(--text-primary); display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;">
                    ${U.esc(v.description || "No description")}
                  </div>
                  <div class="text-muted" style="font-size:11px; display:flex; justify-content:space-between; margin-top:4px;">
                    <span>${U.esc(author ? author.name : "Artist")} · ${U.relativeTime(v.createdAt)}</span>
                    <span>${noteCount} note${noteCount === 1 ? "" : "s"}</span>
                  </div>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      `}
    `;

    container.querySelector("#verFilterStatus")?.addEventListener("change", (e) => {
      viewState.filterStatus = e.target.value;
      render(container, ctx);
    });
    container.querySelector("#verQuickPlaylist")?.addEventListener("click", () => {
      viewState.filterStatus = viewState.filterStatus === "rev" ? "all" : "rev";
      render(container, ctx);
    });
    container.querySelector("#verAddBtn")?.addEventListener("click", () => ctx.openModal("version"));

    container.querySelectorAll("[data-ver-status]").forEach((sel) => {
      sel.addEventListener("change", () => {
        if (!Store.isAdmin()) return;
        Store.updateVersion(sel.getAttribute("data-ver-status"), { status: sel.value });
        U.toast("Version status updated", "success");
      });
    });

    container.querySelectorAll("[data-play-version]").forEach((el) => {
      el.addEventListener("click", () => ctx.openPlayer(el.getAttribute("data-play-version")));
    });

    container.querySelectorAll("[data-delete-version]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        const id = button.getAttribute("data-delete-version");
        const version = Store.getVersion(id);
        if (!version || !Store.isAdmin()) return;
        if (!confirm(`Delete version "${version.code}" and its review notes?`)) return;
        if (Store.deleteVersion(id)) {
          U.toast(`Deleted version ${version.code}`, "success");
        }
      });
    });

    container.querySelectorAll("[data-inspect-entity]").forEach((el) => {
      el.addEventListener("click", () => ctx.openInspector(el.getAttribute("data-entity-type"), el.getAttribute("data-inspect-entity")));
    });
  }

  // =========================================================================
  // Screening Room / Dailies Review Player
  // =========================================================================
  let playerCleanup = null;

  function openPlayer(versionId, onAfterClose) {
    const version = Store.getVersion(versionId);
    if (!version) return;

    if (playerCleanup) {
      playerCleanup();
      playerCleanup = null;
    }

    const backdrop = document.getElementById("playerBackdrop");
    const container = document.getElementById("playerContainer");
    const isGuest = Store.isGuest();
    const isReadOnly = !Store.isAdmin();
    const entLabel = Store.entityLabel(version.entityType, version.entityId);
    const project = Store.getActiveProject();
    const fps = project ? project.fps : 24;
    const fStart = Number(version.frameStart) || 1001;
    const fEnd = Math.max(fStart, Number(version.frameEnd) || fStart + 99);

    let currentFrame = fStart;
    let playing = false;
    let rafId = null;
    let lastTick = 0;
    let drawColor = "#ef4444";
    let hasSketch = false;

    const isVideo = Boolean(version.mediaType && version.mediaType.startsWith("video/"));
    const isImage = version.mediaUrl && !isVideo;

    container.innerHTML = `
      <div class="player-topbar">
        <div style="display:flex; align-items:center; gap:10px; min-width:0;">
          <span class="tag-chip mono" style="margin:0;">DAILIES</span>
          <strong class="mono" style="color:#fff;">${U.esc(version.code)}</strong>
          <span class="text-secondary">${U.esc(entLabel)}</span>
          ${U.renderStatusPill(version.status)}
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          ${isReadOnly ? `<span class="count-pill">${isGuest ? "Guest" : "Artist"} Mode: Read-only</span>` : `
            <button class="btn btn-sm btn-success" id="plApproveBtn">✓ Approve</button>
            <button class="btn btn-sm btn-danger" id="plRetakeBtn">↺ Retake</button>
          `}
          <button class="btn btn-sm" id="plCloseBtn">Close (Esc)</button>
        </div>
      </div>

      <div class="player-main">
        <div class="player-stage">
          <div class="player-canvas-wrap">
            <div class="player-stage-inner">
              ${isVideo
                ? `<video id="plVideo" class="player-video" ${version.mediaKey || !version.mediaUrl ? "" : `src="${U.esc(version.mediaUrl)}"`} loop muted playsinline></video>
                  <div id="plVideoError" class="player-video-error hidden"></div>`
                : `<canvas id="plMediaCanvas" class="player-media-canvas" width="960" height="540"></canvas>`
              }
              <canvas id="plDrawCanvas" class="player-draw-canvas" width="960" height="540" style="${isReadOnly ? "pointer-events:none;" : ""}"></canvas>
            </div>
          </div>

          <div class="player-controls">
            <div class="player-scrubber-row">
              <button class="btn btn-xs" id="plStepBack" title="Prev Frame (←)">◀</button>
              <button class="btn btn-xs btn-primary" id="plPlayPause" title="Play / Pause (Space)">▶ Play</button>
              <button class="btn btn-xs" id="plStepFwd" title="Next Frame (→)">▶</button>
              <input type="range" id="plScrubber" min="${fStart}" max="${fEnd}" value="${fStart}" />
              <span class="mono" style="min-width:110px; text-align:right; color:#fff;">
                f<span id="plFrameNum">${fStart}</span> / ${fEnd}
              </span>
            </div>
            ${isReadOnly ? "" : `<div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px;">
              <div style="display:flex; align-items:center; gap:6px;">
                <span class="text-muted" style="font-size:11px;">Grease Pencil Draw-Over:</span>
                ${["#ef4444", "#facc15", "#22d3ee", "#4ade80"].map((c) => `
                  <button class="btn btn-xs pl-color-btn" data-color="${c}" style="width:20px; height:20px; padding:0; background:${c}; border:2px solid ${c === drawColor ? "#fff" : "transparent"};"></button>
                `).join("")}
                <button class="btn btn-xs" id="plClearSketch">Clear Drawing</button>
              </div>
              <span class="text-muted mono" style="font-size:11px;">${fps} fps · Draw directly on frame to attach sketch</span>
            </div>`}
          </div>
        </div>

        <div class="player-notes-pane">
          <div class="panel-header">
            <span>Review Notes</span>
            <span class="count-pill" id="plNoteCount">0</span>
          </div>
          <div style="flex:1; overflow-y:auto; padding:12px;" id="plNotesList"></div>
          ${isReadOnly ? `
            <div style="padding:12px; border-top:1px solid var(--border-subtle); background:var(--bg-elevated);">
              <span class="text-muted">${isGuest ? "Guest" : "Artist"} mode: notes and annotations are read-only.</span>
              <span id="plNoteFrameBadge" class="hidden">${fStart}</span>
            </div>
          ` : `<div style="padding:12px; border-top:1px solid var(--border-subtle); background:var(--bg-elevated);">
            <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:6px; font-size:11.5px;">
              <span>Stamp frame: <strong class="mono text-success">f<span id="plNoteFrameBadge">${fStart}</span></strong></span>
              <label style="display:flex; align-items:center; gap:5px; cursor:pointer;">
                <input type="checkbox" id="plAttachSketch" checked />
                <span>Include drawing</span>
              </label>
            </div>
            <textarea id="plNoteInput" class="textarea" rows="3" placeholder="Enter supervisor dailies note..."></textarea>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:8px;">
              <select id="plNoteAuthor" class="filter-select" style="max-width:140px;">
                ${Store.getTeam().map((m) => `<option value="${U.esc(m.id)}">${U.esc(m.name)}</option>`).join("")}
              </select>
              <button class="btn btn-sm btn-primary" id="plPostNoteBtn">Post Note</button>
            </div>
          </div>`}
        </div>
      </div>
    `;

    backdrop.classList.remove("hidden");

    const mediaCanvas = container.querySelector("#plMediaCanvas");
    const videoEl = container.querySelector("#plVideo");
    const drawCanvas = container.querySelector("#plDrawCanvas");
    const drawCtx = drawCanvas.getContext("2d");
    const scrubber = container.querySelector("#plScrubber");
    const frameNumEl = container.querySelector("#plFrameNum");
    const noteFrameEl = container.querySelector("#plNoteFrameBadge");
    const playBtn = container.querySelector("#plPlayPause");
    const videoError = container.querySelector("#plVideoError");
    let playbackObjectUrl = null;

    function showVideoError(message) {
      if (!videoError) return;
      videoError.textContent = message;
      videoError.classList.remove("hidden");
    }

    if (isVideo) {
      videoEl.addEventListener("loadedmetadata", drawStageFrame);
      videoEl.addEventListener("error", () => {
        showVideoError("This video could not be loaded. Re-publish it from the original video file.");
      });

      if (version.mediaKey) {
        U.getStoredVideo(version.mediaKey).then((videoBlob) => {
          if (!videoBlob) {
            throw new Error("The video is not saved in this browser.");
          }
          if (!videoEl.isConnected) return;
          playbackObjectUrl = URL.createObjectURL(videoBlob);
          videoEl.src = playbackObjectUrl;
          videoEl.load();
        }).catch((error) => {
          showVideoError(`${error.message} Re-upload the video in this browser to play it here.`);
        });
      } else if (!version.mediaUrl) {
        showVideoError("This version has no saved video. Re-publish it from the original video file.");
      }
    }

    // Preload custom image if uploaded
    let bgImg = null;
    if (isImage) {
      bgImg = new Image();
      bgImg.onload = () => drawStageFrame();
      bgImg.src = version.mediaUrl;
    }

    function drawStageFrame() {
      frameNumEl.textContent = currentFrame;
      noteFrameEl.textContent = currentFrame;
      scrubber.value = currentFrame;

      if (isVideo && videoEl) {
        if (!playing && videoEl.duration) {
          const norm = (currentFrame - fStart) / Math.max(1, fEnd - fStart);
          videoEl.currentTime = norm * videoEl.duration;
        }
        return;
      }

      if (!mediaCanvas) return;
      const ctx2d = mediaCanvas.getContext("2d");
      const W = mediaCanvas.width;
      const H = mediaCanvas.height;

      if (bgImg && bgImg.complete) {
        ctx2d.fillStyle = "#000";
        ctx2d.fillRect(0, 0, W, H);
        const scale = Math.min(W / bgImg.width, H / bgImg.height);
        const dw = bgImg.width * scale;
        const dh = bgImg.height * scale;
        ctx2d.drawImage(bgImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
      } else {
        // Procedural animated VFX slate + moving target element
        const progress = (currentFrame - fStart) / Math.max(1, fEnd - fStart);
        const grad = ctx2d.createLinearGradient(0, 0, W, H);
        grad.addColorStop(0, "#121826");
        grad.addColorStop(0.6, "#1b1f30");
        grad.addColorStop(1, "#0b0d13");
        ctx2d.fillStyle = grad;
        ctx2d.fillRect(0, 0, W, H);

        // Grid horizon
        ctx2d.strokeStyle = "rgba(56, 189, 248, 0.12)";
        ctx2d.lineWidth = 1;
        for (let x = 0; x <= W; x += 60) {
          ctx2d.beginPath(); ctx2d.moveTo(x, 0); ctx2d.lineTo(x, H); ctx2d.stroke();
        }
        for (let y = 0; y <= H; y += 60) {
          ctx2d.beginPath(); ctx2d.moveTo(0, y); ctx2d.lineTo(W, y); ctx2d.stroke();
        }

        // Animated CG proxy sphere/ship path so playback visibly moves!
        const px = 140 + progress * (W - 280);
        const py = H * 0.48 + Math.sin(progress * Math.PI * 3) * 55;
        const glow = ctx2d.createRadialGradient(px, py, 6, px, py, 65);
        glow.addColorStop(0, "rgba(56, 189, 248, 0.85)");
        glow.addColorStop(0.45, "rgba(147, 51, 234, 0.35)");
        glow.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx2d.fillStyle = glow;
        ctx2d.beginPath();
        ctx2d.arc(px, py, 65, 0, Math.PI * 2);
        ctx2d.fill();

        ctx2d.fillStyle = "#e2e8f0";
        ctx2d.beginPath();
        ctx2d.arc(px, py, 14, 0, Math.PI * 2);
        ctx2d.fill();
      }

      // Burn-in HUD (ShotGrid / RV style)
      ctx2d.fillStyle = "rgba(0,0,0,0.55)";
      ctx2d.fillRect(0, H - 34, W, 34);
      ctx2d.fillStyle = "#e2e8f0";
      ctx2d.font = "14px monospace";
      ctx2d.fillText(`${version.code}   |   ${entLabel}`, 16, H - 12);
      ctx2d.textAlign = "right";
      ctx2d.fillText(`FRAME ${currentFrame} (${fStart}-${fEnd}) @ ${fps}fps`, W - 16, H - 12);
      ctx2d.textAlign = "left";
    }

    function renderNotes() {
      const notes = Store.getNotes().filter((n) => n.versionId === version.id || (n.entityType === version.entityType && n.entityId === version.entityId));
      container.querySelector("#plNoteCount").textContent = notes.length;
      const list = container.querySelector("#plNotesList");
      if (!notes.length) {
        list.innerHTML = `<div class="empty-state" style="padding:24px 10px;">${isReadOnly ? "No notes yet." : "No notes yet. Scrub to a frame, draw if needed, and post a note."}</div>`;
        return;
      }
      list.innerHTML = notes.map((n) => {
        const author = Store.getMember(n.authorId);
        return `
          <div class="note-item">
            <div class="note-meta">
              <span><strong>${U.esc(author ? author.name : "Supervisor")}</strong></span>
              <span class="text-muted">${U.relativeTime(n.createdAt)}</span>
            </div>
            ${n.frame ? `<button class="tag-chip mono" data-jump-frame="${n.frame}" style="cursor:pointer; margin-bottom:4px;">Jump to f${n.frame}</button>` : ""}
            <div style="font-size:12.5px; white-space:pre-wrap;">${U.esc(n.body)}</div>
            ${n.sketchDataUrl ? `<img class="note-sketch-preview" src="${n.sketchDataUrl}" alt="Frame annotation" />` : ""}
          </div>
        `;
      }).join("");

      list.querySelectorAll("[data-jump-frame]").forEach((btn) => {
        btn.addEventListener("click", () => {
          playing = false;
          playBtn.textContent = "▶ Play";
          currentFrame = Math.max(fStart, Math.min(fEnd, Number(btn.getAttribute("data-jump-frame"))));
          drawStageFrame();
        });
      });
    }

    // Drawing canvas
    let drawing = false;
    function canvasPos(e) {
      const rect = drawCanvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * drawCanvas.width,
        y: ((e.clientY - rect.top) / rect.height) * drawCanvas.height
      };
    }

    const onPointerUp = () => { drawing = false; };
    if (!isReadOnly) {
      drawCanvas.addEventListener("pointerdown", (e) => {
        drawing = true;
        hasSketch = true;
        const p = canvasPos(e);
        drawCtx.strokeStyle = drawColor;
        drawCtx.lineWidth = 4;
        drawCtx.lineCap = "round";
        drawCtx.lineJoin = "round";
        drawCtx.beginPath();
        drawCtx.moveTo(p.x, p.y);
      });
      drawCanvas.addEventListener("pointermove", (e) => {
        if (!drawing) return;
        const p = canvasPos(e);
        drawCtx.lineTo(p.x, p.y);
        drawCtx.stroke();
      });
      window.addEventListener("pointerup", onPointerUp);

      container.querySelectorAll(".pl-color-btn").forEach((b) => {
        b.addEventListener("click", () => {
          drawColor = b.getAttribute("data-color");
          container.querySelectorAll(".pl-color-btn").forEach((x) => {
            x.style.borderColor = x === b ? "#fff" : "transparent";
          });
        });
      });

      container.querySelector("#plClearSketch").addEventListener("click", () => {
        drawCtx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
        hasSketch = false;
      });
    }

    function tick(ts) {
      if (!playing) return;
      if (ts - lastTick >= 1000 / fps) {
        lastTick = ts;
        currentFrame = currentFrame >= fEnd ? fStart : currentFrame + 1;
        drawStageFrame();
      }
      rafId = requestAnimationFrame(tick);
    }

    function togglePlay() {
      playing = !playing;
      playBtn.textContent = playing ? "⏸ Pause" : "▶ Play";
      if (isVideo && videoEl) {
        if (playing) {
          videoEl.play().catch((error) => {
            playing = false;
            playBtn.textContent = "▶ Play";
            if (rafId) cancelAnimationFrame(rafId);
            showVideoError(`Video playback failed: ${error.message}`);
          });
        }
        else videoEl.pause();
      }
      if (playing) {
        lastTick = performance.now();
        rafId = requestAnimationFrame(tick);
      } else if (rafId) {
        cancelAnimationFrame(rafId);
      }
    }

    playBtn.addEventListener("click", togglePlay);
    container.querySelector("#plStepBack").addEventListener("click", () => {
      playing = false; playBtn.textContent = "▶ Play";
      currentFrame = currentFrame <= fStart ? fEnd : currentFrame - 1;
      drawStageFrame();
    });
    container.querySelector("#plStepFwd").addEventListener("click", () => {
      playing = false; playBtn.textContent = "▶ Play";
      currentFrame = currentFrame >= fEnd ? fStart : currentFrame + 1;
      drawStageFrame();
    });
    scrubber.addEventListener("input", () => {
      playing = false; playBtn.textContent = "▶ Play";
      currentFrame = Number(scrubber.value);
      drawStageFrame();
    });

    if (!isReadOnly) {
      container.querySelector("#plApproveBtn").addEventListener("click", () => {
        Store.updateVersion(version.id, { status: "apr" });
        U.toast(`${version.code} marked Approved`, "success");
        close();
      });
      container.querySelector("#plRetakeBtn").addEventListener("click", () => {
        Store.updateVersion(version.id, { status: "rtk" });
        U.toast(`${version.code} marked Retake`, "error");
        close();
      });

      container.querySelector("#plPostNoteBtn").addEventListener("click", () => {
        const body = container.querySelector("#plNoteInput").value.trim();
        if (!body && !hasSketch) {
          U.toast("Type a note or draw on the frame first.", "error");
          return;
        }
        let sketchDataUrl = "";
        if (hasSketch && container.querySelector("#plAttachSketch").checked) {
          const tmp = document.createElement("canvas");
          tmp.width = 480;
          tmp.height = 270;
          const tctx = tmp.getContext("2d");
          if (mediaCanvas) tctx.drawImage(mediaCanvas, 0, 0, 480, 270);
          else { tctx.fillStyle = "#111"; tctx.fillRect(0, 0, 480, 270); }
          tctx.drawImage(drawCanvas, 0, 0, 480, 270);
          sketchDataUrl = tmp.toDataURL("image/jpeg", 0.78);
        }

        Store.createNote({
          entityType: version.entityType,
          entityId: version.entityId,
          versionId: version.id,
          frame: currentFrame,
          authorId: container.querySelector("#plNoteAuthor").value,
          body: body || `Frame ${currentFrame} draw-over note`,
          sketchDataUrl
        });
        container.querySelector("#plNoteInput").value = "";
        drawCtx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
        hasSketch = false;
        renderNotes();
        U.toast("Dailies note posted", "success");
      });
    }

    function onKey(e) {
      if (e.target.tagName === "TEXTAREA" || e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
      if (e.key === "Escape") close();
      else if (e.key === " ") { e.preventDefault(); togglePlay(); }
      else if (e.key === "ArrowLeft") {
        playing = false; playBtn.textContent = "▶ Play";
        currentFrame = currentFrame <= fStart ? fEnd : currentFrame - 1;
        drawStageFrame();
      } else if (e.key === "ArrowRight") {
        playing = false; playBtn.textContent = "▶ Play";
        currentFrame = currentFrame >= fEnd ? fStart : currentFrame + 1;
        drawStageFrame();
      }
    }

    function close() {
      if (playerCleanup) {
        playerCleanup();
        playerCleanup = null;
      }
      backdrop.classList.add("hidden");
      container.innerHTML = "";
      if (onAfterClose) onAfterClose();
    }

    playerCleanup = () => {
      playing = false;
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerup", onPointerUp);
      if (videoEl) {
        videoEl.pause();
        videoEl.removeAttribute("src");
        videoEl.load();
      }
      if (playbackObjectUrl) {
        URL.revokeObjectURL(playbackObjectUrl);
        playbackObjectUrl = null;
      }
    };

    window.addEventListener("keydown", onKey);
    container.querySelector("#plCloseBtn").addEventListener("click", close);

    drawStageFrame();
    renderNotes();
  }

  global.Tracker.Views = global.Tracker.Views || {};
  global.Tracker.Views.versions = { render, openPlayer };
})(window);
