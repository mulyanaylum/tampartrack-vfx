(function (global) {
  "use strict";

  const U = global.Tracker.Utils;
  const Store = global.Tracker.Store;
  const DataTools = global.Tracker.DataTools;
  const Views = global.Tracker.Views;
  const Inspector = global.Tracker.Components.Inspector;
  const Modals = global.Tracker.Components.Modals;

  const appState = {
    currentView: "shots",
    searchQuery: "",
    inspector: null, // { type: 'shot'|'asset'|'task', id: string }
    awaitingProjectSelection: false
  };

  function getContext() {
    return {
      searchQuery: appState.searchQuery,
      inspector: appState.inspector,
      navigate,
      openInspector,
      closeInspector,
      rerenderInspector: renderInspector,
      openModal: (kind, prefill) => Modals.open(kind, prefill),
      openPlayer: (versionId) => Views.versions.openPlayer(versionId, renderAll)
    };
  }

  function navigate(viewName) {
    if (!Views[viewName]) return;
    if (Store.isGuest() && (viewName === "tasks" || viewName === "team")) return;
    if (Store.getRole() === "artist" && viewName === "shots") return;
    appState.currentView = viewName;
    document.querySelectorAll("#mainNav .nav-tab").forEach((tab) => {
      tab.classList.toggle("active", tab.getAttribute("data-view") === viewName);
    });
    renderView();
  }

  function openInspector(type, id) {
    appState.inspector = { type, id };
    renderView();
    renderInspector();
  }

  function closeInspector() {
    appState.inspector = null;
    renderInspector();
    renderView();
  }

  function renderTopBar() {
    const proj = Store.getActiveProject();
    const state = Store.getState();
    const hasAccess = Store.hasProjectAccess() && !appState.awaitingProjectSelection;

    document.getElementById("currentProjectName").textContent = proj ? proj.name : "No Project";
    document.getElementById("currentProjectCode").textContent = proj ? proj.code : "---";
    document.getElementById("mainNav").classList.toggle("hidden", !hasAccess);
    document.querySelector(".project-switcher-wrap").classList.toggle("hidden", !hasAccess);
    document.querySelector(".role-switcher-wrap").classList.toggle("hidden", !hasAccess);
    document.querySelector(".search-wrap").classList.toggle("hidden", !hasAccess);
    document.querySelector(".data-menu-wrap").classList.toggle("hidden", !hasAccess);

    const removeProjectBtn = document.getElementById("removeActiveProjectBtn");
    const isSuperuser = Store.isSuperuser();
    const canDeleteProj = isSuperuser && state.projects.length > 1;
    removeProjectBtn.classList.toggle("hidden", !isSuperuser);
    removeProjectBtn.disabled = !canDeleteProj;
    removeProjectBtn.title = canDeleteProj
      ? `Remove ${proj ? proj.name : "active project"}`
      : "Create another project before removing the last one";

    const dropdown = document.getElementById("projectDropdown");
    const isAdmin = Store.isAdmin();
    const isGuest = Store.isGuest();
    const isArtist = Store.getRole() === "artist";
    document.querySelector('#mainNav [data-view="shots"]').classList.toggle("hidden", isArtist);
    document.querySelector('#mainNav [data-view="tasks"]').classList.toggle("hidden", isGuest);
    document.querySelector('#mainNav [data-view="team"]').classList.toggle("hidden", isGuest);
    const quickAddWrap = document.querySelector(".quick-add-wrap");
    quickAddWrap.classList.toggle("hidden", !hasAccess || !isAdmin);
    if (!isAdmin) {
      document.getElementById("quickAddMenu").classList.add("hidden");
    }
    dropdown.innerHTML = `
      <div class="dropdown-header">Switch Production</div>
      ${state.projects.map((p) => `
        <div style="display:flex; align-items:center; gap:4px;">
          <button class="dropdown-item ${p.id === state.activeProjectId ? "active" : ""}" style="flex:1; min-width:0;" data-switch-project="${U.esc(p.id)}">
            <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${U.esc(p.name)}</span>
            <span class="project-code-badge">${U.esc(p.code)}</span>
          </button>
          ${isSuperuser ? `
            <button
              class="btn btn-xs btn-ghost text-danger"
              data-delete-project="${U.esc(p.id)}"
              ${canDeleteProj ? "" : "disabled"}
              title="${canDeleteProj ? `Delete ${U.esc(p.name)}` : "Create another project before deleting the last one"}"
            >✕</button>
          ` : ""}
        </div>
      `).join("")}
      ${isAdmin ? `<div class="dropdown-divider"></div><button class="dropdown-item" id="ddNewProjectBtn">+ New Project...</button>` : ""}
      ${isAdmin ? "" : `<div class="dropdown-divider"></div><button class="dropdown-item" id="ddChangeProjectAccessBtn">Change Project Access...</button>`}
      ${isSuperuser ? `
        <button
          class="dropdown-item text-danger"
          id="ddDeleteCurrentProjBtn"
          ${canDeleteProj ? "" : "disabled"}
          title="${canDeleteProj ? "Delete active project" : "Create another project before deleting the last one"}"
        >Delete Active Project</button>
      ` : ""}
    `;

    dropdown.querySelectorAll("[data-switch-project]").forEach((btn) => {
      btn.addEventListener("click", () => {
        dropdown.classList.add("hidden");
        appState.inspector = null;
        Store.setActiveProject(btn.getAttribute("data-switch-project"));
      });
    });
    dropdown.querySelectorAll("[data-delete-project]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const pid = btn.getAttribute("data-delete-project");
        const targetProj = state.projects.find((p) => p.id === pid);
        if (!targetProj) return;
        if (!confirm(`Delete project "${targetProj.name}" (${targetProj.code}) and all its shots, assets, tasks, versions, and notes?`)) return;
        dropdown.classList.add("hidden");
        if (Store.deleteProject(pid)) {
          appState.inspector = null;
          U.toast(`Deleted project ${targetProj.name}`, "success");
        }
      });
    });
    dropdown.querySelector("#ddNewProjectBtn")?.addEventListener("click", () => {
      dropdown.classList.add("hidden");
      Modals.open("project");
    });
    dropdown.querySelector("#ddChangeProjectAccessBtn")?.addEventListener("click", () => {
      dropdown.classList.add("hidden");
      Modals.open("project-auth", { targetRole: Store.getRole() });
    });
    dropdown.querySelector("#ddDeleteCurrentProjBtn")?.addEventListener("click", () => {
      if (!proj) return;
      if (!confirm(`Delete project "${proj.name}" (${proj.code}) and all its shots, assets, tasks, versions, and notes?`)) return;
      dropdown.classList.add("hidden");
      if (Store.deleteProject(proj.id)) {
        appState.inspector = null;
        U.toast(`Deleted project ${proj.name}`, "success");
      }
    });

    const isFirebase = Store.isFirebaseBacked();
    const isServer = Store.isServerBacked();
    const roleSel = document.getElementById("roleSelect");
    if (roleSel) {
      roleSel.value = Store.getRole();
      roleSel.style.borderColor = Store.isAdmin() ? "var(--accent-ftrack)" : "";
      roleSel.style.color = Store.isAdmin() ? "#d8b4fe" : "";
    }
    const dot = document.getElementById("storageBadge");
    const lbl = document.getElementById("storageModeLabel");
    const statusTxt = document.getElementById("storageStatusText");
    if (isFirebase) {
      dot.classList.add("server");
      lbl.textContent = "Firebase";
      statusTxt.textContent = isServer
        ? "Firebase primary; localStorage and data/tracker-db.json are backups"
        : "Firebase primary; browser LocalStorage is the backup";
    } else if (isServer) {
      dot.classList.add("server");
      lbl.textContent = "Disk DB";
      statusTxt.textContent = "Firebase unavailable; saved to data/tracker-db.json and browser LocalStorage";
    } else {
      dot.classList.remove("server");
      lbl.textContent = "Local";
      statusTxt.textContent = "Firebase unavailable; saved in Browser LocalStorage";
    }
    dot.title = statusTxt.textContent;
    document.getElementById("importJsonBtn").classList.toggle("hidden", !isAdmin);
    document.getElementById("importShotsCsvBtn").classList.toggle("hidden", !isAdmin);
    document.getElementById("downloadShotsCsvTemplateBtn").classList.toggle("hidden", !isAdmin);
    document.getElementById("exportGoogleSheetsBtn").classList.toggle("hidden", !isAdmin);
    document.getElementById("googleSheetsResultLink").classList.toggle("hidden", !isAdmin || !document.getElementById("googleSheetsResultLink").getAttribute("href"));
    document.getElementById("resetDemoBtn").classList.toggle("hidden", !isAdmin);
  }

  function renderView() {
    const main = document.getElementById("mainContent");
    if (appState.awaitingProjectSelection) {
      appState.inspector = null;
      document.getElementById("inspectorDrawer").classList.add("hidden");
      document.getElementById("inspectorContent").innerHTML = "";
      main.innerHTML = `
        <div class="empty-state" style="padding:48px 20px;">
          <h2>Select a Project</h2>
          <p>Choose the project you want to open.</p>
          <button class="btn btn-sm btn-primary" id="selectProjectBtn">Select Project</button>
        </div>
      `;
      main.querySelector("#selectProjectBtn").addEventListener("click", () => {
        openProjectSelection();
      });
      return;
    }
    if (!Store.hasProjectAccess()) {
      appState.inspector = null;
      document.getElementById("inspectorDrawer").classList.add("hidden");
      document.getElementById("inspectorContent").innerHTML = "";
      main.innerHTML = `
        <div class="empty-state" style="padding:48px 20px;">
          <h2>Choose Your Role</h2>
          <p>Select your role first, then choose the project you need to access.</p>
          <button class="btn btn-sm btn-primary" id="enterRoleBtn">Enter Role</button>
        </div>
      `;
      main.querySelector("#enterRoleBtn").addEventListener("click", () => {
        Modals.open("role-select", { onSelect: beginRoleAccess });
      });
      return;
    }
    const view = Views[appState.currentView];
    if (view && main) {
      view.render(main, getContext());
    }
  }

  function openProjectSelection() {
    Modals.open("project-select", {
      onSuccess: () => {
        appState.awaitingProjectSelection = false;
        appState.inspector = null;
        renderAll();
      }
    });
  }

  function beginRoleAccess(role) {
    if (role === "admin" || role === "superuser") {
      appState.awaitingProjectSelection = true;
      Modals.open("admin-auth", {
        targetRole: role,
        onCancel: () => {
          appState.awaitingProjectSelection = false;
          renderAll();
        },
        onSuccess: openProjectSelection
      });
      return;
    }

    Modals.open("project-auth", {
      targetRole: role,
      onSuccess: () => {
        appState.inspector = null;
        renderAll();
      }
    });
  }

  function renderInspector() {
    const drawer = document.getElementById("inspectorDrawer");
    const content = document.getElementById("inspectorContent");
    Inspector.render(drawer, content, appState.inspector, getContext());
  }

  function renderAll() {
    renderTopBar();
    const isGuest = Store.isGuest();
    const isArtist = Store.getRole() === "artist";
    if (isGuest && (appState.currentView === "tasks" || appState.currentView === "team")) {
      appState.currentView = "overview";
      document.querySelectorAll("#mainNav .nav-tab").forEach((tab) => {
        tab.classList.toggle("active", tab.getAttribute("data-view") === appState.currentView);
      });
    } else if (isArtist && appState.currentView === "shots") {
      appState.currentView = "tasks";
      document.querySelectorAll("#mainNav .nav-tab").forEach((tab) => {
        tab.classList.toggle("active", tab.getAttribute("data-view") === appState.currentView);
      });
    }
    renderView();
    renderInspector();
  }

  function closeAllMenus() {
    document.querySelectorAll(".dropdown-menu").forEach((m) => m.classList.add("hidden"));
  }

  function bindGlobalEvents() {
    // Nav tabs
    document.querySelectorAll("#mainNav .nav-tab").forEach((tab) => {
      tab.addEventListener("click", () => navigate(tab.getAttribute("data-view")));
    });

    // Dropdown toggles
    document.getElementById("projectSwitcherBtn").addEventListener("click", (e) => {
      e.stopPropagation();
      const dd = document.getElementById("projectDropdown");
      const wasHidden = dd.classList.contains("hidden");
      closeAllMenus();
      if (wasHidden) dd.classList.remove("hidden");
    });

    document.getElementById("removeActiveProjectBtn").addEventListener("click", () => {
      if (!Store.isSuperuser()) return;
      const proj = Store.getActiveProject();
      if (!proj) return;
      if (Store.getState().projects.length <= 1) {
        U.toast("Create another project before removing the last one.", "error");
        return;
      }
      if (!confirm(`Remove project "${proj.name}" (${proj.code}) and all its shots, assets, tasks, versions, and notes?`)) return;
      appState.inspector = null;
      if (Store.deleteProject(proj.id)) {
        U.toast(`Removed project ${proj.name}`, "success");
      }
    });

    document.getElementById("quickAddBtn").addEventListener("click", (e) => {
      if (!Store.isAdmin()) return;
      e.stopPropagation();
      const m = document.getElementById("quickAddMenu");
      const wasHidden = m.classList.contains("hidden");
      closeAllMenus();
      if (wasHidden) m.classList.remove("hidden");
    });

    document.getElementById("dataMenuBtn").addEventListener("click", (e) => {
      e.stopPropagation();
      const m = document.getElementById("dataMenu");
      const wasHidden = m.classList.contains("hidden");
      closeAllMenus();
      if (wasHidden) m.classList.remove("hidden");
    });

    document.addEventListener("click", () => {
      if (window.getSelection && window.getSelection().toString()) return;
      closeAllMenus();
    });

    // Quick add items
    document.querySelectorAll("#quickAddMenu [data-create]").forEach((btn) => {
      btn.addEventListener("click", () => {
        closeAllMenus();
        Modals.open(btn.getAttribute("data-create"));
      });
    });

    // Global search
    const searchInput = document.getElementById("globalSearchInput");
    searchInput.addEventListener("input", () => {
      appState.searchQuery = searchInput.value;
      renderView();
    });

    // Active permission role switcher
    document.getElementById("roleSelect")?.addEventListener("change", (e) => {
      const requestedRole = e.target.value;
      const previousRole = Store.getRole();
      e.target.value = previousRole;
      if (requestedRole === "admin" || requestedRole === "superuser") {
        Modals.open("admin-auth", {
          targetRole: requestedRole,
          onCancel: () => { e.target.value = Store.getRole(); },
          onSuccess: () => { appState.inspector = null; renderAll(); }
        });
      } else {
        Modals.open("project-auth", {
          targetRole: requestedRole,
          onCancel: () => { e.target.value = Store.getRole(); },
          onSuccess: () => { appState.inspector = null; renderAll(); }
        });
      }
    });

    // Data menu actions
    document.getElementById("exportJsonBtn").addEventListener("click", () => {
      const proj = Store.getActiveProject();
      U.downloadFile(`${proj ? proj.code : "tampartrack"}_backup_${U.todayISO()}.json`, Store.exportAllJSON(), "application/json");
      U.toast("Exported project JSON backup", "success");
    });

    document.getElementById("importJsonBtn").addEventListener("click", () => {
      document.getElementById("importJsonFile").click();
    });

    document.getElementById("importJsonFile").addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          if (!Store.importAllJSON(reader.result)) return;
          appState.inspector = null;
          U.toast("Imported project JSON", "success");
        } catch (err) {
          U.toast("Import failed: " + err.message, "error");
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    });

    document.getElementById("exportCsvBtn").addEventListener("click", () => {
      const filtered = Views.shots.getFilteredShots(appState.searchQuery);
      Views.shots.exportShotsCsv(filtered);
    });

    document.getElementById("importShotsCsvBtn").addEventListener("click", () => {
      if (!Store.isAdmin()) return;
      closeAllMenus();
      document.getElementById("importShotsCsvFile").click();
    });

    document.getElementById("downloadShotsCsvTemplateBtn").addEventListener("click", () => {
      if (!Store.isAdmin()) return;
      const project = Store.getActiveProject();
      const filename = `${project ? project.code : "tampartrack"}_shots_import_template.csv`;
      U.downloadFile(filename, DataTools.getCsvTemplate(), "text/csv;charset=utf-8");
    });

    document.getElementById("importShotsCsvFile").addEventListener("change", (event) => {
      const file = event.target.files[0];
      if (!file) return;
      if (!Store.isAdmin()) {
        U.toast("Only Admin/Lead can import shots.", "error");
        event.target.value = "";
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const rows = DataTools.parseShotsCsv(reader.result);
          const result = Store.importShotRows(rows);
          U.toast(`CSV import complete: ${result.created} added, ${result.updated} updated.`, "success");
        } catch (error) {
          U.toast(`CSV import failed: ${error.message}`, "error");
        } finally {
          event.target.value = "";
        }
      };
      reader.onerror = () => {
        event.target.value = "";
        U.toast("CSV import failed: the selected file could not be read.", "error");
      };
      reader.readAsText(file);
    });

    document.getElementById("exportGoogleSheetsBtn").addEventListener("click", async () => {
      if (!Store.isAdmin()) return;
      if (!global.location || global.location.protocol !== "https:") {
        U.toast("Google Sheets export requires the HTTPS Firebase Hosting address.", "error");
        return;
      }

      const clientIdKey = "tampartrack_google_oauth_client_id";
      let clientId = localStorage.getItem(clientIdKey) || "";
      if (!clientId) {
        clientId = global.prompt(
          "Enter your Google OAuth Web Client ID. It ends in .apps.googleusercontent.com. Do not enter a client secret."
        ) || "";
        clientId = clientId.trim();
        if (!clientId) return;
        if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
          U.toast("That does not look like a Google OAuth Web Client ID.", "error");
          return;
        }
        localStorage.setItem(clientIdKey, clientId);
      }

      const button = document.getElementById("exportGoogleSheetsBtn");
      button.disabled = true;
      button.textContent = "Creating Google Sheet...";
      try {
        const result = await DataTools.exportToGoogleSheets(Store.getState(), clientId);
        const resultLink = document.getElementById("googleSheetsResultLink");
        resultLink.href = result.url;
        resultLink.textContent = `Open latest Google Sheet (${result.email})`;
        resultLink.classList.remove("hidden");
        U.toast(`Exported complete tracker data to ${result.email}.`, "success");
        closeAllMenus();
        document.getElementById("dataMenu").classList.remove("hidden");
      } catch (error) {
        U.toast(`Google Sheets export failed: ${error.message}`, "error");
      } finally {
        button.disabled = false;
        button.textContent = "Export All Data to Google Sheets...";
      }
    });

    document.getElementById("resetDemoBtn").addEventListener("click", () => {
      if (!Store.isAdmin()) return;
      if (!confirm("Restore tracker data to the bundled starting state?")) return;
      appState.inspector = null;
      if (!Store.resetToDemo()) return;
      U.toast("Restored bundled tracker data", "success");
    });

    // Keyboard shortcuts
    window.addEventListener("keydown", (e) => {
      const tag = document.activeElement ? document.activeElement.tagName : "";
      if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
        e.preventDefault();
        searchInput.focus();
      } else if (e.key === "Escape") {
        closeAllMenus();
        const modalOpen = !document.getElementById("modalBackdrop").classList.contains("hidden");
        const playerOpen = !document.getElementById("playerBackdrop").classList.contains("hidden");
        if (!modalOpen && !playerOpen && appState.inspector) {
          closeInspector();
        }
      }
    });
  }

  async function boot() {
    await Store.init();
    Store.subscribe(renderAll);
    bindGlobalEvents();
    navigate("shots");
    renderTopBar();
  }

  document.addEventListener("DOMContentLoaded", boot);
})(window);
