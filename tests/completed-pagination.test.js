/* ============================================================
   tests/completed-pagination.test.js — Unit tests for Lab Engineer
   Phase 1 + Phase 2 pagination, API search, TTL caching, and
   lightweight startup/scoped submission refreshes.
   Run with:  node --test tests/completed-pagination.test.js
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

function makeEl(id = '', initial = {}) {
  const classes = new Set(initial.classes || []);
  const listeners = new Map();
  return {
    id,
    value: initial.value ?? '',
    innerHTML: initial.innerHTML ?? '',
    textContent: initial.textContent ?? '',
    disabled: !!initial.disabled,
    style: { display: initial.display ?? '' },
    dataset: {},
    classList: {
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      contains(c) { return classes.has(c); },
    },
    addEventListener(ev, fn) {
      listeners.set(ev, fn);
    },
    _trigger(ev, e = {}) {
      const fn = listeners.get(ev);
      if (fn) fn(e);
    },
  };
}

function createBaseContext(overrides = {}) {
  const elements = overrides._elements || new Map();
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
      getElementById(id) { return elements.get(id) || null; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      body: { appendChild() {}, style: {} },
    },
    ...overrides,
  };
  ctx.globalThis = ctx;
  return vm.createContext(ctx);
}

function loadScript(ctx, relPath) {
  vm.runInContext(readJS(relPath), ctx, { filename: relPath });
  return ctx;
}

test('supabaseFetchCompletedSubmissionsPage passes trimmed params and handles missing RPC', async () => {
  const rpcCalls = [];
  const ctx = createBaseContext();
  loadScript(ctx, 'js/supabase.js');

  vm.runInContext(
    `supabaseClient = {
      async rpc(name, params) {
        globalThis.__rpcCalls.push({ name, params });
        if (params.p_search === 'missing') {
          return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
        }
        return {
          data: {
            rows: [{ submissionId: '1041', sampleCount: 3 }],
            total_count: 42,
            page: params.p_page,
            page_size: params.p_page_size,
          },
          error: null,
        };
      },
    };`,
    Object.assign(ctx, { __rpcCalls: rpcCalls })
  );

  const res = await ctx.supabaseFetchCompletedSubmissionsPage({
    labId: 'lab-001',
    search: '  1041  ',
    page: 2,
    pageSize: 20,
  });
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].name, 'garl_get_completed_submissions_page');
  assert.equal(rpcCalls[0].params.p_lab_id, 'lab-001');
  assert.equal(rpcCalls[0].params.p_search, '1041');
  assert.equal(rpcCalls[0].params.p_page, 2);
  assert.equal(rpcCalls[0].params.p_page_size, 20);
  assert.equal(res.total_count, 42);
  assert.equal(res.rows.length, 1);

  const missing = await ctx.supabaseFetchCompletedSubmissionsPage({
    labId: 'lab-001',
    search: 'missing',
  });
  assert.equal(missing, null);
});

test('initDB lab_engineer mode fetches lightweight subset & skips full history tables', async () => {
  const fetchedTables = [];
  let activeRpcCalled = 0;
  let statsRpcCalled = 0;

  const ctx = createBaseContext({
    initSupabase: () => ({}),
    supabaseClient: {},
    supabaseFetch: async (table) => {
      fetchedTables.push(table);
      if (table === 'users') return [{ id: 'u1', username: 'eng', role: 'lab_engineer', lab_id: 'lab-001', full_name: 'Eng', active: true }];
      if (table === 'labs') return [{ id: 'lab-001', lab_name: 'AAS', active: true }];
      if (table === 'tests') return [{ id: 't1', lab_id: 'lab-001', active: true }];
      return [];
    },
    supabaseFetchLabActiveSamples: async (labId) => {
      activeRpcCalled++;
      assert.equal(labId, 'lab-001');
      return [{ id: 's1', submissionId: '1001', lab_id: 'lab-001', status: 'assigned' }];
    },
    supabaseFetchLabSampleStats: async (labId) => {
      statsRpcCalled++;
      assert.equal(labId, 'lab-001');
      return { total: 500, assigned: 10, in_progress: 3, done: 485, returned: 2 };
    },
  });
  loadScript(ctx, 'js/db.js');

  await ctx.initDB({ mode: 'lab_engineer', labId: 'lab-001' });

  const dbSnap = JSON.parse(vm.runInContext('JSON.stringify(DB)', ctx));
  assert.equal(activeRpcCalled, 1);
  assert.equal(statsRpcCalled, 1);
  assert.deepEqual(fetchedTables.sort(), ['labs', 'system_state', 'tests', 'users']);
  assert.equal(dbSnap.labEngineerMode, true);
  assert.equal(dbSnap.labEngineerHistoryLoaded, false);
  assert.deepEqual(dbSnap.labStats, { total: 500, assigned: 10, in_progress: 3, done: 485, returned: 2 });
  assert.equal(dbSnap.samples.length, 1);
  assert.equal(dbSnap.reports.length, 0);
  assert.equal(dbSnap.events.length, 0);
});

test('initDB lab_engineer mode falls back to full load when RPCs return null', async () => {
  const fetchedTables = [];
  const ctx = createBaseContext({
    initSupabase: () => ({}),
    supabaseClient: {},
    supabaseFetch: async (table) => {
      fetchedTables.push(table);
      return [];
    },
    supabaseFetchLabActiveSamples: async () => null,
    supabaseFetchLabSampleStats: async () => null,
  });
  loadScript(ctx, 'js/db.js');

  await ctx.initDB({ mode: 'lab_engineer', labId: 'lab-001' });

  const dbSnap = JSON.parse(vm.runInContext('JSON.stringify(DB)', ctx));
  assert.equal(dbSnap.labEngineerMode, false);
  assert.equal(dbSnap.labStats, null);
  assert.ok(fetchedTables.includes('samples'));
  assert.ok(fetchedTables.includes('reports'));
  assert.ok(fetchedTables.includes('saved_reports'));
});

test('renderCompletedReports paginates via API, caches pages, searches API, and handles stale responses', async () => {
  const els = new Map([
    ['completed-search', makeEl('completed-search', { value: '' })],
    ['completed-tbody', makeEl('completed-tbody')],
    ['completed-pagination', makeEl('completed-pagination', { display: 'none' })],
    ['completedPrevBtn', makeEl('completedPrevBtn', { disabled: true })],
    ['completedNextBtn', makeEl('completedNextBtn', { disabled: true })],
    ['completedPageIndicator', makeEl('completedPageIndicator')],
    ['completed-summary', makeEl('completed-summary')],
    ['eng-tab-completed', makeEl('eng-tab-completed', { classes: ['active'] })],
  ]);

  const rpcCalls = [];
  let pendingFirst = null;

  const ctx = createBaseContext({
    _elements: els,
    escHtml: (s) => String(s ?? ''),
    escAttr: (s) => String(s ?? ''),
    statusBadge: (s) => `[${s}]`,
    formatDate: (s) => String(s ?? ''),
    supabaseFetchCompletedSubmissionsPage: async (args) => {
      rpcCalls.push(args);
      if (args.search === 'slow') {
        return new Promise((resolve) => { pendingFirst = resolve; });
      }
      if (args.search === 'fast') {
        return {
          rows: [{ submissionId: 'FAST-1', customer_name: 'Fast Co', test_name: 'Cu', sampleCount: 1, firstSampleId: '26-07-AAS-FAST-001', lastSampleId: '26-07-AAS-FAST-001', statusSummary: 'completed', hasArchived: false, archivedCount: 0, completedDate: '2026-12-01', reportNumbers: 'RPT-FAST' }],
          total_count: 1,
          page: 1,
          page_size: 20,
        };
      }
      return {
        rows: [{ submissionId: 'SUB-P' + args.page, customer_name: 'Client ' + args.page, test_name: 'Au', sampleCount: 2, firstSampleId: '26-07-AAS-1001-001', lastSampleId: '26-07-AAS-1001-002', statusSummary: 'completed', hasArchived: false, archivedCount: 0, completedDate: '2026-12-01', reportNumbers: 'RPT-' + args.page }],
        total_count: 45,
        page: args.page,
        page_size: 20,
      };
    },
  });

  loadScript(ctx, 'js/lab-engineer.js');
  vm.runInContext(`engSession = { id: 'u1', full_name: 'Eng', lab_id: 'lab-001' };`, ctx);

  // Page 1 fetch
  await ctx.renderCompletedReports();
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].page, 1);
  assert.equal(els.get('completedPageIndicator').textContent, 'Page 1 of 3');
  assert.equal(els.get('completed-summary').textContent, 'Showing 1–20 of 45');
  assert.equal(els.get('completedPrevBtn').disabled, true);
  assert.equal(els.get('completedNextBtn').disabled, false);

  // Re-render same page -> cache hit (0 extra API calls)
  await ctx.renderCompletedReports();
  assert.equal(rpcCalls.length, 1);

  // Page 2 fetch
  vm.runInContext('completedPage = 2;', ctx);
  await ctx.renderCompletedReports();
  assert.equal(rpcCalls.length, 2);
  assert.equal(els.get('completedPageIndicator').textContent, 'Page 2 of 3');
  assert.equal(els.get('completedPrevBtn').disabled, false);
  assert.equal(els.get('completedNextBtn').disabled, false);

  // Back to page 1 -> cache hit (still 2 API calls)
  vm.runInContext('completedPage = 1;', ctx);
  await ctx.renderCompletedReports();
  assert.equal(rpcCalls.length, 2);

  // Search triggers API and resets to page 1
  vm.runInContext('completedPage = 2;', ctx);
  els.get('completed-search').value = 'slow';
  const slowPromise = ctx.renderCompletedReports();
  assert.equal(vm.runInContext('completedPage', ctx), 1);

  // Newer search resolves before slow one
  els.get('completed-search').value = 'fast';
  await ctx.renderCompletedReports();
  assert.ok(els.get('completed-tbody').innerHTML.includes('FAST-1'));

  // Stale response resolves later and must NOT overwrite FAST-1
  pendingFirst({
    rows: [{ submissionId: 'SLOW-OLD', sampleCount: 1, statusSummary: 'completed' }],
    total_count: 1,
    page: 1,
    page_size: 20,
  });
  await slowPromise;
  assert.ok(els.get('completed-tbody').innerHTML.includes('FAST-1'));
  assert.ok(!els.get('completed-tbody').innerHTML.includes('SLOW-OLD'));
});

test('switchEngTab enforces 60s TTL on Assigned/Returned and never refreshes full tables for Completed', async () => {
  let activeRefreshCalls = 0;
  let fullRefreshCalls = 0;
  let completedRpcCalls = 0;

  const els = new Map([
    ['completed-search', makeEl('completed-search', { value: '' })],
    ['completed-tbody', makeEl('completed-tbody')],
    ['completed-pagination', makeEl('completed-pagination', { display: 'none' })],
    ['completedPrevBtn', makeEl('completedPrevBtn')],
    ['completedNextBtn', makeEl('completedNextBtn')],
    ['completedPageIndicator', makeEl('completedPageIndicator')],
    ['completed-summary', makeEl('completed-summary')],
    ['assigned-search', makeEl('assigned-search', { value: '' })],
    ['assigned-tbody', makeEl('assigned-tbody')],
    ['returned-tbody', makeEl('returned-tbody')],
    ['eng-tab-assigned', makeEl('eng-tab-assigned')],
    ['eng-tab-returned', makeEl('eng-tab-returned')],
    ['eng-tab-completed', makeEl('eng-tab-completed')],
  ]);

  const ctx = createBaseContext({
    _elements: els,
    DB: { labStats: { total: 10, assigned: 2, in_progress: 1, done: 7, returned: 0 }, labEngineerMode: true, labEngineerHistoryLoaded: false },
    getLab: () => ({ id: 'lab-001', lab_name: 'AAS' }),
    getSamplesForLab: () => [],
    getSubmissionsForLab: () => [],
    isSampleActionable: () => false,
    isSampleDone: () => true,
    isSampleReturned: () => false,
    groupSamplesBySubmission: () => [],
    refreshLabActiveData: async () => { activeRefreshCalls++; },
    refreshTable: async () => { fullRefreshCalls++; },
    refreshSampleAnalysts: async () => { fullRefreshCalls++; },
    refreshSampleInstrumentUsage: async () => { fullRefreshCalls++; },
    supabaseFetchCompletedSubmissionsPage: async () => {
      completedRpcCalls++;
      return { rows: [], total_count: 0, page: 1, page_size: 20 };
    },
  });

  loadScript(ctx, 'js/lab-engineer.js');
  vm.runInContext(`engSession = { id: 'u1', full_name: 'Eng', lab_id: 'lab-001' }; lastActiveRefreshAt = Date.now();`, ctx);

  await ctx.switchEngTab('eng-tab-assigned');
  await ctx.switchEngTab('eng-tab-returned');
  assert.equal(activeRefreshCalls, 0);
  assert.equal(fullRefreshCalls, 0);

  await ctx.switchEngTab('eng-tab-completed');
  assert.equal(activeRefreshCalls, 0);
  assert.equal(fullRefreshCalls, 0);
  assert.equal(completedRpcCalls, 1);

  // Expire TTL (>60s ago)
  vm.runInContext(`lastActiveRefreshAt = Date.now() - 61000;`, ctx);
  await ctx.switchEngTab('eng-tab-assigned');
  assert.equal(activeRefreshCalls, 1);
  assert.equal(fullRefreshCalls, 0);
});

test('adjustLabStatsForTransition updates counts accurately across status changes', () => {
  const ctx = createBaseContext({
    DB: { labStats: { total: 10, assigned: 4, in_progress: 1, done: 5, returned: 1 } },
  });
  loadScript(ctx, 'js/lab-engineer.js');

  ctx.adjustLabStatsForTransition('in_progress', 'completed');
  assert.deepEqual(ctx.DB.labStats, { total: 10, assigned: 3, in_progress: 0, done: 6, returned: 1 });

  ctx.adjustLabStatsForTransition('completed', 'assigned');
  assert.deepEqual(ctx.DB.labStats, { total: 10, assigned: 4, in_progress: 0, done: 5, returned: 1 });

  ctx.adjustLabStatsForTransition('assigned', 'returned');
  assert.deepEqual(ctx.DB.labStats, { total: 10, assigned: 3, in_progress: 0, done: 5, returned: 2 });

  ctx.adjustLabStatsForTransition('assigned', 'in_progress');
  assert.deepEqual(ctx.DB.labStats, { total: 10, assigned: 3, in_progress: 1, done: 5, returned: 2 });
});

test('refreshSubmissionDetails merges scoped rows without dropping unrelated submissions', async () => {
  const fetched = [];
  const ctx = createBaseContext({
    initSupabase: () => ({}),
    supabaseClient: {},
    supabaseFetchByFilters: async (table, filters) => {
      fetched.push({ table, filters });
      if (table === 'samples') {
        return [{ id: 's-new-1', submissionId: '1041', sampleId: '26-07-AAS-1041-001', lab_id: 'lab-001', status: 'completed' }];
      }
      return [];
    },
    supabaseFetchByIn: async (table, col, vals) => {
      fetched.push({ table, col, vals });
      if (table === 'sample_analysts') return [{ id: 'a1', sample_id: 's-new-1', analyst_name: 'Ali' }];
      if (table === 'reports') return [{ id: 'r1', sample_id: 's-new-1', report_number: 'RPT-1041' }];
      return [];
    },
    supabaseFetchByEq: async (table, col, val) => {
      fetched.push({ table, col, val });
      if (table === 'saved_reports') return [{ id: 'sr1', submission_id: '26-07-AAS-1041', report_type: 'pnac' }];
      return [];
    },
  });
  loadScript(ctx, 'js/db.js');

  vm.runInContext(
    `DB.samples = [{ id: 's-other', submissionId: '9999', lab_id: 'lab-001', status: 'assigned' }];`,
    ctx
  );
  await ctx.refreshSubmissionDetails('1041', 'lab-001');

  const dbSnap = JSON.parse(vm.runInContext('JSON.stringify(DB)', ctx));
  assert.equal(dbSnap.samples.length, 2);
  assert.ok(dbSnap.samples.some(s => s.id === 's-other'));
  assert.ok(dbSnap.samples.some(s => s.id === 's-new-1'));
  assert.equal(dbSnap.sampleAnalysts.length, 1);
  assert.equal(dbSnap.reports.length, 1);
  assert.equal(dbSnap.savedReports.length, 1);
});
