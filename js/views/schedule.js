(function (global) {
  "use strict";

  const U = global.Tracker.Utils;
  const Store = global.Tracker.Store;

  const viewState = {
    colorBy: "status", // "status" | "dept"
    filterDept: "all",
    liveTimer: null
  };

  function daysBetween(isoA, isoB) {
    const a = new Date(isoA + "T00:00:00");
    const b = new Date(isoB + "T00:00:00");
    return Math.round((b - a) / 86400000);
  }

  function localStartMs(isoDate) {
    return new Date(`${isoDate}T00:00:00`).getTime();
  }

  function formatDateTime(ms) {
    const d = new Date(ms);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  function formatDuration(ms) {
    const totalMins = Math.max(0, Math.round(ms / 60000));
    if (totalMins < 1) return "<1m";
    if (totalMins < 60) return `${totalMins}m`;
    const totalHrs = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    if (totalHrs < 24) return mins ? `${totalHrs}h ${mins}m` : `${totalHrs}h`;
    const days = Math.floor(totalHrs / 24);
    const hrs = totalHrs % 24;
    return hrs ? `${days}d ${hrs}h` : `${days}d`;
  }

  function buildStatusTimeline(task, minMs, maxMs, totalMs, nowMs) {
    const hasStatusHistory = Array.isArray(task.statusHistory) && task.statusHistory.length > 0;
    const rawHistory = hasStatusHistory
      ? task.statusHistory
      : [{ status: task.status, at: new Date(nowMs).toISOString() }];

    const history = rawHistory
      .filter((entry) => entry && entry.status)
      .map((entry) => ({
        status: entry.status,
        ms: Number.isFinite(Date.parse(entry.at)) ? Date.parse(entry.at) : nowMs
      }))
      .sort((a, b) => a.ms - b.ms);

    if (!history.length || history[history.length - 1].status !== task.status) {
      history.push({ status: task.status, ms: nowMs });
    }

    const segments = history.map((entry, idx) => {
      const nextMs = idx < history.length - 1 ? history[idx + 1].ms : nowMs;
      const isLast = idx === history.length - 1;
      const isTerminal = isLast && (entry.status === "apr" || entry.status === "fin" || entry.status === "omt");
      const durMs = Math.max(0, nextMs - entry.ms);
      const st = U.getStatus(entry.status);
      const clampedStart = Math.max(minMs, Math.min(maxMs, entry.ms));
      const clampedEnd = Math.max(clampedStart, Math.min(maxMs, isTerminal ? Math.max(entry.ms + 3600000 * 6, nextMs) : nextMs));
      const leftPct = ((clampedStart - minMs) / totalMs) * 100;
      const widthPct = Math.max(0.45, ((clampedEnd - clampedStart) / totalMs) * 100);
      return {
        status: entry.status,
        label: st.label,
        color: st.color,
        startMs: entry.ms,
        endMs: nextMs,
        durMs,
        isTerminal,
        leftPct,
        widthPct
      };
    });

    // Compute Ready -> In Progress and Ready -> Approved/Final lead times
    const rdyEntry = history.find((h) => h.status === "rdy");
    const firstActiveEntry = rdyEntry || history.find((h) => h.status !== "wtg" && h.status !== "omt");
    const ipEntry = history.find((h) => h.status === "ip" && (!rdyEntry || h.ms >= rdyEntry.ms));
    const doneEntry = [...history].reverse().find((h) => h.status === "apr" || h.status === "fin");

    let leadLabel = hasStatusHistory ? "—" : "No history";
    if (hasStatusHistory) {
      if (rdyEntry && doneEntry && doneEntry.ms >= rdyEntry.ms) {
        const doneTag = doneEntry.status === "fin" ? "Fin" : "Apr";
        leadLabel = `Rdy→${doneTag}: ${formatDuration(doneEntry.ms - rdyEntry.ms)}`;
      } else if (firstActiveEntry && doneEntry && doneEntry.ms >= firstActiveEntry.ms) {
        const doneTag = doneEntry.status === "fin" ? "Fin" : "Apr";
        leadLabel = `${U.getStatus(firstActiveEntry.status).label}→${doneTag}: ${formatDuration(doneEntry.ms - firstActiveEntry.ms)}`;
      } else if (rdyEntry && ipEntry) {
        leadLabel = `Rdy→IP: ${formatDuration(ipEntry.ms - rdyEntry.ms)}`;
      } else if (rdyEntry) {
        leadLabel = `Ready: ${formatDuration(nowMs - rdyEntry.ms)}`;
      } else if (firstActiveEntry) {
        leadLabel = `Active: ${formatDuration(nowMs - firstActiveEntry.ms)}`;
      }
    }

    const breakdown = hasStatusHistory
      ? segments
        .map((s) => `${s.label}: ${s.isTerminal ? formatDateTime(s.startMs) : formatDuration(s.durMs)} (${formatDateTime(s.startMs)})`)
        .join(" → ")
      : "Status history not recorded";

    return { segments, leadLabel, breakdown };
  }

  function render(container, ctx) {
    if (viewState.liveTimer) {
      clearInterval(viewState.liveTimer);
      viewState.liveTimer = null;
    }

    const project = Store.getActiveProject();
    let tasks = Store.getTasks();
    if (viewState.filterDept !== "all") {
      tasks = tasks.filter((t) => t.step === viewState.filterDept);
    }
    const q = (ctx.searchQuery || "").trim().toLowerCase();
    if (q) {
      tasks = tasks.filter((t) => {
        const hay = (t.name + " " + Store.entityLabel(t.entityType, t.entityId)).toLowerCase();
        return hay.includes(q);
      });
    }

    // Compute visible timeline window using exact local timestamps
    const nowMs = Date.now();
    const todayIso = U.todayISO();
    const allDates = [project.startDate, project.endDate, todayIso].filter(Boolean);
    tasks.forEach((t) => {
      if (t.startDate) allDates.push(t.startDate);
      if (t.endDate) allDates.push(t.endDate);
    });
    allDates.sort();
    const minDate = allDates[0] || U.addDaysISO(todayIso, -14);
    const maxDate = allDates[allDates.length - 1] || U.addDaysISO(todayIso, 21);
    const totalDays = Math.max(14, daysBetween(minDate, maxDate) + 1);
    const minMs = localStartMs(minDate);
    const maxMs = minMs + totalDays * 86400000;
    const totalMs = maxMs - minMs;

    const todayPct = Math.max(0, Math.min(100, ((nowMs - minMs) / totalMs) * 100));

    // Generate week ticks
    const ticks = [];
    for (let i = 0; i < totalDays; i += Math.max(2, Math.ceil(totalDays / 10))) {
      const iso = U.addDaysISO(minDate, i);
      ticks.push({ pct: (i / totalDays) * 100, label: U.formatDate(iso) });
    }

    container.innerHTML = `
      <div class="view-toolbar">
        <div class="toolbar-left">
          <h2 class="view-title">Schedule / Gantt <span class="count-pill">${tasks.length} tasks</span></h2>
          <select class="filter-select" id="ganFilterDept">
            <option value="all">All Departments</option>
            ${U.DEPARTMENTS.concat(U.ASSET_STEPS).map((d) => `<option value="${U.esc(d.id)}" ${viewState.filterDept === d.id ? "selected" : ""}>${U.esc(d.label)}</option>`).join("")}
          </select>
        </div>
        <div class="toolbar-right">
          <div class="segmented-control">
            <button class="segmented-btn ${viewState.colorBy === "status" ? "active" : ""}" data-gan-color="status">Color: Status</button>
            <button class="segmented-btn ${viewState.colorBy === "dept" ? "active" : ""}" data-gan-color="dept">Color: Dept</button>
          </div>
          <span class="mono text-secondary" style="font-size:11.5px;">Now: ${U.esc(formatDateTime(nowMs))}</span>
          <span class="mono text-muted" style="font-size:11.5px;">${U.formatDate(minDate)} → ${U.formatDate(maxDate)}</span>
        </div>
      </div>

      <div class="gantt-wrap">
        ${viewState.colorBy === "status" ? `
          <div class="gantt-legend">
            <span class="text-muted" style="font-weight:600;">Status Flow:</span>
            ${U.STATUSES.filter((s) => s.code !== "omt").map((s) => `
              <span class="gantt-legend-item">
                <span class="gantt-legend-dot" style="background:${s.color};"></span>
                <span>${U.esc(s.label)}</span>
              </span>
            `).join("")}
          </div>
        ` : ""}
        <table class="gantt-table">
          <thead>
            <tr>
              <th style="width:165px;">Entity</th>
              <th style="width:155px;">Task</th>
              <th style="width:95px;">Artist</th>
              <th style="width:140px;" title="Duration from Ready to In Progress / Approved / Final">Lead Time</th>
              <th style="min-width:440px; position:relative;">
                <div style="position:relative; height:18px;">
                  ${ticks.map((tk) => `<span class="mono" style="position:absolute; left:${tk.pct}%; font-size:10px; color:var(--text-muted);">${U.esc(tk.label)}</span>`).join("")}
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            ${tasks.length === 0 ? `<tr><td colspan="5"><div class="empty-state">No tasks to schedule.</div></td></tr>` : tasks.map((t) => {
              const ent = Store.entityLabel(t.entityType, t.entityId);
              const member = Store.getMember(t.assigneeId);
              const dept = U.getDept(t.step);
              const st = U.getStatus(t.status);
              const timeline = buildStatusTimeline(t, minMs, maxMs, totalMs, nowMs);

              const planStartMs = localStartMs(t.startDate || minDate);
              const planEndMs = localStartMs(t.endDate || t.startDate || minDate) + 86400000;
              const leftPct = Math.max(0, ((planStartMs - minMs) / totalMs) * 100);
              const widthPct = Math.max(2, Math.min(100 - leftPct, ((planEndMs - planStartMs) / totalMs) * 100));
              const barTooltip = `${t.name} (${U.formatDate(t.startDate)} → ${U.formatDate(t.endDate)})&#10;${timeline.breakdown}`;

              return `
                <tr class="data-row">
                  <td class="mono" style="font-size:11.5px;">
                    <button class="entity-link" data-inspect-entity="${U.esc(t.entityId)}" data-entity-type="${U.esc(t.entityType)}">${U.esc(ent)}</button>
                  </td>
                  <td>
                    <button class="entity-link" data-inspect-task="${U.esc(t.id)}" style="font-weight:500;">${U.esc(t.name)}</button>
                  </td>
                  <td class="text-secondary" style="font-size:12px;">${U.esc(member ? member.name.split(" ")[0] : "—")}</td>
                  <td class="mono text-secondary" style="font-size:11px; white-space:nowrap;" title="${U.esc(timeline.breakdown)}">
                    ${U.esc(timeline.leadLabel)}
                  </td>
                  <td style="padding:2px 6px;">
                    <div class="gantt-track" data-gantt-schedule="1">
                      <div class="gantt-today-line" style="left:${todayPct}%;" title="Now: ${U.esc(formatDateTime(nowMs))}"></div>
                      ${viewState.colorBy === "status" ? `
                        <div class="gantt-bar gantt-bar-segmented" style="left:${leftPct}%; width:${widthPct}%;" data-inspect-task="${U.esc(t.id)}" title="${barTooltip}">
                          <span class="gantt-bar-label">${U.esc(dept.short)} · ${U.esc(st.label)}</span>
                        </div>
                        ${timeline.segments.map((seg) => `
                          <div class="gantt-bar-seg" data-inspect-task="${U.esc(t.id)}" style="left:${seg.leftPct}%; width:${seg.widthPct}%; background:${seg.color};" title="${U.esc(`${seg.label}: ${seg.isTerminal ? formatDateTime(seg.startMs) : formatDuration(seg.durMs)} (${formatDateTime(seg.startMs)})`)}"></div>
                        `).join("")}
                      ` : `
                        <div class="gantt-bar" style="left:${leftPct}%; width:${widthPct}%; background:${dept.color};" data-inspect-task="${U.esc(t.id)}" title="${barTooltip}">
                          ${U.esc(dept.short)} · ${U.esc(st.label)}
                        </div>
                      `}
                    </div>
                  </td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    `;

    container.querySelector("#ganFilterDept")?.addEventListener("change", (e) => {
      viewState.filterDept = e.target.value;
      render(container, ctx);
    });
    container.querySelectorAll("[data-gan-color]").forEach((b) => {
      b.addEventListener("click", () => {
        viewState.colorBy = b.getAttribute("data-gan-color");
        render(container, ctx);
      });
    });
    container.querySelectorAll("[data-inspect-task]").forEach((el) => {
      el.addEventListener("click", () => ctx.openInspector("task", el.getAttribute("data-inspect-task")));
    });
    container.querySelectorAll("[data-inspect-entity]").forEach((el) => {
      el.addEventListener("click", () => ctx.openInspector(el.getAttribute("data-entity-type"), el.getAttribute("data-inspect-entity")));
    });

    viewState.liveTimer = setInterval(() => {
      if (!container.querySelector("[data-gantt-schedule]")) {
        clearInterval(viewState.liveTimer);
        viewState.liveTimer = null;
        return;
      }
      render(container, ctx);
    }, 30000);
  }

  global.Tracker.Views = global.Tracker.Views || {};
  global.Tracker.Views.schedule = { render };
})(window);
