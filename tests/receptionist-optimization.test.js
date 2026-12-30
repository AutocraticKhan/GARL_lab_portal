/* ============================================================
   tests/receptionist-optimization.test.js — Unit tests for
   Receptionist lightweight startup, My Submissions pagination,
   Sample Lookup server-side API search, and 60s TTL caching.
   Run with:  node --test tests/receptionist-optimization.test.js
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
    addEventListener() {},
    appendChild() {},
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
      createElement() { return makeEl(); },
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

test('supabase receptionist RPC helpers pass expected args and return null when RPC missing', async () => {
  const rpcCalls = [];
  const ctx = createBaseContext({ __rpcCalls: rpcCalls });
  loadScript(ctx, 'js/supabase.js');

  vm.runInContext(
    `supabaseClient = {
      async rpc(name, params) {
        globalThis.__rpcCalls.push({ name, params });
        if (name === 'garl_get_rec_returned_count') return { data: 7, error: null };
        if (name === 'garl_get_my_submissions_page') {
          if (params.p_search === 'missing') return { data: null, error: { code: 'PGRST202', message: 'not found' } };
          return { data: { rows: [{ submissionId: '1050' }], total_count: 25, page: params.p_page, page_size: params.p_page_size }, error: null };
        }
        if (name === 'garl_search_samples_lookup') {
          return { data: [{ id: 's1', sampleId: '26-07-AAS-1050-001', report_number: 'RPT-1' }], error: null };
        }
        return { data: { rows: [], total_count: 0, all_total: 100, page: 1, page_size: 10 }, error: null };
      },
    };`,
    ctx
  );

  assert.equal(await ctx.supabaseFetchRecReturnedCount(), 7);
  const page = await ctx.supabaseFetchMySubmissionsPage({ collectedBy: 'rec-1', filter: 'review', search: '  1050 ', page: 2, pageSize: 10 });
  assert.equal(page.total_count, 25);
  assert.equal(rpcCalls[1].params.p_filter, 'review');
  assert.equal(rpcCalls[1].params.p_search, '1050');
  assert.equal(rpcCalls[1].params.p_page, 2);

  assert.equal(await ctx.supabaseFetchMySubmissionsPage({ collectedBy: 'rec-1', search: 'missing' }), null);

  const emptyLookup = await ctx.supabaseSearchSamplesLookup('   ');
  assert.equal(emptyLookup.length, 0);
  const found = await ctx.supabaseSearchSamplesLookup('1050', 10);
  assert.equal(found.length, 1);
  assert.equal(found[0].report_number, 'RPT-1');
});

test('initDB receptionist mode fetches lightweight core only and falls back if RPC missing', async () => {
  const fetched = [];
  const ctx = createBaseContext({
    initSupabase: () => ({}),
    supabaseClient: {},
    supabaseFetch: async (table) => { fetched.push(table); return []; },
    supabaseFetchRecReturnedCount: async () => 3,
  });
  loadScript(ctx, 'js/db.js');

  await ctx.initDB({ mode: 'receptionist' });
  const dbSnap = JSON.parse(vm.runInContext('JSON.stringify(DB)', ctx));
  assert.deepEqual(fetched.sort(), ['labs', 'system_state', 'tests', 'users']);
  assert.equal(dbSnap.receptionistMode, true);
  assert.equal(dbSnap.recReturnedCount, 3);
  assert.equal(dbSnap.samples.length, 0);

  // Fallback path when RPC is missing
  const fetched2 = [];
  const ctx2 = createBaseContext({
    initSupabase: () => ({}),
    supabaseClient: {},
    supabaseFetch: async (table) => { fetched2.push(table); return []; },
    supabaseFetchRecReturnedCount: async () => null,
  });
  loadScript(ctx2, 'js/db.js');
  await ctx2.initDB({ mode: 'receptionist' });
  const dbSnap2 = JSON.parse(vm.runInContext('JSON.stringify(DB)', ctx2));
  assert.equal(dbSnap2.receptionistMode, false);
  assert.ok(fetched2.includes('samples'));
  assert.ok(fetched2.includes('saved_reports'));
});

test('renderMySubmissions paginates 10/page via API, caches pages, and ignores stale responses', async () => {
  const els = new Map([
    ['my-submissions-tbody', makeEl('my-submissions-tbody')],
    ['my-sub-pagination', makeEl('my-sub-pagination', { display: 'none' })],
    ['mySubPrevBtn', makeEl('mySubPrevBtn', { disabled: true })],
    ['mySubNextBtn', makeEl('mySubNextBtn', { disabled: true })],
    ['mySubPageIndicator', makeEl('mySubPageIndicator')],
  ]);
  const calls = [];
  let resolveSlow = null;

  const ctx = createBaseContext({
    _elements: els,
    escHtml: (s) => String(s ?? ''),
    statusBadge: (s) => `[${s}]`,
    formatDate: (s) => String(s ?? ''),
    formatReasonWithNote: (s) => String(s ?? ''),
    getLab: () => ({ lab_name: 'AAS' }),
    supabaseFetchMySubmissionsPage: async (args) => {
      calls.push(args);
      if (args.search === 'slow') return new Promise(r => { resolveSlow = r; });
      if (args.search === 'fast') {
        return { rows: [{ submissionId: 'FAST-SUB', customer_name: 'Fast', lab_id: 'lab-1', test_name: 'Au', sampleCount: 1, firstSampleId: '26-07-AAS-FAST-001', lastSampleId: '26-07-AAS-FAST-001', statusSummary: 'assigned', hasReturned: false, returnedCount: 0, returnReasons: '' }], total_count: 1, page: 1, page_size: 10 };
      }
      return {
        rows: [{ submissionId: 'SUB-' + args.page, customer_name: 'Client ' + args.page, lab_id: 'lab-1', test_name: 'Cu', sampleCount: 2, firstSampleId: '26-07-AAS-1001-001', lastSampleId: '26-07-AAS-1001-002', statusSummary: 'assigned', hasReturned: false, returnedCount: 0, returnReasons: '' }],
        total_count: 23,
        page: args.page,
        page_size: 10,
      };
    },
  });

  loadScript(ctx, 'js/receptionist.js');
  vm.runInContext(`recSession = { id: 'rec-1', full_name: 'Rec' };`, ctx);

  await ctx.renderMySubmissions();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].pageSize, 10);
  assert.equal(els.get('mySubPageIndicator').textContent, 'Page 1 of 3');
  assert.equal(els.get('mySubPrevBtn').disabled, true);
  assert.equal(els.get('mySubNextBtn').disabled, false);

  // Cache hit
  await ctx.renderMySubmissions();
  assert.equal(calls.length, 1);

  // Race condition protection
  vm.runInContext(`mySubSearch = 'slow'; mySubPage = 1;`, ctx);
  const pSlow = ctx.renderMySubmissions();
  vm.runInContext(`mySubSearch = 'fast'; mySubPage = 1;`, ctx);
  await ctx.renderMySubmissions();
  assert.ok(els.get('my-submissions-tbody').innerHTML.includes('FAST-SUB'));
  resolveSlow({ rows: [{ submissionId: 'OLD-SLOW', sampleCount: 1, statusSummary: 'assigned' }], total_count: 1, page: 1, page_size: 10 });
  await pSlow;
  assert.ok(els.get('my-submissions-tbody').innerHTML.includes('FAST-SUB'));
  assert.ok(!els.get('my-submissions-tbody').innerHTML.includes('OLD-SLOW'));
});

test('renderLookup uses server-side API search and ignores stale responses', async () => {
  const els = new Map([
    ['lookup-input', makeEl('lookup-input', { value: '' })],
    ['lookup-results', makeEl('lookup-results')],
  ]);
  const calls = [];
  let resolveSlow = null;

  const ctx = createBaseContext({
    _elements: els,
    escHtml: (s) => String(s ?? ''),
    statusBadge: (s) => `[${s}]`,
    formatDateTime: (s) => String(s ?? ''),
    normalizeElementSymbol: (s) => String(s ?? ''),
    getLab: () => ({ lab_name: 'AAS' }),
    getReportForSample: () => null,
    supabaseSearchSamplesLookup: async (q, limit) => {
      calls.push({ q, limit });
      if (q === 'slow') return new Promise(r => { resolveSlow = r; });
      return [{ id: 's-fast', sampleId: '26-07-AAS-9999-001', submissionId: '9999', status: 'completed', selectedElements: ['Au'], report_number: 'RPT-9999' }];
    },
  });

  loadScript(ctx, 'js/receptionist.js');

  // Empty query triggers no API call
  await ctx.renderLookup();
  assert.equal(calls.length, 0);

  // Slow then fast query
  els.get('lookup-input').value = 'slow';
  const pSlow = ctx.renderLookup();
  els.get('lookup-input').value = '9999';
  await ctx.renderLookup();
  assert.equal(calls.length, 2);
  assert.ok(els.get('lookup-results').innerHTML.includes('26-07-AAS-9999-001'));
  assert.ok(els.get('lookup-results').innerHTML.includes('RPT-9999'));

  resolveSlow([{ id: 's-old', sampleId: 'OLD-SAMPLE', status: 'assigned' }]);
  await pSlow;
  assert.ok(!els.get('lookup-results').innerHTML.includes('OLD-SAMPLE'));
});

test('switchRecTab never calls full refreshTable("samples") and honors 60s TTL', async () => {
  let fullSampleRefresh = 0;
  let returnedRefresh = 0;
  let mySubCalls = 0;

  const els = new Map([
    ['my-submissions-tbody', makeEl('my-submissions-tbody')],
    ['my-sub-pagination', makeEl('my-sub-pagination', { display: 'none' })],
    ['review-tbody', makeEl('review-tbody')],
    ['review-pagination', makeEl('review-pagination', { display: 'none' })],
    ['rec-tab-submissions', makeEl('rec-tab-submissions')],
    ['rec-tab-review', makeEl('rec-tab-review')],
  ]);

  const ctx = createBaseContext({
    _elements: els,
    DB: { receptionistMode: true, recReturnedCount: 2 },
    getReturnedSampleCount: () => 2,
    getReturnedSubmissions: () => [],
    refreshTable: async () => { fullSampleRefresh++; },
    refreshSamplesByStatus: async () => { returnedRefresh++; return []; },
    supabaseFetchRecReturnedCount: async () => 2,
    supabaseFetchMySubmissionsPage: async () => { mySubCalls++; return { rows: [], total_count: 0, page: 1, page_size: 10 }; },
  });

  loadScript(ctx, 'js/receptionist.js');
  vm.runInContext(`recSession = { id: 'rec-1', full_name: 'Rec' }; lastReturnedCountRefreshAt = Date.now();`, ctx);

  await ctx.switchRecTab('rec-tab-submissions');
  assert.equal(fullSampleRefresh, 0);
  assert.equal(mySubCalls, 1);

  await ctx.switchRecTab('rec-tab-review');
  assert.equal(fullSampleRefresh, 0);
  assert.equal(returnedRefresh, 1);

  // Within 60s TTL — no extra refresh on Review tab
  await ctx.switchRecTab('rec-tab-review');
  assert.equal(returnedRefresh, 1);
  assert.equal(fullSampleRefresh, 0);
});
