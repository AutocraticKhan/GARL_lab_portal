/* ============================================================
   tests/phase1.test.js — Unit tests for Phase 1 API optimizations
   Run with:  node --test tests/phase1.test.js
   Zero external dependencies (uses Node.js built-in test runner).
   ============================================================ */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function readJS(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function createBaseContext(overrides = {}) {
  const ctx = {
    console: { log() {}, warn() {}, error() {} },
    setTimeout,
    clearTimeout,
    Promise,
    Date,
    Math,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Set,
    Map,
    JSON,
    RegExp,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    CustomEvent: class CustomEvent { constructor(name) { this.name = name; } },
    localStorage: {
      _data: new Map(),
      getItem(k) { return this._data.has(k) ? this._data.get(k) : null; },
      setItem(k, v) { this._data.set(k, String(v)); },
      removeItem(k) { this._data.delete(k); },
    },
    window: { location: { protocol: 'https:', search: '', href: '' }, addEventListener() {} },
    document: {
      hidden: false,
      readyState: 'complete',
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {},
      getElementById() { return null; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      createElement() {
        return {
          className: '', id: '', innerHTML: '', textContent: '', style: {}, dataset: {},
          setAttribute() {}, getAttribute() { return ''; }, appendChild() {},
          addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; },
          classList: { add() {}, remove() {}, contains() { return false; } },
        };
      },
      body: { appendChild() {}, style: {} },
    },
    URLSearchParams,
    ...overrides,
  };
  ctx.globalThis = ctx;
  return vm.createContext(ctx);
}

function loadScript(ctx, relPath) {
  vm.runInContext(readJS(relPath), ctx, { filename: relPath });
  return ctx;
}

// Helper: build a mock Supabase client capturing every query call
function makeMockSupabase({ onExecute } = {}) {
  const calls = [];
  const client = {
    from(table) {
      const rec = { table, op: null, select: null, filters: [], patch: null, order: null, records: null, options: null };
      const exec = async () => {
        calls.push(rec);
        if (onExecute) return onExecute(rec, calls);
        return { data: [], error: null };
      };
      const builder = {
        select(cols) { rec.op = rec.op || 'select'; rec.select = cols; return builder; },
        update(patch) { rec.op = 'update'; rec.patch = patch; return builder; },
        delete() { rec.op = 'delete'; return builder; },
        upsert(records, options) { rec.op = 'upsert'; rec.records = records; rec.options = options; return builder; },
        in(col, vals) { rec.filters.push(['in', col, vals]); return builder; },
        eq(col, val) { rec.filters.push(['eq', col, val]); return builder; },
        like(col, pat) { rec.filters.push(['like', col, pat]); return builder; },
        order(col, opts) { rec.order = [col, opts]; return builder; },
        range(from, to) { rec.range = [from, to]; return exec(); },
        limit(n) { rec.limit = n; return exec(); },
        then(resolve, reject) { return exec().then(resolve, reject); },
      };
      return builder;
    },
    auth: {
      getSession: async () => ({ data: { session: null } }),
      signOut: async () => ({}),
    },
  };
  return { client, calls };
}

// ── 1. supabase.js ────────────────────────────────────────────
test('supabase.js: _chunkArray splits accurately at boundary', () => {
  const ctx = createBaseContext();
  loadScript(ctx, 'js/supabase.js');
  assert.deepEqual(Array.from(ctx._chunkArray([])), []);
  const ids150 = Array.from({ length: 150 }, (_, i) => 'id-' + i);
  assert.equal(ctx._chunkArray(ids150).length, 1);
  const ids151 = Array.from({ length: 151 }, (_, i) => 'id-' + i);
  assert.deepEqual(Array.from(ctx._chunkArray(ids151), c => c.length), [150, 1]);
  const ids500 = Array.from({ length: 500 }, (_, i) => 'id-' + i);
  assert.deepEqual(Array.from(ctx._chunkArray(ids500), c => c.length), [150, 150, 150, 50]);
});

test('supabase.js: supabaseUpdateMany chunks large .in() lists in parallel', async () => {
  const { client, calls } = makeMockSupabase();
  const ctx = createBaseContext();
  loadScript(ctx, 'js/supabase.js');
  vm.runInContext('supabaseClient = __mock;', Object.assign(ctx, { __mock: client }));

  assert.equal(await ctx.supabaseUpdateMany('samples', [], { status: 'completed' }), true);
  assert.equal(calls.length, 0);

  const ids = Array.from({ length: 350 }, (_, i) => 'smp-' + i);
  const ok = await ctx.supabaseUpdateMany('samples', ids, { status: 'completed' });
  assert.equal(ok, true);
  assert.equal(calls.length, 3);
  assert.deepEqual(calls.map(c => c.filters[0][2].length), [150, 150, 50]);
  assert.ok(calls.every(c => c.op === 'update' && c.patch.status === 'completed'));
});

test('supabase.js: supabaseDeleteMany chunks large .in() lists and propagates error', async () => {
  let failOn = null;
  const { client, calls } = makeMockSupabase({
    onExecute(rec) {
      if (failOn && calls.length === failOn) return { data: null, error: new Error('chunk failed') };
      return { data: [], error: null };
    },
  });
  const ctx = createBaseContext();
  loadScript(ctx, 'js/supabase.js');
  vm.runInContext('supabaseClient = __mock;', Object.assign(ctx, { __mock: client }));

  const ids = Array.from({ length: 310 }, (_, i) => 'tst-' + i);
  assert.equal(await ctx.supabaseDeleteMany('tests', ids), true);
  assert.equal(calls.length, 3);
  assert.deepEqual(calls.map(c => c.filters[0][2].length), [150, 150, 10]);

  calls.length = 0;
  failOn = 2;
  await assert.rejects(() => ctx.supabaseDeleteMany('tests', ids), /chunk failed/);
});

test('supabase.js: supabaseFetchByPrefix filters with LIKE prefix% and orders by key', async () => {
  const expected = [{ key: 'notice_enabled', value: 'true' }];
  const { client, calls } = makeMockSupabase({
    onExecute() { return { data: expected, error: null }; },
  });
  const ctx = createBaseContext();
  loadScript(ctx, 'js/supabase.js');
  vm.runInContext('supabaseClient = __mock;', Object.assign(ctx, { __mock: client }));

  const rows = await ctx.supabaseFetchByPrefix('system_state', 'key', 'notice_');
  assert.deepEqual(rows, expected);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].table, 'system_state');
  assert.deepEqual(calls[0].filters[0], ['like', 'key', 'notice_%']);
  assert.deepEqual(calls[0].order[0], 'key');
});

// ── 2. auth.js ────────────────────────────────────────────────
test('auth.js: initLoginPage does NOT call initDB() when connected', async () => {
  const elements = {
    'login-form': { style: { display: '' }, addEventListener() {}, querySelector() { return null; } },
    'connection-error': { style: { display: '' }, innerHTML: '' },
    'connection-status': { style: { display: '' }, innerHTML: '' },
    'login-submit': { disabled: false, addEventListener() {} },
    'demo-section': { style: { display: '' } },
  };
  let initDBCalled = false;
  let healthCalled = false;
  const ctx = createBaseContext({
    document: {
      addEventListener() {},
      getElementById: (id) => elements[id] || null,
      querySelectorAll() { return []; },
    },
    initSupabase: () => ({}),
    supabaseClient: {},
    checkSupabaseConnection: async () => { healthCalled = true; return { connected: true, message: 'ok' }; },
    initDB: async () => { initDBCalled = true; },
  });
  loadScript(ctx, 'js/auth.js');
  await ctx.initLoginPage();

  assert.equal(healthCalled, true);
  assert.equal(initDBCalled, false);
  assert.equal(elements['login-form'].style.display, '');
  assert.equal(elements['login-submit'].disabled, false);
  assert.equal(elements['connection-status'].style.display, 'none');
});

// ── 3. notice-popup.js ────────────────────────────────────────
test('notice-popup.js: refreshNoticeSettings prefers prefix fetch and falls back cleanly', async () => {
  let prefixCalls = 0;
  let fullCalls = 0;
  const DB = { systemState: { notice: { enabled: false, title: 'Old' } } };
  const ctx = createBaseContext({
    DB,
    parseNoticeState: (m) => ({ enabled: m.notice_enabled === 'true', title: m.notice_title || 'Reminder' }),
    supabaseFetchByPrefix: async (t, c, p) => {
      prefixCalls++;
      assert.equal(t, 'system_state');
      assert.equal(c, 'key');
      assert.equal(p, 'notice_');
      return [{ key: 'notice_enabled', value: 'true' }, { key: 'notice_title', value: 'Hello' }];
    },
    supabaseFetch: async () => { fullCalls++; return []; },
  });
  loadScript(ctx, 'js/notice-popup.js');
  await ctx.refreshNoticeSettings();
  assert.equal(prefixCalls, 1);
  assert.equal(fullCalls, 0);
  assert.equal(DB.systemState.notice.enabled, true);
  assert.equal(DB.systemState.notice.title, 'Hello');

  // Fallback when supabaseFetchByPrefix is not defined
  const ctx2 = createBaseContext({
    DB: { systemState: { notice: {} } },
    parseNoticeState: (m) => ({ enabled: m.notice_enabled === 'true' }),
    supabaseFetch: async () => { fullCalls++; return [{ key: 'notice_enabled', value: 'true' }]; },
  });
  loadScript(ctx2, 'js/notice-popup.js');
  await ctx2.refreshNoticeSettings();
  assert.equal(fullCalls, 1);
  assert.equal(ctx2.DB.systemState.notice.enabled, true);

  // Error keeps cached state
  const ctx3 = createBaseContext({
    DB: { systemState: { notice: { enabled: true, title: 'Keep' } } },
    supabaseFetchByPrefix: async () => { throw new Error('offline'); },
    supabaseFetch: async () => [],
  });
  loadScript(ctx3, 'js/notice-popup.js');
  await ctx3.refreshNoticeSettings();
  assert.equal(ctx3.DB.systemState.notice.title, 'Keep');
});

// ── 4. db.js ──────────────────────────────────────────────────
function createDBContext(extra = {}) {
  const ctx = createBaseContext({
    initSupabase: () => ({}),
    supabaseClient: {},
    checkSupabaseConnection: async () => ({ connected: true, message: 'ok' }),
    supabaseFetch: async () => [],
    supabaseUpsert: async () => true,
    supabaseUpdate: async () => true,
    supabaseUpdateMany: async () => true,
    supabaseDelete: async () => true,
    supabaseDeleteMany: async () => true,
    currentUser: () => ({ id: 'usr-1', full_name: 'Tester' }),
    generateId: (() => { let n = 0; return (p) => `${p}-${++n}`; })(),
    generateReportNumber: (code) => `RPT-${code}-LEGACY`,
    isSampleDone: (s) => s.status === 'completed' || s.status === 'archived',
    ...extra,
  });
  loadScript(ctx, 'js/db.js');
  return ctx;
}

test('db.js: initDB skips health probe by default (13 steps) and honors skipConnectionCheck: false (14 steps)', async () => {
  let healthCalls = 0;
  const progress = [];
  const ctx = createDBContext({
    checkSupabaseConnection: async () => { healthCalls++; return { connected: true, message: 'ok' }; },
  });
  await ctx.initDB({ onProgress: (d, t) => progress.push([d, t]) });
  assert.equal(healthCalls, 0);
  assert.equal(progress.length, 13);
  assert.deepEqual(progress[progress.length - 1], [13, 13]);

  progress.length = 0;
  await ctx.initDB({ skipConnectionCheck: false, onProgress: (d, t) => progress.push([d, t]) });
  assert.equal(healthCalls, 1);
  assert.equal(progress.length, 14);
  assert.deepEqual(progress[progress.length - 1], [14, 14]);
});

test('db.js: deleteLab cascades via single supabaseDeleteMany', async () => {
  const deleteManyCalls = [];
  const deleteCalls = [];
  const ctx = createDBContext({
    supabaseDeleteMany: async (t, ids) => { deleteManyCalls.push([t, ids]); return true; },
    supabaseDelete: async (t, id) => { deleteCalls.push([t, id]); return true; },
  });
  // Helper to read top-level `const DB` inside a Node vm context
  const db = vm.runInContext('DB', ctx);
  db.labs = [{ id: 'lab-1', lab_name: 'AAS', active: true }];
  db.tests = [
    { id: 'tst-1', lab_id: 'lab-1' },
    { id: 'tst-2', lab_id: 'lab-1' },
    { id: 'tst-3', lab_id: 'lab-2' },
  ];
  await ctx.deleteLab('lab-1');
  assert.deepEqual(deleteManyCalls, [['tests', ['tst-1', 'tst-2']]]);
  assert.deepEqual(deleteCalls, [['labs', 'lab-1']]);
  assert.deepEqual(db.tests.map(t => t.id), ['tst-3']);
  assert.equal(db.labs.length, 0);
});

test('db.js: markSavedReportsStale batches both tables and isolates failures', async () => {
  const calls = [];
  const ctx = createDBContext({
    supabaseUpdateMany: async (table, ids, patch) => {
      calls.push([table, ids, patch.is_stale]);
      if (table === 'saved_mu_reports') throw new Error('table missing');
      return true;
    },
  });
  const db = vm.runInContext('DB', ctx);
  db.savedReports = [
    { id: 'sr-1', submission_id: '26-07-AAS-1041', is_stale: false },
    { id: 'sr-2', submission_id: '26-07-AAS-1041', is_stale: false },
    { id: 'sr-3', submission_id: '26-07-AAS-1041', is_stale: true },
  ];
  db.muReports = [{ id: 'mu-1', submission_id: '26-07-AAS-1041', is_stale: false }];

  const count = await ctx.markSavedReportsStale('26-07-AAS-1041');
  assert.equal(count, 2);
  assert.equal(calls.length, 2);
  assert.equal(db.savedReports[0].is_stale, true);
  assert.equal(db.savedReports[1].is_stale, true);
  assert.equal(db.muReports[0].is_stale, false);
});

test('db.js: createReanalysisSamplesBatch inserts in 1 upsert + 1 event batch and falls back cleanly', async () => {
  const upserts = [];
  let failBulk = false;
  const ctx = createDBContext({
    supabaseUpsert: async (table, records) => {
      upserts.push([table, Array.isArray(records) ? records.length : 1, records]);
      if (failBulk && table === 'samples' && Array.isArray(records)) throw new Error('bulk failed');
      return true;
    },
  });
  const db = vm.runInContext('DB', ctx);
  const baseSamples = [
    { id: 'smp-a', sampleId: '26-10-AAS-1156-001', submissionId: '1156', lab_id: 'lab-1', status: 'completed' },
    { id: 'smp-b', sampleId: '26-10-AAS-1156-001', submissionId: '1156', lab_id: 'lab-1', status: 'completed' },
  ];
  db.samples = [...baseSamples];

  const created = await ctx.createReanalysisSamplesBatch(baseSamples, 'Repeat', 'note', { full_name: 'Alice' });
  assert.deepEqual(created.map(r => r.sampleId), ['26-10-AAS-1156-001-R1', '26-10-AAS-1156-001-R2']);
  assert.equal(upserts.filter(u => u[0] === 'samples').length, 1);
  assert.equal(upserts.filter(u => u[0] === 'events').length, 1);
  assert.equal(db.samples.length, 4);

  // Fallback path when bulk upsert fails
  upserts.length = 0;
  failBulk = true;
  db.samples = [{ id: 'smp-c', sampleId: '26-10-AAS-1156-002', submissionId: '1156', lab_id: 'lab-1', status: 'completed' }];
  const fb = await ctx.createReanalysisSamplesBatch([db.samples[0]], 'Retry', '', { full_name: 'Bob' });
  assert.deepEqual(fb.map(r => r.sampleId), ['26-10-AAS-1156-002-R1']);
  assert.equal(db.samples.length, 2);
});

test('db.js: generateSubmissionReports bulk upserts with unique sequential report numbers', async () => {
  const upserts = [];
  let failBulk = false;
  const ctx = createDBContext({
    supabaseUpsert: async (table, records) => {
      upserts.push([table, Array.isArray(records) ? records.length : 1]);
      if (failBulk && table === 'reports' && Array.isArray(records)) throw new Error('bulk failed');
      return true;
    },
  });
  const db = vm.runInContext('DB', ctx);
  db.labs = [{ id: 'lab-1', lab_code: 'AAS' }];
  db.samples = [
    { id: 's1', submissionId: '100', status: 'completed' },
    { id: 's2', submissionId: '100', status: 'completed' },
    { id: 's3', submissionId: '100', status: 'archived' },
    { id: 's4', submissionId: '100', status: 'completed' },
  ];
  db.reports = [{ id: 'r-existing', sample_id: 's4', report_number: 'RPT-AAS-OLD' }];

  const reports = await ctx.generateSubmissionReports('100', 'lab-1', 'u1', 'Rec');
  assert.equal(reports.length, 3);
  assert.equal(upserts.filter(u => u[0] === 'reports').length, 1);
  assert.equal(upserts.filter(u => u[0] === 'events').length, 1);
  const newNums = reports.filter(r => r.id !== 'r-existing').map(r => r.report_number);
  assert.equal(new Set(newNums).size, 2);
  assert.match(newNums[0], /-0002$/);
  assert.match(newNums[1], /-0003$/);

  // Fallback path
  upserts.length = 0;
  failBulk = true;
  db.reports = [];
  db.samples = [{ id: 's1', submissionId: '100', status: 'completed' }];
  const fb = await ctx.generateSubmissionReports('100', 'lab-1', 'u1', 'Rec');
  assert.equal(fb.length, 1);
  assert.equal(db.reports.length, 1);
});

// ── 5. admin.js ───────────────────────────────────────────────
test('admin.js: adminOverrideStatus uses single-row refresh helpers and handleSaveNoticeSettings batches 1 upsert', async () => {
  const calls = [];
  const elements = {
    'notice-enabled': { checked: true },
    'notice-title': { value: 'Notice' },
    'notice-message': { value: 'Check logs' },
    'notice-btn-primary': { value: 'OK' },
    'notice-btn-secondary': { value: '' },
  };
  const ctx = createBaseContext({
    DB: { systemState: { notice: {} } },
    document: {
      addEventListener() {},
      getElementById: (id) => elements[id] || null,
      querySelectorAll() { return []; },
    },
    setSampleStatus: async () => ({}),
    refreshSampleAnalysts: async () => { calls.push('full-analysts'); },
    refreshSampleInstrumentUsage: async () => { calls.push('full-usage'); },
    refreshOneSampleAnalyst: async (id) => { calls.push('one-analyst:' + id); },
    refreshOneSampleInstrumentUsage: async (id) => { calls.push('one-usage:' + id); },
    syncSampleAnalystStatus: async (id) => { calls.push('sync-analyst:' + id); },
    syncSampleInstrumentUsageStatus: async (id) => { calls.push('sync-usage:' + id); },
    supabaseUpsert: async (table, records, conflict) => { calls.push(['upsert', table, records.length, conflict]); return true; },
    parseNoticeState: (m) => m,
    showToast() {},
    renderAllSamples() {},
  });
  loadScript(ctx, 'js/admin.js');
  vm.runInContext('adminSession = { full_name: "Admin" };', ctx);

  await ctx.adminOverrideStatus('smp-99', 'assigned');
  assert.ok(calls.includes('one-analyst:smp-99'));
  assert.ok(calls.includes('one-usage:smp-99'));
  assert.ok(!calls.includes('full-analysts'));
  assert.ok(!calls.includes('full-usage'));

  calls.length = 0;
  await ctx.handleSaveNoticeSettings({ preventDefault() {} });
  assert.deepEqual(calls, [['upsert', 'system_state', 5, 'key']]);
});

// ── 6. receptionist.js & lab-engineer.js targeted checks ─────
test('receptionist.js: reassign/resubmit/archive/restore use batch and skip redundant sample refresh', () => {
  const src = readJS('js/receptionist.js');
  assert.match(src, /createReanalysisSamplesBatch\(completed,\s*'',\s*'',\s*actor\)/);
  assert.doesNotMatch(src, /for \(const sample of completed\) \{\s*const rev = await createReanalysisSample/);
  const refreshMatches = src.match(/refreshTable\('samples'\)/g) || [];
  assert.equal(refreshMatches.length, 1, 'Only switchRecTab should call refreshTable("samples")');
});

test('lab-engineer.js: skips duplicate initial refresh, supports panel {refresh:false}, parallelizes MU save, and uses dirty check', () => {
  const src = readJS('js/lab-engineer.js');
  assert.match(src, /switchEngTab\('eng-tab-assigned',\s*\{\s*skipRefresh:\s*true\s*\}\)/);
  assert.match(src, /async function openSubmissionPanel\(submissionId,\s*opts\s*=\s*\{\}\)/);
  assert.match(src, /Promise\.allSettled\(\[\s*saveMUReportData\(muData\),\s*saveMUSampleMasses\(muMassRecords\)/);
  assert.match(src, /if \(_isCurrentReportDirty\(\)\)/);
  assert.match(src, /openSubmissionPanel\(activeSubmissionId,\s*\{\s*refresh:\s*false\s*\}\)/);
});
