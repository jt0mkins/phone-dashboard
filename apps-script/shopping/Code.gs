/**
 * @OnlyCurrentDoc
 *
 * Shared SHOPPING list, stored in the Google Sheet this script is attached to.
 * This script can only open its own spreadsheet. It has no calendar or email
 * permission at all, so the shopping link can never reach those.
 *
 * - The household opens the web app link with ?k=<key> to add and tick items.
 * - The dashboard POSTs JSON with the same key.
 * Run setup() once from the editor to create the key and the sheet.
 */

const SHEET = 'Shopping';
const MAX_ITEMS = 200;
const MAX_LEN = 80;

/** Run once from the editor. Creates the key (if missing) and the sheet, and logs the key. */
function setup() {
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty('KEY');
  if (!key) {
    key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty('KEY', key);
  }
  sheet_();
  console.log('Shopping key:\n' + key);
  console.log('Household link: <your web app URL>?k=' + key);
  console.log('To change the key: Project Settings > Script properties > delete KEY, then run setup() again.');
}

/** Household page. */
function doGet(e) {
  const key = (e && e.parameter && e.parameter.k) || '';
  if (!keyOk_(key)) {
    return HtmlService.createHtmlOutput('<p style="font:18px sans-serif;padding:20px">This link is missing its key. Ask for the full shopping link.</p>');
  }
  const t = HtmlService.createTemplateFromFile('Page');
  t.key = key;
  return t.evaluate().setTitle('Shopping').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Dashboard API (JSON in the POST body, so the key never sits in a URL). */
function doPost(e) {
  let req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (x) {
    return json_({ ok: false, error: 'bad request' });
  }
  return json_(call(req.key, req));
}

/** Called by doPost and by the household page via google.script.run. */
function call(key, req) {
  if (!keyOk_(key)) return { ok: false, error: 'unauthorised' };
  try {
    req = req || {};
    if (req.action === 'add') add_(req.item);
    else if (req.action === 'tick') tick_(req.id, !!req.done);
    else if (req.action === 'clear') clear_();
    else if (req.action !== 'list') return { ok: false, error: 'unknown action' };
    return { ok: true, items: list_() };
  } catch (x) {
    console.error(x);
    return { ok: false, error: String((x && x.message) || x) };
  }
}

// ---------------------------------------------------------------- sheet

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET);
  if (!sh) {
    sh = ss.insertSheet(SHEET);
    sh.getRange(1, 1, 1, 5).setValues([['id', 'item', 'done', 'added', 'doneAt']]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function rows_(sh) {
  const n = sh.getLastRow() - 1;
  return n > 0 ? sh.getRange(2, 1, n, 5).getValues() : [];
}

function list_() {
  return rows_(sheet_())
    .filter(function (r) { return r[0] && r[1] !== ''; })
    .map(function (r) {
      return { id: String(r[0]), item: String(r[1]), done: r[2] === true, added: r[3] ? new Date(r[3]).getTime() : null };
    });
}

/** Text only: a leading = + - @ would otherwise be read as a formula. */
function clean_(s) {
  s = String(s || '').replace(/\s+/g, ' ').trim().slice(0, MAX_LEN);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function add_(item) {
  const text = clean_(item);
  if (!text) throw new Error('empty item');
  withLock_(function () {
    const sh = sheet_();
    const rows = rows_(sh);
    if (rows.length >= MAX_ITEMS) throw new Error('list is full');
    const plain = text.replace(/^'/, '').toLowerCase();
    // Already on the list and not ticked: don't add it twice.
    if (rows.some(function (r) { return r[2] !== true && String(r[1]).toLowerCase() === plain; })) return;
    sh.appendRow([Utilities.getUuid().slice(0, 8), text, false, new Date(), '']);
  });
}

function tick_(id, done) {
  withLock_(function () {
    const sh = sheet_();
    const rows = rows_(sh);
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][0]) === String(id)) {
        sh.getRange(i + 2, 3, 1, 3).setValues([[done, rows[i][3], done ? new Date() : '']]);
        return;
      }
    }
  });
}

function clear_() {
  withLock_(function () {
    const sh = sheet_();
    const rows = rows_(sh);
    for (let i = rows.length - 1; i >= 0; i--) if (rows[i][2] === true) sh.deleteRow(i + 2);
  });
}

// ---------------------------------------------------------------- helpers

function keyOk_(given) {
  const key = PropertiesService.getScriptProperties().getProperty('KEY');
  if (!key || typeof given !== 'string' || given.length !== key.length) return false;
  let diff = 0;
  for (let i = 0; i < key.length; i++) diff |= key.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
