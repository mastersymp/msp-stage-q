'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { UsageCount } = require('../src/usage-count');
const { payload: bugPayload } = require('../src/bug-report');

const DAY = 86400000;
const T0 = new Date(2026, 11, 22, 12).getTime();
const tmpFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'usage-')), 'usage-count.json');
const answer = (o, ok = true) => ({ ok, status: ok ? 200 : 500, text: async () => JSON.stringify(o) });
const opts = (fetchFn, now = T0) => ({ fetchFn, url: 'http://x', version: '1.10.0', platform: 'darwin', now });

test('sends only a random id, the version and Mac or Windows, once a day', async () => {
  const got = [];
  const f = async (_u, o) => { got.push(JSON.parse(o.body)); return answer({ ok: true }); };
  const file = tmpFile();
  const u = new UsageCount(file);
  assert.equal(await u.ping(opts(f)), 'sent');
  assert.equal(await u.ping(opts(f, T0 + 60000)), 'already');
  assert.equal(await new UsageCount(file).ping(opts(f, T0 + 120000)), 'already', 'also after a restart');
  assert.equal(await u.ping(opts(f, T0 + DAY)), 'sent');
  assert.equal(got.length, 2);
  assert.deepEqual(Object.keys(got[0]).sort(), ['id', 'kind', 'platform', 'version']);
  assert.match(got[0].id, /^[0-9a-f-]{36}$/);
  assert.equal(got[0].id, got[1].id);
  assert.equal(got[0].platform, 'Mac');
});

test('offline is quiet, and it waits an hour before trying again with the same id', async () => {
  const ids = []; let up = false;
  const f = async (_u, o) => { ids.push(JSON.parse(o.body).id); if (!up) throw new Error('offline'); return answer({ ok: true }); };
  const u = new UsageCount(tmpFile());
  assert.equal(await u.ping(opts(f)), 'later');
  up = true;
  assert.equal(await u.ping(opts(f, T0 + 60000)), 'later');
  assert.equal(ids.length, 1);
  assert.equal(await u.ping(opts(f, T0 + 3700000)), 'sent');
  assert.equal(ids[0], ids[1]);
});

test('turning it off deletes the id, even while a message is on its way', async () => {
  const file = tmpFile(); let release;
  const u = new UsageCount(file);
  const p = u.ping(opts(() => new Promise((r) => { release = () => r(answer({ ok: true })); })));
  while (!release) await new Promise((r) => setTimeout(r, 5));
  await u.off(); release();
  assert.equal(await p, 'off');
  assert.ok(!fs.existsSync(file));
});

test('nothing is sent when the id cannot be saved', async () => {
  let n = 0;
  const u = new UsageCount(path.join(os.tmpdir(), 'no-such-folder-stageq', 'x', 'usage.json'));
  assert.equal(await u.ping(opts(async () => { n++; return answer({ ok: true }); })), 'later');
  assert.equal(n, 0);
});

// ---- the Google Apps Script, run here against a stand-in spreadsheet

function fakeGoogle() {
  const sheets = {}; const mails = []; const cache = {};
  const clock = { now: T0 };
  const FakeDate = class extends Date { constructor(...a) { super(...(a.length ? a : [clock.now])); } };
  const makeSheet = () => {
    const rows = [];
    return {
      rows, getLastRow: () => rows.length, appendRow: (r) => rows.push([...r]), setFrozenRows: () => {},
      getRange: (a, c, h, w) => (typeof a === 'string'
        ? { createTextFinder: (t) => ({ matchEntireCell: () => ({ findNext: () => { const i = rows.findIndex((r) => r[0] === t); return i < 0 ? null : { getRow: () => i + 1 }; } }) }) }
        : { getValues: () => rows.slice(a - 1, a - 1 + h).map((r) => r.slice(c - 1, c - 1 + w)),
          setValues: (v) => v.forEach((r, i) => { const row = rows[a - 1 + i] || (rows[a - 1 + i] = []); r.forEach((x, j) => { row[c - 1 + j] = x; }); }),
          setFormula: (x) => { (rows[a - 1] || (rows[a - 1] = []))[c - 1] = x; } }),
    };
  };
  const ss = { getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = makeSheet()), getSpreadsheetTimeZone: () => 'X' };
  const ctx = {
    Date: FakeDate, JSON, String, Number, RegExp,
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => bugPayload({}).token }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache[k] || null, put: (k, v) => { cache[k] = v; } }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ss },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'owner@example.com' }) },
    MailApp: { sendEmail: (m) => mails.push(m) },
    Utilities: { formatDate: (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}` },
    ContentService: { createTextOutput: (t) => ({ setMimeType: () => JSON.parse(t) }), MimeType: { JSON: 1 } },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'tools', 'bug-report-apps-script.gs'), 'utf8'), ctx);
  return { sheets, mails, clock, post: (o) => ctx.doPost({ postData: { contents: JSON.stringify(o) } }) };
}
const A = '11111111-2222-4333-8444-555555555555', B = '99999999-2222-4333-8444-555555555555';
const use = (id, version = '1.10.0', platform = 'Mac') => ({ kind: 'usage', id, version, platform });

test('the sheet keeps one row per computer and a count per day, with no email', () => {
  const g = fakeGoogle();
  assert.equal(g.post(use(A)).ok, true);
  assert.equal(g.post(use(A)).ok, true); // same day again (its answer got lost): not counted twice
  g.post(use(B, '1.10.0', 'Windows'));
  g.clock.now = T0 + DAY;
  g.post(use(A, '1.11.0'));
  const rows = g.sheets.Usage.rows.slice(1);
  assert.deepEqual(rows.map((r) => [r[0], r[3], r[4], r[5]]), [[A, 2, 'v1.11.0', 'Mac'], [B, 1, 'v1.10.0', 'Windows']]);
  assert.deepEqual(g.sheets['Usage by day'].rows.slice(1).map((r) => r.slice(1)), [[2, 2], [1, 0]]);
  assert.equal(g.sheets['Usage summary'].rows[1][0], 'Today');
  assert.equal(g.mails.length, 0);
  assert.equal(g.sheets.Reports, undefined);
});

test('the sheet turns away anything that is not a proper usage message', () => {
  const g = fakeGoogle();
  for (const bad of [use('=IMPORTXML(1)'), use(A, '=1+1'), use(A, '1.0.0', 'Amiga'), { kind: 'usage' }]) assert.equal(g.post(bad).ok, false);
  assert.deepEqual(Object.keys(g.sheets), []);
});

test('bug reports still arrive, and text starting with = stays text', () => {
  const g = fakeGoogle();
  assert.equal(g.post(bugPayload({ report: 'R', what: '=HYPERLINK("x")', info: { version: '1' }, install: 'abc' })).ok, true);
  assert.equal(g.sheets.Reports.rows[1][3], '\'=HYPERLINK("x")');
  assert.equal(g.mails.length, 1);
  assert.match(g.mails[0].body, /^R/);
});
