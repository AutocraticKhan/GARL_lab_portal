/* ============================================================
   tests/submission-numbering.test.js — Unit tests for year-scoped
   submission IDs, rollover ordering, local date handling, and
   sample ID preview/generation consistency.
   Run with:  node --test tests/submission-numbering.test.js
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
  return {
    id,
    value: initial.value ?? '',
    innerHTML: initial.innerHTML ?? '',
    textContent: initial.textContent ?? '',
    disabled: !!initial.disabled,
    style: { display: initial.display ?? '' },
    dataset: {},
    classList: { add() {}, remove() {}, contains() { return false; } },
    addEventListener() {},
    appendChild() {},
    querySelector() { return makeEl('btn'); },
    querySelectorAll() { return []; },
  };
}

function createCtx(overrides = {}) {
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
    CustomEvent: class CustomEvent { constructor(name) { this.name = name; } },
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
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

function load(ctx, relPath) {
  vm.runInContext(readJS(relPath), ctx, { filename: relPath });
  return ctx;
}

test('utils: localDateISO and parseDateParts avoid UTC timezone shifts', () => {
  const ctx = createCtx();
  load(ctx, 'js/utils.js');

  // Construct a local Date representing 2027-01-01 01:30 local time
  const localJan1 = new Date(2027, 0, 1, 1, 30, 0);
  assert.equal(ctx.localDateISO(localJan1), '2027-01-01');

  assert.deepEqual(
    JSON.parse(JSON.stringify(ctx.parseDateParts('2027-01-01'))),
    { year: 2027, month: 1 }
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(ctx.parseDateParts('2026-12-31'))),
    { year: 2026, month: 12 }
  );
});

test('utils: formatSubmissionId, extractSubmissionSequence, and generateSampleIDs handle year-prefixed and legacy IDs', () => {
  const ctx = createCtx();
  load(ctx, 'js/utils.js');

  assert.equal(ctx.formatSubmissionId(2027, 1006), '27-1006');
  assert.equal(ctx.formatSubmissionId(2027, '1001'), '27-1001');
  assert.equal(ctx.formatSubmissionId(2027, '27-1006'), '27-1006');

  assert.equal(ctx.extractSubmissionSequence('27-1006'), 1006);
  assert.equal(ctx.extractSubmissionSequence('1006'), 1006);
  assert.equal(ctx.extractSubmissionSequence(1006), 1006);

  const idsFromPrefixed = ctx.generateSampleIDs('AAS', '27-1006', 3, '2027-01-01');
  assert.deepEqual(
    JSON.parse(JSON.stringify(idsFromPrefixed)),
    [
      { fullId: '27-01-AAS-1006-001', sampleNumber: '001' },
      { fullId: '27-01-AAS-1006-002', sampleNumber: '002' },
      { fullId: '27-01-AAS-1006-003', sampleNumber: '003' },
    ]
  );

  const idsFromLegacy = ctx.generateSampleIDs('WDX', 1001, 2, '2027-01-01');
  assert.equal(idsFromLegacy[0].fullId, '27-01-WDX-1001-001');
  assert.equal(idsFromLegacy[1].fullId, '27-01-WDX-1001-002');
});

test('db: getEffectiveSubmissionCounter rolls over forward only and never backwards', () => {
  const ctx = createCtx();
  load(ctx, 'js/utils.js');
  load(ctx, 'js/db.js');

  // Year rollover 2026 -> 2027 resets to 1001
  const rollover = ctx.getEffectiveSubmissionCounter(
    { submissionYear: 2026, nextSubmissionId: 1290 },
    new Date(2027, 0, 1, 0, 15, 0)
  );
  assert.deepEqual(JSON.parse(JSON.stringify(rollover)), { year: 2027, nextSeq: 1001, didRollover: true });

  // Same year continues from stored counter
  const sameYear = ctx.getEffectiveSubmissionCounter(
    { submissionYear: 2027, nextSubmissionId: 1006 },
    new Date(2027, 0, 1, 19, 30, 0)
  );
  assert.deepEqual(JSON.parse(JSON.stringify(sameYear)), { year: 2027, nextSeq: 1006, didRollover: false });

  // Future stored year is never rolled backwards
  const noRollback = ctx.getEffectiveSubmissionCounter(
    { submissionYear: 2028, nextSubmissionId: 1012 },
    new Date(2027, 11, 31, 23, 59, 0)
  );
  assert.deepEqual(JSON.parse(JSON.stringify(noRollback)), { year: 2028, nextSeq: 1012, didRollover: false });
});

test('db: createSubmission refreshes counter, resets on year rollover, and returns year-scoped submissionId', async () => {
  const upserts = [];
  const ctx = createCtx({
    supabaseFetchByIn: async (table, col, values) => {
      assert.equal(table, 'system_state');
      return [
        { key: 'submissionYear', value: '2026' },
        { key: 'nextSubmissionId', value: '1290' },
      ];
    },
    supabaseUpsert: async (table, records, onConflict) => {
      upserts.push({ table, records: JSON.parse(JSON.stringify(records)), onConflict });
      return true;
    },
  });
  load(ctx, 'js/utils.js');
  load(ctx, 'js/db.js');

  const expectedYear = new Date().getFullYear();
  const expectedYY = String(expectedYear % 100).padStart(2, '0');
  const sub = await ctx.createSubmission({ date: `${expectedYear}-01-01`, labCode: 'WDX', sampleCount: 2 });

  assert.equal(sub.submissionId, `${expectedYY}-1001`);
  assert.equal(upserts[0].table, 'submissions');
  assert.equal(upserts[0].records.submissionId, `${expectedYY}-1001`);
  assert.equal(upserts[1].table, 'system_state');
  assert.deepEqual(upserts[1].records, [
    { key: 'nextSubmissionId', value: '1002' },
    { key: 'submissionYear', value: String(expectedYear) },
  ]);
});

test('receptionist: buildPreviewId includes month and rollover sequence, matching saved format', () => {
  const els = new Map([
    ['submission-lab', makeEl('submission-lab', { value: 'lab-001' })],
    ['submission-date', makeEl('submission-date', { value: `${new Date().getFullYear()}-01-01` })],
  ]);
  const ctx = createCtx({
    _elements: els,
    getLab: () => ({ id: 'lab-001', lab_name: 'AAS', lab_code: 'AAS' }),
  });
  load(ctx, 'js/utils.js');
  load(ctx, 'js/db.js');
  load(ctx, 'js/receptionist.js');

  const year = new Date().getFullYear();
  const yy = String(year % 100).padStart(2, '0');

  // Stale previous-year counter should preview 1001 (not 1290) with the 2-digit month
  vm.runInContext(`
    DB.labs = [{ id: 'lab-001', lab_name: 'AAS', lab_code: 'AAS', active: true }];
    DB.systemState = { submissionYear: ${year - 1}, nextSubmissionId: 1290 };
  `, ctx);
  assert.equal(ctx.buildPreviewId(1), `${yy}-01-AAS-1001-001`);

  // Current-year counter should preview 1006 with month 01
  vm.runInContext(`DB.systemState = { submissionYear: ${year}, nextSubmissionId: 1006 };`, ctx);
  assert.equal(ctx.buildPreviewId(3), `${yy}-01-AAS-1006-003`);
});

test('receptionist: handleSubmissionSubmit allocates submissionId BEFORE generating sample IDs', async () => {
  const year = new Date().getFullYear();
  const yy = String(year % 100).padStart(2, '0');
  const createdSampleInputs = [];
  const callOrder = [];

  const els = new Map([
    ['submission-lab', makeEl('submission-lab', { value: 'lab-003' })],
    ['submission-date', makeEl('submission-date', { value: `${year}-01-01` })],
    ['customer-name', makeEl('customer-name', { value: 'Test Client' })],
    ['customer-contact', makeEl('customer-contact', { value: '' })],
    ['customer-address', makeEl('customer-address', { value: '' })],
    ['customer-note', makeEl('customer-note', { value: '' })],
    ['customer-cnic', makeEl('customer-cnic', { value: '' })],
    ['sample-location', makeEl('sample-location', { value: '' })],
    ['bulkSampleType', makeEl('bulkSampleType', { value: '' })],
    ['bulkTestType', makeEl('bulkTestType', { value: '' })],
    ['bulkSampleCount', makeEl('bulkSampleCount', { value: '' })],
    ['bulkElementPicker', makeEl('bulkElementPicker')],
    ['bulkSelectedElements', makeEl('bulkSelectedElements')],
    ['formSamplesBody', makeEl('formSamplesBody')],
    ['pendingPagination', makeEl('pendingPagination')],
    ['pendingPrevBtn', makeEl('pendingPrevBtn')],
    ['pendingNextBtn', makeEl('pendingNextBtn')],
    ['pendingPageButtons', makeEl('pendingPageButtons')],
    ['intake-confirm-body', makeEl('intake-confirm-body')],
    ['displayTableBody', makeEl('displayTableBody')],
  ]);

  const ctx = createCtx({
    _elements: els,
    getLab: () => ({ id: 'lab-003', lab_name: 'WDX', lab_code: 'WDX' }),
    supabaseFetchByIn: async () => [
      { key: 'submissionYear', value: String(year - 1) },
      { key: 'nextSubmissionId', value: '1290' },
    ],
    supabaseUpsert: async (table) => {
      if (table === 'submissions') callOrder.push('submissions');
      return true;
    },
    createSamplesForSubmission: async (inputs) => {
      callOrder.push('samples');
      createdSampleInputs.push(...inputs);
      return inputs;
    },
    showToast() {},
    openModal() {},
    renderSamplesTable() {},
    applyPickerElements() {},
  });
  load(ctx, 'js/utils.js');
  load(ctx, 'js/db.js');
  load(ctx, 'js/receptionist.js');

  ctx.createSamplesForSubmission = async (inputs) => {
    callOrder.push('samples');
    createdSampleInputs.push(...inputs);
    return inputs;
  };
  vm.runInContext(`
    recSession = { id: 'rec-1', full_name: 'Rec' };
    DB.labs = [{ id: 'lab-003', lab_name: 'WDX', lab_code: 'WDX', active: true }];
    DB.systemState = { submissionYear: ${year - 1}, nextSubmissionId: 1290 };
    pendingSamples = [
      { rowNum: 1, previewId: 'old', sampleType: 'Rock', testId: 't1', testName: 'WDX', elements: ['Si'], customer_id: '' },
      { rowNum: 2, previewId: 'old', sampleType: 'Rock', testId: 't1', testName: 'WDX', elements: ['Si'], customer_id: '' },
    ];
  `, ctx);

  await ctx.handleSubmissionSubmit({ preventDefault() {}, target: makeEl('form') });

  assert.deepEqual(callOrder, ['submissions', 'samples']);
  assert.equal(createdSampleInputs.length, 2);
  assert.equal(createdSampleInputs[0].submissionId, `${yy}-1001`);
  assert.equal(createdSampleInputs[0].sampleId, `${yy}-01-WDX-1001-001`);
  assert.equal(createdSampleInputs[1].sampleId, `${yy}-01-WDX-1001-002`);
});
