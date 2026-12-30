/* ============================================================
   tests/security.test.js — Unit tests for v2 security hardening
   Run with:  node --test tests/security.test.js
   Zero external dependencies (uses Node.js built-in test runner).
   ============================================================ */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function readFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function makeFakeElement(tag = 'div') {
  return {
    tagName: tag.toUpperCase(),
    className: '',
    id: '',
    innerHTML: '',
    textContent: '',
    value: '',
    style: {},
    dataset: {},
    children: [],
    parentNode: null,
    href: '',
    download: '',
    setAttribute() {},
    getAttribute() { return ''; },
    hasAttribute(attr) { return this._attrs ? this._attrs.has(attr) : false; },
    appendChild(child) {
      this.children.push(child);
      if (child && typeof child === 'object') child.parentNode = this;
      return child;
    },
    remove() {
      if (this.parentNode && Array.isArray(this.parentNode.children)) {
        this.parentNode.children = this.parentNode.children.filter(c => c !== this);
      }
    },
    addEventListener() {},
    click() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    classList: { add() {}, remove() {}, contains() { return false; } },
  };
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
    Blob: class Blob { constructor(parts, opts) { this.parts = parts; this.opts = opts; } },
    URL: { createObjectURL: () => 'blob:mock', revokeObjectURL() {} },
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
      createElement: (tag) => makeFakeElement(tag),
      createDocumentFragment: () => makeFakeElement('fragment'),
      body: makeFakeElement('body'),
    },
    URLSearchParams,
    ...overrides,
  };
  ctx.globalThis = ctx;
  return vm.createContext(ctx);
}

function loadScript(ctx, relPath) {
  vm.runInContext(readFile(relPath), ctx, { filename: relPath });
  return ctx;
}

// ── 1. escHtml & showToast (XSS) ──────────────────────────────
test('utils.js: escHtml properly escapes HTML special characters', () => {
  const ctx = createBaseContext();
  loadScript(ctx, 'js/utils.js');
  assert.equal(
    ctx.escHtml(`<img src=x onerror="alert('1')">&`),
    '&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;'
  );
  assert.equal(ctx.escHtml(null), '');
  assert.equal(ctx.escHtml(42), '42');
});

test('utils.js: showToast renders message via textContent (no innerHTML injection)', () => {
  const container = makeFakeElement('div');
  const ctx = createBaseContext({
    document: {
      hidden: false,
      readyState: 'complete',
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {},
      getElementById: (id) => (id === 'toast-container' ? container : null),
      querySelector() { return null; },
      querySelectorAll() { return []; },
      createElement: (tag) => makeFakeElement(tag),
      body: makeFakeElement('body'),
    },
  });
  loadScript(ctx, 'js/utils.js');

  const payload = '<script>alert(1)</script>';
  ctx.showToast(payload, 'error');
  assert.equal(container.children.length, 1);
  const toast = container.children[0];
  assert.equal(toast.innerHTML, '');
  assert.equal(toast.children[1].textContent, payload);
});

// ── 2. CSV formula injection neutralization ───────────────────
test('utils.js: downloadCSV neutralizes formula strings while preserving numeric negatives', () => {
  let capturedBlob = null;
  const ctx = createBaseContext({
    Blob: class Blob { constructor(parts) { capturedBlob = parts.join(''); } },
  });
  loadScript(ctx, 'js/utils.js');

  ctx.downloadCSV('test.csv', [
    { a: '=SUM(1,2)', b: '+cmd', c: '-cmd|calc', d: '@SUM', e: -12.5, f: '-12.5', g: 'safe' },
  ]);
  assert.ok(capturedBlob);
  const lines = capturedBlob.replace(/^\uFEFF/, '').split('\r\n');
  assert.equal(lines[1], "\"'=SUM(1,2)\",'+cmd,'-cmd|calc,'@SUM,-12.5,-12.5,safe");
});

// ── 3. ?session= restricted to file:// ────────────────────────
test('auth.js: currentUser ignores ?session= on https: and allows it on file:', () => {
  const forged = encodeURIComponent(JSON.stringify({ role: 'admin', username: 'attacker' }));

  const httpsCtx = createBaseContext({
    window: { location: { protocol: 'https:', search: '?session=' + forged, href: '' }, addEventListener() {} },
  });
  loadScript(httpsCtx, 'js/auth.js');
  assert.equal(httpsCtx.currentUser(), null);
  assert.equal(httpsCtx.localStorage.getItem('garl_session'), null);

  const fileCtx = createBaseContext({
    window: { location: { protocol: 'file:', search: '?session=' + forged, href: '' }, addEventListener() {} },
  });
  loadScript(fileCtx, 'js/auth.js');
  assert.equal(fileCtx.currentUser().role, 'admin');
});

// ── 4. console.log persistence disabled on https: ─────────────
test('utils.js: console.log is not persisted to localStorage on https:', () => {
  const ctx = createBaseContext({
    window: { location: { protocol: 'https:', search: '', href: '' }, addEventListener() {} },
  });
  loadScript(ctx, 'js/utils.js');
  ctx.console.log('sensitive username');
  assert.equal(ctx.localStorage.getItem('garl_debug_logs'), null);
});

// ── 5. supabase.js column selection & RPC login ───────────────
test('supabase.js: supabaseFetch passes explicit columns to select()', async () => {
  let selectedCols = null;
  const mock = {
    from() {
      return {
        select(cols) { selectedCols = cols; return this; },
        order() { return this; },
        range: async () => ({ data: [], error: null }),
      };
    },
  };
  const ctx = createBaseContext();
  loadScript(ctx, 'js/supabase.js');
  vm.runInContext('supabaseClient = __mock;', Object.assign(ctx, { __mock: mock }));

  await ctx.supabaseFetch('users', 'id,username,role');
  assert.equal(selectedCols, 'id,username,role');
});

test('supabase.js: supabaseLogin uses garl_verify_login RPC and never falls back on invalid credentials', async () => {
  let tableQueried = false;
  let rpcArgs = null;
  const mock = {
    auth: {
      signInWithPassword: async () => ({ data: null, error: { message: 'Invalid login credentials' } }),
      signOut: async () => ({}),
    },
    rpc: async (name, args) => {
      rpcArgs = { name, args };
      if (args.p_password === 'correct-pass') {
        return {
          data: { ok: true, user: { id: 'usr-1', username: 'alice', role: 'lab_engineer', lab_id: 'lab-1', full_name: 'Alice' } },
          error: null,
        };
      }
      return { data: { ok: false, error: 'Invalid username or password.' }, error: null };
    },
    from() {
      tableQueried = true;
      return { select() { return this; }, eq() { return this; }, limit: async () => ({ data: [], error: null }) };
    },
  };
  const ctx = createBaseContext();
  loadScript(ctx, 'js/supabase.js');
  vm.runInContext('supabaseClient = __mock;', Object.assign(ctx, { __mock: mock }));

  const session = await ctx.supabaseLogin('  Alice ', 'correct-pass');
  assert.equal(rpcArgs.name, 'garl_verify_login');
  assert.equal(rpcArgs.args.p_username, 'alice');
  assert.equal(session.id, 'usr-1');
  assert.equal(tableQueried, false);

  await assert.rejects(() => ctx.supabaseLogin('alice', 'wrong'), /Invalid username or password\./);
  assert.equal(tableQueried, false);
});

test('supabase.js: supabaseLogin falls back safely when RPC is not installed yet (PGRST202)', async () => {
  const mock = {
    auth: {
      signInWithPassword: async () => ({ data: null, error: { message: 'Invalid login credentials' } }),
      signOut: async () => ({}),
    },
    rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }),
    from() {
      return {
        select() { return this; },
        eq() { return this; },
        limit: async () => ({
          data: [{ id: 'usr-2', username: 'bob', password: 'legacy-password', role: 'receptionist', active: true, full_name: 'Bob' }],
          error: null,
        }),
      };
    },
  };
  const ctx = createBaseContext();
  loadScript(ctx, 'js/supabase.js');
  vm.runInContext('supabaseClient = __mock;', Object.assign(ctx, { __mock: mock }));

  const session = await ctx.supabaseLogin('bob', 'legacy-password');
  assert.equal(session.id, 'usr-2');

  // Must refuse Auth/removed markers even in fallback
  mock.from = () => ({
    select() { return this; },
    eq() { return this; },
    limit: async () => ({
      data: [{ id: 'usr-3', username: 'authu', password: 'AUTH#no-login#abc', role: 'admin', active: true, full_name: 'Auth' }],
      error: null,
    }),
  });
  await assert.rejects(() => ctx.supabaseLogin('authu', 'AUTH#no-login#abc'), /Invalid username or password\./);
});

test('supabase.js: admin RPC helpers detect missing RPC cleanly', async () => {
  const mock = {
    rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }),
  };
  const ctx = createBaseContext();
  loadScript(ctx, 'js/supabase.js');
  vm.runInContext('supabaseClient = __mock;', Object.assign(ctx, { __mock: mock }));

  assert.deepEqual(await ctx.supabaseSetUserPasswordHash('usr-1', 'secret12'), { ok: false, missing: true });
  assert.deepEqual(await ctx.supabaseCreateLocalUserHashed({ id: 'usr-9', username: 'x', password: 'secret12', role: 'admin', full_name: 'X' }), { ok: false, missing: true });
});

// ── 6. Deployment & HTML hardening checks ─────────────────────
test('static.yml stages only public assets into _site', () => {
  const yml = readFile('.github/workflows/static.yml');
  assert.match(yml, /path:\s*'_site'/);
  assert.doesNotMatch(yml, /path:\s*'\.'/);
});

test('redme.txt no longer contains the leaked plaintext line', () => {
  const readme = readFile('redme.txt');
  assert.doesNotMatch(readme, /ilovepakistansba/i);
});

test('HTML pages set no-referrer and Chart.js includes SRI integrity hash', () => {
  for (const page of [
    'index.html',
    'pages/admin-dashboard.html',
    'pages/lab-dashboard.html',
    'pages/progress-report.html',
    'pages/receptionist-dashboard.html',
    'pages/analyst-progress-detailed-report.html',
  ]) {
    assert.match(readFile(page), /name="referrer"\s+content="no-referrer"/, `${page} missing no-referrer meta`);
  }
  assert.match(readFile('pages/lab-dashboard.html'), /Chart\.js\/4\.4\.1\/chart\.umd\.min\.js"[^>]*integrity="sha512-/);
});
