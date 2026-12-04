(function (global) {
  "use strict";

  const U = global.Tracker.Utils;
  const STORAGE_KEY = "tampartrack_db_v1";
  const ROLE_KEY = "tampartrack_role_session_v1";
  const PROJECT_CODE_KEY = "tampartrack_project_code_session_v1";
  const SUPERUSER_AUTH_KEY = "tampartrack_superuser_auth_v2";
  const SUPERUSER_AUTH_VERSION = "v2";
  const FIREBASE_PATH = "tamparTrackData";
  const ADMIN_PWD_BYTES = [84, 64, 109, 112, 97, 114, 112, 105, 110, 116, 101, 114, 50, 48, 50, 54];
  const SUPERUSER_PASSWORD_SALT = new Uint8Array([
    240, 236, 10, 158, 137, 130, 231, 221, 114, 141, 255, 129, 76, 13, 218, 77
  ]);
  const SUPERUSER_PASSWORD_HASH = new Uint8Array([
    184, 63, 42, 59, 113, 106, 12, 173, 112, 1, 154, 249, 170, 84, 47, 52,
    85, 142, 108, 114, 203, 8, 114, 173, 90, 210, 58, 237, 19, 121, 246, 139
  ]);
  const SUPERUSER_PASSWORD_ITERATIONS = 600000;

  let state = emptyState();
  let baselineState = null;
  const storedRole = validRole(localStorage.getItem(ROLE_KEY));
  let currentRole = storedRole === "superuser" && localStorage.getItem(SUPERUSER_AUTH_KEY) !== SUPERUSER_AUTH_VERSION
    ? "artist"
    : storedRole || "artist";
  let projectScopeCode = (localStorage.getItem(PROJECT_CODE_KEY) || "").trim().toUpperCase();
  let firebaseDb = null;
  let firebaseAvailable = false;
  let serverAvailable = false;
  let serverSaveTimer = null;
  let localRevision = 0;
  let firebaseSyncedRevision = 0;
  let firebaseListenerAttached = false;

  const listeners = new Set();
  const firebaseConfig = {
    apiKey: "AiZaSyBU2J57LSxCdADCd9unHTA78WV2_cNdqQ",
    authDomain: "tampartracker-vfx.firebaseapp.com",
    databaseURL: "https://tampartracker-vfx-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "tampartracker-vfx",
    storageBucket: "tampartracker-vfx.firebasestorage.app",
    messagingSenderId: "494646103684",
    appId: "1:494646103684:web:60d8c2c6086d7926967cd1"
  };

  function emptyState() {
    return {
      activeProjectId: null,
      projects: [],
      shots: [],
      assets: [],
      tasks: [],
      versions: [],
      notes: [],
      team: []
    };
  }

  function validRole(role) {
    return role === "superuser" || role === "admin" || role === "artist" || role === "guest" ? role : null;
  }

  function toArray(value) {
    if (Array.isArray(value)) return value;
    if (value === null || value === undefined) return [];
    if (typeof value !== "object") return null;
    const keys = Object.keys(value);
    if (!keys.every((key) => /^\d+$/.test(key))) return null;
    return keys.sort((a, b) => Number(a) - Number(b)).map((key) => value[key]);
  }

  function normalizeState(data) {
    if (!data || typeof data !== "object") return null;
    const projects = toArray(data.projects);
    const shots = toArray(data.shots);
    const assets = toArray(data.assets);
    const tasks = toArray(data.tasks);
    const versions = toArray(data.versions);
    const notes = toArray(data.notes);
    const team = toArray(data.team);
    if (!projects || !projects.length || [shots, assets, tasks, versions, notes, team].some((items) => !items)) return null;
    if (projects.some((project) => !project || !project.id || !project.code)) return null;
    tasks.forEach((task) => {
      if (task && task.statusHistory && !Array.isArray(task.statusHistory)) {
        task.statusHistory = toArray(task.statusHistory) || [];
      }
    });
    return {
      activeProjectId: projects.some((project) => project.id === data.activeProjectId)
        ? data.activeProjectId
        : projects[0].id,
      projects,
      shots,
      assets,
      tasks,
      versions,
      notes,
      team
    };
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function notify() {
    listeners.forEach((listener) => {
      try {
        listener(getState());
      } catch (error) {
        console.error("Tracker update listener failed:", error);
      }
    });
  }

  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function seedDemoData() {
    const today = U.todayISO();
    const endDate = U.addDaysISO(today, 30);
    const firstId = "proj_qduhtubt5q";
    return {
      activeProjectId: firstId,
      projects: [
        { id: firstId, name: "SBR-Satria", code: "SBR", fps: 24, resolution: "3840x2160", startDate: today, endDate },
        { id: "proj_7w74kbgcat", name: "Ratu Malaka", code: "RMA", fps: 24, resolution: "2224x1548", startDate: today, endDate }
      ],
      shots: [],
      assets: [],
      tasks: [],
      versions: [],
      notes: [],
      team: [
        { id: "usr_1", name: "Mulyan", role: "VFX Supervisor", department: "comp", email: "maya@studio.local", capacityHours: 40, accessRole: "admin" },
        { id: "usr_3", name: "Yogo", role: "Senior Animator", department: "anim", email: "elena@studio.local", capacityHours: 40, accessRole: "artist" },
        { id: "usr_4", name: "Yanuar", role: "Lighting / Lookdev", department: "lighting", email: "kenji@studio.local", capacityHours: 40, accessRole: "artist" },
        { id: "usr_5", name: "Kiki", role: "Matchmove / Layout", department: "matchmove", email: "tariq@studio.local", capacityHours: 40, accessRole: "artist" },
        { id: "usr_6", name: "Eko", role: "Nuke Compositor", department: "comp", email: "chloe@studio.local", capacityHours: 40, accessRole: "artist" }
      ]
    };
  }

  async function fetchJson(url) {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
    return response.json();
  }

  async function loadBundledState() {
    try {
      const bundledState = normalizeState(await fetchJson("data/tracker-db.json"));
      if (bundledState) return bundledState;
    } catch (error) {
      console.warn("Bundled tracker data could not be loaded:", error.message);
    }
    return normalizeState(seedDemoData());
  }

  async function loadLocalState(bundledState) {
    try {
      const diskData = await fetchJson("/api/db");
      serverAvailable = true;
      const diskState = normalizeState(diskData);
      if (diskState) return diskState;
    } catch (error) {
      serverAvailable = false;
      console.warn("Tracker disk API unavailable; checking browser backups:", error.message);
    }

    try {
      const localData = localStorage.getItem(STORAGE_KEY);
      if (localData) {
        const localState = normalizeState(JSON.parse(localData));
        if (localState) return localState;
        console.warn("Ignoring invalid tracker data in browser storage.");
      }
    } catch (error) {
      console.error("Could not read tracker data from browser storage:", error);
    }

    return clone(bundledState);
  }

  function persistLocal() {
    const serialized = JSON.stringify(state);
    try {
      localStorage.setItem(STORAGE_KEY, serialized);
    } catch (error) {
      console.error("Could not save tracker data to browser storage:", error);
    }

    if (!serverAvailable || !global.location || !/^https?:$/.test(global.location.protocol)) return;
    if (serverSaveTimer) clearTimeout(serverSaveTimer);
    serverSaveTimer = setTimeout(() => {
      serverSaveTimer = null;
      fetch("/api/db", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: serialized
      }).then((response) => {
        if (!response.ok) throw new Error(`/api/db returned HTTP ${response.status}`);
      }).catch((error) => {
        serverAvailable = false;
        console.error("Could not save tracker data to disk:", error);
        notify();
      });
    }, 250);
  }

  function persist() {
    localRevision += 1;
    persistLocal();
    if (!firebaseDb) return;

    const revision = localRevision;
    firebaseDb.ref(FIREBASE_PATH).set(clone(state)).then(() => {
      firebaseAvailable = true;
      firebaseSyncedRevision = Math.max(firebaseSyncedRevision, revision);
      notify();
    }).catch((error) => {
      firebaseAvailable = false;
      console.error("Firebase save failed; local backups remain active:", error);
      notify();
    });
  }

  function initializeFirebase() {
    const sdk = global.firebase;
    if (!sdk || !Array.isArray(sdk.apps) || typeof sdk.initializeApp !== "function" || typeof sdk.database !== "function") {
      console.warn("Firebase SDK unavailable; using local storage.");
      return;
    }
    try {
      if (!sdk.apps.length) sdk.initializeApp(firebaseConfig);
      firebaseDb = sdk.database();
    } catch (error) {
      firebaseDb = null;
      console.error("Firebase initialization failed; using local storage:", error);
    }
  }

  function attachFirebaseListener() {
    if (!firebaseDb || firebaseListenerAttached) return;
    firebaseListenerAttached = true;
    firebaseDb.ref(FIREBASE_PATH).on("value", (snapshot) => {
      const remoteState = normalizeState(snapshot.val());
      if (!remoteState || localRevision > firebaseSyncedRevision) return;
      state = remoteState;
      persistLocal();
      notify();
    }, (error) => {
      firebaseAvailable = false;
      console.error("Firebase listener failed; local backups remain active:", error);
      notify();
    });
  }

  async function init() {
    initializeFirebase();
    baselineState = await loadBundledState();
    const localState = await loadLocalState(baselineState);
    state = localState || normalizeState(seedDemoData());

    if (firebaseDb) {
      let timeoutId;
      try {
        const snapshot = await Promise.race([
          firebaseDb.ref(FIREBASE_PATH).once("value"),
          new Promise((_, reject) => {
            timeoutId = setTimeout(() => reject(new Error("Firebase read timed out.")), 8000);
          })
        ]);
        const remoteState = normalizeState(snapshot.val());
        if (remoteState) {
          state = remoteState;
          firebaseAvailable = true;
          firebaseSyncedRevision = localRevision;
          persistLocal();
        } else {
          await firebaseDb.ref(FIREBASE_PATH).set(clone(state));
          firebaseAvailable = true;
          firebaseSyncedRevision = localRevision;
        }
        attachFirebaseListener();
      } catch (error) {
        firebaseAvailable = false;
        console.error("Firebase load failed; using local backups:", error);
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
      }
    }

    persistLocal();
    notify();
  }

  function getVisibleProjects() {
    if (isAdmin()) return state.projects;
    if (!projectScopeCode) return [];
    return state.projects.filter((project) => String(project.code).trim().toUpperCase() === projectScopeCode);
  }

  function getScopeProject() {
    const projects = getVisibleProjects();
    return projects.length === 1 ? projects[0] : null;
  }

  function getActiveProject() {
    const projects = getVisibleProjects();
    if (!projects.length) return null;
    if (!isAdmin()) return projects.length === 1 ? projects[0] : null;
    return projects.find((project) => project.id === state.activeProjectId) || projects[0];
  }

  function getState() {
    const projects = getVisibleProjects();
    const visibleIds = new Set(projects.map((project) => project.id));
    const copy = {
      activeProjectId: getActiveProject() ? getActiveProject().id : null,
      projects,
      shots: state.shots.filter((item) => visibleIds.has(item.projectId)),
      assets: state.assets.filter((item) => visibleIds.has(item.projectId)),
      tasks: state.tasks.filter((item) => visibleIds.has(item.projectId)),
      versions: state.versions.filter((item) => visibleIds.has(item.projectId)),
      notes: state.notes.filter((item) => visibleIds.has(item.projectId)),
      team: state.team
    };
    return clone(copy);
  }

  function isAdmin() {
    return currentRole === "admin" || currentRole === "superuser";
  }

  function isSuperuser() {
    return currentRole === "superuser";
  }

  function isGuest() {
    return currentRole === "guest";
  }

  async function verifySuperuserPassword(password) {
    if (!global.crypto || !global.crypto.subtle || !global.TextEncoder) {
      throw new Error("Secure password hashing is unavailable in this browser.");
    }

    const keyMaterial = await global.crypto.subtle.importKey(
      "raw",
      new global.TextEncoder().encode(String(password)),
      "PBKDF2",
      false,
      ["deriveBits"]
    );
    const derivedBits = await global.crypto.subtle.deriveBits({
      name: "PBKDF2",
      salt: SUPERUSER_PASSWORD_SALT,
      iterations: SUPERUSER_PASSWORD_ITERATIONS,
      hash: "SHA-256"
    }, keyMaterial, SUPERUSER_PASSWORD_HASH.length * 8);
    const candidate = new Uint8Array(derivedBits);
    let difference = 0;
    for (let i = 0; i < SUPERUSER_PASSWORD_HASH.length; i++) {
      difference |= candidate[i] ^ SUPERUSER_PASSWORD_HASH[i];
    }
    return difference === 0;
  }

  function hasProjectAccess() {
    return isAdmin() ? state.projects.length > 0 : getScopeProject() !== null;
  }

  function getProjectScopeCode() {
    return isAdmin() ? "" : projectScopeCode;
  }

  async function setRole(role, credential) {
    const nextRole = validRole(role);
    if (!nextRole) return false;

    if (nextRole === "superuser") {
      if (!(await verifySuperuserPassword(credential))) return false;
    } else if (nextRole === "admin") {
      const password = String.fromCharCode.apply(null, ADMIN_PWD_BYTES);
      if (credential !== password) return false;
    } else {
      const code = String(credential || "").trim().toUpperCase();
      const matches = state.projects.filter((project) => String(project.code).trim().toUpperCase() === code);
      if (!code || matches.length !== 1) return false;
      projectScopeCode = code;
      localStorage.setItem(PROJECT_CODE_KEY, code);
    }

    if (nextRole === "admin" || nextRole === "superuser") {
      projectScopeCode = "";
      localStorage.removeItem(PROJECT_CODE_KEY);
    }
    currentRole = nextRole;
    localStorage.setItem(ROLE_KEY, nextRole);
    if (nextRole === "superuser") {
      localStorage.setItem(SUPERUSER_AUTH_KEY, SUPERUSER_AUTH_VERSION);
    } else {
      localStorage.removeItem(SUPERUSER_AUTH_KEY);
    }
    notify();
    return true;
  }

  function canWrite() {
    return !isGuest() && hasProjectAccess();
  }

  function getActiveProjectId() {
    const project = getActiveProject();
    return project ? project.id : null;
  }

  function getCollection(name) {
    const activeProjectId = getActiveProjectId();
    const visibleProjectIds = new Set(getVisibleProjects().map((project) => project.id));
    return state[name].filter((item) =>
      visibleProjectIds.has(item.projectId) &&
      (!activeProjectId || item.projectId === activeProjectId)
    );
  }

  function getById(name, id) {
    return getCollection(name).find((item) => item.id === id) || null;
  }

  function createId(prefix) {
    return U.uid(prefix);
  }

  function updateRecord(name, id, patch) {
    if (!canWrite()) return false;
    const record = getById(name, id);
    if (!record) return false;
    const safePatch = Object.assign({}, patch);
    delete safePatch.id;
    delete safePatch.projectId;
    Object.assign(record, safePatch);
    persist();
    notify();
    return true;
  }

  function getShots() { return getCollection("shots"); }
  function getShot(id) { return getById("shots", id); }
  function getAssets() { return getCollection("assets"); }
  function getAsset(id) { return getById("assets", id); }
  function getTasks() { return getCollection("tasks"); }
  function getTask(id) { return getById("tasks", id); }
  function getVersions() { return getCollection("versions"); }
  function getVersion(id) { return getById("versions", id); }
  function getNotes() { return getCollection("notes"); }
  function getTeam() { return state.team; }
  function getMember(id) { return state.team.find((member) => member.id === id) || null; }

  function localDateStartISO(dateStr) {
    if (!dateStr) return new Date().toISOString();
    const d = new Date(`${dateStr}T00:00:00`);
    return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  }

  function recordStatusHistory(task, nextStatus, timestamp) {
    if (!task || !nextStatus) return;
    const at = timestamp || new Date().toISOString();
    if (!Array.isArray(task.statusHistory) || task.statusHistory.length === 0) {
      task.statusHistory = [{ status: task.status || nextStatus, at }];
    }
    const last = task.statusHistory[task.statusHistory.length - 1];
    if (!last || last.status !== nextStatus) {
      task.statusHistory.push({ status: nextStatus, at });
    }
  }

  function makeTask(data, projectId) {
    const startDate = (data && data.startDate) || U.todayISO();
    const initialStatus = (data && data.status) || "wtg";
    const task = Object.assign({
      id: createId("tsk"),
      projectId,
      entityType: "shot",
      entityId: "",
      step: "",
      name: "",
      status: initialStatus,
      assigneeId: "",
      priority: "normal",
      bidHours: 0,
      loggedHours: 0,
      startDate,
      endDate: U.addDaysISO(U.todayISO(), 7),
      statusHistory: [{ status: initialStatus, at: localDateStartISO(startDate) }]
    }, data, { projectId });
    if (!Array.isArray(task.statusHistory) || task.statusHistory.length === 0) {
      task.statusHistory = [{ status: task.status, at: localDateStartISO(task.startDate) }];
    }
    return task;
  }

  function normalizeDuplicateValue(value) {
    return String(value || "").trim().toLowerCase();
  }

  function getNamedEntities(entityType, projectId, entity) {
    const records = entityType === "asset" ? state.assets : state.shots;
    const code = normalizeDuplicateValue(entity.code);
    const sequence = normalizeDuplicateValue(entity.sequence);
    if (!code) return [];
    return records.filter((record) =>
      record.projectId === projectId &&
      normalizeDuplicateValue(record.code) === code &&
      (entityType === "asset" || normalizeDuplicateValue(record.sequence) === sequence)
    );
  }

  function findTaskConflict(entityType, projectId, entity, candidate) {
    const entityIds = new Set(getNamedEntities(entityType, projectId, entity).map((record) => record.id));
    const step = normalizeDuplicateValue(candidate.step);
    const name = normalizeDuplicateValue(candidate.name);
    if (!entityIds.size || (!step && !name)) return null;
    return state.tasks.find((task) =>
      task.projectId === projectId &&
      task.entityType === entityType &&
      entityIds.has(task.entityId) &&
      ((step && normalizeDuplicateValue(task.step) === step) ||
        (name && normalizeDuplicateValue(task.name) === name))
    ) || null;
  }

  function ensureTaskAvailable(entityType, projectId, entity, candidate) {
    const conflict = findTaskConflict(entityType, projectId, entity, candidate);
    if (!conflict) return;

    const candidateStep = normalizeDuplicateValue(candidate.step);
    const sameStep = Boolean(candidateStep) && normalizeDuplicateValue(conflict.step) === candidateStep;
    const reason = sameStep
      ? `pipeline step "${U.getDept(candidate.step).label}"`
      : `task name "${String(candidate.name || "").trim()}"`;
    const entityLabel = entityType === "asset" ? "asset" : "shot";
    const sequence = entityType === "shot" ? ` in sequence "${String(entity.sequence || "").trim()}"` : "";
    throw new Error(`Cannot add ${reason} to ${entityLabel} "${String(entity.code || "").trim()}"${sequence}: it already exists.`);
  }

  function ensureDefaultStepsAvailable(entityType, projectId, entity, defaultSteps) {
    defaultSteps.forEach((step) => {
      const department = U.getDept(step);
      ensureTaskAvailable(entityType, projectId, entity, {
        step: department.id,
        name: department.label
      });
    });
  }

  function createShotRecord(data, projectId) {
    const shotData = Object.assign({}, data);
    const defaultSteps = Array.from(new Set(
      (Array.isArray(shotData.defaultSteps) ? shotData.defaultSteps : [])
        .map((step) => normalizeDuplicateValue(step))
        .filter(Boolean)
    ));
    delete shotData.defaultSteps;
    const shot = Object.assign({
      id: shotData.id || createId("sh"),
      projectId,
      sequence: "SQ010",
      code: "SH010",
      status: "wtg",
      cutIn: 1001,
      cutOut: 1100,
      handleIn: 8,
      handleOut: 8,
      fps: getActiveProject() ? getActiveProject().fps : 24,
      priority: "normal",
      description: "",
      tags: [],
      assetIds: [],
      dueDate: U.addDaysISO(U.todayISO(), 14),
      thumbnail: ""
    }, shotData, { projectId });
    ensureDefaultStepsAvailable("shot", projectId, shot, defaultSteps);
    state.shots.push(shot);
    defaultSteps.forEach((step) => {
      const department = U.getDept(step);
      state.tasks.push(makeTask({
        entityType: "shot",
        entityId: shot.id,
        step,
        name: department.label,
        status: shot.status,
        priority: shot.priority,
        endDate: shot.dueDate
      }, projectId));
    });
    return shot;
  }

  function createShot(data) {
    if (!canWrite()) return false;
    const projectId = getActiveProjectId();
    if (!projectId) return false;
    const shot = createShotRecord(data || {}, projectId);
    persist();
    notify();
    return shot;
  }

  function importShotRows(rows) {
    if (!isAdmin()) throw new Error("Only Admin/Lead can import shots.");
    if (!Array.isArray(rows) || rows.length === 0) throw new Error("The CSV contains no shots to import.");
    const projectId = getActiveProjectId();
    if (!projectId) throw new Error("Select a project before importing shots.");

    const originalState = state;
    state = clone(state);
    const timestamp = new Date().toISOString();
    const result = { created: 0, updated: 0, tasksCreated: 0 };

    try {
      rows.forEach((row) => {
        if (!row || !String(row.code || "").trim()) throw new Error("Every imported shot must have a shot code.");
        const code = String(row.code).trim();
        const sequence = String(row.sequence || "SQ010").trim();
        const matches = state.shots.filter((shot) =>
          shot.projectId === projectId &&
          normalizeDuplicateValue(shot.sequence) === normalizeDuplicateValue(sequence) &&
          normalizeDuplicateValue(shot.code) === normalizeDuplicateValue(code)
        );
        if (matches.length > 1) throw new Error(`Shot code "${code}" matches multiple existing shots.`);

        const isNew = matches.length === 0;
        const baseStatus = row.status || (matches[0] && matches[0].status) || "wtg";
        const newShotData = {
          sequence,
          code,
          status: baseStatus,
          priority: row.priority || "normal",
          defaultSteps: U.DEPARTMENTS.map((department) => department.id)
        };
        ["description", "cutIn", "cutOut", "fps", "dueDate"].forEach((field) => {
          if (row[field] !== undefined) newShotData[field] = row[field];
        });
        const shot = isNew ? createShotRecord(newShotData, projectId) : matches[0];

        if (isNew) {
          result.created += 1;
        } else {
          result.updated += 1;
          shot.code = code;
          if (row.sequence) shot.sequence = row.sequence;
          if (row.description !== undefined) shot.description = row.description;
          if (row.cutIn !== undefined) shot.cutIn = row.cutIn;
          if (row.cutOut !== undefined) shot.cutOut = row.cutOut;
          if (row.fps !== undefined) shot.fps = row.fps;
          if (row.dueDate) shot.dueDate = row.dueDate;
          if (row.priority) shot.priority = row.priority;
          if (row.status) shot.status = row.status;
        }

        const shotTasks = () => state.tasks.filter((task) =>
          task.projectId === projectId && task.entityType === "shot" && task.entityId === shot.id
        );
        let currentTasks = shotTasks();
        if (!isNew && row.status) {
          currentTasks.forEach((task) => recordStatusHistory(task, row.status, timestamp));
          currentTasks.forEach((task) => { task.status = row.status; });
        }

        U.DEPARTMENTS.forEach((department) => {
          if (currentTasks.some((task) => task.step === department.id)) return;
          ensureTaskAvailable("shot", projectId, shot, {
            step: department.id,
            name: department.label
          });
          const task = makeTask({
            entityType: "shot",
            entityId: shot.id,
            step: department.id,
            name: department.label,
            status: baseStatus,
            priority: row.priority || shot.priority,
            endDate: shot.dueDate
          }, projectId);
          task.statusHistory = [{ status: task.status, at: timestamp }];
          state.tasks.push(task);
          result.tasksCreated += 1;
        });
        currentTasks = shotTasks();

        if (row.dueDate || row.priority) {
          currentTasks.forEach((task) => {
            if (row.dueDate) task.endDate = row.dueDate;
            if (row.priority) task.priority = row.priority;
          });
        }

        const importedSteps = row.stepStatuses || {};
        U.DEPARTMENTS.forEach((department) => {
          const nextStatus = importedSteps[department.id];
          if (!nextStatus) return;
          const task = currentTasks.find((item) => item.step === department.id);
          if (!task) return;
          if (isNew) {
            task.status = nextStatus;
            task.statusHistory = [{ status: nextStatus, at: timestamp }];
          } else {
            recordStatusHistory(task, nextStatus, timestamp);
            task.status = nextStatus;
          }
        });

        if (!row.status && Object.keys(importedSteps).length > 0) {
          shot.status = computeShotStatusFromTasks(currentTasks, shot.status);
        }
      });
    } catch (error) {
      state = originalState;
      throw error;
    }

    persist();
    notify();
    return result;
  }

  function batchCreateShots(options) {
    if (!canWrite()) return [];
    const projectId = getActiveProjectId();
    if (!projectId) return [];
    const count = Math.max(0, Math.min(50, Math.floor(Number(options.count) || 0)));
    if (!count) return [];
    const created = [];
    const originalState = state;
    state = clone(state);
    try {
      for (let index = 0; index < count; index += 1) {
        const number = Number(options.startNum || 0) + index * Number(options.stepNum || 1);
        created.push(createShotRecord({
          sequence: options.sequence,
          code: `${options.prefix || "SH"}${String(number).padStart(3, "0")}`,
          cutIn: options.cutIn,
          cutOut: options.cutOut,
          defaultSteps: options.defaultSteps
        }, projectId));
      }
    } catch (error) {
      state = originalState;
      throw error;
    }
    if (created.length) {
      persist();
      notify();
    }
    return created;
  }

  function createAsset(data) {
    if (!canWrite()) return false;
    const projectId = getActiveProjectId();
    if (!projectId) return false;
    const assetData = Object.assign({}, data);
    const defaultSteps = Array.from(new Set(
      (Array.isArray(assetData.defaultSteps) ? assetData.defaultSteps : [])
        .map((step) => normalizeDuplicateValue(step))
        .filter(Boolean)
    ));
    delete assetData.defaultSteps;
    const asset = Object.assign({
      id: createId("ast"),
      projectId,
      code: "AST_Untitled",
      type: "Character",
      status: "wtg",
      description: "",
      thumbnail: ""
    }, assetData, { projectId });
    ensureDefaultStepsAvailable("asset", projectId, asset, defaultSteps);
    state.assets.push(asset);
    defaultSteps.forEach((step) => {
      const department = U.getDept(step);
      state.tasks.push(makeTask({
        entityType: "asset",
        entityId: asset.id,
        step,
        name: department.label
      }, projectId));
    });
    persist();
    notify();
    return asset;
  }

  function computeShotStatusFromTasks(tasks, fallbackStatus) {
    if (!tasks || tasks.length === 0) return fallbackStatus;
    const active = tasks.filter((t) => t.status !== "omt");
    if (active.length === 0) return "omt";
    const statuses = active.map((t) => t.status);
    if (statuses.includes("rtk")) return "rtk";
    if (statuses.includes("rev")) return "rev";
    if (statuses.includes("ip")) return "ip";
    if (statuses.every((s) => s === "fin")) return "fin";
    if (statuses.every((s) => s === "apr" || s === "fin")) return "apr";
    if (statuses.some((s) => s === "apr" || s === "fin")) return "ip";
    if (statuses.includes("rdy")) return "rdy";
    return "wtg";
  }

  function getPipelineOrder(entityType) {
    return entityType === "asset"
      ? U.ASSET_STEPS.map((d) => d.id)
      : U.DEPARTMENTS.map((d) => d.id);
  }

  function advanceNextStepToReady(task) {
    if (!task || !task.entityId || !task.step) return;
    if (task.status !== "apr" && task.status !== "fin") return;
    const order = getPipelineOrder(task.entityType);
    const idx = order.indexOf(task.step);
    if (idx === -1) return;

    const entityTasks = state.tasks.filter(
      (t) => t.entityType === task.entityType && t.entityId === task.entityId && t.status !== "omt"
    );
    const currentStepTasks = entityTasks.filter((t) => t.step === task.step);
    if (!currentStepTasks.length || !currentStepTasks.every((t) => t.status === "apr" || t.status === "fin")) {
      return;
    }

    const promoteStep = (stepId) => {
      const tasksForStep = entityTasks.filter((t) => t.step === stepId);
      if (!tasksForStep.length) return false;
      tasksForStep.forEach((nextTask) => {
        if (nextTask.status === "wtg") {
          recordStatusHistory(nextTask, "rdy");
          nextTask.status = "rdy";
        }
      });
      return true;
    };

    if (task.entityType === "shot" && task.step === "anim") {
      promoteStep("fx");
      const lightingIdx = order.indexOf("lighting");
      for (let nextIdx = lightingIdx; nextIdx < order.length; nextIdx += 1) {
        if (promoteStep(order[nextIdx])) break;
      }
      return;
    }

    for (let nextIdx = idx + 1; nextIdx < order.length; nextIdx += 1) {
      if (promoteStep(order[nextIdx])) break;
    }
  }

  function syncNewTaskReadyFromPrevStep(task) {
    if (!task || !task.entityId || !task.step || task.status !== "wtg") return;
    const order = getPipelineOrder(task.entityType);
    const idx = order.indexOf(task.step);
    if (idx <= 0) return;

    const entityTasks = state.tasks.filter(
      (t) => t.entityType === task.entityType && t.entityId === task.entityId && t.status !== "omt"
    );
    if (task.entityType === "shot" && task.step === "lighting") {
      const animTasks = entityTasks.filter((t) => t.step === "anim");
      if (animTasks.length > 0 && animTasks.every((t) => t.status === "apr" || t.status === "fin")) {
        recordStatusHistory(task, "rdy");
        task.status = "rdy";
        return;
      }
    }
    for (let prevIdx = idx - 1; prevIdx >= 0; prevIdx -= 1) {
      const prevStepTasks = entityTasks.filter((t) => t.step === order[prevIdx]);
      if (prevStepTasks.length > 0) {
        if (prevStepTasks.every((t) => t.status === "apr" || t.status === "fin")) {
          recordStatusHistory(task, "rdy");
          task.status = "rdy";
        }
        break;
      }
    }
  }

  function syncShotFromTasks(shotId, options) {
    const shot = getShot(shotId);
    if (!shot) return;
    const shotTasks = state.tasks.filter((t) => t.entityType === "shot" && t.entityId === shotId);
    if (options.syncStatus && shotTasks.length > 0) {
      shot.status = computeShotStatusFromTasks(shotTasks, shot.status);
    }
    if (options.syncDueDate) {
      const endDates = shotTasks.map((t) => t.endDate).filter(Boolean).sort();
      if (endDates.length > 0) {
        shot.dueDate = endDates[endDates.length - 1];
      }
    }
  }

  function createTask(data) {
    if (!canWrite()) return false;
    const projectId = getActiveProjectId();
    if (!projectId || !data || !data.entityId) return false;
    const parent = data.entityType === "asset" ? getAsset(data.entityId) : getShot(data.entityId);
    if (!parent) return false;
    ensureTaskAvailable(data.entityType === "asset" ? "asset" : "shot", projectId, parent, data);
    const task = makeTask(data, projectId);
    state.tasks.push(task);
    syncNewTaskReadyFromPrevStep(task);
    advanceNextStepToReady(task);
    if (task.entityType === "shot" && task.entityId) {
      syncShotFromTasks(task.entityId, {
        syncStatus: true,
        syncDueDate: Boolean(task.endDate)
      });
    }
    persist();
    notify();
    return task;
  }

  function createVersion(data) {
    if (!canWrite()) return false;
    const projectId = getActiveProjectId();
    if (!projectId || !data || !data.entityId) return false;
    const entity = data.entityType === "asset" ? getAsset(data.entityId) : getShot(data.entityId);
    if (!entity) return false;
    const version = Object.assign({
      id: createId("ver"),
      projectId,
      entityType: data.entityType,
      entityId: data.entityId,
      taskId: "",
      code: "version_v001",
      authorId: "",
      status: "rev",
      frameStart: 1001,
      frameEnd: 1100,
      description: "",
      mediaUrl: "",
      mediaType: "",
      mediaKey: "",
      mediaStoragePath: "",
      mediaStorageProvider: "",
      thumbnail: "",
      createdAt: new Date().toISOString()
    }, data, { projectId });
    state.versions.push(version);

    const entityTasks = state.tasks.filter((task) =>
      task.projectId === projectId && task.entityType === version.entityType && task.entityId === version.entityId
    );
    const defaultStep = version.entityType === "asset" ? "lookdev" : "comp";
    const reviewTask = entityTasks.find((task) => task.id === version.taskId) ||
      entityTasks.find((task) => task.step === defaultStep);
    if (reviewTask) {
      recordStatusHistory(reviewTask, version.status, version.createdAt);
      reviewTask.status = version.status;
      version.taskId = reviewTask.id;
    }

    entity.status = version.status;
    persist();
    notify();
    return version;
  }

  function createNote(data) {
    if (!canWrite() || !data) return false;
    const projectId = getActiveProjectId();
    if (!projectId) return false;
    const note = Object.assign({
      id: createId("note"),
      projectId,
      entityType: "",
      entityId: "",
      versionId: "",
      authorId: "",
      frame: null,
      text: "",
      sketchData: "",
      createdAt: new Date().toISOString()
    }, data, { projectId });
    state.notes.push(note);
    persist();
    notify();
    return note;
  }

  function entityLabel(entityType, entityId) {
    const entity = entityType === "shot" ? getShot(entityId)
      : entityType === "asset" ? getAsset(entityId)
        : entityType === "task" ? getTask(entityId) : null;
    if (!entity) return "Unknown entity";
    if (entityType === "shot") return `${entity.sequence || ""} ${entity.code || ""}`.trim();
    if (entityType === "asset") return entity.code || "Asset";
    return entity.name || "Task";
  }

  function removeRecord(name, id) {
    if (!canWrite() || !getById(name, id)) return false;
    state[name] = state[name].filter((item) => item.id !== id);
    persist();
    notify();
    return true;
  }

  function deleteShot(id) {
    if (!canWrite() || !getShot(id)) return false;
    state.shots = state.shots.filter((shot) => shot.id !== id);
    state.tasks = state.tasks.filter((task) => !(task.entityType === "shot" && task.entityId === id));
    state.versions = state.versions.filter((version) => !(version.entityType === "shot" && version.entityId === id));
    state.notes = state.notes.filter((note) => !(note.entityType === "shot" && note.entityId === id));
    persist();
    notify();
    return true;
  }

  function deleteAsset(id) {
    if (!canWrite() || !getAsset(id)) return false;
    state.assets = state.assets.filter((asset) => asset.id !== id);
    state.shots.forEach((shot) => {
      shot.assetIds = (shot.assetIds || []).filter((assetId) => assetId !== id);
    });
    state.tasks = state.tasks.filter((task) => !(task.entityType === "asset" && task.entityId === id));
    state.versions = state.versions.filter((version) => !(version.entityType === "asset" && version.entityId === id));
    state.notes = state.notes.filter((note) => !(note.entityType === "asset" && note.entityId === id));
    persist();
    notify();
    return true;
  }

  function deleteTask(id) {
    const task = getTask(id);
    if (!canWrite() || !task) return false;
    state.tasks = state.tasks.filter((item) => item.id !== id);
    if (task.entityType === "shot" && task.entityId) {
      syncShotFromTasks(task.entityId, { syncStatus: true, syncDueDate: false });
    }
    persist();
    notify();
    return true;
  }

  function updateShot(id, patch) {
    if (!canWrite()) return false;
    const shot = getShot(id);
    if (!shot) return false;
    const safePatch = Object.assign({}, patch);
    delete safePatch.id;
    delete safePatch.projectId;
    if (Object.prototype.hasOwnProperty.call(safePatch, "status")) {
      state.tasks
        .filter((task) => task.entityType === "shot" && task.entityId === id)
        .forEach((task) => recordStatusHistory(task, safePatch.status));
    }
    Object.assign(shot, safePatch);

    const shotTasks = state.tasks.filter((t) => t.entityType === "shot" && t.entityId === id);
    if (Object.prototype.hasOwnProperty.call(safePatch, "status")) {
      shotTasks.forEach((task) => {
        task.status = shot.status;
      });
    }
    if (Object.prototype.hasOwnProperty.call(safePatch, "dueDate") && safePatch.dueDate) {
      shotTasks.forEach((task) => {
        task.endDate = shot.dueDate;
        if (task.startDate && task.startDate > shot.dueDate) {
          task.startDate = shot.dueDate;
        }
      });
    }
    if (Object.prototype.hasOwnProperty.call(safePatch, "priority") && safePatch.priority) {
      shotTasks.forEach((task) => { task.priority = shot.priority; });
    }

    persist();
    notify();
    return true;
  }

  function updateAsset(id, patch) { return updateRecord("assets", id, patch); }

  function updateTask(id, patch) {
    if (!canWrite()) return false;
    if (!isAdmin() && patch && Object.prototype.hasOwnProperty.call(patch, "assigneeId")) return false;
    const task = getTask(id);
    if (!task) return false;
    const safePatch = Object.assign({}, patch);
    delete safePatch.id;
    delete safePatch.projectId;
    if (Object.prototype.hasOwnProperty.call(safePatch, "status")) {
      recordStatusHistory(task, safePatch.status);
    }
    Object.assign(task, safePatch);

    if (Object.prototype.hasOwnProperty.call(safePatch, "status")) {
      advanceNextStepToReady(task);
    }

    if (task.entityType === "shot" && task.entityId) {
      syncShotFromTasks(task.entityId, {
        syncStatus: Object.prototype.hasOwnProperty.call(safePatch, "status"),
        syncDueDate: Object.prototype.hasOwnProperty.call(safePatch, "endDate")
      });
    }

    persist();
    notify();
    return true;
  }

  function updateVersion(id, patch) {
    if (!isAdmin()) return false;
    return updateRecord("versions", id, patch);
  }

  function deleteVersion(id) {
    if (!isAdmin()) return false;
    const version = getVersion(id);
    if (!version) return false;
    if (version.mediaStorageProvider === "r2" || U.isR2MediaPath(version.mediaStoragePath)) {
      U.toast("R2-backed version deletion is disabled in the app. Manage its media manually in Cloudflare R2.", "error");
      return false;
    }
    state.versions = state.versions.filter((version) => version.id !== id);
    state.notes = state.notes.filter((note) => note.versionId !== id);
    if (version.mediaKey) {
      U.deleteStoredVideo(version.mediaKey).catch((error) => {
        console.error("Could not remove the deleted version's saved video:", error);
      });
    }
    if (version.mediaStoragePath) {
      U.deleteCloudMedia(version.mediaStoragePath, version.mediaStorageProvider).catch((error) => {
        console.error("Could not remove the deleted version's cloud media:", error);
      });
    }
    persist();
    notify();
    return true;
  }

  function setActiveProject(id) {
    if (!isAdmin() && !getVisibleProjects().some((project) => project.id === id)) return false;
    if (!getVisibleProjects().some((project) => project.id === id)) return false;
    state.activeProjectId = id;
    persist();
    notify();
    return true;
  }

  function createProject(data) {
    if (!isAdmin()) return false;
    const project = Object.assign({
      id: createId("proj"),
      name: "Untitled",
      code: "PRJ",
      fps: 24,
      resolution: "1920x1080",
      startDate: U.todayISO(),
      endDate: U.addDaysISO(U.todayISO(), 30)
    }, data);
    if (state.projects.some((item) => String(item.code).toUpperCase() === String(project.code).toUpperCase())) return false;
    state.projects.push(project);
    state.activeProjectId = project.id;
    persist();
    notify();
    return project;
  }

  function deleteProject(id) {
    if (!isSuperuser() || state.projects.length <= 1 || !state.projects.some((project) => project.id === id)) return false;
    const projectVersions = state.versions.filter((version) => version.projectId === id);
    if (projectVersions.some((version) =>
      version.mediaStorageProvider === "r2" || U.isR2MediaPath(version.mediaStoragePath)
    )) {
      U.toast("Project deletion is disabled while it contains R2 media. Manage its media manually in Cloudflare R2.", "error");
      return false;
    }
    state.projects = state.projects.filter((project) => project.id !== id);
    ["shots", "assets", "tasks", "versions", "notes"].forEach((name) => {
      state[name] = state[name].filter((item) => item.projectId !== id);
    });
    projectVersions.forEach((version) => {
      if (version.mediaKey) {
        U.deleteStoredVideo(version.mediaKey).catch((error) => {
          console.error("Could not remove a deleted project's saved video:", error);
        });
      }
      if (version.mediaStoragePath) {
        U.deleteCloudMedia(version.mediaStoragePath, version.mediaStorageProvider).catch((error) => {
          console.error("Could not remove a deleted project's cloud media:", error);
        });
      }
    });
    if (state.activeProjectId === id) state.activeProjectId = state.projects[0].id;
    persist();
    notify();
    return true;
  }

  function addMember(data) {
    if (!isAdmin()) return false;
    const member = Object.assign({
      id: createId("usr"),
      name: "New Artist",
      role: "",
      department: "comp",
      email: "",
      capacityHours: 40,
      accessRole: "artist"
    }, data);
    state.team.push(member);
    persist();
    notify();
    return member;
  }

  function updateMember(id, patch) {
    if (!isAdmin()) return false;
    const member = getMember(id);
    if (!member) return false;
    Object.assign(member, patch, { id });
    persist();
    notify();
    return true;
  }

  function removeMember(id) {
    if (!isAdmin() || !getMember(id)) return false;
    state.team = state.team.filter((member) => member.id !== id);
    state.tasks.forEach((task) => {
      if (task.assigneeId === id) task.assigneeId = "";
    });
    persist();
    notify();
    return true;
  }

  function exportAllJSON() {
    return JSON.stringify(getState(), null, 2);
  }

  function importAllJSON(input) {
    if (!isAdmin()) return false;
    const parsed = typeof input === "string" ? JSON.parse(input) : input;
    const imported = normalizeState(parsed);
    if (!imported) throw new Error("The selected file is not a valid tracker database.");
    state = imported;
    persist();
    notify();
    return true;
  }

  function resetToDemo() {
    if (!isAdmin()) return false;
    state = clone(baselineState || normalizeState(seedDemoData()));
    persist();
    notify();
    return true;
  }

  global.Tracker = global.Tracker || {};
  global.Tracker.Store = {
    subscribe,
    init,
    getState,
    getActiveProject,
    setActiveProject,
    createProject,
    deleteProject,
    persist,
    getRole: () => currentRole,
    setRole,
    isAdmin,
    isSuperuser,
    isGuest,
    hasProjectAccess,
    getProjectScopeCode,
    isFirebaseBacked: () => firebaseAvailable,
    isServerBacked: () => serverAvailable,
    getShots,
    getShot,
    createShot,
    importShotRows,
    batchCreateShots,
    updateShot,
    deleteShot,
    getAssets,
    getAsset,
    createAsset,
    updateAsset,
    deleteAsset,
    getTasks,
    getTask,
    createTask,
    updateTask,
    deleteTask,
    getVersions,
    getVersion,
    createVersion,
    updateVersion,
    deleteVersion,
    getNotes,
    createNote,
    getTeam,
    getMember,
    addMember,
    updateMember,
    removeMember,
    entityLabel,
    exportAllJSON,
    importAllJSON,
    resetToDemo
  };
})(window);
