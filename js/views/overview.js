(function (global) {
  "use strict";

  const U = global.Tracker.Utils;
  const Store = global.Tracker.Store;

  function render(container, ctx) {
    const project = Store.getActiveProject();
    const shots = Store.getShots();
    const tasks = Store.getTasks();
    const assets = Store.getAssets();
    const versions = Store.getVersions();
    const notes = Store.getNotes();

    const activeShots = shots.filter((s) => s.status !== "omt");
    const doneShots = activeShots.filter((s) => s.status === "apr" || s.status === "fin").length;
    const retakeShots = activeShots.filter((s) => s.status === "rtk").length;
    const totalFrames = activeShots.reduce((acc, s) => acc + U.frameCount(s.cutIn, s.cutOut), 0);
    const doneFrames = activeShots
      .filter((s) => s.status === "apr" || s.status === "fin")
      .reduce((acc, s) => acc + U.frameCount(s.cutIn, s.cutOut), 0);

    const totalBid = tasks.reduce((a, t) => a + (Number(t.bidHours) || 0), 0);
    const totalLogged = tasks.reduce((a, t) => a + (Number(t.loggedHours) || 0), 0);
    const completionPct = activeShots.length ? Math.round((doneShots / activeShots.length) * 100) : 0;

    // Status distribution for Shots
    const statusCounts = U.STATUSES.map((st) => ({
      ...st,
      count: shots.filter((s) => s.status === st.code).length
    })).filter((x) => x.count > 0);

    // Department progress
    const progressDepartments = U.DEPARTMENTS.concat(
      U.ASSET_STEPS.filter((dept) => dept.id === "model" || dept.id === "rig")
    );
    const deptStats = progressDepartments.map((dept) => {
      const dt = tasks.filter((t) => t.step === dept.id);
      const done = dt.filter((t) => t.status === "apr" || t.status === "fin").length;
      const rev = dt.filter((t) => t.status === "rev").length;
      const rtk = dt.filter((t) => t.status === "rtk").length;
      const pct = dt.length ? Math.round((done / dt.length) * 100) : 0;
      return { ...dept, total: dt.length, done, rev, rtk, pct };
    });

    const isAdmin = Store.isAdmin();
    const projectCount = Store.getState().projects.length;
    const isSuperuser = Store.isSuperuser();
    const canDeleteProj = isSuperuser && projectCount > 1;

    container.innerHTML = `
      <div class="overview-page">
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
          <div>
            <h1 style="margin:0; font-size:18px; color:#fff;">${U.esc(project.name)} — Production Overview</h1>
            <div class="text-secondary" style="font-size:12px; margin-top:2px;">
              Code <span class="mono">${U.esc(project.code)}</span> · ${U.esc(project.resolution)} @ ${U.esc(project.fps)} fps ·
              ${U.formatDate(project.startDate)} → ${U.formatDate(project.endDate)}
            </div>
          </div>
          <div style="display:flex; gap:8px;">
            <button class="btn btn-sm" id="ovGoShots">Open Shots Grid</button>
            <button class="btn btn-sm btn-primary" id="ovGoDailies">Screening Room (${versions.filter(v => v.status === "rev").length} Pending)</button>
            ${isSuperuser ? `
              <button
                class="btn btn-sm btn-danger"
                id="ovDeleteProjectBtn"
                ${canDeleteProj ? "" : "disabled"}
                title="${canDeleteProj ? "Delete current project" : "Create another project before deleting the last one"}"
              >Delete Project</button>
            ` : ""}
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label">Shot Completion</div>
            <div class="kpi-value">${completionPct}%</div>
            <div class="kpi-sub">${doneShots} / ${activeShots.length} active shots approved/final</div>
            <div class="progress-bar" style="margin-top:8px;"><div class="progress-fill" style="width:${completionPct}%"></div></div>
          </div>

          <div class="kpi-card">
            <div class="kpi-label">Frames Delivered</div>
            <div class="kpi-value mono">${doneFrames.toLocaleString()}</div>
            <div class="kpi-sub">of ${totalFrames.toLocaleString()} total frames (${U.framesToTimecode(totalFrames, project.fps)})</div>
          </div>

          <div class="kpi-card">
            <div class="kpi-label">Pending Review / Retakes</div>
            <div class="kpi-value">${versions.filter(v => v.status === "rev").length} <span style="font-size:14px; color:#f87171;">/ ${retakeShots} rtk</span></div>
            <div class="kpi-sub">${tasks.filter(t => t.status === "rev").length} tasks awaiting supervisor sign-off</div>
          </div>

          <div class="kpi-card">
            <div class="kpi-label">Bid vs. Logged Hours</div>
            <div class="kpi-value mono">${totalLogged}<span style="font-size:14px; color:var(--text-muted);"> / ${totalBid}h</span></div>
            <div class="kpi-sub">${assets.length} tracked assets · ${tasks.length} pipeline tasks</div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-header">
            <span>Shot Status Breakdown</span>
            <span class="text-secondary" style="font-weight:400;">${shots.length} total shots</span>
          </div>
          <div class="panel-body">
            <div class="stacked-bar">
              ${statusCounts.map((st) => {
                const w = shots.length ? (st.count / shots.length) * 100 : 0;
                return `<div title="${U.esc(st.full)}: ${st.count}" style="width:${w}%; background:${st.color};"></div>`;
              }).join("")}
            </div>
            <div class="legend-grid">
              ${statusCounts.map((st) => `
                <div class="legend-item">
                  <span style="width:9px; height:9px; border-radius:2px; background:${st.color}; display:inline-block;"></span>
                  <span>${U.esc(st.full)}:</span>
                  <strong class="mono" style="color:#fff;">${st.count}</strong>
                </div>
              `).join("")}
            </div>
          </div>
        </div>

        <div class="overview-columns">
          <div class="panel">
            <div class="panel-header">
              <span>Pipeline Department Progress</span>
              <span class="text-muted" style="font-weight:400;">Shot &amp; Asset Tasks</span>
            </div>
            <div class="panel-body" style="display:flex; flex-direction:column; gap:11px;">
              ${deptStats.map((d) => `
                <div>
                  <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:4px;">
                    <span>
                      <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:${d.color}; margin-right:6px;"></span>
                      <strong>${U.esc(d.label)}</strong>
                    </span>
                    <span class="mono text-secondary">
                      ${d.done}/${d.total} done
                      ${d.rev ? `· <span style="color:#fbbf24;">${d.rev} rev</span>` : ""}
                      ${d.rtk ? `· <span style="color:#f87171;">${d.rtk} rtk</span>` : ""}
                    </span>
                  </div>
                  <div class="progress-bar"><div class="progress-fill" style="width:${d.pct}%; background:${d.color};"></div></div>
                </div>
              `).join("")}
            </div>
          </div>

          <div class="panel">
            <div class="panel-header">
              <span>Latest Published Versions & Dailies Notes</span>
              <button class="btn btn-xs" id="ovViewVersions">All Versions</button>
            </div>
            <div class="panel-body" style="display:flex; flex-direction:column; gap:10px; max-height:310px; overflow-y:auto;">
              ${versions.slice(0, 5).map((v) => {
                const author = Store.getMember(v.authorId);
                return `
                  <div class="note-item" style="margin:0; display:flex; align-items:center; justify-content:space-between; gap:10px; cursor:pointer;" data-open-version="${U.esc(v.id)}">
                    <div style="min-width:0;">
                      <div style="display:flex; align-items:center; gap:7px;">
                        <span class="mono" style="font-weight:600; color:#fff;">${U.esc(v.code)}</span>
                        ${U.renderStatusPill(v.status)}
                      </div>
                      <div class="text-secondary" style="font-size:11.5px; margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                        ${U.esc(v.description || "No publish notes")}
                      </div>
                      <div class="text-muted" style="font-size:11px; margin-top:2px;">
                        by ${U.esc(author ? author.name : "Artist")} · ${U.relativeTime(v.createdAt)}
                      </div>
                    </div>
                    <button class="btn btn-xs btn-primary" data-play-version="${U.esc(v.id)}">Review</button>
                  </div>
                `;
              }).join("") || `<div class="empty-state">No versions published yet.</div>`}

              ${notes.slice(0, 3).map((n) => {
                const author = Store.getMember(n.authorId);
                const label = Store.entityLabel(n.entityType, n.entityId);
                return `
                  <div class="note-item" style="margin:0; border-left:2px solid var(--accent-ftrack);">
                    <div class="note-meta">
                      <span><strong>${U.esc(author ? author.name : "Supervisor")}</strong> on <span class="mono">${U.esc(label)}</span> ${n.frame ? `<span class="tag-chip mono">f${n.frame}</span>` : ""}</span>
                      <span class="text-muted">${U.relativeTime(n.createdAt)}</span>
                    </div>
                    <div style="font-size:12px;">${U.esc(n.body)}</div>
                  </div>
                `;
              }).join("")}
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelector("#ovGoShots")?.addEventListener("click", () => ctx.navigate("shots"));
    container.querySelector("#ovGoDailies")?.addEventListener("click", () => ctx.navigate("versions"));
    container.querySelector("#ovViewVersions")?.addEventListener("click", () => ctx.navigate("versions"));
    container.querySelector("#ovDeleteProjectBtn")?.addEventListener("click", () => {
      if (!Store.isSuperuser()) return;
      if (!confirm(`Delete project "${project.name}" (${project.code}) and all its shots, assets, tasks, versions, and notes?`)) return;
      if (Store.deleteProject(project.id)) {
        ctx.closeInspector();
        U.toast(`Deleted project ${project.name}`, "success");
      }
    });

    container.querySelectorAll("[data-play-version]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        ctx.openPlayer(btn.getAttribute("data-play-version"));
      });
    });

    container.querySelectorAll("[data-open-version]").forEach((card) => {
      card.addEventListener("click", () => {
        ctx.openPlayer(card.getAttribute("data-open-version"));
      });
    });
  }

  global.Tracker.Views = global.Tracker.Views || {};
  global.Tracker.Views.overview = { render };
})(window);
