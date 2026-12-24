/**
 * MSP StageQ bug reports and usage count: Google Apps Script web app.
 *
 * StageQ posts each report here (Help → Report a Bug). This script:
 *   1. checks it (size, the app's token, how many arrived recently),
 *   2. adds a row to the "Reports" tab of the Google Sheet it belongs to,
 *   3. emails you (the Google account that deployed it) a copy.
 * Your email address never appears in StageQ.
 *
 * StageQ also posts a small anonymous "in use" message about once a day per computer (a random
 * id, the version, Mac or Windows; see src/usage-count.js). Those go to the "Usage" tab (one row
 * per computer) and "Usage by day", and the "Usage summary" tab shows the totals. No email.
 *
 * Setup: see tools/BUG-REPORTS-SETUP.md.
 * Script property (Project Settings → Script properties):
 *   APP_TOKEN   must match BUG_REPORT_TOKEN in StageQ's src/bug-report.js.
 *               It keeps out casual junk; it is not a secret (the app is public).
 */

var MAX_REPORT_CHARS = 20000;   // whole report text
var MAX_FIELD_CHARS = 2000;     // description / contact / version / computer
var MAX_PER_HOUR = 30;          // all reports together
var MAX_PER_INSTALL_PER_HOUR = 5; // from one computer
var SHEET_NAME = 'Reports';

var USAGE_SHEET = 'Usage';
var USAGE_DAYS_SHEET = 'Usage by day';
var USAGE_SUMMARY_SHEET = 'Usage summary';
var MAX_USAGE_PER_HOUR = 2000;    // all usage messages together
var MAX_NEW_USERS_PER_HOUR = 200; // computers not seen before, so junk can't fill the sheet

var STAGEM_SHEET = 'StageM reports';
var STAGEM_TOKEN = 'sm-7be1f0c2d94a4c31a6e85f20'; // must match renderer/web.js in msp-stage-m. Not a secret
var STAGEM_MAX_PER_HOUR = 20;     // all StageM reports together, counted apart from StageQ's
var STAGEM_MAX_PER_INSTALL = 5;   // from one browser, per hour
var STAGEM_MAIL_RESERVE = 50;     // StageM stops emailing when this few emails are left today, so StageQ's still go

function doPost(e) {
  try {
    var body = e && e.postData && e.postData.contents;
    if (!body || body.length > MAX_REPORT_CHARS + 8 * MAX_FIELD_CHARS) return reply_(false, 'too big');
    var r = JSON.parse(body);
    if (r.kind === 'usage') return usage_(r);
    if (r.kind === 'stagem') return stagem_(r);
    var token = PropertiesService.getScriptProperties().getProperty('APP_TOKEN');
    if (!token || r.token !== token) return reply_(false, 'not accepted');
    if (r.website) return reply_(true, 'ok'); // hidden field: only robots fill it

    var install = clip_(r.install, 64) || 'unknown';
    if (!allow_('all', MAX_PER_HOUR) || !allow_('i:' + install, MAX_PER_INSTALL_PER_HOUR)) return reply_(false, 'too many reports, try again later');

    var row = [
      new Date(),
      clip_(r.version, 40),
      clip_(r.os, 120),
      clip_(r.what, MAX_FIELD_CHARS),
      clip_(r.contact, 200),
      clip_(r.dmx, 200),
      install,
      clip_(r.report, MAX_REPORT_CHARS),
    ];

    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      var sh = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
      if (sh.getLastRow() === 0) sh.appendRow(['Received', 'Version', 'Computer', 'What happened', 'Contact', 'DMX', 'Install', 'Full report']);
      sh.appendRow(row.map(plain_));
    } finally { lock.releaseLock(); }

    var me = Session.getEffectiveUser().getEmail();
    if (me) {
      var subject = 'StageQ bug report ' + row[1] + ': ' + String(row[3]).split('\n')[0].slice(0, 60);
      MailApp.sendEmail({ to: me, subject: subject, body: row[7] + (row[4] ? '\n\nReply to: ' + row[4] : ''), replyTo: validEmail_(row[4]) ? row[4] : undefined });
    }
    return reply_(true, 'ok');
  } catch (err) {
    return reply_(false, 'error');
  }
}

// A quick check that the web app is up (open the /exec URL in a browser).
function doGet() { return reply_(true, 'StageQ bug reports are open'); }

function stagem_(r) {
  if (r.token !== STAGEM_TOKEN) return reply_(false, 'not accepted');
  if (r.website) return reply_(true, 'ok'); // hidden field: only robots fill it
  var id = String(r.id || ''), what = clip_(r.what, MAX_FIELD_CHARS).trim();
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) || !what) return reply_(false, 'not accepted');
  var install = clip_(r.install, 64).trim() || 'unknown', contact = clip_(r.contact, 200).trim();
  var version = 'v' + clip_(r.version, 40).replace(/\s+/g, ' ').trim(); // the v keeps Sheets from reading a version as a date
  var device = clip_(r.device, 120).trim(), report = clip_(r.report, MAX_REPORT_CHARS).trim() || what;
  var hour = Math.floor(Date.now() / 3600000), cache = CacheService.getScriptCache();
  // Turn a flood away before it takes the lock StageQ's reports and usage count also wait for.
  var full = Number(cache.get('rl:sm:' + hour) || 0) >= STAGEM_MAX_PER_HOUR || Number(cache.get('rl:smi:' + hour + ':' + install) || 0) >= STAGEM_MAX_PER_INSTALL;
  if (full && !cache.get('smid:' + id)) return reply_(false, 'too many reports, try again later');

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sh = tab_(SpreadsheetApp.getActiveSpreadsheet(), STAGEM_SHEET, ['Received', 'Version', 'Browser and device', 'What happened', 'Contact', 'Install', 'Report ID', 'Full report']);
    // StageM sends a report again, with the same ID, when it didn't hear that the first one arrived.
    if (sh.getRange('G:G').createTextFinder(id).matchEntireCell(true).findNext()) return reply_(true, 'ok');
    if (!allow_('smi:' + hour + ':' + install, STAGEM_MAX_PER_INSTALL) || !allow_('sm:' + hour, STAGEM_MAX_PER_HOUR)) return reply_(false, 'too many reports, try again later');
    sh.appendRow([new Date(), version, device, what, contact, install, id, report].map(plain_));
    SpreadsheetApp.flush();
    cache.put('smid:' + id, '1', 21600);
  } finally { lock.releaseLock(); }

  // The report is saved by now, so an email that can't go must not make StageM say it failed.
  try {
    var me = Session.getEffectiveUser().getEmail();
    if (me && MailApp.getRemainingDailyQuota() > STAGEM_MAIL_RESERVE) {
      MailApp.sendEmail({ to: me, subject: 'StageM bug report ' + version + ': ' + what.split(/[\r\n]/)[0].slice(0, 60), body: report, replyTo: validEmail_(contact) ? contact : undefined });
    }
  } catch (err) { /* it is in the sheet */ }
  return reply_(true, 'ok');
}

// One "in use" message: update that computer's row, and today's count the first time it is heard today.
function usage_(r) {
  var id = String(r.id || ''), version = String(r.version || ''), platform = String(r.platform || '');
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) || !/^\d{1,4}(\.\d{1,4}){1,3}$/.test(version) || !/^(Mac|Windows|Other)$/.test(platform)) return reply_(false, 'not accepted');
  if (!allow_('usage', MAX_USAGE_PER_HOUR)) return reply_(false, 'too many');
  version = 'v' + version; // the v keeps Sheets from reading a version as a date

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var tz = ss.getSpreadsheetTimeZone();
    var now = new Date(), today = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
    var sh = tab_(ss, USAGE_SHEET, ['Computer', 'First used', 'Last used', 'Days used', 'Version', 'Mac or Windows']);
    if (!ss.getSheetByName(USAGE_SUMMARY_SHEET)) summary_(ss);

    var hit = sh.getRange('A:A').createTextFinder(id).matchEntireCell(true).findNext();
    if (hit) {
      var range = sh.getRange(hit.getRow(), 1, 1, 6), old = range.getValues()[0];
      if (old[2] && Utilities.formatDate(new Date(old[2]), tz, 'yyyy-MM-dd') === today) return reply_(true, 'ok'); // already counted today
      range.setValues([[id, old[1], now, (Number(old[3]) || 0) + 1, version, platform]]);
    } else {
      if (!allow_('usage-new', MAX_NEW_USERS_PER_HOUR)) return reply_(false, 'too many');
      sh.appendRow([id, now, now, 1, version, platform]);
    }

    var days = tab_(ss, USAGE_DAYS_SHEET, ['Day', 'Computers in use', 'New computers']);
    var last = days.getLastRow();
    var prev = last > 1 ? days.getRange(last, 1, 1, 3).getValues()[0] : null;
    if (prev && Utilities.formatDate(new Date(prev[0]), tz, 'yyyy-MM-dd') === today) {
      days.getRange(last, 2, 1, 2).setValues([[Number(prev[1]) + 1, Number(prev[2]) + (hit ? 0 : 1)]]);
    } else {
      days.appendRow([now, 1, hit ? 0 : 1]);
    }
  } finally { lock.releaseLock(); }
  return reply_(true, 'ok');
}

function tab_(ss, name, headings) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getLastRow() === 0) { sh.appendRow(headings); sh.setFrozenRows(1); }
  return sh;
}

// The totals, as formulas, so they are right whenever the sheet is opened.
function summary_(ss) {
  var u = "'" + USAGE_SHEET + "'!";
  var since = function (days) { return '=COUNTIF(' + u + 'C2:C,">="&(TODAY()-' + (days - 1) + '))'; };
  var sh = ss.insertSheet(USAGE_SUMMARY_SHEET);
  sh.getRange(1, 1, 7, 2).setValues([
    ['StageQ computers in use', ''],
    ['Today', since(1)],
    ['Last 7 days', since(7)],
    ['Last 30 days', since(30)],
    ['Ever', '=COUNTA(' + u + 'A2:A)'],
    ['Mac (last 30 days)', '=COUNTIFS(' + u + 'F2:F,"Mac",' + u + 'C2:C,">="&(TODAY()-29))'],
    ['Windows (last 30 days)', '=COUNTIFS(' + u + 'F2:F,"Windows",' + u + 'C2:C,">="&(TODAY()-29))'],
  ]);
  sh.getRange(9, 1).setFormula('=IFERROR(QUERY(' + u + 'A2:F,"select E, count(A) where A is not null group by E order by count(A) desc label E \'Version\', count(A) \'Computers\'",0),"")');
}

// Text from a report must stay text: without this, "=..." would run as a formula in the sheet.
function plain_(v) { return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v; }

function allow_(key, max) {
  var cache = CacheService.getScriptCache();
  var k = 'rl:' + key;
  var n = Number(cache.get(k) || 0);
  if (n >= max) return false;
  cache.put(k, String(n + 1), 3600);
  return true;
}
function clip_(v, n) { return String(v == null ? '' : v).slice(0, n); }
function validEmail_(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '')); }
function reply_(ok, message) {
  return ContentService.createTextOutput(JSON.stringify({ ok: ok, message: message })).setMimeType(ContentService.MimeType.JSON);
}
