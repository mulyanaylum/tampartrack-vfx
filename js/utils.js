(function (global) {
  "use strict";

  const STATUSES = [
    { code: "wtg", label: "Waiting", full: "Waiting to Start", color: "#525b6c" },
    { code: "rdy", label: "Ready", full: "Ready to Start", color: "#64748b" },
    { code: "ip",  label: "In Progress", full: "In Progress", color: "#2563eb" },
    { code: "rev", label: "Pending Rev", full: "Pending Review", color: "#d97706" },
    { code: "rtk", label: "Retake", full: "Retake / Fix", color: "#dc2626" },
    { code: "apr", label: "Approved", full: "Approved", color: "#059669" },
    { code: "fin", label: "Final", full: "Final / Delivered", color: "#10b981" },
    { code: "omt", label: "Omit", full: "Omitted", color: "#374151" }
  ];

  const DEPARTMENTS = [
    { id: "matchmove", label: "Matchmove", short: "MMV", color: "#0ea5e9" },
    { id: "layout",    label: "Layout",    short: "LAY", color: "#6366f1" },
    { id: "anim",      label: "Animation", short: "ANM", color: "#8b5cf6" },
    { id: "fx",        label: "FX / Sim",  short: "FX",  color: "#f97316" },
    { id: "lighting",  label: "Lighting",  short: "LGT", color: "#eab308" },
    { id: "cleanup",   label: "CleanUp & Roto", short: "CLN", color: "#14b8a6" },
    { id: "comp",      label: "Comp",      short: "CMP", color: "#10b981" }
  ];

  const ASSET_STEPS = [
    { id: "model",   label: "Modeling", short: "MOD", color: "#3b82f6" },
    { id: "rig",     label: "Rigging",  short: "RIG", color: "#a855f7" },
    { id: "lookdev", label: "Lookdev",  short: "LKD", color: "#ec4899" }
  ];

  const ASSET_TYPES = ["Character", "Prop", "Environment", "FX Rig", "Matte Painting"];

  const PRIORITIES = [
    { id: "urgent", label: "Urgent" },
    { id: "high",   label: "High" },
    { id: "normal", label: "Normal" },
    { id: "low",    label: "Low" }
  ];

  const R2_MAX_UPLOAD_BYTES = 25 * 1000 * 1000;
  const R2_MAX_UPLOAD_MB = 25;
  const R2_MEDIA_TYPE = "video/mp4";
  const R2_UPLOAD_WORKER_URL = "https://tampartrack-r2-upload.mulyannuarsa.workers.dev";
  const R2_DELETE_DISABLED_MESSAGE = "Cloudflare R2 deletion is disabled. Remove this media manually from the R2 bucket.";

  function uid(prefix) {
    return (prefix || "id") + "_" + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  }

  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getStatus(code) {
    return STATUSES.find((s) => s.code === code) || STATUSES[0];
  }

  function getDept(id) {
    return DEPARTMENTS.concat(ASSET_STEPS).find((d) => d.id === id) || { id, label: id, short: (id || "?").slice(0, 3).toUpperCase(), color: "#64748b" };
  }

  function frameCount(cutIn, cutOut) {
    const a = Number(cutIn) || 0;
    const b = Number(cutOut) || 0;
    return b >= a ? b - a + 1 : 0;
  }

  function framesToTimecode(frames, fps) {
    const f = Math.max(0, Number(frames) || 0);
    const rate = Number(fps) || 24;
    const secs = f / rate;
    return secs.toFixed(2) + "s";
  }

  function formatDate(iso) {
    if (!iso) return "—";
    const d = new Date(iso + (iso.length === 10 ? "T00:00:00" : ""));
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  function relativeTime(iso) {
    if (!iso) return "";
    const diff = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return mins + "m ago";
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return hrs + "h ago";
    const days = Math.floor(hrs / 24);
    return days + "d ago";
  }

  function toLocalISO(d) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function todayISO() {
    return toLocalISO(new Date());
  }

  function addDaysISO(baseIso, days) {
    const d = new Date((baseIso || todayISO()) + "T00:00:00");
    d.setDate(d.getDate() + days);
    return toLocalISO(d);
  }

  function initials(name) {
    if (!name) return "?";
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join("");
  }

  function avatarColor(name) {
    const palette = ["#2563eb", "#7c3aed", "#059669", "#d97706", "#db2777", "#0891b2", "#4f46e5"];
    let hash = 0;
    for (let i = 0; i < (name || "").length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    return palette[Math.abs(hash) % palette.length];
  }

  function renderStatusSelect(currentCode, attrs) {
    const opts = STATUSES.map((s) =>
      `<option value="${s.code}" ${s.code === currentCode ? "selected" : ""}>${esc(s.label)}</option>`
    ).join("");
    return `<select class="status-select st-${esc(currentCode || "wtg")}" ${attrs || ""}>${opts}</select>`;
  }

  function renderStatusPill(code) {
    const s = getStatus(code);
    return `<span class="status-pill st-${esc(s.code)}" title="${esc(s.full)}">${esc(s.label)}</span>`;
  }

  // Generate crisp procedural VFX frame / slate thumbnail data URL when no custom image is uploaded
  const _thumbCache = {};
  function generateSlateThumb(code, subtitle, hueSeed) {
    const key = code + "|" + subtitle + "|" + (hueSeed || 0);
    if (_thumbCache[key]) return _thumbCache[key];

    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 180;
    const ctx = canvas.getContext("2d");

    let h = 210;
    const sStr = String(code || "VFX") + String(hueSeed || "");
    for (let i = 0; i < sStr.length; i++) h = (h * 31 + sStr.charCodeAt(i)) % 360;

    const grad = ctx.createLinearGradient(0, 0, 320, 180);
    grad.addColorStop(0, `hsl(${h}, 42%, 18%)`);
    grad.addColorStop(0.55, `hsl(${(h + 35) % 360}, 35%, 12%)`);
    grad.addColorStop(1, "#0a0c10");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 320, 180);

    // Subtle film/aspect frame guides
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1;
    ctx.strokeRect(14, 14, 292, 152);

    // Crosshair center
    ctx.beginPath();
    ctx.moveTo(154, 90); ctx.lineTo(166, 90);
    ctx.moveTo(160, 84); ctx.lineTo(160, 96);
    ctx.stroke();

    // Horizon / plate hint
    ctx.fillStyle = `hsla(${(h + 20) % 360}, 65%, 58%, 0.16)`;
    ctx.beginPath();
    ctx.arc(235, 65, 42, 0, Math.PI * 2);
    ctx.fill();

    // Slate header bar
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(14, 132, 292, 34);

    ctx.fillStyle = "#f1f5f9";
    ctx.font = "bold 18px monospace";
    ctx.fillText(String(code || "SHOT").slice(0, 18), 22, 154);

    if (subtitle) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "11px monospace";
      ctx.fillText(String(subtitle).slice(0, 26), 22, 32);
    }

    const url = canvas.toDataURL("image/png");
    _thumbCache[key] = url;
    return url;
  }

  function toast(message, type) {
    const stack = document.getElementById("toastStack");
    if (!stack) return;
    const el = document.createElement("div");
    el.className = "toast " + (type || "");
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.2s";
      setTimeout(() => el.remove(), 220);
    }, 2800);
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType || "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function csvEscape(val) {
    const s = val === null || val === undefined ? "" : String(val);
    if (/[",\n\r]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function readImageFileAsDataUrl(file, maxWidth) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        if (!file.type.startsWith("image/")) {
          resolve(reader.result);
          return;
        }
        const img = new Image();
        img.onload = () => {
          const targetW = Math.min(maxWidth || 640, img.width);
          const scale = targetW / img.width;
          const canvas = document.createElement("canvas");
          canvas.width = targetW;
          canvas.height = Math.round(img.height * scale);
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.84));
        };
        img.onerror = () => resolve(reader.result);
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function openVideoDatabase() {
    return new Promise((resolve, reject) => {
      if (!global.indexedDB) {
        reject(new Error("Browser video storage is unavailable. Open the tracker through its local server and try again."));
        return;
      }

      const request = global.indexedDB.open("tampartrack-media", 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("videos")) {
          db.createObjectStore("videos");
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not open browser video storage."));
      request.onblocked = () => reject(new Error("Browser video storage is blocked by another tracker tab."));
    });
  }

  function storeVideoFile(file) {
    const key = uid("video");
    return openVideoDatabase().then((db) => new Promise((resolve, reject) => {
      let settled = false;
      const fail = (error) => {
        if (settled) return;
        settled = true;
        db.close();
        reject(error);
      };

      let transaction;
      try {
        transaction = db.transaction("videos", "readwrite");
        transaction.objectStore("videos").put(file, key);
      } catch (error) {
        fail(error);
        return;
      }
      transaction.oncomplete = () => {
        if (settled) return;
        settled = true;
        db.close();
        resolve(key);
      };
      transaction.onerror = () => fail(transaction.error || new Error("Could not save the uploaded video."));
      transaction.onabort = () => fail(transaction.error || new Error("Saving the uploaded video was aborted."));
    }));
  }

  function getStoredVideo(key) {
    return openVideoDatabase().then((db) => new Promise((resolve, reject) => {
      let transaction;
      let request;
      try {
        transaction = db.transaction("videos", "readonly");
        request = transaction.objectStore("videos").get(key);
      } catch (error) {
        db.close();
        reject(error);
        return;
      }
      request.onsuccess = () => {
        db.close();
        resolve(request.result || null);
      };
      request.onerror = () => {
        db.close();
        reject(request.error || new Error("Could not load the saved video."));
      };
      transaction.onabort = () => {
        db.close();
        reject(transaction.error || new Error("Loading the saved video was aborted."));
      };
    }));
  }

  function deleteStoredVideo(key) {
    if (!key) return Promise.resolve();
    return openVideoDatabase().then((db) => new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = db.transaction("videos", "readwrite");
        transaction.objectStore("videos").delete(key);
      } catch (error) {
        db.close();
        reject(error);
        return;
      }
      transaction.oncomplete = () => {
        db.close();
        resolve();
      };
      transaction.onerror = () => {
        db.close();
        reject(transaction.error || new Error("Could not remove the saved video."));
      };
      transaction.onabort = () => {
        db.close();
        reject(transaction.error || new Error("Removing the saved video was aborted."));
      };
    }));
  }

  function uploadMediaFile(file, path, onProgress) {
    try {
      validateR2MediaUpload(file, path);
    } catch (error) {
      return Promise.reject(error);
    }

    if (typeof onProgress === "function") {
      onProgress(0);
    }

    const uploadUrl = new URL(R2_UPLOAD_WORKER_URL);
    uploadUrl.searchParams.set("key", path);

    return new Promise((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open("PUT", uploadUrl.toString());
      request.setRequestHeader("Content-Type", R2_MEDIA_TYPE);
      request.upload.addEventListener("progress", (event) => {
        if (typeof onProgress === "function" && event.lengthComputable) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      });
      request.addEventListener("load", () => {
        let response = {};
        try {
          response = JSON.parse(request.responseText || "{}");
        } catch (error) {
          reject(new Error("Cloudflare Worker returned an invalid upload response."));
          return;
        }

        if (request.status < 200 || request.status >= 300) {
          reject(new Error(response.error || `Cloudflare R2 upload failed (HTTP ${request.status}).`));
          return;
        }
        if (response.objectKey !== path || typeof response.publicUrl !== "string") {
          reject(new Error("Cloudflare Worker returned an incomplete or mismatched upload response."));
          return;
        }

        let mediaUrl;
        try {
          mediaUrl = new URL(response.publicUrl);
        } catch (error) {
          reject(new Error("Cloudflare Worker returned an invalid public media URL."));
          return;
        }
        if (mediaUrl.protocol !== "https:") {
          reject(new Error("Cloudflare Worker returned a non-HTTPS media URL."));
          return;
        }

        if (typeof onProgress === "function") onProgress(100);
        resolve({ path: response.objectKey, url: response.publicUrl });
      });
      request.addEventListener("error", () => {
        reject(new Error("Could not connect to the Cloudflare upload Worker. Check its CORS and R2 bucket binding."));
      });
      request.addEventListener("abort", () => {
        reject(new Error("Cloudflare R2 upload was cancelled."));
      });
      request.send(file);
    });
  }

  function isR2MediaPath(path) {
    return typeof path === "string" && /^[A-Za-z0-9_-]{1,80}\/versions\/media_[A-Za-z0-9_-]{1,80}$/.test(path);
  }

  function validateR2MediaUpload(file, path) {
    if (!file) throw new Error("Choose an MP4 video to upload.");
    if (!isR2MediaPath(path)) {
      throw new Error("Media must use the project versions path format.");
    }
    if (file.type !== R2_MEDIA_TYPE) {
      throw new Error("Only video/mp4 files are supported.");
    }
    if (!Number.isSafeInteger(file.size) || file.size <= 0 || file.size > R2_MAX_UPLOAD_BYTES) {
      throw new Error(`Choose an MP4 larger than 0 bytes and no larger than ${R2_MAX_UPLOAD_MB} MB.`);
    }
    return true;
  }

  function deleteCloudMedia(path, provider) {
    if (!path) return Promise.resolve();
    if (provider === "r2" || isR2MediaPath(path)) {
      return Promise.reject(new Error(R2_DELETE_DISABLED_MESSAGE));
    }

    const sdk = global.firebase;
    if (!sdk || !Array.isArray(sdk.apps) || !sdk.apps.length || typeof sdk.storage !== "function") {
      return Promise.reject(new Error("Firebase Storage is unavailable; the uploaded file could not be removed."));
    }
    try {
      return sdk.storage().ref(path).delete();
    } catch (error) {
      return Promise.reject(error);
    }
  }

  global.Tracker = global.Tracker || {};
  global.Tracker.Utils = {
    STATUSES,
    DEPARTMENTS,
    ASSET_STEPS,
    ASSET_TYPES,
    PRIORITIES,
    uid,
    esc,
    getStatus,
    getDept,
    frameCount,
    framesToTimecode,
    formatDate,
    relativeTime,
    todayISO,
    addDaysISO,
    initials,
    avatarColor,
    renderStatusSelect,
    renderStatusPill,
    generateSlateThumb,
    toast,
    downloadFile,
    csvEscape,
    readImageFileAsDataUrl,
    uploadMediaFile,
    isR2MediaPath,
    validateR2MediaUpload,
    R2_MAX_UPLOAD_BYTES,
    deleteCloudMedia,
    storeVideoFile,
    getStoredVideo,
    deleteStoredVideo
  };
})(window);
