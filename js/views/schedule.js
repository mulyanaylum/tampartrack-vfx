(function (global) {
  "use strict";

  const U = global.Tracker.Utils;
  const Store = global.Tracker.Store;

  const viewState = {
    colorBy: "status", // "status" | "dept"
    filterDept: "all"
  };

  function daysBetween(isoA, isoB) {
    const a = new Date(isoA + "T00:00:00");
    const b = new Date(isoB + "T00:00:00");
    return Math.round((b - a) / 86400000);
  }

  function render(container, ctx) {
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

    // Compute visible timeline window
    const allDates = [project.startDate, project.endDate, U.todayISO()];
    tasks.forEach((t) => {
      if (t.startDate) allDates.push(t.startDate);
      if (t.endDate) allDates.push(t.endDate);
    });
    allDates.sort();
    const minDate = allDates[0] || U.addDaysISO(U.todayISO(), -14);
    const maxDate = allDates[allDates.length - 1] || U.addDaysISO(U.todayISO(), 21);
    const totalDays = Math.max(14, daysBetween(minDate, maxDate) + 1);

    const todayOffset = daysBetween(minDate, U.todayISO());
    const todayPct = Math.max(0, Math.min(100, (todayOffset / totalDays) * 100));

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
          <span class="mono text-secondary" style="font-size:11.5px;">${U.formatDate(minDate)} → ${U.formatDate(maxDate)}</span>
        </div>
      </div>

      <div class="gantt-wrap">
        <table class="gantt-table">
          <thead>
            <tr>
              <th style="width:180px;">Entity</th>
              <th style="width:170px;">Task</th>
              <th style="width:110px;">Artist</th>
              <th style="min-width:480px; position:relative;">
                <div style="position:relative; height:18px;">
                  ${ticks.map((tk) => `<span class="mono" style="position:absolute; left:${tk.pct}%; font-size:10px; color:var(--text-muted);">${U.esc(tk.label)}</span>`).join("")}
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            ${tasks.length === 0 ? `<tr><td colspan="4"><div class="empty-state">No tasks to schedule.</div></td></tr>` : tasks.map((t) => {
              const ent = Store.entityLabel(t.entityType, t.entityId);
              const member = Store.getMember(t.assigneeId);
              const dept = U.getDept(t.step);
              const st = U.getStatus(t.status);
              const barColor = viewState.colorBy === "status" ? st.color : dept.color;

              const startOff = Math.max(0, daysBetween(minDate, t.startDate || minDate));
              const dur = Math.max(1, daysBetween(t.startDate || minDate, t.endDate || t.startDate || minDate) + 1);
              const leftPct = (startOff / totalDays) * 100;
              const widthPct = Math.max(2, Math.min(100 - leftPct, (dur / totalDays) * 100));

              return `
                <tr class="data-row">
                  <td class="mono" style="font-size:11.5px;">
                    <button class="entity-link" data-inspect-entity="${U.esc(t.entityId)}" data-entity-type="${U.esc(t.entityType)}">${U.esc(ent)}</button>
                  </td>
                  <td>
                    <button class="entity-link" data-inspect-task="${U.esc(t.id)}" style="font-weight:500;">${U.esc(t.name)}</button>
                  </td>
                  <td class="text-secondary" style="font-size:12px;">${U.esc(member ? member.name.split(" ")[0] : "—")}</td>
                  <td style="padding:2px 6px;">
                    <div class="gantt-track">
                      <div class="gantt-today-line" style="left:${todayPct}%;" title="Today"></div>
                      <div class="gantt-bar" style="left:${leftPct}%; width:${widthPct}%; background:${barColor};" data-inspect-task="${U.esc(t.id)}" title="${U.esc(t.name)} (${U.formatDate(t.startDate)} → ${U.formatDate(t.endDate)})">
                        ${U.esc(dept.short)} · ${U.esc(st.label)}
                      </div>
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
  }

  global.Tracker.Views = global.Tracker.Views || {};
  global.Tracker.Views.schedule = { render };
})(window);
