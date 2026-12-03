(function (global) {
  "use strict";

  const U = global.Tracker.Utils;
  const TARGET_GOOGLE_ACCOUNT = "mulyan.tamparproduction@gmail.com";
  const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets openid email";

  function parseCsvTable(input) {
    const text = String(input || "").replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let field = "";
    let quoted = false;

    for (let index = 0; index < text.length; index += 1) {
      const character = text[index];
      if (quoted) {
        if (character === '"' && text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else if (character === '"') {
          quoted = false;
        } else {
          field += character;
        }
      } else if (character === '"' && field.length === 0) {
        quoted = true;
      } else if (character === ",") {
        row.push(field);
        field = "";
      } else if (character === "\n" || character === "\r") {
        row.push(field);
        if (row.some((cell) => cell.trim() !== "")) rows.push(row);
        row = [];
        field = "";
        if (character === "\r" && text[index + 1] === "\n") index += 1;
      } else {
        field += character;
      }
    }

    if (quoted) throw new Error("The CSV has an unclosed quoted field.");
    row.push(field);
    if (row.some((cell) => cell.trim() !== "")) rows.push(row);
    return rows;
  }

  function normalizeHeader(header) {
    return String(header || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  function normalizeStatus(value, rowNumber, columnName) {
    const normalized = String(value || "").trim().toLowerCase();
    if (!normalized) return "";
    const status = U.STATUSES.find((item) =>
      item.code.toLowerCase() === normalized ||
      item.label.toLowerCase() === normalized ||
      item.full.toLowerCase() === normalized
    );
    if (!status) {
      throw new Error(`Row ${rowNumber}: "${value}" is not a valid status for ${columnName}.`);
    }
    return status.code;
  }

  function parseShotsCsv(input) {
    const table = parseCsvTable(input);
    if (table.length < 2) throw new Error("The CSV must include a header row and at least one shot.");

    const headers = table[0].map(normalizeHeader);
    const columns = new Map();
    headers.forEach((header, index) => {
      if (!header) return;
      if (columns.has(header)) throw new Error(`The CSV contains a duplicate column: ${table[0][index]}.`);
      columns.set(header, index);
    });

    const aliases = {
      sequence: ["sequence", "seq"],
      code: ["shotcode", "shot", "shotname", "name", "code"],
      description: ["description", "notes"],
      status: ["status", "shotstatus"],
      priority: ["priority"],
      dueDate: ["duedate", "due"],
      cutIn: ["cutin", "cutinframe"],
      cutOut: ["cutout", "cutoutframe"],
      fps: ["fps", "framerate"]
    };
    const departments = U.DEPARTMENTS.map((department) => ({
      id: department.id,
      headerNames: [
        `${department.id}status`,
        department.id,
        `${department.label}status`,
        department.label
      ].map(normalizeHeader)
    }));
    departments.forEach((department) => {
      if (department.id === "cleanup") {
        department.headerNames.push("cleanupstatus", "cleanup", "cleanupandrotostatus", "cleanuproto");
      }
    });

    const findColumn = (names) => names.map((name) => columns.get(name)).find((index) => index !== undefined);
    const codeColumn = findColumn(aliases.code);
    if (codeColumn === undefined) {
      throw new Error("CSV is missing the required shotCode column. Use the template from the Data menu.");
    }
    const sequenceColumn = findColumn(aliases.sequence);
    const seenCodes = new Set();
    const parsedRows = [];

    for (let index = 1; index < table.length; index += 1) {
      const cells = table[index];
      const rowNumber = index + 1;
      const valueAt = (columnIndex) => columnIndex === undefined ? "" : String(cells[columnIndex] || "").trim();
      const code = valueAt(codeColumn);
      if (!code) throw new Error(`Row ${rowNumber}: shotCode is required.`);
      const normalizedCode = code.toUpperCase();
      if (seenCodes.has(normalizedCode)) {
        throw new Error(`Row ${rowNumber}: shotCode "${code}" appears more than once in the CSV.`);
      }
      seenCodes.add(normalizedCode);

      const row = { code, stepStatuses: {} };
      const sequence = valueAt(sequenceColumn);
      if (sequence) row.sequence = sequence;

      Object.keys(aliases).forEach((field) => {
        if (field === "code" || field === "sequence") return;
        const value = valueAt(findColumn(aliases[field]));
        if (!value) return;
        if (field === "status") {
          row.status = normalizeStatus(value, rowNumber, "status");
        } else if (field === "priority") {
          const priority = U.PRIORITIES.find((item) =>
            item.id.toLowerCase() === value.toLowerCase() ||
            item.label.toLowerCase() === value.toLowerCase()
          );
          if (!priority) throw new Error(`Row ${rowNumber}: "${value}" is not a valid priority.`);
          row.priority = priority.id;
        } else if (field === "dueDate") {
          const date = new Date(`${value}T00:00:00`);
          const [year, month, day] = value.split("-").map(Number);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
              isNaN(date.getTime()) ||
              date.getFullYear() !== year ||
              date.getMonth() + 1 !== month ||
              date.getDate() !== day) {
            throw new Error(`Row ${rowNumber}: dueDate must use YYYY-MM-DD.`);
          }
          row.dueDate = value;
        } else if (field === "cutIn" || field === "cutOut" || field === "fps") {
          const number = Number(value);
          if (!Number.isFinite(number) || number <= 0) {
            throw new Error(`Row ${rowNumber}: ${field} must be a positive number.`);
          }
          row[field] = number;
        } else {
          row[field] = value;
        }
      });

      departments.forEach((department) => {
        const columnIndex = findColumn(department.headerNames);
        const value = valueAt(columnIndex);
        if (value) {
          row.stepStatuses[department.id] = normalizeStatus(value, rowNumber, `${department.id}Status`);
        }
      });

      if (row.cutIn !== undefined && row.cutOut !== undefined && row.cutOut < row.cutIn) {
        throw new Error(`Row ${rowNumber}: cutOut must be greater than or equal to cutIn.`);
      }
      parsedRows.push(row);
    }

    return parsedRows;
  }

  function getCsvTemplate() {
    const headers = [
      "sequence", "shotCode", "description", "status", "priority", "dueDate", "cutIn", "cutOut", "fps",
      ...U.DEPARTMENTS.map((department) => `${department.id}Status`)
    ];
    const sample = [
      "SQ010", "SH010", "Example shot", "ip", "normal", "", "1001", "1120", "24",
      ...U.DEPARTMENTS.map((department) => department.id === "matchmove" ? "rdy" : "")
    ];
    return `${headers.map(U.csvEscape).join(",")}\r\n${sample.map(U.csvEscape).join(",")}\r\n`;
  }

  function ensureGoogleIdentity() {
    if (global.google && global.google.accounts && global.google.accounts.oauth2) return Promise.resolve();
    return new Promise((resolve, reject) => {
      let script = document.querySelector('script[data-google-identity="true"]');
      if (script) {
        script.addEventListener("load", resolve, { once: true });
        script.addEventListener("error", () => reject(new Error("Google sign-in could not be loaded.")), { once: true });
        return;
      }
      script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.dataset.googleIdentity = "true";
      script.onload = resolve;
      script.onerror = () => reject(new Error("Google sign-in could not be loaded."));
      document.head.appendChild(script);
    });
  }

  function getAccessToken(clientId) {
    return new Promise((resolve, reject) => {
      const client = global.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: SHEETS_SCOPE,
        hint: TARGET_GOOGLE_ACCOUNT,
        callback: (response) => {
          if (response.error || !response.access_token) {
            reject(new Error(response.error_description || response.error || "Google authorization failed."));
          } else {
            resolve(response.access_token);
          }
        },
        error_callback: (error) => reject(new Error(error.message || "Google authorization was cancelled."))
      });
      client.requestAccessToken({ prompt: "select_account" });
    });
  }

  async function googleRequest(url, token, options) {
    const response = await fetch(url, Object.assign({}, options, {
      headers: Object.assign({}, options && options.headers, {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      })
    }));
    let result;
    try {
      result = await response.json();
    } catch (error) {
      throw new Error(`Google API returned an unreadable response (HTTP ${response.status}).`);
    }
    if (!response.ok) {
      throw new Error(result.error && result.error.message
        ? result.error.message
        : `Google API request failed (HTTP ${response.status}).`);
    }
    return result;
  }

  function toSheetValue(value, key) {
    if (value === null || value === undefined) return "";
    if (key === "status" && typeof value === "string") return U.getStatus(value).full;
    if (typeof value === "string" && /^data:[^,]+;base64,/i.test(value)) return "[embedded media omitted]";
    if (typeof value === "object") return JSON.stringify(value);
    return value;
  }

  function collectionSheet(name, records, emptyHeaders) {
    const headers = [];
    records.forEach((record) => {
      Object.keys(record).forEach((key) => {
        if (!headers.includes(key)) headers.push(key);
      });
    });
    if (!headers.length) headers.push(...emptyHeaders);
    return {
      name,
      headers,
      rows: records.map((record) => headers.map((header) => toSheetValue(record[header], header)))
    };
  }

  function createSheetCollections(state) {
    return [
      collectionSheet("Tracker", [{
        activeProjectId: state.activeProjectId || "",
        exportedAt: new Date().toISOString()
      }], ["activeProjectId", "exportedAt"]),
      collectionSheet("Projects", state.projects || [], ["id", "name", "code", "fps", "resolution", "startDate", "endDate"]),
      collectionSheet("Shots", state.shots || [], ["id", "projectId", "sequence", "code", "status", "priority", "cutIn", "cutOut", "dueDate"]),
      collectionSheet("Tasks", state.tasks || [], ["id", "projectId", "entityType", "entityId", "step", "name", "status", "assigneeId"]),
      collectionSheet("Assets", state.assets || [], ["id", "projectId", "code", "type", "description"]),
      collectionSheet("Versions", state.versions || [], ["id", "projectId", "entityType", "entityId", "code", "status", "mediaUrl", "createdAt"]),
      collectionSheet("Notes", state.notes || [], ["id", "projectId", "entityType", "entityId", "versionId", "frame", "text", "createdAt"]),
      collectionSheet("Team", state.team || [], ["id", "name", "role", "department", "email", "accessRole"])
    ];
  }

  async function uploadSheetValues(spreadsheetId, sheet, token) {
    const rows = [sheet.headers, ...sheet.rows];
    for (let offset = 0; offset < rows.length; offset += 500) {
      const chunk = rows.slice(offset, offset + 500);
      const startRow = offset + 1;
      await googleRequest(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
        token,
        {
          method: "POST",
          body: JSON.stringify({
            valueInputOption: "RAW",
            data: [{
              range: `'${sheet.name}'!A${startRow}`,
              majorDimension: "ROWS",
              values: chunk
            }]
          })
        }
      );
    }
  }

  function getFormattingRequests(sheets, sheetProperties) {
    const requests = [];
    sheets.forEach((sheet) => {
      const properties = sheetProperties.find((item) => item.title === sheet.name);
      if (!properties) return;
      const rowCount = sheet.rows.length + 1;
      const columnCount = sheet.headers.length;
      requests.push({
        repeatCell: {
          range: { sheetId: properties.sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: columnCount },
          cell: {
            userEnteredFormat: {
              backgroundColor: { red: 0.12, green: 0.14, blue: 0.18 },
              textFormat: { foregroundColor: { red: 1, green: 1, blue: 1 }, bold: true }
            }
          },
          fields: "userEnteredFormat(backgroundColor,textFormat)"
        },
        updateSheetProperties: {
          properties: { sheetId: properties.sheetId, gridProperties: { frozenRowCount: 1 } },
          fields: "gridProperties.frozenRowCount"
        },
        autoResizeDimensions: {
          dimensions: { sheetId: properties.sheetId, dimension: "COLUMNS", startIndex: 0, endIndex: columnCount }
        },
        setBasicFilter: {
          filter: { range: { sheetId: properties.sheetId, startRowIndex: 0, endRowIndex: rowCount, startColumnIndex: 0, endColumnIndex: columnCount } }
        }
      });

      const statusColumn = sheet.headers.indexOf("status");
      if (statusColumn !== -1) {
        requests.push({
          setDataValidation: {
            range: {
              sheetId: properties.sheetId,
              startRowIndex: 1,
              endRowIndex: Math.max(1000, rowCount),
              startColumnIndex: statusColumn,
              endColumnIndex: statusColumn + 1
            },
            rule: {
              condition: { type: "ONE_OF_LIST", values: U.STATUSES.map((status) => ({ userEnteredValue: status.full })) },
              strict: true,
              showCustomUi: true
            }
          }
        });
      }
    });
    return requests;
  }

  async function exportToGoogleSheets(state, clientId) {
    if (!global.location || global.location.protocol !== "https:") {
      throw new Error("Google Sheets export requires TamparTrack to be opened on its HTTPS Firebase Hosting address.");
    }
    if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId || "")) {
      throw new Error("A valid Google OAuth Web Client ID is required.");
    }

    await ensureGoogleIdentity();
    const token = await getAccessToken(clientId);
    const accountResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!accountResponse.ok) throw new Error("Could not verify the Google account that authorized the export.");
    const account = await accountResponse.json();
    if (String(account.email || "").toLowerCase() !== TARGET_GOOGLE_ACCOUNT.toLowerCase()) {
      throw new Error(`Google account ${account.email || "unknown"} was selected. Choose ${TARGET_GOOGLE_ACCOUNT} and try again.`);
    }

    const sheets = createSheetCollections(state);
    const projectNames = (state.projects || []).map((project) => project.name).filter(Boolean);
    const title = `${projectNames.join(", ") || "TamparTrack"} — Tracker Export — ${U.todayISO()}`;
    const created = await googleRequest("https://sheets.googleapis.com/v4/spreadsheets", token, {
      method: "POST",
      body: JSON.stringify({
        properties: { title },
        sheets: sheets.map((sheet) => ({
          properties: {
            title: sheet.name,
            gridProperties: {
              frozenRowCount: 1,
              rowCount: Math.max(1000, sheet.rows.length + 1),
              columnCount: sheet.headers.length
            }
          }
        }))
      })
    });

    try {
      for (const sheet of sheets) {
        await uploadSheetValues(created.spreadsheetId, sheet, token);
      }
      const requests = getFormattingRequests(sheets, (created.sheets || []).map((sheet) => sheet.properties));
      if (requests.length) {
        await googleRequest(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(created.spreadsheetId)}:batchUpdate`,
          token,
          { method: "POST", body: JSON.stringify({ requests }) }
        );
      }
    } catch (error) {
      throw new Error(`Spreadsheet was created but could not be fully populated: ${error.message} Open it here: ${created.spreadsheetUrl}`);
    }

    return { url: created.spreadsheetUrl, title, email: account.email };
  }

  global.Tracker.DataTools = {
    parseShotsCsv,
    getCsvTemplate,
    exportToGoogleSheets
  };
})(window);
