/**
 * Pocket SAM sync script.
 * Paste this whole file into your Google Sheet: Extensions -> Apps Script.
 * 1. Change the password on the next line (keep the quote marks).
 * 2. Deploy -> New deployment -> Web app -> Execute as: Me, Who has access: Anyone -> Deploy.
 * 3. Copy the Web app link into Pocket SAM (tap REFRESH the first time).
 */
const PASSCODE = "change-me";

const HIST = "_history";
const SITES = "Sites";        // one row per site: the full record the app uses
const DELETED = "Deleted";    // sites/counties removed, so other phones remove them too
const LOG = "Readings";       // easy-to-read list of every SAVE / CONFIRM

// Opening the web app link in a browser shows this page, with a link to the sheet.
// (Only people the sheet is shared with can open the sheet itself.)
function doGet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const html = '<div style="font:18px/1.5 system-ui,sans-serif;padding:24px">'
    + '<p><b>Pocket SAM sync is running.</b></p>'
    + '<p>Syncing to the Google Sheet: <b>' + esc(ss.getName()) + '</b></p>'
    + '<p><a href="' + esc(ss.getUrl()) + '" target="_blank" rel="noopener">Open the sheet</a></p></div>';
  return HtmlService.createHtmlOutput(html).setTitle("Pocket SAM sync");
}

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (x) { return out({ ok: false, error: "Bad request" }); }
  if (!req || req.pass !== PASSCODE) return out({ ok: false, error: "Wrong password" });
  if (req.action === "ping") return out({ ok: true });

  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    if (req.action === "push") push(req.ops || [], req.by || "");
    if (req.action === "readers") return out({ ok: true, readers: readReaders() });
    return out({ ok: true, data: readAll(), deleted: readDeleted() });
  } finally {
    lock.releaseLock();
  }
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function sheet(name, header) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); if (header) sh.appendRow(header); sh.setFrozenRows(1); }
  // Keep County/City and Site as plain text, so names like "91" or "3/4" aren't turned into numbers or dates
  if (name !== LOG) sh.getRange("A:B").setNumberFormat("@");
  return sh;
}

function sitesSheet() { return sheet(SITES, ["County/City", "Site", "Updated", "By", "Data (used by the app, don't edit)"]); }
function deletedSheet() { return sheet(DELETED, ["County/City", "Site (blank = whole county)", "Deleted", "By"]); }

// Who saved each reading, from the Readings sheet (Saved, By, County/City, Site, Date).
// Returns [{c, s, date, by}] so the app can fill "Entered by" for readings saved before the app kept names.
function readReaders() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(LOG);
  if (!sh || sh.getLastRow() < 2) return [];
  const tz = Session.getScriptTimeZone();
  return sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues()
    .filter(r => r[2] && r[3] && r[4] && String(r[1]).trim())
    .map(r => ({
      c: String(r[2]), s: String(r[3]),
      date: r[4] instanceof Date ? Utilities.formatDate(r[4], tz, "yyyy-MM-dd") : String(r[4]).slice(0, 10),
      by: String(r[1]).trim()
    }));
}

function readAll() {
  const rows = sitesSheet().getDataRange().getValues().slice(1);
  const db = {};
  rows.forEach(r => {
    if (!r[0] || !r[1]) return;
    let rec = {};
    try { rec = JSON.parse(r[4] || "{}"); } catch (x) {}
    (db[r[0]] = db[r[0]] || {})[r[1]] = rec;
  });
  return db;
}

function readDeleted() {
  return deletedSheet().getDataRange().getValues().slice(1)
    .filter(r => r[0]).map(r => ({ c: String(r[0]), s: String(r[1] || "") }));
}

function push(ops, by) {
  const sh = sitesSheet(), del = deletedSheet();
  const values = sh.getDataRange().getValues();
  const index = {};                       // "county\u0001site" -> sheet row number
  for (let i = 1; i < values.length; i++) index[values[i][0] + "\u0001" + values[i][1]] = i + 1;
  const now = new Date();

  ops.forEach(op => {
    const key = op.c + "\u0001" + (op.s || "");
    if (op.op === "put" && op.c && op.s) {
      const row = index[key];
      let existing = null;
      if (row) { try { existing = JSON.parse(sh.getRange(row, 5).getValue() || "{}"); } catch (x) {} }
      const merged = mergeSite(existing, op.rec || {}, true);
      const line = [op.c, op.s, now, by, JSON.stringify(merged)];
      if (row) sh.getRange(row, 1, 1, 5).setValues([line]);
      else { sh.appendRow(line); index[key] = sh.getLastRow(); }
      removeDeleted(del, op.c, op.s);
      if (op.log) logReading(op.c, op.s, by, op.log);
    } else if (op.op === "delReading" && op.c && op.s && op.date) {
      const row = index[key];
      if (!row) return;
      let rec = {};
      try { rec = JSON.parse(sh.getRange(row, 5).getValue() || "{}"); } catch (x) {}
      if (Array.isArray(rec[HIST])) {
        rec[HIST] = rec[HIST].filter(e => e.date !== op.date);
        if (!rec[HIST].length) delete rec[HIST];
      }
      sh.getRange(row, 3, 1, 3).setValues([[now, by, JSON.stringify(rec)]]);
    } else if (op.op === "del" && op.c) {
      // Delete one site, or a whole county when op.s is blank
      const data = sh.getDataRange().getValues();
      for (let i = data.length - 1; i >= 1; i--) {
        if (String(data[i][0]) === op.c && (!op.s || String(data[i][1]) === op.s)) sh.deleteRow(i + 1);
      }
      for (const k in index) delete index[k];
      const fresh = sh.getDataRange().getValues();
      for (let i = 1; i < fresh.length; i++) index[fresh[i][0] + "\u0001" + fresh[i][1]] = i + 1;
      removeDeleted(del, op.c, op.s || "");
      del.appendRow([op.c, op.s || "", now, by]);
    }
  });
}

function removeDeleted(del, c, s) {
  const data = del.getDataRange().getValues();
  for (let i = data.length - 1; i >= 1; i--) {
    // Re-adding a site clears its own delete mark and a whole-county mark for that county
    if (String(data[i][0]) === c && (String(data[i][1] ?? "") === s || data[i][1] === "")) del.deleteRow(i + 1);
  }
}

function logReading(c, s, by, log) {
  const FIXED = ["Saved", "By", "County/City", "Site", "Date", "Complete", "ID"];
  const header = FIXED.concat(log.cols || []);
  const sh = sheet(LOG, header);
  // One-time: older sheets have no ID column yet. Insert it as column G so every old row moves over with it.
  const g = String(sh.getRange(1, 7).getValue());
  if (g !== "ID") { sh.insertColumnBefore(7); sh.getRange(1, 7).setValue("ID"); }
  // Already logged this exact SAVE/CONFIRM (a resend after a lost reply)? Then skip it.
  const n = sh.getLastRow();
  if (log.id && n > 1 && sh.getRange(2, 7, n - 1, 1).createTextFinder(String(log.id)).matchEntireCell(true).findNext()) return;
  // The tab needs enough columns first, or Google stops with an error
  if (sh.getMaxColumns() < header.length) sh.insertColumnsAfter(sh.getMaxColumns(), header.length - sh.getMaxColumns() + 10);
  const current = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0];
  if (header.length > current.length || header.some((h, i) => h !== current[i])) sh.getRange(1, 1, 1, header.length).setValues([header]);
  sh.appendRow([new Date(), by, c, s, log.date || "", log.complete ? "Yes" : "", log.id || ""].concat(log.vals || []));
}

/* Same rules as the app:
   history: same date -> newer one wins; different dates -> both kept.
   Complete mark: from the phone that just saved (takeIncomingComplete), otherwise the most recent. */
function mergeSite(local, inc, takeIncomingComplete) {
  if (!local || typeof local !== "object") return inc;
  const byDate = {};
  (Array.isArray(local[HIST]) ? local[HIST] : []).forEach(e => { if (e && e.date) byDate[e.date] = e; });
  (Array.isArray(inc[HIST]) ? inc[HIST] : []).forEach(e => { if (e && e.date) byDate[e.date] = e; });
  const h = Object.keys(byDate).sort().map(d => byDate[d]);
  let merged;
  if (h.length) {
    const latest = h[h.length - 1];
    merged = {};
    Object.keys(latest).forEach(k => { if (k !== "date" && k !== "savedAt" && k !== "by" && k !== "complete" && k !== "id") merged[k] = latest[k]; });
    merged[HIST] = h;
  } else {
    merged = Object.assign({}, local, inc);
  }
  delete merged.completeMonth; delete merged.completedOn;
  let mark = null;
  if (takeIncomingComplete) mark = inc.completeMonth ? inc : null;
  else {
    const marks = [local, inc].filter(r => r.completeMonth)
      .sort((a, b) => String(a.completedOn || a.completeMonth).localeCompare(String(b.completedOn || b.completeMonth)));
    mark = marks.length ? marks[marks.length - 1] : null;
  }
  if (mark) { merged.completeMonth = mark.completeMonth; if (mark.completedOn) merged.completedOn = mark.completedOn; }
  return merged;
}
