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

  function makeTask(data, projectId) {
    const task = Object.assign({
      id: createId("tsk"),
      projectId,
      entityType: "shot",
      entityId: "",
      step: "",
      name: "",
      status: "wtg",
      assigneeId: "",
      priority: "normal",
      bidHours: 0,
      loggedHours: 0,
      startDate: U.todayISO(),
      endDate: U.addDaysISO(U.todayISO(), 7)
    }, data, { projectId });
    return task;
  }

  function createShotRecord(data, projectId) {
    const shotData = Object.assign({}, data);
    const defaultSteps = Array.isArray(shotData.defaultSteps) ? shotData.defaultSteps : [];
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
    state.shots.push(shot);
    defaultSteps.forEach((step) => {
      const department = U.getDept(step);
      state.tasks.push(makeTask({
        entityType: "shot",
        entityId: shot.id,
        step,
        name: department.label,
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

  function batchCreateShots(options) {
    if (!canWrite()) return [];
    const projectId = getActiveProjectId();
    if (!projectId) return [];
    const count = Math.max(0, Math.min(50, Math.floor(Number(options.count) || 0)));
    const created = [];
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
    const defaultSteps = Array.isArray(assetData.defaultSteps) ? assetData.defaultSteps : [];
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

  function createTask(data) {
    if (!canWrite()) return false;
    const projectId = getActiveProjectId();
    if (!projectId || !data || !data.entityId) return false;
    const parent = data.entityType === "asset" ? getAsset(data.entityId) : getShot(data.entityId);
    if (!parent) return false;
    const task = makeTask(data, projectId);
    state.tasks.push(task);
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
      thumbnail: "",
      createdAt: new Date().toISOString()
    }, data, { projectId });
    state.versions.push(version);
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

  function deleteTask(id) { return removeRecord("tasks", id); }
  function updateShot(id, patch) { return updateRecord("shots", id, patch); }
  function updateAsset(id, patch) { return updateRecord("assets", id, patch); }
  function updateTask(id, patch) { return updateRecord("tasks", id, patch); }

  function updateVersion(id, patch) {
    if (!isAdmin()) return false;
    return updateRecord("versions", id, patch);
  }

  function deleteVersion(id) {
    if (!isAdmin()) return false;
    const version = getVersion(id);
    if (!version) return false;
    state.versions = state.versions.filter((version) => version.id !== id);
    state.notes = state.notes.filter((note) => note.versionId !== id);
    if (version.mediaKey) {
      U.deleteStoredVideo(version.mediaKey).catch((error) => {
        console.error("Could not remove the deleted version's saved video:", error);
      });
    }
    if (version.mediaStoragePath) {
      U.deleteCloudMedia(version.mediaStoragePath).catch((error) => {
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
        U.deleteCloudMedia(version.mediaStoragePath).catch((error) => {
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
