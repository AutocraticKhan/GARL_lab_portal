/* ============================================================
   tests/assigned-toggle.test.js — Unit tests for assigned sample
   progress toggle and stale analyst claim handling.
   Run with:  node --test tests/assigned-toggle.test.js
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

function createLabContext(extra = {}) {
  const claims = extra.claims || {};
  const ctx = createBaseContext({
    getSampleAnalyst: (id) => claims[id] || null,
    escHtml: (s) => String(s ?? ''),
    formatDateTime: (s) => String(s ?? ''),
    showToast() {},
    renderLabStats() {},
    renderAssignedSamples() {},
    openSubmissionPanel() {},
    refreshSampleAnalysts: async () => {},
    ...extra,
  });
  loadScript(ctx, 'js/lab-engineer.js');
  vm.runInContext(
    `engSession = ${JSON.stringify(extra.engSession || { id: 'usr-b', full_name: 'Analyst B', lab_id: 'lab-1' })};`,
    ctx
  );
  return ctx;
}

function createDBContext(extra = {}) {
  const ctx = createBaseContext({
    initSupabase: () => ({}),
    supabaseClient: {},
    supabaseFetch: async () => [],
    supabaseFindOne: async () => null,
    supabaseUpsert: async () => true,
    supabaseUpdate: async () => true,
    supabaseUpdateMany: async () => true,
    supabaseDelete: async () => true,
    supabaseDeleteMany: async () => true,
    currentUser: () => ({ id: 'usr-b', full_name: 'Analyst B' }),
    generateId: (() => { let n = 0; return (p) => `${p}-${++n}`; })(),
    getReopenWindowInfo: () => ({ withinWindow: true, deadline: new Date() }),
    isSampleDone: (s) => s.status === 'completed' || s.status === 'archived',
    isSampleReturned: (s) => s.status === 'returned',
    isSampleArchived: (s) => s.status === 'archived',
    ...extra,
  });
  loadScript(ctx, 'js/db.js');
  return ctx;
}

test('buildSampleProgressToggle: renders enabled toggle for assigned and received samples', () => {
  const ctx = createLabContext();
  const assignedHtml = ctx.buildSampleProgressToggle({ id: 's-1', status: 'assigned' });
  assert.match(assignedHtml, /onchange="toggleSampleProgress\('s-1', this\.checked\)"/);
  assert.doesNotMatch(assignedHtml, /\bdisabled\b/);
  assert.doesNotMatch(assignedHtml, /\bchecked\b/);
  assert.match(assignedHtml, /Assigned &lt;-&gt; In Progress|Assigned <-> In Progress/);

  const receivedHtml = ctx.buildSampleProgressToggle({ id: 's-2', status: 'received' });
  assert.match(receivedHtml, /onchange="toggleSampleProgress\('s-2', this\.checked\)"/);
  assert.doesNotMatch(receivedHtml, /\bdisabled\b/);

  // Non-toggleable statuses stay empty
  assert.equal(ctx.buildSampleProgressToggle({ id: 's-3', status: 'completed' }), '');
  assert.equal(ctx.buildSampleProgressToggle({ id: 's-4', status: 'returned' }), '');
  assert.equal(ctx.buildSampleProgressToggle({ id: 's-5', status: 'archived' }), '');
});

test('buildSampleProgressToggle: unlocks assigned sample with stale claim row, keeps other analyst in_progress locked', () => {
  const staleClaim = {
    id: 'ana-1',
    sample_id: 's-1',
    analyst_id: 'usr-a',
    analyst_name: 'Analyst A',
    status: 'in_progress',
    toggled_at: '2026-12-01T10:00:00Z',
  };
  const ctx = createLabContext({ claims: { 's-1': staleClaim, 's-2': staleClaim } });

  // Sample reset to 'assigned' -> unlocked and no stale analyst chip
  const assignedHtml = ctx.buildSampleProgressToggle({ id: 's-1', status: 'assigned' });
  assert.match(assignedHtml, /onchange="toggleSampleProgress\('s-1', this\.checked\)"/);
  assert.doesNotMatch(assignedHtml, /\bdisabled\b/);
  assert.doesNotMatch(assignedHtml, /🔬/);

  // Sample genuinely 'in_progress' claimed by Analyst A -> locked with chip
  const inProgHtml = ctx.buildSampleProgressToggle({ id: 's-2', status: 'in_progress' });
  assert.match(inProgHtml, /\bdisabled\b/);
  assert.match(inProgHtml, /checked/);
  assert.match(inProgHtml, /Analyst A/);
});

test('toggleAllSamplesProgress: includes assigned samples with received samples', async () => {
  const claimedBatch = [];
  const statusBatch = [];
  const samples = [
    { id: 's-1', status: 'received' },
    { id: 's-2', status: 'assigned' },
    { id: 's-3', status: 'completed' },
  ];
  const ctx = createLabContext({
    getSubmissionsForLab: () => [{ submissionId: '1001', samples }],
    claimSampleAnalystBatch: async (list) => { claimedBatch.push(...list.map(s => s.id)); },
    setSampleStatusBatch: async (ids, status) => { statusBatch.push({ ids, status }); return ids.length; },
  });

  await ctx.toggleAllSamplesProgress('1001');
  assert.deepEqual(claimedBatch, ['s-1', 's-2']);
  assert.deepEqual(statusBatch, [{ ids: ['s-1', 's-2'], status: 'in_progress' }]);
});

test('toggleAllSamplesProgress: falls back per sample when assigned sample has a stale in_progress claim', async () => {
  const claimed = [];
  const statusUpdates = [];
  const staleClaim = {
    id: 'ana-1',
    sample_id: 's-2',
    analyst_id: 'usr-a',
    analyst_name: 'Analyst A',
    status: 'in_progress',
  };
  const samples = [
    { id: 's-1', status: 'received' },
    { id: 's-2', status: 'assigned' },
  ];
  const ctx = createLabContext({
    claims: { 's-2': staleClaim },
    getSubmissionsForLab: () => [{ submissionId: '1002', samples }],
    claimSampleAnalystBatch: async () => { throw new Error('conflict -> fallback'); },
    claimSampleAnalyst: async (s) => { claimed.push(s.id); },
    setSampleStatus: async (id, status) => { statusUpdates.push([id, status]); },
  });

  await ctx.toggleAllSamplesProgress('1002');
  assert.deepEqual(claimed, ['s-1', 's-2']);
  assert.deepEqual(statusUpdates, [['s-1', 'in_progress'], ['s-2', 'in_progress']]);
});

test('claimSampleAnalyst: replaces stale claim on assigned sample when live DB status is assigned', async () => {
  const deleted = [];
  const upserted = [];
  const ctx = createDBContext({
    supabaseFindOne: async (table, col, val) => {
      if (table === 'sample_analysts') {
        return { id: 'ana-old', sample_id: 's-1', analyst_id: 'usr-a', analyst_name: 'Analyst A', status: 'in_progress' };
      }
      if (table === 'samples') {
        return { id: val, status: 'assigned' };
      }
      return null;
    },
    supabaseDelete: async (table, id) => { deleted.push([table, id]); return true; },
    supabaseUpsert: async (table, row) => { upserted.push([table, row]); return true; },
  });

  const db = vm.runInContext('DB', ctx);
  db.samples = [{ id: 's-1', submissionId: '1001', status: 'assigned' }];
  db.sampleAnalysts = [{ id: 'ana-old', sample_id: 's-1', analyst_id: 'usr-a', analyst_name: 'Analyst A', status: 'in_progress' }];

  const row = await ctx.claimSampleAnalyst(db.samples[0], { id: 'usr-b', full_name: 'Analyst B' });
  assert.deepEqual(deleted, [['sample_analysts', 'ana-old']]);
  assert.equal(upserted.length, 1);
  assert.equal(row.analyst_id, 'usr-b');
  assert.equal(row.status, 'in_progress');
});

test('claimSampleAnalyst: rejects race condition when live DB status is in_progress', async () => {
  let deleteCalled = false;
  const ctx = createDBContext({
    supabaseFindOne: async (table) => {
      if (table === 'sample_analysts') {
        return { id: 'ana-live', sample_id: 's-1', analyst_id: 'usr-a', analyst_name: 'Analyst A', status: 'in_progress' };
      }
      if (table === 'samples') {
        return { id: 's-1', status: 'in_progress' };
      }
      return null;
    },
    supabaseDelete: async () => { deleteCalled = true; return true; },
  });

  const db = vm.runInContext('DB', ctx);
  db.samples = [{ id: 's-1', submissionId: '1001', status: 'assigned' }];

  await assert.rejects(
    () => ctx.claimSampleAnalyst(db.samples[0], { id: 'usr-b', full_name: 'Analyst B' }),
    /already being analysed by Analyst A/
  );
  assert.equal(deleteCalled, false);
  assert.equal(db.samples[0].status, 'in_progress');
});

test('syncSampleAnalystsBatch: flips stale in_progress claims to received without reassigning owner', async () => {
  const updates = [];
  const ctx = createDBContext({
    supabaseFetch: async (table) => {
      if (table === 'sample_analysts') {
        return [
          { id: 'ana-1', sample_id: 's-1', analyst_id: 'usr-a', analyst_name: 'Analyst A', status: 'in_progress' },
          { id: 'ana-2', sample_id: 's-2', analyst_id: 'usr-a', analyst_name: 'Analyst A', status: 'received' },
          { id: 'ana-3', sample_id: 's-3', analyst_id: 'usr-a', analyst_name: 'Analyst A', status: 'in_progress' },
        ];
      }
      return [];
    },
    supabaseUpdateMany: async (table, ids, patch) => {
      updates.push({ table, ids, patch });
      return true;
    },
  });

  const count = await ctx.syncSampleAnalystsBatch(['s-1', 's-2'], 'assigned');
  assert.equal(count, 1);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].table, 'sample_analysts');
  assert.deepEqual(updates[0].ids, ['ana-1']);
  assert.equal(updates[0].patch.status, 'received');
  assert.equal('analyst_id' in updates[0].patch, false);
  assert.equal('analyst_name' in updates[0].patch, false);
});

test('reopenSampleForReanalysis: releases stale analyst claim to received', async () => {
  const claimUpdates = [];
  const ctx = createDBContext({
    supabaseFindOne: async (table) => {
      if (table === 'sample_analysts') {
        return { id: 'ana-1', sample_id: 's-1', analyst_id: 'usr-a', analyst_name: 'Analyst A', status: 'in_progress' };
      }
      return null;
    },
    supabaseUpdate: async (table, id, patch) => {
      if (table === 'sample_analysts') claimUpdates.push({ id, patch });
      return true;
    },
  });

  const db = vm.runInContext('DB', ctx);
  db.samples = [{ id: 's-1', status: 'completed', completed_at: new Date().toISOString() }];

  await ctx.reopenSampleForReanalysis('s-1');
  assert.equal(db.samples[0].status, 'assigned');
  assert.equal(claimUpdates.length, 1);
  assert.equal(claimUpdates[0].id, 'ana-1');
  assert.equal(claimUpdates[0].patch.status, 'received');
});
