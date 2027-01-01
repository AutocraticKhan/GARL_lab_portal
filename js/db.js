/* ============================================================
   db.js — Data layer (Supabase only — no localStorage, no seeds)
   ============================================================ */

'use strict';

const DB = {
  users:   [],
  labs:    [],
  tests:   [],
  samples: [],
  reports: [],
  events:  [],
  submissions: [],
  savedReports: [],
  muReports: [],
  muSampleMasses: [],
  sampleAnalysts: [],
  sampleInstrumentUsage: [],
  systemState: { nextSubmissionId: 1001, submissionYear: null },
  elements: [],
  labStats: null,
  labEngineerMode: false,
  labEngineerLabId: null,
  labEngineerHistoryLoaded: false,
  receptionistMode: false,
  recReturnedCount: null,
};

// ── Test Types (analytical categories) ──────────────────────────
const TEST_TYPES = [
  { value: 'precious_metals', label: 'Precious Metals (Au, Ag, Pt, Pd)' },
  { value: 'base_metals',     label: 'Base Metals (Cu, Pb, Zn, Ni, Co)' },
  { value: 'major_oxides',    label: 'Major Oxides (Si, Al, Fe, Ca, Mg, etc.)' },
  { value: 'trace_elements',  label: 'Trace Elements (As, Ba, Cr, V, Zr, etc.)' },
  { value: 'ree',             label: 'REE / Rare Earth Elements' },
  { value: 'light_elements',  label: 'Light Elements (Li, Be, B)' },
  { value: 'mineralogy',      label: 'Mineralogy / XRD Phase Analysis' },
  { value: 'petrology',       label: 'Petrology & Thin Section' },
  { value: 'imaging',         label: 'SEM Imaging & Elemental Mapping' },
  { value: 'thermal',         label: 'Thermal Analysis (TGA, DSC, DTA)' },
  { value: 'sample_prep',     label: 'Sample Preparation (Crushing, Sieving)' },
  { value: 'environmental',   label: 'Environmental / Water Testing' },
];

function getTestTypeLabel(value) {
  const tt = TEST_TYPES.find(t => t.value === value);
  return tt ? tt.label : value;
}

function getTestTypes() {
  return TEST_TYPES;
}

// ── Elements (geochemical element library) ──────────────────────
const ELEMENTS_DATA = [
  { symbol: "Au", name: "Gold", category: "precious_metals" },
  { symbol: "Ag", name: "Silver", category: "precious_metals" },
  { symbol: "Pt", name: "Platinum", category: "precious_metals" },
  { symbol: "Pd", name: "Palladium", category: "precious_metals" },
  { symbol: "Cu", name: "Copper", category: "base_metals" },
  { symbol: "Pb", name: "Lead", category: "base_metals" },
  { symbol: "Zn", name: "Zinc", category: "base_metals" },
  { symbol: "Ni", name: "Nickel", category: "base_metals" },
  { symbol: "Co", name: "Cobalt", category: "base_metals" },
  { symbol: "Mo", name: "Molybdenum", category: "trace_elements" },
  { symbol: "Cd", name: "Cadmium", category: "trace_elements" },
  { symbol: "Cr", name: "Chromium", category: "trace_elements" },
  { symbol: "As", name: "Arsenic", category: "trace_elements" },
  { symbol: "Sb", name: "Antimony", category: "trace_elements" },
  { symbol: "Bi", name: "Bismuth", category: "trace_elements" },
  { symbol: "Hg", name: "Mercury", category: "trace_elements" },
  { symbol: "Sn", name: "Tin", category: "trace_elements" },
  { symbol: "W", name: "Tungsten", category: "trace_elements" },
  { symbol: "Se", name: "Selenium", category: "trace_elements" },
  { symbol: "Te", name: "Tellurium", category: "trace_elements" },
  { symbol: "Ba", name: "Barium", category: "trace_elements" },
  { symbol: "Sr", name: "Strontium", category: "trace_elements" },
  { symbol: "V", name: "Vanadium", category: "trace_elements" },
  { symbol: "Zr", name: "Zirconium", category: "trace_elements" },
  { symbol: "Nb", name: "Niobium", category: "trace_elements" },
  { symbol: "Ta", name: "Tantalum", category: "trace_elements" },
  { symbol: "Th", name: "Thorium", category: "trace_elements" },
  { symbol: "U", name: "Uranium", category: "trace_elements" },
  { symbol: "La", name: "Lanthanum", category: "ree" },
  { symbol: "Ce", name: "Cerium", category: "ree" },
  { symbol: "Pr", name: "Praseodymium", category: "ree" },
  { symbol: "Nd", name: "Neodymium", category: "ree" },
  { symbol: "Sm", name: "Samarium", category: "ree" },
  { symbol: "Eu", name: "Europium", category: "ree" },
  { symbol: "Gd", name: "Gadolinium", category: "ree" },
  { symbol: "Tb", name: "Terbium", category: "ree" },
  { symbol: "Dy", name: "Dysprosium", category: "ree" },
  { symbol: "Ho", name: "Holmium", category: "ree" },
  { symbol: "Er", name: "Erbium", category: "ree" },
  { symbol: "Tm", name: "Thulium", category: "ree" },
  { symbol: "Yb", name: "Ytterbium", category: "ree" },
  { symbol: "Lu", name: "Lutetium", category: "ree" },
  { symbol: "Y", name: "Yttrium", category: "ree" },
  { symbol: "Sc", name: "Scandium", category: "trace_elements" },
  { symbol: "Li", name: "Lithium", category: "light_elements" },
  { symbol: "Be", name: "Beryllium", category: "light_elements" },
  { symbol: "B", name: "Boron", category: "light_elements" },
  { symbol: "Na", name: "Sodium", category: "major_oxides" },
  { symbol: "Mg", name: "Magnesium", category: "major_oxides" },
  { symbol: "Al", name: "Aluminium", category: "major_oxides" },
  { symbol: "Si", name: "Silicon", category: "major_oxides" },
  { symbol: "P", name: "Phosphorus", category: "major_oxides" },
  { symbol: "S", name: "Sulphur", category: "light_elements" },
  { symbol: "Cl", name: "Chlorine", category: "light_elements" },
  { symbol: "K", name: "Potassium", category: "major_oxides" },
  { symbol: "Ca", name: "Calcium", category: "major_oxides" },
  { symbol: "Ti", name: "Titanium", category: "major_oxides" },
  { symbol: "Mn", name: "Manganese", category: "major_oxides" },
  { symbol: "Fe", name: "Iron", category: "major_oxides" },
  { symbol: "Rb", name: "Rubidium", category: "trace_elements" },
  { symbol: "Cs", name: "Caesium", category: "trace_elements" },
  { symbol: "Hf", name: "Hafnium", category: "trace_elements" },
  { symbol: "Ga", name: "Gallium", category: "trace_elements" },
  { symbol: "Ge", name: "Germanium", category: "trace_elements" },
  { symbol: "In", name: "Indium", category: "trace_elements" },
  { symbol: "Re", name: "Rhenium", category: "trace_elements" },
  { symbol: "Tl", name: "Thallium", category: "trace_elements" },
  { symbol: "F", name: "Fluorine", category: "light_elements" },
];
DB.elements = ELEMENTS_DATA;

// Predefined element groups (for quick-selection)
const ELEMENT_GROUPS = {
  'Precious Metals':     ['Au', 'Ag', 'Pt', 'Pd'],
  'Base Metals':         ['Cu', 'Pb', 'Zn', 'Ni', 'Co', 'Mo', 'Cd'],
  'Major Oxides':        ['Si', 'Al', 'Fe', 'Ca', 'Mg', 'Na', 'K', 'Ti', 'P', 'Mn'],
  'Light Elements':      ['Li', 'Be', 'B', 'Na', 'Mg', 'Al', 'Si', 'P', 'S', 'Cl', 'K', 'Ca'],
  'Trace Elements':      ['As', 'Ba', 'Bi', 'Cd', 'Cr', 'Cs', 'Ga', 'Ge', 'Hf', 'Hg', 'In', 'Nb', 'Rb', 'Sb', 'Sc', 'Sn', 'Sr', 'Ta', 'Te', 'Tl', 'Th', 'U', 'V', 'W', 'Zr'],
  'REE (Rare Earths)':   ['La', 'Ce', 'Pr', 'Nd', 'Sm', 'Eu', 'Gd', 'Tb', 'Dy', 'Ho', 'Er', 'Tm', 'Yb', 'Lu', 'Y', 'Sc'],
  'All Elements':        null  // special: selects everything
};

function loadElements() {
  DB.elements = ELEMENTS_DATA;
  return DB.elements;
}

function getAllElements() {
  return DB.elements || [];
}

function getElementsByCategory(category) {
  return (DB.elements || []).filter(e => e.category === category);
}

function getElementSymbols(groupName) {
  if (!ELEMENT_GROUPS[groupName]) return [];
  if (groupName === 'All Elements') return (DB.elements || []).map(e => e.symbol);
  return ELEMENT_GROUPS[groupName];
}

function getElementInfo(symbol) {
  return (DB.elements || []).find(e => e.symbol === symbol) || null;
}

// ── Periodic notice popup settings (system_state: notice_* keys) ──
// Shared by initDB() (page load) and notice-popup.js (refresh
// before every scheduled show). Missing keys fall back to safe
// defaults — the popup stays disabled until the admin enables it.
function parseNoticeState(stateMap) {
  const s = stateMap || {};
  return {
    enabled: s.notice_enabled === 'true',
    title: (s.notice_title || '').trim() || 'Reminder',
    message: (s.notice_message || '').trim(),
    btnPrimary: (s.notice_btn_primary || '').trim() || 'Got it',
    btnSecondary: (s.notice_btn_secondary || '').trim(),
  };
}

// ── Shared cache helper for partial/scoped refreshes ──────────
function _replaceRowsInCache(tableKey, shouldRemoveFn, incomingRows) {
  const existing = Array.isArray(DB[tableKey]) ? DB[tableKey] : [];
  const kept = existing.filter(row => !shouldRemoveFn(row));
  DB[tableKey] = kept.concat(incomingRows || []);
}

function _applySystemStateRows(stateData) {
  if (stateData && stateData.length > 0) {
    const stateMap = {};
    stateData.forEach(s => { stateMap[s.key] = s.value; });
    DB.systemState.nextSubmissionId = parseInt(stateMap.nextSubmissionId, 10) || 1001;
    DB.systemState.submissionYear = stateMap.submissionYear ? parseInt(stateMap.submissionYear, 10) : null;
    DB.systemState.notice = parseNoticeState(stateMap);
  } else {
    DB.systemState.notice = parseNoticeState({});
  }
}

function _normaliseCoreBooleans() {
  DB.users = DB.users.map(u => ({ ...u, active: u.active === true || u.active === 'true' }));
  DB.labs  = DB.labs.map(l  => ({ ...l, active: l.active === true || l.active === 'true' }));
  DB.tests = DB.tests.map(t  => ({ ...t, active: t.active === true || t.active === 'true' }));
}

// ── DB initialisation ─────────────────────────────────────────
async function initDB(options = {}) {
  const opts = options || {};
  const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;
  const runConnectionCheck = opts.skipConnectionCheck === false;
  const isLabEngMode = opts.mode === 'lab_engineer' && !!opts.labId;
  const isRecMode = opts.mode === 'receptionist';
  const TOTAL_STEPS = isLabEngMode
    ? (runConnectionCheck ? 7 : 6)
    : isRecMode
      ? (runConnectionCheck ? 6 : 5)
      : (runConnectionCheck ? 14 : 13);
  let completedSteps = 0;

  const report = (label) => {
    completedSteps = Math.min(TOTAL_STEPS, completedSteps + 1);
    if (onProgress) onProgress(completedSteps, TOTAL_STEPS, label);
  };

  // Initialize Supabase
  const clientReady = initSupabase();
  if (!clientReady || !supabaseClient) {
    throw new Error('Supabase client could not be initialized. Check your connection settings.');
  }

  // Only run the separate health probe when explicitly requested — otherwise
  // the parallel table fetches below verify connectivity without an extra RTT.
  if (runConnectionCheck) {
    const health = await checkSupabaseConnection();
    if (!health.connected) {
      throw new Error('Cannot connect to database: ' + (health.error?.message || health.message || 'Unknown error'));
    }
    report('Connected to database');
  }

  console.log('[DB] Supabase connected. Loading data from cloud...');

  // Load elements
  loadElements();

  const USER_PUBLIC_COLUMNS = 'id,username,role,lab_id,full_name,created_by,active,created_at,auth_uid';

  const fetchRequired = (table, label, columns) =>
    supabaseFetch(table, columns).then(res => {
      report(label);
      return res;
    });

  // Optional tables are loaded tolerantly in parallel so a database that has
  // not yet run their migration SQL still boots normally without adding
  // sequential round-trips.
  const fetchOptional = async (table, sqlFile, label) => {
    try {
      const res = await supabaseFetch(table);
      report(label);
      return res || [];
    } catch (err) {
      report(label);
      console.warn('[DB] ' + table + ' not loaded — run ' + sqlFile + ' first:', err.message);
      return [];
    }
  };

  // ── Phase 2 lightweight startup for Lab Engineer dashboard ──
  // Fetches only core metadata + this lab's active/returned samples + server
  // status counts. Completed reports are paginated on demand; submission details
  // load per-submission when clicked; Analyst Progress lazy-loads history.
  if (isLabEngMode && typeof supabaseFetchLabActiveSamples === 'function' && typeof supabaseFetchLabSampleStats === 'function') {
    DB.labEngineerMode = true;
    DB.labEngineerLabId = opts.labId;
    DB.labEngineerHistoryLoaded = false;

    const [users, labs, tests, stateData, activeSamples, labStats] = await Promise.all([
      fetchRequired('users', 'Loaded staff accounts', USER_PUBLIC_COLUMNS),
      fetchRequired('labs', 'Loaded laboratory directory'),
      fetchRequired('tests', 'Loaded analytical tests'),
      fetchRequired('system_state', 'Loaded system settings'),
      supabaseFetchLabActiveSamples(opts.labId).then(res => { report('Loaded active samples'); return res; }),
      supabaseFetchLabSampleStats(opts.labId).then(res => { report('Loaded lab statistics'); return res; }),
    ]);

    if (activeSamples !== null && labStats !== null) {
      DB.users   = users || [];
      DB.labs    = labs  || [];
      DB.tests   = tests || [];
      DB.samples = activeSamples || [];
      DB.reports = [];
      DB.events  = [];
      DB.submissions = [];
      DB.savedReports = [];
      DB.muReports = [];
      DB.muSampleMasses = [];
      DB.sampleAnalysts = [];
      DB.sampleInstrumentUsage = [];
      DB.labStats = {
        total: Number(labStats.total) || 0,
        assigned: Number(labStats.assigned) || 0,
        in_progress: Number(labStats.in_progress) || 0,
        done: Number(labStats.done) || 0,
        returned: Number(labStats.returned) || 0,
      };
      _applySystemStateRows(stateData);
      _normaliseCoreBooleans();

      console.log('[DB] Lab Engineer lightweight load complete. Active samples:', DB.samples.length, 'Total in lab:', DB.labStats.total);
      window.__garlDbReady = true;
      document.dispatchEvent(new CustomEvent('garl:db-ready'));
      return;
    }

    // RPC migration not installed yet — fall through transparently to full load.
    console.warn('[DB] Lab Engineer RPCs not installed — run sql/completed_submissions_rpc.sql to reduce API calls. Falling back to full load.');
    DB.labStats = null;
    DB.labEngineerMode = false;
    DB.labEngineerHistoryLoaded = true;
  } else if (isRecMode && typeof supabaseFetchRecReturnedCount === 'function') {
    // ── Lightweight startup for Receptionist dashboard ──────────
    // Loads only core metadata + system_state (nextSubmissionId & notice_*)
    // + returned-sample badge count. All tab lists load on demand via API.
    DB.receptionistMode = true;
    const [users, labs, tests, stateData, returnedCount] = await Promise.all([
      fetchRequired('users', 'Loaded staff accounts', USER_PUBLIC_COLUMNS),
      fetchRequired('labs', 'Loaded laboratory directory'),
      fetchRequired('tests', 'Loaded analytical tests'),
      fetchRequired('system_state', 'Loaded system settings'),
      supabaseFetchRecReturnedCount().then(res => { report('Loaded review queue count'); return res; }),
    ]);

    if (returnedCount !== null) {
      DB.users   = users || [];
      DB.labs    = labs  || [];
      DB.tests   = tests || [];
      DB.samples = [];
      DB.reports = [];
      DB.events  = [];
      DB.submissions = [];
      DB.savedReports = [];
      DB.muReports = [];
      DB.muSampleMasses = [];
      DB.sampleAnalysts = [];
      DB.sampleInstrumentUsage = [];
      DB.recReturnedCount = returnedCount;
      _applySystemStateRows(stateData);
      _normaliseCoreBooleans();

      console.log('[DB] Receptionist lightweight load complete. Returned awaiting review:', DB.recReturnedCount);
      window.__garlDbReady = true;
      document.dispatchEvent(new CustomEvent('garl:db-ready'));
      return;
    }

    // RPC migration not installed yet — fall through transparently to full load.
    console.warn('[DB] Receptionist RPCs not installed — run sql/receptionist_rpcs.sql to reduce API calls. Falling back to full load.');
    DB.receptionistMode = false;
    DB.recReturnedCount = null;
  } else {
    DB.labStats = null;
    DB.labEngineerMode = false;
    DB.labEngineerLabId = null;
    DB.labEngineerHistoryLoaded = true;
    DB.receptionistMode = false;
    DB.recReturnedCount = null;
  }

  // Load all 13 tables from Supabase in parallel
  const [
    users,
    labs,
    tests,
    samples,
    reports,
    events,
    submissions,
    savedReports,
    stateData,
    muReports,
    muMasses,
    analysts,
    usages,
  ] = await Promise.all([
    fetchRequired('users', 'Loaded staff accounts', USER_PUBLIC_COLUMNS),
    fetchRequired('labs', 'Loaded laboratory directory'),
    fetchRequired('tests', 'Loaded analytical tests'),
    fetchRequired('samples', 'Loaded sample records'),
    fetchRequired('reports', 'Loaded report registry'),
    fetchRequired('events', 'Loaded activity events'),
    fetchRequired('submissions', 'Loaded sample submissions'),
    fetchRequired('saved_reports', 'Loaded saved reports'),
    fetchRequired('system_state', 'Loaded system settings'),
    fetchOptional('saved_mu_reports', 'sql/create_saved_mu_reports.sql', 'Loaded uncertainty reports'),
    fetchOptional('mu_sample_masses', 'sql/create_mu_sample_masses.sql', 'Loaded sample mass data'),
    fetchOptional('sample_analysts', 'sql/create_sample_analysts.sql', 'Loaded analyst assignments'),
    fetchOptional('sample_instrument_usage', 'sql/create_sample_instrument_usage.sql', 'Loaded instrument usage'),
  ]);

  DB.users   = users   || [];
  DB.labs    = labs    || [];
  DB.tests   = tests   || [];
  DB.samples = samples || [];
  DB.reports = reports || [];
  DB.events  = events  || [];
  DB.submissions = submissions || [];
  DB.savedReports = savedReports || [];
  DB.muReports = muReports || [];
  DB.muSampleMasses = muMasses || [];
  DB.sampleAnalysts = analysts || [];
  DB.sampleInstrumentUsage = usages || [];

  _applySystemStateRows(stateData);
  _normaliseCoreBooleans();

  console.log('[DB] Load complete. Users:', DB.users.length, 'Labs:', DB.labs.length, 'Samples:', DB.samples.length);

  // Signal shared modules (e.g. notice-popup.js) that DB data is ready.
  window.__garlDbReady = true;
  document.dispatchEvent(new CustomEvent('garl:db-ready'));
}

// ── Supabase CRUD helpers (using functions from supabase.js) ──

/* Users */
async function createUser(data) {
  const user = { id: generateId('usr'), created_by: currentUser()?.id || 'system', active: true, ...data, created_at: new Date().toISOString() };
  const ok = await supabaseUpsert('users', user);
  if (!ok) throw new Error('Failed to create user in database');
  DB.users.push(user);
  return user;
}

async function updateUser(id, patch) {
  const idx = DB.users.findIndex(u => u.id === id);
  if (idx === -1) return null;
  // Update in Supabase first
  const ok = await supabaseUpdate('users', id, patch);
  if (!ok) throw new Error('Failed to update user in database');
  DB.users[idx] = { ...DB.users[idx], ...patch };
  return DB.users[idx];
}

async function toggleUserActive(id) {
  const user = DB.users.find(u => u.id === id);
  if (!user) return;
  return updateUser(id, { active: !user.active });
}

/* Labs */
async function createLab(data) {
  const lab = { id: generateId('lab'), created_at: new Date().toISOString(), active: true, ...data };
  const ok = await supabaseUpsert('labs', lab);
  if (!ok) throw new Error('Failed to create lab in database');
  DB.labs.push(lab);
  return lab;
}

async function updateLab(id, patch) {
  const idx = DB.labs.findIndex(l => l.id === id);
  if (idx === -1) return null;
  const ok = await supabaseUpdate('labs', id, patch);
  if (!ok) throw new Error('Failed to update lab in database');
  DB.labs[idx] = { ...DB.labs[idx], ...patch };
  return DB.labs[idx];
}

async function deleteLab(id) {
  const engineers = DB.users.filter(u => u.lab_id === id && u.active);
  if (engineers.length) throw new Error(`Cannot delete: ${engineers.length} active engineer(s) assigned.`);
  const pending = DB.samples.filter(s => s.lab_id === id && !isSampleDone(s));
  if (pending.length) throw new Error(`Cannot delete: ${pending.length} pending sample(s) in this lab.`);
  // Cascade-delete all tests belonging to this lab in a single batched request
  const labTests = DB.tests.filter(t => t.lab_id === id);
  if (labTests.length) {
    await supabaseDeleteMany('tests', labTests.map(t => t.id));
  }
  DB.tests = DB.tests.filter(t => t.lab_id !== id);
  const ok = await supabaseDelete('labs', id);
  if (!ok) throw new Error('Failed to delete lab from database');
  DB.labs = DB.labs.filter(l => l.id !== id);
}

/* Tests */
async function createTest(data) {
  const test = { id: generateId('tst'), created_at: new Date().toISOString(), active: true, ...data };
  const ok = await supabaseUpsert('tests', test);
  if (!ok) throw new Error('Failed to create test in database');
  DB.tests.push(test);
  return test;
}

async function updateTest(id, patch) {
  const idx = DB.tests.findIndex(t => t.id === id);
  if (idx === -1) return null;
  const ok = await supabaseUpdate('tests', id, patch);
  if (!ok) throw new Error('Failed to update test in database');
  DB.tests[idx] = { ...DB.tests[idx], ...patch };
  return DB.tests[idx];
}

async function deleteTest(id) {
  const usedSamples = DB.samples.filter(s => s.test_id === id);
  if (usedSamples.length) throw new Error(`Cannot delete: ${usedSamples.length} sample(s) reference this test.`);
  const ok = await supabaseDelete('tests', id);
  if (!ok) throw new Error('Failed to delete test from database');
  DB.tests = DB.tests.filter(t => t.id !== id);
}

/* Submissions */
/**
 * Compute the effective submission year and next sequence number, rolling
 * over to 1001 only when the calendar year moves forward (never backwards).
 */
function getEffectiveSubmissionCounter(state = DB.systemState, nowDate = new Date()) {
  const currentYear = nowDate.getFullYear();
  const storedYear = state && state.submissionYear ? parseInt(state.submissionYear, 10) : null;
  const storedNext = state && state.nextSubmissionId ? parseInt(state.nextSubmissionId, 10) : 1001;
  if (!storedYear || currentYear > storedYear) {
    return { year: currentYear, nextSeq: 1001, didRollover: true };
  }
  return { year: storedYear, nextSeq: storedNext || 1001, didRollover: false };
}

async function createSubmission(data) {
  // Refresh counter state from Supabase so stale tabs or multiple receptionists
  // do not reuse an outdated year or sequence number.
  if (typeof supabaseFetchByIn === 'function') {
    try {
      const stateRows = await supabaseFetchByIn('system_state', 'key', ['nextSubmissionId', 'submissionYear']);
      if (stateRows && stateRows.length > 0) {
        const stateMap = {};
        stateRows.forEach(s => { stateMap[s.key] = s.value; });
        if (stateMap.nextSubmissionId) {
          DB.systemState.nextSubmissionId = parseInt(stateMap.nextSubmissionId, 10) || 1001;
        }
        if (stateMap.submissionYear) {
          DB.systemState.submissionYear = parseInt(stateMap.submissionYear, 10) || null;
        }
      }
    } catch (err) {
      console.warn('[DB] Could not refresh submission counter before submit, using cached state:', err.message);
    }
  }

  const { year, nextSeq, didRollover } = getEffectiveSubmissionCounter(DB.systemState);
  if (didRollover) {
    DB.systemState.nextSubmissionId = nextSeq;
    DB.systemState.submissionYear = year;
  }

  const subId = nextSeq;
  const formattedSubId = typeof formatSubmissionId === 'function'
    ? formatSubmissionId(year, subId)
    : `${String(year % 100).padStart(2, '0')}-${String(subId).padStart(4, '0')}`;

  const submission = {
    submissionId: formattedSubId,
    date: data.date,
    labCode: data.labCode,
    sampleCount: data.sampleCount || 0,
    createdAt: new Date().toISOString(),
  };
  const ok = await supabaseUpsert('submissions', submission, 'submissionId');
  if (!ok) throw new Error('Failed to create submission in database');
  DB.submissions.push(submission);
  DB.systemState.nextSubmissionId = subId + 1;

  // Persist updated counter (and year when rolling over) in one upsert
  const stateUpdates = [{ key: 'nextSubmissionId', value: String(DB.systemState.nextSubmissionId) }];
  if (didRollover) {
    stateUpdates.push({ key: 'submissionYear', value: String(year) });
  }
  await supabaseUpsert('system_state', stateUpdates, 'key');
  return submission;
}

/* Samples */
async function createSample(data) {
  const sample = {
    id: generateId('smp'),
    sample_number: generateSampleNumber(),
    status: 'assigned',
    created_at: new Date().toISOString(),
    ...data,
  };
  const ok = await supabaseUpsert('samples', sample);
  if (!ok) throw new Error('Failed to create sample in database');
  DB.samples.push(sample);
  await logEvent(sample.id, 'created', `Sample received and assigned to lab`);
  return sample;
}

/**
 * Pure row builder shared by createSampleForSubmission() and
 * createSamplesForSubmission() so both paths emit byte-identical rows.
 * @param {object} data
 * @returns {object} a samples-table row
 */
function buildSampleForSubmissionRow(data) {
  return {
    id: data.sampleId || generateId('smp'),
    sampleId: data.sampleId,
    submissionId: data.submissionId,
    sampleNumber: data.sampleNumber,
    sampleName: data.sampleName,
    sampleType: data.sampleType,
    test_id: data.test_id || '',
    test_name: data.test_name || '',
    selectedElements: data.selectedElements || [],
    elementCount: data.elementCount || 0,
    status: data.status || 'assigned',
    customer_name: data.customer_name || '',
    customer_contact: data.customer_contact || '',
    customer_address: data.customer_address || '',
    customer_id: data.customer_id || '',
    external_sample_id: data.external_sample_id || '',
    cnic: data.cnic || '',
    sample_location: data.sample_location || '',
    collection_date: data.collection_date || '',
    collected_by: data.collected_by || '',
    lab_id: data.lab_id || '',
    notes: data.notes || '',
    created_at: new Date().toISOString(),
  };
}

async function createSampleForSubmission(data) {
  const sample = buildSampleForSubmissionRow(data);
  const ok = await supabaseUpsert('samples', sample);
  if (!ok) throw new Error('Failed to create sample in database');
  DB.samples.push(sample);
  await logEvent(sample.id, 'created', `Sample registered: ${sample.sampleId}`);
  return sample;
}

/**
 * Insert MANY samples for one submission with ONE upsert plus ONE batched
 * event insert — instead of 2 sequential requests per sample (1000 requests
 * for a 500-sample submission).
 *
 * Rows are identical to what createSampleForSubmission() writes, and the
 * audit note keeps its per-sample text (`Sample registered: <sampleId>`).
 *
 * PostgREST sends a single statement, so this is all-or-nothing: when it
 * throws, nothing was written and the caller can safely fall back to the
 * per-sample path.
 *
 * @param {object[]} items - the same `data` objects the single path takes
 * @returns {Promise<object[]>} the created rows, in input order
 */
async function createSamplesForSubmission(items) {
  const list = (items || []).filter(Boolean);
  if (!list.length) return [];

  const rows = list.map(buildSampleForSubmissionRow);

  // Network first, cache second — a rejected statement leaves DB.* untouched.
  const ok = await supabaseUpsert('samples', rows);
  if (!ok) throw new Error('Failed to create samples in database');
  DB.samples.push(...rows);

  await logEventBatch(rows.map(r => ({
    sample_id: r.id,
    type: 'created',
    note: `Sample registered: ${r.sampleId}`,
  })));
  return rows;
}

async function updateSample(id, patch) {
  const idx = DB.samples.findIndex(s => s.id === id);
  if (idx === -1) return null;
  const ok = await supabaseUpdate('samples', id, patch);
  if (!ok) throw new Error('Failed to update sample in database');
  DB.samples[idx] = { ...DB.samples[idx], ...patch };
  return DB.samples[idx];
}

async function setSampleStatus(id, status, note = '') {
  const patch = { status };
  patch[`${status}_at`] = new Date().toISOString();
  const sample = await updateSample(id, patch);
  if (sample) await logEvent(id, status, note);
  return sample;
}

/**
 * Set the SAME status on many samples using ONE UPDATE statement plus
 * ONE batched event insert — instead of 2 requests per sample.
 *
 * Produces byte-for-byte the same rows `setSampleStatus()` would:
 *   patch = { status, [status + '_at']: ISO timestamp }
 *   one 'events' row per sample with the same shape logEvent() writes.
 *
 * All-or-nothing: when the bulk statement fails the whole batch throws
 * and the in-memory cache is left untouched, so callers can safely fall
 * back to the per-sample path.
 *
 * @param {string[]} ids - sample ids to update
 * @param {string} status - the new status (received/assigned/in_progress/completed/…)
 * @param {string} [note] - audit note written to every event row
 * @param {object} [opts]
 * @param {boolean} [opts.stampStatusAt=true] - also write `<status>_at`.
 *        Set false for statuses with no such column (e.g. 'received', which
 *        only has updateSample({status:'received'}) in the original code).
 * @returns {Promise<number>} how many samples were updated
 */
async function setSampleStatusBatch(ids, status, note = '', opts = {}) {
  const list = (ids || []).filter(Boolean);
  if (!list.length) return 0;

  const stamp = opts.stampStatusAt !== false;
  const patch = { status };
  if (stamp) patch[`${status}_at`] = new Date().toISOString();

  // Network first, cache second — mirrors updateSample()/logEvent() so a
  // rejected statement never leaves the UI showing a state the DB does not have.
  const ok = await supabaseUpdateMany('samples', list, patch);
  if (!ok) throw new Error('Failed to update samples in database');

  const byId = new Map(DB.samples.map(s => [s.id, s]));
  for (const id of list) {
    const sample = byId.get(id);
    if (sample) Object.assign(sample, patch);
  }

  // Fire-and-forget audit rows must not block the UI any more than the
  // single path did — logEvent already swallows its own failure with a warning.
  await logEventBatch(list.map(id => ({ sample_id: id, type: status, note })));

  return list.filter(id => byId.has(id)).length;
}

/* ============================================================
   REOPEN / REANALYSE WORKFLOW (lab engineer)
   ------------------------------------------------------------
   completed → assigned   within REOPEN_FREE_WINDOW_DAYS of
                          completed_at: no reason needed
                          (accidental completion correction)
   completed → assigned   after the window: a reason IS required
                          (reassignment for reanalysis)
   The reason / audit trail is kept in the events table only —
   no extra columns on samples.
   ============================================================ */

// Common reasons offered when a sample is reopened for reanalysis.
// Required once the 3-day correction window has passed.
const REANALYSIS_REASONS = [
  'Mistakenly marked complete',
  'Instrument reading needs verification',
  'Sample preparation to be repeated',
  'Calculation / data entry error',
  'Contamination suspected during analysis',
  'Supervisor requested re-analysis',
  'Other (specify in notes)',
];

/**
 * Reopen a completed sample back to the lab's pending queue.
 * Within REOPEN_FREE_WINDOW_DAYS of `completed_at` no reason is
 * required; after that a reason must be supplied.
 * @param {string} sampleId
 * @param {string} [reason] - required once the free window has passed
 * @param {string} [note] - optional free-text note
 * @returns {Promise<object>} the updated sample
 */
async function reopenSampleForReanalysis(sampleId, reason = '', note = '') {
  const sample = getSample(sampleId);
  if (!sample) throw new Error('Sample not found. Refresh and try again.');
  if (sample.status !== 'completed') {
    throw new Error('Only samples marked complete can be reopened.');
  }

  const windowInfo = getReopenWindowInfo(sample);
  const cleanReason = (reason || '').trim();
  const cleanNote   = (note || '').trim();

  if (!windowInfo.withinWindow && !cleanReason) {
    throw new Error('This sample was completed more than ' + REOPEN_FREE_WINDOW_DAYS +
      ' days ago — a reason is required to reopen it for reanalysis.');
  }

  const actor     = currentUser();
  const actorName = actor ? actor.full_name : 'Lab Engineer';

  // Enforce reopen ownership: completions recorded with a saved report
  // can only be reopened by the analyst who completed them.
  await refreshOneSampleInstrumentUsage(sampleId);
  const reopenPerm = canUserReopenSample(sampleId, actor);
  if (!reopenPerm.allowed) {
    throw new Error('This sample was completed with a saved report by ' + reopenPerm.ownerName + ' — only they can reopen it.');
  }

  const patch = {
    status: 'assigned',
    assigned_at: new Date().toISOString(),
    // Keep status and timestamp columns in sync — the sample is no longer complete.
    completed_at: null,
  };
  const updated = await updateSample(sampleId, patch);
  if (!updated) throw new Error('Failed to update sample in database');

  try {
    await markSampleInstrumentReopened(sampleId);
  } catch (insErr) {
    console.warn('[DB] sample_instrument_usage reopen sync skipped:', insErr.message);
  }

  try {
    await refreshOneSampleAnalyst(sampleId);
    await syncSampleAnalystStatus(sampleId, 'assigned');
  } catch (claimErr) {
    console.warn('[DB] sample_analysts reopen sync skipped:', claimErr.message);
  }

  const windowTxt = windowInfo.withinWindow
    ? 'within the ' + REOPEN_FREE_WINDOW_DAYS + '-day correction window'
    : 'after the ' + REOPEN_FREE_WINDOW_DAYS + '-day correction window';
  let logNote = 'Reopened for reanalysis by ' + actorName + ' (' + windowTxt + ')';
  if (cleanReason) logNote += ': ' + cleanReason;
  if (cleanNote)   logNote += (cleanReason ? ' — ' : ': ') + cleanNote;
  await logEvent(sampleId, 'reanalyse', logNote);

  return updated;
}

/* ============================================================
   RE-ANALYSIS REVISION (reassign completed sample to lab)
   ------------------------------------------------------------
   Creates a new sample record with the same submissionId but a
   revision-suffixed sampleId (e.g. "26-10-AAS-1156-001-R1")
   and status "assigned" so it re-enters the lab queue.
   The original completed sample and its report are left untouched.
   ============================================================ */

function _computeNextRevisionId(originalSample, existingSampleIds) {
  const rawId = originalSample.sampleId || originalSample.sampleNumber || originalSample.id;
  if (!rawId) throw new Error('Original sample has no usable ID.');

  // Strip any existing revision suffix (-R1, -R2, ...) to get the true base id.
  // e.g. "26-09-AAS-1100-001-R1" -> "26-09-AAS-1100-001"
  const baseId = rawId.replace(/-R\d+$/, '');
  if (!baseId) throw new Error('Original sample has no usable base ID.');

  // Find existing revision samples for this base id (e.g. baseId-R1, baseId-R2)
  const revisionPrefix = baseId + '-R';
  let maxRev = 0;
  for (const sid of existingSampleIds) {
    if (sid && sid.startsWith(revisionPrefix)) {
      const match = sid.match(/-R(\d+)$/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxRev) maxRev = num;
      }
    }
  }

  const revisionId = baseId + '-R' + (maxRev + 1);
  if (existingSampleIds.has(revisionId)) {
    throw new Error('Revision sample ' + revisionId + ' already exists.');
  }
  return revisionId;
}

function buildReanalysisSampleRow(originalSample, revisionId, note = '') {
  const now = new Date().toISOString();
  return {
    id: generateId('smp'),
    sampleId: revisionId,
    submissionId: originalSample.submissionId,
    sampleNumber: originalSample.sampleNumber,
    sampleName: revisionId,
    sampleType: originalSample.sampleType,
    test_id: originalSample.test_id,
    test_name: originalSample.test_name,
    selectedElements: originalSample.selectedElements || [],
    elementCount: originalSample.elementCount || 0,
    status: 'assigned',
    customer_name: originalSample.customer_name || '',
    customer_contact: originalSample.customer_contact || '',
    customer_address: originalSample.customer_address || '',
    external_sample_id: originalSample.external_sample_id || '',
    cnic: originalSample.cnic || '',
    sample_location: originalSample.sample_location || '',
    collection_date: originalSample.collection_date || '',
    collected_by: originalSample.collected_by || '',
    lab_id: originalSample.lab_id || '',
    notes: (originalSample.notes || '') + (note ? ' | Re-analysis note: ' + note : ''),
    created_at: now,
    assigned_at: now,
    completed_at: null,
  };
}

/**
 * Create a re-analysis revision sample for a completed sample.
 * @param {object} originalSample - the completed sample to re-analyse
 * @param {string} reason - reason for re-analysis
 * @param {string} [note] - optional free-text note
 * @param {object} [actor] - user performing the action
 * @returns {Promise<object>} the created revision sample
 */
async function createReanalysisSample(originalSample, reason = '', note = '', actor) {
  const existingIds = new Set(DB.samples.map(s => s.sampleId).filter(Boolean));
  const revisionId = _computeNextRevisionId(originalSample, existingIds);
  const revisionSample = buildReanalysisSampleRow(originalSample, revisionId, note);

  const ok = await supabaseUpsert('samples', revisionSample);
  if (!ok) throw new Error('Failed to create revision sample in database');
  DB.samples.push(revisionSample);

  const actorName = actor ? actor.full_name : 'Receptionist';
  await logEvent(originalSample.id, 'reanalyse_assign',
    'Assigned revision ' + revisionId + ' for re-analysis by ' + actorName +
    (reason ? ' — ' + reason : ''));

  return revisionSample;
}

/**
 * Create re-analysis revision samples for MANY completed samples with ONE
 * bulk upsert + ONE batched event insert instead of 2 sequential calls per
 * sample. Falls back to createReanalysisSample() row-by-row if the bulk
 * upsert fails (DB.samples is left untouched on bulk failure).
 */
async function createReanalysisSamplesBatch(originalSamples, reason = '', note = '', actor) {
  const list = (originalSamples || []).filter(Boolean);
  if (!list.length) return [];

  const existingIds = new Set(DB.samples.map(s => s.sampleId).filter(Boolean));
  const rows = [];
  const actorName = actor ? actor.full_name : 'Receptionist';
  const events = [];

  for (const originalSample of list) {
    const revisionId = _computeNextRevisionId(originalSample, existingIds);
    existingIds.add(revisionId);
    rows.push(buildReanalysisSampleRow(originalSample, revisionId, note));
    events.push({
      sample_id: originalSample.id,
      type: 'reanalyse_assign',
      note: 'Assigned revision ' + revisionId + ' for re-analysis by ' + actorName +
        (reason ? ' — ' + reason : ''),
    });
  }

  try {
    const ok = await supabaseUpsert('samples', rows);
    if (!ok) throw new Error('Failed to create revision samples in database');
    DB.samples.push(...rows);
    await logEventBatch(events);
    return rows;
  } catch (err) {
    console.warn('[DB] Bulk revision sample insert failed, retrying per sample:', err.message);
    const created = [];
    for (const originalSample of list) {
      created.push(await createReanalysisSample(originalSample, reason, note, actor));
    }
    return created;
  }
}

/* ============================================================
   RETURN / REVIEW / ARCHIVE WORKFLOW
   ------------------------------------------------------------
   Lab engineer : returnSamplesToReception()  → status 'returned'
   Reception    : resubmitSamples()           → status 'assigned'
   Reception    : archiveReturnedSamples()    → status 'archived'
   Reception    : restoreArchivedSamples()    → status 'assigned'
   ============================================================ */

// Common reasons offered when the lab returns a sample to reception.
const RETURN_REASONS = [
  'Insufficient sample quantity',
  'Sample unusable / damaged',
  'Wrong test requested',
  'Wrong laboratory assigned',
  'Elements not applicable to this sample type',
  'Required sample preparation unavailable',
  'Instrument unavailable / under maintenance',
  'Suspected contamination',
  'Other (specify in notes)',
];

// Common reasons offered when reception archives a returned sample.
const ARCHIVE_REASONS = [
  'Customer informed — analysis not possible',
  'Sample unusable / damaged',
  'Customer cancelled the request',
  'Test discontinued',
  'Duplicate of another submission',
  'Other (specify in notes)',
];

/**
 * Apply per-sample patches to the samples table.
 * Uses true UPDATE statements (a partial upsert is unsafe here because the
 * samples table has NOT NULL columns such as customer_name).
 *
 * PERFORMANCE: rows whose patch is field-for-field identical are collapsed
 * into a single `UPDATE ... WHERE id IN (...)` statement. The callers that
 * build a uniform patch (return / archive / restore) therefore drop from N
 * requests to 1; callers with per-row-varying fields (resubmit) group
 * naturally and are never slower than before.
 *
 * `sampleId` is deliberately kept OUT of the network payload: every caller
 * writes the row's own business key back unchanged, so it is a no-op write
 * whose only real use is the human-readable label in `errors`. (It also
 * protects the column from being nulled when the cache lacks the value.)
 *
 * When any group statement fails, the whole fast path is abandoned and the
 * original per-row loop is replayed, preserving the {updated, failed, errors}
 * contract exactly.
 *
 * @param {Array<{id: string} & object>} patches
 * @returns {Promise<{updated: number, failed: number, errors: string[]}>}
 */
async function bulkUpdateSamples(patches) {
  const list = (Array.isArray(patches) ? patches : []).filter(p => p && p.id);
  if (!list.length) return { updated: 0, failed: 0, errors: [] };

  // Group by an identical, order-stable field signature. `undefined` values
  // are dropped first so the signature matches what JSON would actually send.
  const groups = new Map();
  for (const patch of list) {
    const { id, sampleId, ...rest } = patch;
    const fields = {};
    const keys = Object.keys(rest).filter(k => rest[k] !== undefined).sort();
    for (const k of keys) fields[k] = rest[k];
    const sig = JSON.stringify(keys.map(k => [k, fields[k]]));
    let g = groups.get(sig);
    if (!g) { g = { fields, ids: [] }; groups.set(sig, g); }
    g.ids.push(id);
  }

  // ── Fast path: one UPDATE per distinct patch shape ──
  try {
    let updated = 0;
    for (const g of groups.values()) {
      const ok = await supabaseUpdateMany('samples', g.ids, g.fields);
      if (!ok) throw new Error('Update was rejected by the database');
      for (const id of g.ids) {
        const idx = DB.samples.findIndex(s => s.id === id);
        if (idx !== -1) DB.samples[idx] = { ...DB.samples[idx], ...g.fields };
        updated++;
      }
    }
    return { updated, failed: 0, errors: [] };
  } catch (err) {
    console.warn('[DB] Batch sample update failed, retrying row by row:', err.message);
  }

  // ── Fallback: original per-row behaviour (per-row error reporting) ──
  let updated = 0;
  let failed = 0;
  const errors = [];

  for (const patch of list) {
    const { id, sampleId, ...rest } = patch;
    const fields = {};
    for (const k of Object.keys(rest)) if (rest[k] !== undefined) fields[k] = rest[k];
    try {
      const ok = await supabaseUpdate('samples', id, fields);
      if (!ok) throw new Error('Update was rejected by the database');
      const idx = DB.samples.findIndex(s => s.id === id);
      if (idx !== -1) DB.samples[idx] = { ...DB.samples[idx], ...fields };
      updated++;
    } catch (err) {
      failed++;
      errors.push((sampleId || id) + ': ' + err.message);
    }
  }

  return { updated, failed, errors };
}

/**
 * Lab engineer sends one or more samples back to reception for review.
 * @param {string[]} sampleIds
 * @param {string} reason - required
 * @param {string} [note] - optional free-text note
 * @returns {Promise<{updated:number, failed:number, errors:string[]}>}
 */
async function returnSamplesToReception(sampleIds, reason, note) {
  const ids = [...new Set(sampleIds || [])];
  if (!ids.length) throw new Error('Select at least one sample to return.');
  const cleanReason = String(reason ?? '').trim();
  const cleanNote   = String(note ?? '').trim();
  if (!cleanReason) throw new Error('A return reason is required.');
  if (cleanReason === 'Other (specify in notes)' && !cleanNote) {
    throw new Error('Please add a note explaining the return reason.');
  }

  const targets = ids.map(id => getSample(id)).filter(Boolean);
  if (targets.length !== ids.length) {
    throw new Error('Some selected samples no longer exist. Refresh and try again.');
  }

  const blocked = targets.filter(s => isSampleReturned(s) || isSampleArchived(s));
  if (blocked.length) {
    throw new Error(blocked.length + ' selected sample(s) are already returned or archived.');
  }

  const now   = new Date().toISOString();
  const actor = currentUser();
  const actorName = actor ? actor.full_name : 'Lab Engineer';
  const packedReason = combineReasonWithNote(cleanReason, cleanNote);

  const patches = targets.map(s => ({
    id: s.id,
    sampleId: s.sampleId,
    status: 'returned',
    returned_at: now,
    return_reason: packedReason,
    returned_by: actorName,
    return_count: (Number(s.return_count) || 0) + 1,
    // Keep status and timestamp columns in sync — the sample is no longer complete.
    completed_at: null,
  }));

  const result = await bulkUpdateSamples(patches);
  const logNote = formatReasonWithNote(packedReason);
  await logEventBatch(targets.map(s => ({
    sample_id: s.id,
    type: 'returned',
    note: 'Returned to reception: ' + logNote,
  })));
  return result;
}

/**
 * Reception edits and resubmits returned samples to their lab.
 * @param {Array<{id:string, lab_id:string, test_id:string, test_name?:string,
 *                sampleType?:string, selectedElements?:string[]}>} items
 * @param {string} [note]
 */
async function resubmitSamples(items, note) {
  const list = items || [];
  if (!list.length) throw new Error('Select at least one sample to resubmit.');

  // Validate everything first so a partial batch is never written.
  const validated = list.map(item => {
    const s = getSample(item.id);
    if (!s) throw new Error('Sample not found. Refresh and try again.');
    if (!isSampleReturned(s)) {
      throw new Error('Sample ' + (s.sampleId || s.id) + ' is no longer awaiting review.');
    }
    if (!item.lab_id) throw new Error('Select a laboratory before resubmitting.');
    if (!item.test_id) throw new Error('Select a test for sample ' + (s.sampleId || s.id) + '.');

    const test = getTest(item.test_id);
    const elements = item.selectedElements || [];
    if (test && test.requires_elements !== false && elements.length === 0) {
      throw new Error('Select at least one element for sample ' + (s.sampleId || s.id) + '.');
    }

    return { sample: s, item, test, elements };
  });

  const now = new Date().toISOString();
  const patches = validated.map(({ sample, item, test, elements }) => ({
    id: sample.id,
    sampleId: sample.sampleId,
    lab_id: item.lab_id,
    test_id: item.test_id,
    test_name: item.test_name || (test ? test.test_name : sample.test_name || ''),
    sampleType: item.sampleType || sample.sampleType,
    selectedElements: elements,
    elementCount: elements.length,
    status: 'assigned',
    assigned_at: now,
    // Clear the return metadata (return_count is kept as an audit counter).
    return_reason: '',
    returned_by: '',
    returned_at: null,
  }));

  const result = await bulkUpdateSamples(patches);
  const resubmitFailed = new Set((result.errors || []).map(e => String(e).split(':')[0]));
  await syncSampleAnalystsBatch(
    validated.map(({ sample }) => sample).filter(s => !resubmitFailed.has(s.sampleId) && !resubmitFailed.has(s.id)).map(s => s.id),
    'assigned'
  );
  const resubmitNote = note || 'Edited and resubmitted to lab by reception';
  await logEventBatch(validated.map(({ sample }) => ({
    sample_id: sample.id,
    type: 'resubmitted',
    note: resubmitNote,
  })));
  return result;
}

/**
 * Reception closes returned samples without analysis.
 * Archived samples count as "completed" in the progress report.
 * @param {string[]} sampleIds
 * @param {string} reason - required
 * @param {string} [note]
 */
async function archiveReturnedSamples(sampleIds, reason, note) {
  const ids = [...new Set(sampleIds || [])];
  if (!ids.length) throw new Error('Select at least one sample to archive.');
  const cleanReason = String(reason ?? '').trim();
  const cleanNote   = String(note ?? '').trim();
  if (!cleanReason) throw new Error('An archive reason is required.');
  if (cleanReason === 'Other (specify in notes)' && !cleanNote) {
    throw new Error('Please add a note explaining the archive reason.');
  }

  const targets = ids.map(id => getSample(id)).filter(Boolean);
  if (targets.length !== ids.length) {
    throw new Error('Some selected samples no longer exist. Refresh and try again.');
  }

  const notReturned = targets.filter(s => !isSampleReturned(s));
  if (notReturned.length) {
    throw new Error(notReturned.length + ' selected sample(s) are not awaiting review. Refresh the page.');
  }

  const now   = new Date().toISOString();
  const actor = currentUser();
  const actorName = actor ? actor.full_name : 'Receptionist';
  const packedReason = combineReasonWithNote(cleanReason, cleanNote);

  const patches = targets.map(s => ({
    id: s.id,
    sampleId: s.sampleId,
    status: 'archived',
    archived_at: now,
    archived_by: actorName,
    archive_reason: packedReason,
  }));

  const result = await bulkUpdateSamples(patches);
  const logNote = formatReasonWithNote(packedReason);
  await logEventBatch(targets.map(s => ({
    sample_id: s.id,
    type: 'archived',
    note: 'Archived by reception: ' + logNote,
  })));
  return result;
}

/**
 * Move archived samples back into the lab queue.
 * @param {string[]} sampleIds
 * @param {string} [note]
 */
async function restoreArchivedSamples(sampleIds, note) {
  const ids = [...new Set(sampleIds || [])];
  if (!ids.length) throw new Error('Select at least one sample to restore.');

  const targets = ids.map(id => getSample(id)).filter(Boolean);
  if (targets.length !== ids.length) {
    throw new Error('Some selected samples no longer exist. Refresh and try again.');
  }

  const notArchived = targets.filter(s => !isSampleArchived(s));
  if (notArchived.length) {
    throw new Error(notArchived.length + ' selected sample(s) are not archived. Refresh the page.');
  }

  const now = new Date().toISOString();
  const patches = targets.map(s => ({
    id: s.id,
    sampleId: s.sampleId,
    status: 'assigned',
    assigned_at: now,
    archived_at: null,
    archived_by: '',
    archive_reason: '',
  }));

  const result = await bulkUpdateSamples(patches);
  const restoreFailed = new Set((result.errors || []).map(e => String(e).split(':')[0]));
  await syncSampleAnalystsBatch(
    targets.filter(s => !restoreFailed.has(s.sampleId) && !restoreFailed.has(s.id)).map(s => s.id),
    'assigned'
  );
  const restoreNote = note || 'Restored from archive and sent back to lab';
  await logEventBatch(targets.map(s => ({
    sample_id: s.id,
    type: 'restored',
    note: restoreNote,
  })));
  return result;
}

/**
 * Flag any saved PNAC/QSCert report data for a submission as out of date
 * (called after reception edits and resubmits samples).
 * @param {string} fullSubmissionId - e.g. "26-07-AAS-1041"
 * @returns {Promise<number>} number of reports flagged
 */
async function markSavedReportsStale(fullSubmissionId) {
  if (!fullSubmissionId) return 0;
  const stamp = new Date().toISOString();
  const patch = { is_stale: true, updated_at: stamp };
  const targets = DB.savedReports.filter(r => r.submission_id === fullSubmissionId && !r.is_stale);
  const muTargets = (DB.muReports || []).filter(r => r.submission_id === fullSubmissionId && !r.is_stale);

  const tasks = [];
  if (targets.length) {
    tasks.push(
      supabaseUpdateMany('saved_reports', targets.map(r => r.id), patch)
        .then(ok => {
          if (!ok) throw new Error('Update was rejected by the database');
          targets.forEach(r => { r.is_stale = true; r.updated_at = stamp; });
          return targets.length;
        })
        .catch(err => {
          console.warn('[DB] Could not flag saved report as stale:', err.message);
          return 0;
        })
    );
  }
  if (muTargets.length) {
    tasks.push(
      supabaseUpdateMany('saved_mu_reports', muTargets.map(r => r.id), patch)
        .then(ok => {
          if (!ok) throw new Error('Update was rejected by the database');
          muTargets.forEach(r => { r.is_stale = true; r.updated_at = stamp; });
          return muTargets.length;
        })
        .catch(err => {
          console.warn('[DB] Could not flag saved MU report as stale:', err.message);
          return 0;
        })
    );
  }
  if (!tasks.length) return 0;
  const counts = await Promise.all(tasks);
  return counts.reduce((sum, n) => sum + n, 0);
}

/* ── Sample analysts (Received <-> In Progress toggle claims) ── */
// One row per sample in the sample_analysts table records which
// logged-in user toggled that sample to In Progress. FIRST CLAIM WINS:
// a sample may only be toggled by a user while nobody (or that same
// user) has claimed it. Run sql/create_sample_analysts.sql first —
// everything below degrades gracefully to the old toggle behaviour
// when the table does not exist yet.

/** Refresh the in-memory analyst list from Supabase. Tolerant: keeps the
 *  current cache when the table does not exist (SQL not run yet). */
async function refreshSampleAnalysts() {
  try {
    const rows = await supabaseFetch('sample_analysts');
    DB.sampleAnalysts = rows || [];
  } catch (err) {
    console.warn('[DB] sample_analysts not loaded — run sql/create_sample_analysts.sql first:', err.message);
  }
}

/** The analyst row for a sample, or null when it was never toggled. */
function getSampleAnalyst(sampleId) {
  return (DB.sampleAnalysts || []).find(a => a.sample_id === sampleId) || null;
}

/**
 * Refresh ONLY one sample's claim row instead of re-downloading the entire
 * sample_analysts table. For a single toggle this is one small indexed lookup
 * instead of a full (paged) table scan — same end state for that sample.
 * Tolerant by design: any failure keeps the current cache, exactly like
 * refreshSampleAnalysts().
 * @param {string} sampleId
 * @returns {Promise<object|null>} the fresh row, or null when unclaimed/unknown
 */
async function refreshOneSampleAnalyst(sampleId) {
  // No client = nothing to compare against; leaving the cache alone matches
  // refreshSampleAnalysts()'s "keep what we already trust" tolerance.
  if (!supabaseClient) return getSampleAnalyst(sampleId);
  let row = null;
  try {
    row = await supabaseFindOne('sample_analysts', 'sample_id', sampleId);
  } catch (err) {
    console.warn('[DB] sample_analysts lookup failed — run sql/create_sample_analysts.sql first:', err.message);
    return getSampleAnalyst(sampleId); // keep the cache we already trust
  }
  const i = DB.sampleAnalysts.findIndex(a => a.sample_id === sampleId);
  if (row) {
    if (i === -1) DB.sampleAnalysts.push(row);
    else DB.sampleAnalysts[i] = row;
  } else if (i !== -1) {
    // Confirmed unclaimed — drop any stale cached row.
    DB.sampleAnalysts.splice(i, 1);
  }
  return row;
}

/**
 * Claim a sample for `user` (toggle → In Progress).
 * Refreshes the analyst list first so a claim made by someone else since
 * page load is detected, then upserts on sample_id so the UNIQUE
 * constraint and the DB trigger keep first-claim-wins even under a race.
 * @param {object} sample
 * @param {{id: string, full_name: string}} user - the logged-in session
 * @param {boolean} [fresh=true] - re-fetch the table first (pass false
 *        inside a batch after one refreshSampleAnalysts() call)
 * @returns {Promise<object>} the stored analyst row
 */
async function claimSampleAnalyst(sample, user, fresh = true) {
  if (fresh) await refreshOneSampleAnalyst(sample.id);
  const existing = getSampleAnalyst(sample.id);
  if (existing && existing.analyst_id !== user.id) {
    if (existing.status === 'in_progress') {
      // Guard against stale claims left behind when a sample was reopened,
      // resubmitted, or restored back to 'assigned'/'received'. Verify live
      // sample status so first-claim-wins still holds under a concurrent race.
      let liveStatus = sample.status;
      if (supabaseClient && typeof supabaseFindOne === 'function') {
        try {
          const liveSample = await supabaseFindOne('samples', 'id', sample.id);
          if (liveSample && liveSample.status) {
            liveStatus = liveSample.status;
            const cached = DB.samples.find(s => s.id === sample.id);
            if (cached) cached.status = liveSample.status;
          }
        } catch (err) {
          console.warn('[DB] live sample status check failed during claim:', err.message);
          liveStatus = 'in_progress'; // fail closed to protect first-claim-wins
        }
      }
      if (liveStatus !== 'assigned' && liveStatus !== 'received') {
        throw new Error('This sample is already being analysed by ' + existing.analyst_name + '.');
      }
    }
    // Released (received) or verified-stale row belongs to another user:
    // clean up their old claim, then insert a fresh claim row for this user.
    const ok = await supabaseDelete('sample_analysts', existing.id);
    if (!ok) throw new Error('Failed to delete the old claim row from database');
    // Clean the in-memory cache so a fresh claim is the only row for this
    // sample; if left behind it would be mistaken for the current owner.
    const cacheIndex = DB.sampleAnalysts.findIndex(a => a.sample_id === sample.id);
    if (cacheIndex !== -1) DB.sampleAnalysts.splice(cacheIndex, 1);
  }
  const now = new Date().toISOString();
  const row = {
    id: generateId('ana'),
    sample_id: sample.id,
    submission_id: sample.submissionId || (existing ? existing.submission_id : '') || '',
    analyst_id: user.id,
    analyst_name: user.full_name,
    status: 'in_progress',
    toggled_at: now,
    created_at: existing && existing.created_at ? existing.created_at : now,
    updated_at: now,
  };
  const ok = await supabaseUpsert('sample_analysts', row, 'sample_id');
  if (!ok) throw new Error('Failed to record the analyst in database');
  const i = DB.sampleAnalysts.findIndex(a => a.sample_id === sample.id);
  if (i === -1) DB.sampleAnalysts.push(row);
  else DB.sampleAnalysts[i] = row;
  return row;
}

/**
 * Release a sample the user previously claimed (toggle → Received).
 * Only the claimant may release — a sample claimed by another user
 * throws. A sample with no analyst row (toggled before this feature
 * existed) has nothing to release and succeeds silently.
 * @param {object} sample
 * @param {{id: string, full_name: string}} user - the logged-in session
 * @param {boolean} [fresh=true] - re-fetch the table first (pass false
 *        inside a batch after one refreshSampleAnalysts() call)
 * @returns {Promise<object|null>} the updated analyst row, or null
 */
async function releaseSampleAnalyst(sample, user, fresh = true) {
  if (fresh) await refreshOneSampleAnalyst(sample.id);
  const existing = getSampleAnalyst(sample.id);
  if (!existing) return null;
  if (existing.analyst_id !== user.id) {
    throw new Error('This sample was toggled by ' + existing.analyst_name + ' — only they can reverse it.');
  }
  const now = new Date().toISOString();
  const patch = { status: 'received', toggled_at: now, updated_at: now };
  const ok = await supabaseUpdate('sample_analysts', existing.id, patch);
  if (!ok) throw new Error('Failed to update the analyst record in database');
  const updated = { ...existing, ...patch };
  const i = DB.sampleAnalysts.indexOf(existing);
  if (i !== -1) DB.sampleAnalysts[i] = updated;
  return updated;
}

/**
 * Claim MANY samples for `user` (toggle → In Progress) with ONE delete
 * (only when re-claiming released rows owned by someone else) + ONE upsert.
 *
 * Applies EXACTLY the same first-claim-wins rules as claimSampleAnalyst():
 *   • row owned by another analyst AND status 'in_progress' → rejected
 *   • row owned by another analyst AND status 'received'   → old row deleted, fresh claim inserted
 *   • no row                                                → fresh claim inserted
 *   • row owned by this user                                → refreshed in place (keeps created_at)
 *
 * Assumes the analyst cache is already fresh — call refreshSampleAnalysts()
 * before invoking this, exactly like the `fresh = false` mode of
 * claimSampleAnalyst().
 *
 * Throws on any rejected sample (including the DB trigger firing when a peer
 * claimed one mid-flight) WITHOUT touching the in-memory cache, so callers can
 * fall back to the per-sample path and get the original per-sample behaviour.
 *
 * @param {object[]} samples
 * @param {{id: string, full_name: string}} user
 * @returns {Promise<object[]>} the stored analyst rows, one per sample
 */
async function claimSampleAnalystBatch(samples, user) {
  const list = (samples || []).filter(Boolean);
  if (!list.length) return [];

  const now = new Date().toISOString();
  const rows = [];
  const staleRowIds = [];   // released rows owned by another user that must go first
  const staleSampleIds = [];

  for (const sample of list) {
    const existing = getSampleAnalyst(sample.id);
    if (existing && existing.analyst_id !== user.id) {
      if (existing.status === 'in_progress') {
        throw new Error('This sample is already being analysed by ' + existing.analyst_name + '.');
      }
      staleRowIds.push(existing.id);
      staleSampleIds.push(sample.id);
    }
    rows.push({
      id: generateId('ana'),
      sample_id: sample.id,
      submission_id: sample.submissionId || (existing ? existing.submission_id : '') || '',
      analyst_id: user.id,
      analyst_name: user.full_name,
      status: 'in_progress',
      toggled_at: now,
      created_at: existing && existing.created_at ? existing.created_at : now,
      updated_at: now,
    });
  }

  // Network first, cache second — a rejected statement leaves DB.* untouched.
  if (staleRowIds.length) {
    const ok = await supabaseDeleteMany('sample_analysts', staleRowIds);
    if (!ok) throw new Error('Failed to delete the old claim rows from database');
  }
  const upserted = await supabaseUpsert('sample_analysts', rows, 'sample_id');
  if (!upserted) throw new Error('Failed to record the analysts in database');

  // Success: reconcile the cache the same way the single-row functions do.
  for (const sid of staleSampleIds) {
    const i = DB.sampleAnalysts.findIndex(a => a.sample_id === sid);
    if (i !== -1) DB.sampleAnalysts.splice(i, 1);
  }
  for (const row of rows) {
    const i = DB.sampleAnalysts.findIndex(a => a.sample_id === row.sample_id);
    if (i === -1) DB.sampleAnalysts.push(row);
    else DB.sampleAnalysts[i] = row;
  }
  return rows;
}

/**
 * Release MANY samples the user previously claimed (toggle → Received) with
 * ONE UPDATE instead of one per sample.
 *
 * Applies EXACTLY the same rules as releaseSampleAnalyst():
 *   • no analyst row         → skipped silently (nothing to release)
 *   • row owned by another   → throws (only the claimant may reverse it)
 *   • row owned by this user → status flipped to 'received'
 *
 * Assumes the analyst cache is already fresh (same contract as the
 * `fresh = false` mode). Throws without touching the cache on any rejection,
 * so callers can safely fall back to the per-sample path.
 *
 * @param {object[]} samples
 * @param {{id: string, full_name: string}} user
 * @returns {Promise<object[]>} the updated analyst rows
 */
async function releaseSampleAnalystBatch(samples, user) {
  const list = (samples || []).filter(Boolean);
  if (!list.length) return [];

  const now = new Date().toISOString();
  const targets = [];
  for (const sample of list) {
    const existing = getSampleAnalyst(sample.id);
    if (!existing) continue; // never claimed — succeeds silently, like the single path
    if (existing.analyst_id !== user.id) {
      throw new Error('This sample was toggled by ' + existing.analyst_name + ' — only they can reverse it.');
    }
    targets.push(existing);
  }
  if (!targets.length) return [];

  const patch = { status: 'received', toggled_at: now, updated_at: now };
  const ok = await supabaseUpdateMany('sample_analysts', targets.map(t => t.id), patch);
  if (!ok) throw new Error('Failed to update the analyst records in database');

  const updatedRows = targets.map(t => ({ ...t, ...patch }));
  for (const row of updatedRows) {
    const i = DB.sampleAnalysts.findIndex(a => a.sample_id === row.sample_id);
    if (i !== -1) DB.sampleAnalysts[i] = row;
  }
  return updatedRows;
}

/**
 * Keep a sample's analyst claim row in sync after an ADMIN status override.
 * Without this, an admin forcing a sample out of In Progress would leave the
 * claim row saying 'in_progress' while the sample shows Received, locking the
 * sample for every other user. Only the claim row's STATUS is touched —
 * analyst_id/analyst_name are never reassigned (the sample_analysts DB
 * trigger rejects that), so first-claim-wins still holds: peer users can
 * never steal or undo each other's claim; only this explicit, audited admin
 * override moves the status.
 * @param {string} sampleId
 * @param {string} sampleStatus - the sample's new status
 * @returns {Promise<object|null>} the updated claim row, or null when the
 *          sample was never claimed (or the table does not exist yet)
 */
async function syncSampleAnalystStatus(sampleId, sampleStatus) {
  const existing = getSampleAnalyst(sampleId);
  if (!existing) return null;
  const wanted = sampleStatus === 'in_progress' ? 'in_progress' : 'received';
  if (existing.status === wanted) return existing;
  const patch = { status: wanted, updated_at: new Date().toISOString() };
  const ok = await supabaseUpdate('sample_analysts', existing.id, patch);
  if (!ok) throw new Error('Failed to update the analyst record in database');
  const updated = { ...existing, ...patch };
  const i = DB.sampleAnalysts.indexOf(existing);
  if (i !== -1) DB.sampleAnalysts[i] = updated;
  return updated;
}

/**
 * Tolerant batch version of syncSampleAnalystStatus() used when reopening,
 * resubmitting, or restoring samples back to 'assigned'. Only flips status
 * (never analyst_id/analyst_name) so the DB no-reassign trigger is respected.
 * @param {string[]} sampleIds
 * @param {string} sampleStatus
 */
async function syncSampleAnalystsBatch(sampleIds, sampleStatus) {
  const ids = [...new Set((sampleIds || []).filter(Boolean))];
  if (!ids.length) return 0;
  try {
    await refreshSampleAnalysts();
    const idSet = new Set(ids);
    const wanted = sampleStatus === 'in_progress' ? 'in_progress' : 'received';
    const targets = (DB.sampleAnalysts || []).filter(a => idSet.has(a.sample_id) && a.status !== wanted);
    if (!targets.length) return 0;
    const patch = { status: wanted, updated_at: new Date().toISOString() };
    const ok = await supabaseUpdateMany('sample_analysts', targets.map(t => t.id), patch);
    if (!ok) throw new Error('Failed to update analyst records in database');
    targets.forEach(t => Object.assign(t, patch));
    return targets.length;
  } catch (err) {
    console.warn('[DB] sample_analysts batch sync skipped:', err.message);
    return 0;
  }
}

/* ── Sample instrument usage (Complete / machine analysis tracking) ── */
// One row per sample in sample_instrument_usage records which logged-in
// user marked the sample Complete, their lab/instrument, and whether a
// saved report existed for the submission at the time of completion.
// Tolerant when sql/create_sample_instrument_usage.sql has not been run yet.

function isMissingInstrumentTableError(err) {
  const code = err && err.code;
  const msg = (err && err.message) || '';
  return code === 'PGRST205' || code === '42P01' || /does not exist|Could not find the table/i.test(msg);
}

/** Refresh the in-memory instrument usage list from Supabase. */
async function refreshSampleInstrumentUsage() {
  try {
    const rows = await supabaseFetch('sample_instrument_usage');
    DB.sampleInstrumentUsage = rows || [];
  } catch (err) {
    console.warn('[DB] sample_instrument_usage not loaded — run sql/create_sample_instrument_usage.sql first:', err.message);
  }
}

/** Refresh ONLY one sample's instrument usage row via an indexed lookup. */
async function refreshOneSampleInstrumentUsage(sampleId) {
  if (!supabaseClient) return getSampleInstrumentUsage(sampleId);
  let row = null;
  try {
    row = await supabaseFindOne('sample_instrument_usage', 'sample_id', sampleId);
  } catch (err) {
    console.warn('[DB] sample_instrument_usage lookup failed — run sql/create_sample_instrument_usage.sql first:', err.message);
    return getSampleInstrumentUsage(sampleId);
  }
  const list = DB.sampleInstrumentUsage || (DB.sampleInstrumentUsage = []);
  const i = list.findIndex(u => u.sample_id === sampleId);
  if (row) {
    if (i === -1) list.push(row);
    else list[i] = row;
  } else if (i !== -1) {
    list.splice(i, 1);
  }
  return row;
}

/** The instrument usage row for a sample, or null when never recorded. */
function getSampleInstrumentUsage(sampleId) {
  return (DB.sampleInstrumentUsage || []).find(u => u.sample_id === sampleId) || null;
}

/**
 * Check whether `user` is allowed to reopen a completed sample.
 * Completions recorded WITHOUT a saved report (or legacy rows with no
 * usage record) can be reopened by anyone; completions WITH a saved
 * report can only be reopened by the user who completed them.
 */
function canUserReopenSample(sampleId, user) {
  const usage = getSampleInstrumentUsage(sampleId);
  if (!usage || !usage.completed_with_report) {
    return { allowed: true, usage: usage || null };
  }
  const uid = user ? user.id : null;
  if (uid && usage.analyst_id === uid) {
    return { allowed: true, usage };
  }
  return {
    allowed: false,
    ownerId: usage.analyst_id,
    ownerName: usage.analyst_name || 'another analyst',
    usage,
  };
}

/**
 * Record machine/instrument completion for a single sample.
 * @param {object} sample
 * @param {{id: string, full_name: string, lab_id?: string}} user
 * @param {object} [opts]
 * @param {boolean} [opts.withReport=false]
 * @param {string} [opts.instrument='']
 * @param {boolean} [opts.fresh=true]
 */
async function recordSampleInstrumentUsage(sample, user, opts = {}) {
  const { withReport = false, instrument = '', fresh = true } = opts;
  try {
    if (fresh) await refreshOneSampleInstrumentUsage(sample.id);
    const existing = getSampleInstrumentUsage(sample.id);
    const list = DB.sampleInstrumentUsage || (DB.sampleInstrumentUsage = []);

    if (existing && existing.analyst_id !== user.id) {
      if (existing.completed_with_report && existing.status === 'completed') {
        throw new Error('This sample was already completed with a saved report by ' + existing.analyst_name + '.');
      }
      // Prior row was completed without a report or already reopened: clear it so the new analyst owns it.
      const deleted = await supabaseDelete('sample_instrument_usage', existing.id);
      if (!deleted) throw new Error('Failed to replace old instrument usage record');
      const ci = list.findIndex(u => u.sample_id === sample.id);
      if (ci !== -1) list.splice(ci, 1);
    }

    const now = new Date().toISOString();
    const labId = (user && user.lab_id) || sample.lab_id || '';
    const lab = labId ? getLab(labId) : null;
    const row = {
      id: (existing && existing.analyst_id === user.id && existing.id) ? existing.id : generateId('ins'),
      sample_id: sample.id,
      submission_id: sample.submissionId || (existing ? existing.submission_id : '') || '',
      lab_id: labId,
      analyst_id: user.id,
      analyst_name: user.full_name,
      instrument: instrument || (lab && lab.lab_name) || '',
      completed_with_report: !!withReport,
      status: 'completed',
      completed_at: now,
      created_at: existing && existing.analyst_id === user.id && existing.created_at ? existing.created_at : now,
      updated_at: now,
    };

    const ok = await supabaseUpsert('sample_instrument_usage', row, 'sample_id');
    if (!ok) throw new Error('Failed to record instrument usage in database');
    const i = list.findIndex(u => u.sample_id === sample.id);
    if (i === -1) list.push(row);
    else list[i] = row;
    return row;
  } catch (err) {
    if (isMissingInstrumentTableError(err)) {
      console.warn('[DB] sample_instrument_usage missing — run sql/create_sample_instrument_usage.sql:', err.message);
      return null;
    }
    throw err;
  }
}

/**
 * Record machine/instrument completion for MANY samples in one batch.
 * @param {object[]} samples
 * @param {{id: string, full_name: string, lab_id?: string}} user
 * @param {object} [opts]
 */
async function recordSampleInstrumentUsageBatch(samples, user, opts = {}) {
  const list = (samples || []).filter(Boolean);
  if (!list.length) return [];
  const { withReport = false, instrument = '' } = opts;

  try {
    const now = new Date().toISOString();
    const cache = DB.sampleInstrumentUsage || (DB.sampleInstrumentUsage = []);
    const staleIds = [];
    const staleSampleIds = [];
    const rows = [];

    for (const sample of list) {
      const existing = getSampleInstrumentUsage(sample.id);
      if (existing && existing.analyst_id !== user.id) {
        if (existing.completed_with_report && existing.status === 'completed') {
          throw new Error('This sample was already completed with a saved report by ' + existing.analyst_name + '.');
        }
        staleIds.push(existing.id);
        staleSampleIds.push(sample.id);
      }
      const labId = (user && user.lab_id) || sample.lab_id || '';
      const lab = labId ? getLab(labId) : null;
      rows.push({
        id: (existing && existing.analyst_id === user.id && existing.id) ? existing.id : generateId('ins'),
        sample_id: sample.id,
        submission_id: sample.submissionId || (existing ? existing.submission_id : '') || '',
        lab_id: labId,
        analyst_id: user.id,
        analyst_name: user.full_name,
        instrument: instrument || (lab && lab.lab_name) || '',
        completed_with_report: !!withReport,
        status: 'completed',
        completed_at: now,
        created_at: existing && existing.analyst_id === user.id && existing.created_at ? existing.created_at : now,
        updated_at: now,
      });
    }

    if (staleIds.length) {
      const okDel = await supabaseDeleteMany('sample_instrument_usage', staleIds);
      if (!okDel) throw new Error('Failed to clear old instrument usage records');
    }
    const ok = await supabaseUpsert('sample_instrument_usage', rows, 'sample_id');
    if (!ok) throw new Error('Failed to record instrument usage batch in database');

    for (const sid of staleSampleIds) {
      const idx = cache.findIndex(u => u.sample_id === sid);
      if (idx !== -1) cache.splice(idx, 1);
    }
    for (const row of rows) {
      const idx = cache.findIndex(u => u.sample_id === row.sample_id);
      if (idx === -1) cache.push(row);
      else cache[idx] = row;
    }
    return rows;
  } catch (err) {
    if (isMissingInstrumentTableError(err)) {
      console.warn('[DB] sample_instrument_usage missing — run sql/create_sample_instrument_usage.sql:', err.message);
      return [];
    }
    throw err;
  }
}

/** Mark a sample's instrument usage row as reopened (when sample leaves completed). */
async function markSampleInstrumentReopened(sampleId) {
  try {
    await refreshOneSampleInstrumentUsage(sampleId);
    const existing = getSampleInstrumentUsage(sampleId);
    if (!existing || existing.status === 'reopened') return existing || null;
    const patch = { status: 'reopened', updated_at: new Date().toISOString() };
    const ok = await supabaseUpdate('sample_instrument_usage', existing.id, patch);
    if (!ok) throw new Error('Failed to update instrument usage status');
    const updated = { ...existing, ...patch };
    const i = DB.sampleInstrumentUsage.indexOf(existing);
    if (i !== -1) DB.sampleInstrumentUsage[i] = updated;
    return updated;
  } catch (err) {
    if (isMissingInstrumentTableError(err)) return null;
    throw err;
  }
}

/** Keep sample_instrument_usage in sync after an admin status override. */
async function syncSampleInstrumentUsageStatus(sampleId, sampleStatus) {
  try {
    const existing = getSampleInstrumentUsage(sampleId);
    if (!existing) return null;
    const wanted = sampleStatus === 'completed' ? 'completed' : 'reopened';
    if (existing.status === wanted) return existing;
    const patch = { status: wanted, updated_at: new Date().toISOString() };
    const ok = await supabaseUpdate('sample_instrument_usage', existing.id, patch);
    if (!ok) throw new Error('Failed to sync instrument usage status');
    const updated = { ...existing, ...patch };
    const i = DB.sampleInstrumentUsage.indexOf(existing);
    if (i !== -1) DB.sampleInstrumentUsage[i] = updated;
    return updated;
  } catch (err) {
    if (isMissingInstrumentTableError(err)) return null;
    throw err;
  }
}

/** Refresh DB.savedReports from Supabase (safe camelCase cache target). */
async function refreshSavedReports() {
  try {
    const rows = await supabaseFetch('saved_reports');
    if (rows) DB.savedReports = rows;
  } catch (err) {
    console.warn('[DB] saved_reports refresh failed:', err.message);
  }
  return DB.savedReports;
}

/** Refresh ONLY one submission's saved_reports rows (Phase 1/2). */
async function refreshSavedReportsForSubmission(fullSubId) {
  if (!fullSubId) return [];
  if (!supabaseClient || typeof supabaseFetchByEq !== 'function') {
    return getSavedReportsForSubmission(fullSubId);
  }
  try {
    const rows = await supabaseFetchByEq('saved_reports', 'submission_id', fullSubId);
    _replaceRowsInCache('savedReports', r => r.submission_id === fullSubId, rows || []);
    return rows || [];
  } catch (err) {
    console.warn('[DB] saved_reports targeted refresh failed:', err.message);
    return getSavedReportsForSubmission(fullSubId);
  }
}

/** Refresh ONLY sample_analysts rows for the given sample IDs. */
async function refreshSampleAnalystsForSamples(sampleIds) {
  const ids = [...new Set((sampleIds || []).filter(Boolean))];
  if (!ids.length) return [];
  if (!supabaseClient || typeof supabaseFetchByIn !== 'function') {
    return refreshSampleAnalysts();
  }
  const idSet = new Set(ids);
  try {
    const rows = await supabaseFetchByIn('sample_analysts', 'sample_id', ids);
    _replaceRowsInCache('sampleAnalysts', r => idSet.has(r.sample_id), rows || []);
    return rows || [];
  } catch (err) {
    console.warn('[DB] sample_analysts targeted refresh failed:', err.message);
    return [];
  }
}

/** Refresh ONLY sample_instrument_usage rows for the given sample IDs. */
async function refreshSampleInstrumentUsageForSamples(sampleIds) {
  const ids = [...new Set((sampleIds || []).filter(Boolean))];
  if (!ids.length) return [];
  if (!supabaseClient || typeof supabaseFetchByIn !== 'function') {
    return refreshSampleInstrumentUsage();
  }
  const idSet = new Set(ids);
  try {
    const rows = await supabaseFetchByIn('sample_instrument_usage', 'sample_id', ids);
    _replaceRowsInCache('sampleInstrumentUsage', r => idSet.has(r.sample_id), rows || []);
    return rows || [];
  } catch (err) {
    console.warn('[DB] sample_instrument_usage targeted refresh failed:', err.message);
    return [];
  }
}

/**
 * Refresh active/returned submissions and server counts for one lab (Phase 2).
 * Falls back to full table refresh if the RPCs are not installed yet.
 */
async function refreshLabActiveData(labId) {
  if (!labId) return;
  if (typeof supabaseFetchLabActiveSamples === 'function' && typeof supabaseFetchLabSampleStats === 'function' && DB.labEngineerMode) {
    const [activeSamples, labStats] = await Promise.all([
      supabaseFetchLabActiveSamples(labId),
      supabaseFetchLabSampleStats(labId),
    ]);
    if (activeSamples !== null && labStats !== null) {
      if (DB.labEngineerHistoryLoaded) {
        // Merge updated active rows without dropping cached completed history.
        const activeIds = new Set(activeSamples.map(s => s.id));
        const activeSubIds = new Set(activeSamples.map(s => s.submissionId).filter(Boolean));
        _replaceRowsInCache(
          'samples',
          s => s.lab_id === labId && (activeIds.has(s.id) || (s.submissionId && activeSubIds.has(s.submissionId))),
          activeSamples
        );
      } else {
        // Keep only non-lab rows + any completed submissions previously opened via side panel.
        const activeSubIds = new Set(activeSamples.map(s => s.submissionId).filter(Boolean));
        const activeIds = new Set(activeSamples.map(s => s.id));
        _replaceRowsInCache(
          'samples',
          s => s.lab_id === labId && (
            activeIds.has(s.id) ||
            (s.submissionId && activeSubIds.has(s.submissionId)) ||
            !isSampleDone(s)
          ),
          activeSamples
        );
      }
      DB.labStats = {
        total: Number(labStats.total) || 0,
        assigned: Number(labStats.assigned) || 0,
        in_progress: Number(labStats.in_progress) || 0,
        done: Number(labStats.done) || 0,
        returned: Number(labStats.returned) || 0,
      };
      return;
    }
  }
  await Promise.all([refreshTable('samples'), refreshSampleAnalysts(), refreshSampleInstrumentUsage()]);
}

/**
 * Fetch and merge ALL data needed for a single submission side panel
 * (samples, analyst claims, instrument usage, reports, events, saved reports,
 * saved MU reports, and MU sample masses) without downloading full tables.
 */
async function refreshSubmissionDetails(submissionId, labId) {
  if (!submissionId) return;
  if (!supabaseClient || typeof supabaseFetchByFilters !== 'function' || typeof supabaseFetchByIn !== 'function') {
    await Promise.all([refreshSampleAnalysts(), refreshSampleInstrumentUsage(), refreshSavedReports()]);
    return;
  }

  let subSamples = [];
  if (submissionId === 'standalone') {
    subSamples = DB.samples.filter(s => (!s.submissionId || s.submissionId === '') && (!labId || s.lab_id === labId));
  } else {
    const filters = labId ? { submissionId, lab_id: labId } : { submissionId };
    subSamples = (await supabaseFetchByFilters('samples', filters)) || [];
    _replaceRowsInCache(
      'samples',
      s => s.submissionId === submissionId && (!labId || s.lab_id === labId),
      subSamples
    );
  }

  if (!subSamples.length) return;

  const sampleIds = subSamples.map(s => s.id).filter(Boolean);
  const sampleIdSet = new Set(sampleIds);

  // Derive fullSubmissionId identically to getFullSubmissionId()
  const sorted = [...subSamples].sort((a, b) => {
    const aSeq = (a.sampleId || '').split('-').pop() || '';
    const bSeq = (b.sampleId || '').split('-').pop() || '';
    return aSeq.localeCompare(bSeq, undefined, { numeric: true });
  });
  const firstSampleId = sorted[0] ? (sorted[0].sampleId || sorted[0].sampleNumber || '') : '';
  const fullSubId = getFullSubmissionId({ submissionId, firstSampleId });

  const safeFetch = async (fn, label) => {
    try {
      return (await fn()) || [];
    } catch (err) {
      console.warn('[DB] Scoped fetch skipped for ' + label + ':', err.message);
      return null;
    }
  };

  const [analysts, usages, reports, events, savedReports, muReports, muMasses] = await Promise.all([
    safeFetch(() => supabaseFetchByIn('sample_analysts', 'sample_id', sampleIds), 'sample_analysts'),
    safeFetch(() => supabaseFetchByIn('sample_instrument_usage', 'sample_id', sampleIds), 'sample_instrument_usage'),
    safeFetch(() => supabaseFetchByIn('reports', 'sample_id', sampleIds), 'reports'),
    safeFetch(() => supabaseFetchByIn('events', 'sample_id', sampleIds), 'events'),
    fullSubId ? safeFetch(() => supabaseFetchByEq('saved_reports', 'submission_id', fullSubId), 'saved_reports') : Promise.resolve([]),
    fullSubId ? safeFetch(() => supabaseFetchByEq('saved_mu_reports', 'submission_id', fullSubId), 'saved_mu_reports') : Promise.resolve([]),
    fullSubId ? safeFetch(() => supabaseFetchByEq('mu_sample_masses', 'submission_id', fullSubId), 'mu_sample_masses') : Promise.resolve([]),
  ]);

  if (analysts !== null)     _replaceRowsInCache('sampleAnalysts', r => sampleIdSet.has(r.sample_id), analysts);
  if (usages !== null)       _replaceRowsInCache('sampleInstrumentUsage', r => sampleIdSet.has(r.sample_id), usages);
  if (reports !== null)      _replaceRowsInCache('reports', r => sampleIdSet.has(r.sample_id), reports);
  if (events !== null)       _replaceRowsInCache('events', r => sampleIdSet.has(r.sample_id), events);
  if (savedReports !== null && fullSubId) _replaceRowsInCache('savedReports', r => r.submission_id === fullSubId, savedReports);
  if (muReports !== null && fullSubId)    _replaceRowsInCache('muReports', r => r.submission_id === fullSubId, muReports);
  if (muMasses !== null && fullSubId)     _replaceRowsInCache('muSampleMasses', r => r.submission_id === fullSubId, muMasses);
}

/**
 * Lazy-load full history for ONE lab when the Analyst Progress tab is opened.
 * Scoped to lab_id wherever possible (samples, sample_instrument_usage, saved_reports).
 */
async function ensureLabHistoryLoaded(labId, opts = {}) {
  const force = !!(opts && opts.force);
  if (!DB.labEngineerMode || (DB.labEngineerHistoryLoaded && !force)) {
    if (!DB.labEngineerMode) {
      await Promise.allSettled([
        refreshTable('samples'),
        refreshSampleAnalysts(),
        refreshSampleInstrumentUsage(),
        refreshTable('users'),
      ]);
    }
    return;
  }

  const USER_PUBLIC_COLUMNS = 'id,username,role,lab_id,full_name,created_by,active,created_at,auth_uid';
  const safeFetch = async (fn, label) => {
    try {
      return await fn();
    } catch (err) {
      console.warn('[DB] History load skipped for ' + label + ':', err.message);
      return null;
    }
  };

  const [labSamples, analysts, usages, labSavedReports, users] = await Promise.all([
    safeFetch(() => supabaseFetchByEq('samples', 'lab_id', labId), 'samples'),
    safeFetch(() => supabaseFetch('sample_analysts'), 'sample_analysts'),
    safeFetch(() => supabaseFetchByEq('sample_instrument_usage', 'lab_id', labId), 'sample_instrument_usage'),
    safeFetch(() => supabaseFetchByEq('saved_reports', 'lab_id', labId), 'saved_reports'),
    safeFetch(() => supabaseFetch('users', USER_PUBLIC_COLUMNS), 'users'),
  ]);

  if (labSamples !== null) _replaceRowsInCache('samples', s => s.lab_id === labId, labSamples);
  if (analysts !== null) DB.sampleAnalysts = analysts;
  if (usages !== null) _replaceRowsInCache('sampleInstrumentUsage', u => u.lab_id === labId, usages);
  if (labSavedReports !== null) _replaceRowsInCache('savedReports', r => r.lab_id === labId, labSavedReports);
  if (users !== null) DB.users = users.map(u => ({ ...u, active: u.active === true || u.active === 'true' }));

  // Also grab any legacy saved_reports whose lab_id is empty for this lab's analysts
  // only if labSavedReports loaded cleanly and DB.savedReports might miss them.
  if (labSamples !== null) {
    DB.labEngineerHistoryLoaded = true;
    // Recompute exact labStats from the full lab sample list so counts are guaranteed synced
    DB.labStats = {
      total: labSamples.length,
      assigned: labSamples.filter(isSampleActionable).length,
      in_progress: labSamples.filter(s => s.status === 'in_progress').length,
      done: labSamples.filter(isSampleDone).length,
      returned: labSamples.filter(isSampleReturned).length,
    };
  }
}

/**
 * Refresh ONLY samples with a specific status (used by Receptionist Review & Archived tabs).
 */
async function refreshSamplesByStatus(status) {
  if (!status || !supabaseClient || typeof supabaseFetchByEq !== 'function') {
    await refreshTable('samples');
    return DB.samples.filter(s => s.status === status);
  }
  const rows = (await supabaseFetchByEq('samples', 'status', status)) || [];
  const incomingIds = new Set(rows.map(r => r.id));
  _replaceRowsInCache('samples', s => s.status === status || incomingIds.has(s.id), rows);
  if (status === 'returned' && DB.receptionistMode) {
    DB.recReturnedCount = rows.length;
  }
  return rows;
}

/**
 * Refresh lightweight summary columns of saved_reports (omits heavy data_points JSONB)
 * for the Receptionist Lab Reports list.
 */
async function refreshSavedReportsSummary() {
  const SUMMARY_COLS = 'id,submission_id,report_type,report_number,report_issue_date,customer_name,sample_count,lab_id,lab_name,test_name,engineer_name,is_stale,created_at,updated_at';
  try {
    const rows = await supabaseFetch('saved_reports', SUMMARY_COLS);
    if (rows) {
      // Preserve any already-fetched full rows (with data_points) so open viewers stay intact.
      const existingFull = new Map(
        (DB.savedReports || [])
          .filter(r => Array.isArray(r.data_points) && r.data_points.length > 0)
          .map(r => [r.submission_id + '::' + r.report_type, r])
      );
      DB.savedReports = rows.map(r => {
        const key = r.submission_id + '::' + r.report_type;
        const full = existingFull.get(key);
        if (full && full.updated_at === r.updated_at) return full;
        return r;
      });
    }
  } catch (err) {
    console.warn('[DB] saved_reports summary refresh failed:', err.message);
  }
  return DB.savedReports;
}

/**
 * Fetch ONE full saved_reports row (including data_points) when opening the viewer.
 */
async function fetchSavedReportFull(fullSubmissionId, reportType) {
  if (!fullSubmissionId || !reportType) return null;
  const cached = getSavedReport(fullSubmissionId, reportType);
  if (cached && Array.isArray(cached.data_points)) return cached;
  if (!supabaseClient || typeof supabaseFetchByFilters !== 'function') return cached;
  const rows = (await supabaseFetchByFilters('saved_reports', {
    submission_id: fullSubmissionId,
    report_type: reportType,
  })) || [];
  if (!rows.length) return null;
  const full = rows[0];
  _replaceRowsInCache(
    'savedReports',
    r => r.submission_id === fullSubmissionId && r.report_type === reportType,
    [full]
  );
  return full;
}

/**
 * Fetch and merge a submission's samples, reports, and saved_reports for the
 * Receptionist panels (Submission Details, Review, Customer ID editor).
 */
async function refreshRecSubmissionDetails(submissionId) {
  if (!submissionId) return [];
  if (!supabaseClient || typeof supabaseFetchByEq !== 'function' || typeof supabaseFetchByIn !== 'function') {
    await refreshTable('samples');
    return DB.samples.filter(s => s.submissionId === submissionId);
  }
  const subSamples = (await supabaseFetchByEq('samples', 'submissionId', submissionId)) || [];
  _replaceRowsInCache('samples', s => s.submissionId === submissionId, subSamples);
  if (!subSamples.length) return [];

  const sampleIds = subSamples.map(s => s.id).filter(Boolean);
  const sampleIdSet = new Set(sampleIds);
  const sorted = [...subSamples].sort((a, b) => {
    const aSeq = (a.sampleId || '').split('-').pop() || '';
    const bSeq = (b.sampleId || '').split('-').pop() || '';
    return aSeq.localeCompare(bSeq, undefined, { numeric: true });
  });
  const firstSampleId = sorted[0] ? (sorted[0].sampleId || sorted[0].sampleNumber || '') : '';
  const fullSubId = getFullSubmissionId({ submissionId, firstSampleId });

  const safeFetch = async (fn, label) => {
    try {
      return (await fn()) || [];
    } catch (err) {
      console.warn('[DB] Receptionist scoped fetch skipped for ' + label + ':', err.message);
      return null;
    }
  };

  const [reports, savedReports] = await Promise.all([
    safeFetch(() => supabaseFetchByIn('reports', 'sample_id', sampleIds), 'reports'),
    fullSubId ? safeFetch(() => supabaseFetchByEq('saved_reports', 'submission_id', fullSubId), 'saved_reports') : Promise.resolve([]),
  ]);

  if (reports !== null) _replaceRowsInCache('reports', r => sampleIdSet.has(r.sample_id), reports);
  if (savedReports !== null && fullSubId) _replaceRowsInCache('savedReports', r => r.submission_id === fullSubId, savedReports);
  return subSamples;
}

/* ── Workflow queries ────────────────────────────────────────── */

/** All samples currently waiting for reception review, newest first. */
function getReturnedSamples() {
  return DB.samples
    .filter(isSampleReturned)
    .sort((a, b) => new Date(b.returned_at || b.created_at) - new Date(a.returned_at || a.created_at));
}

/** All archived samples, most recently archived first. */
function getArchivedSamples() {
  return DB.samples
    .filter(isSampleArchived)
    .sort((a, b) => new Date(b.archived_at || b.created_at) - new Date(a.archived_at || a.created_at));
}

/** Count of samples waiting for reception review (used for tab badges). */
function getReturnedSampleCount() {
  return DB.samples.filter(isSampleReturned).length;
}

/**
 * Group an arbitrary list of samples by submission.
 * Shared by the lab dashboard, reception dashboard and review queue so the
 * aggregate status rules can never drift apart.
 * @param {Array<object>} samples
 * @returns {Array<object>}
 */
function groupSamplesBySubmission(samples) {
  const list = samples || [];
  const grouped = {};

  list.forEach(s => {
    const subId = s.submissionId || 'standalone';
    if (!grouped[subId]) {
      grouped[subId] = {
        submissionId: subId,
        samples: [],
        customer_name: s.customer_name || '',
        lab_id: s.lab_id || '',
        test_name: s.test_name || '',
        collected_by: s.collected_by || '',
        created_at: s.created_at || '',
      };
    }
    grouped[subId].samples.push(s);
  });

  return Object.values(grouped).map(g => {
    const sorted = [...g.samples].sort((a, b) => {
      const aSeq = (a.sampleId || '').split('-').pop() || '';
      const bSeq = (b.sampleId || '').split('-').pop() || '';
      return aSeq.localeCompare(bSeq, undefined, { numeric: true });
    });

    const returned = g.samples.filter(isSampleReturned);
    const archived = g.samples.filter(isSampleArchived);
    const done     = g.samples.filter(isSampleDone);

    const firstSampleId = sorted.length ? (sorted[0].sampleId || sorted[0].sampleNumber || '') : '';
    const lastSampleId  = sorted.length ? (sorted[sorted.length - 1].sampleId || sorted[sorted.length - 1].sampleNumber || '') : '';

    const dates       = g.samples.map(s => s.created_at).filter(Boolean).sort();
    const returnDates = returned.map(s => s.returned_at).filter(Boolean).sort().reverse();

    return {
      submissionId: g.submissionId,
      samples: g.samples,
      sortedSamples: sorted,
      customer_name: g.customer_name,
      lab_id: g.lab_id,
      test_name: g.test_name,
      collected_by: g.collected_by,
      sampleCount: g.samples.length,
      statusSummary: summariseSampleStatuses(g.samples),
      firstSampleId,
      lastSampleId,
      created_at: dates[0] || g.created_at,
      // Workflow flags
      returnedSamples: returned,
      returnedCount: returned.length,
      hasReturned: returned.length > 0,
      archivedCount: archived.length,
      hasArchived: archived.length > 0,
      doneCount: done.length,
      allDone: g.samples.length > 0 && done.length === g.samples.length,
      latestReturnedAt: returnDates[0] || null,
    };
  });
}

/** Submissions (from any receptionist) containing at least one returned sample. */
function getReturnedSubmissions() {
  return groupSamplesBySubmission(getReturnedSamples())
    .sort((a, b) => new Date(b.latestReturnedAt || b.created_at) - new Date(a.latestReturnedAt || a.created_at));
}

/** Submissions containing at least one archived sample. */
function getArchivedSubmissions() {
  return groupSamplesBySubmission(getArchivedSamples())
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

/* Reports */
async function createReport(data) {
  const lab = DB.labs.find(l => l.id === data.lab_id);
  const labCode = lab?.lab_code || 'LAB';
  const report = {
    id: generateId('rpt'),
    uploaded_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    report_number: generateReportNumber(labCode),
    ...data,
  };
  const ok = await supabaseUpsert('reports', report);
  if (!ok) throw new Error('Failed to create report in database');
  DB.reports.push(report);
  await setSampleStatus(data.sample_id, 'completed', `Report ${report.report_number} uploaded`);
  return report;
}

/* Events / Audit */
/** Build one in-memory event row (shared by logEvent / logEventBatch). */
function buildEventRow(sample_id, type, note = '') {
  return {
    id: generateId('evt'),
    sample_id,
    type,
    note,
    actor_id: currentUser()?.id || 'system',
    actor_name: currentUser()?.full_name || 'System',
    timestamp: new Date().toISOString(),
  };
}

async function logEvent(sample_id, type, note = '') {
  const evt = buildEventRow(sample_id, type, note);
  const ok = await supabaseUpsert('events', evt);
  if (!ok) console.warn('[DB] Failed to log event to database');
  DB.events.push(evt);
  return evt;
}

/**
 * Insert MANY event rows in ONE request (supabaseUpsert already accepts an
 * array) instead of one request per row. Row shape is identical to logEvent().
 *
 * Deliberately never throws: logEvent()'s `if (!ok) console.warn(...)` shows
 * audit rows are meant to be non-critical, and a throw here (AFTER the sample
 * rows were already committed) would make a bulk operation report failure for
 * work that actually succeeded — and would replay duplicate events when the
 * caller retried. A failed insert is therefore warned about and the rows are
 * still kept in the in-memory trail so the UI keeps showing them.
 *
 * @param {Array<{sample_id: string, type: string, note?: string}>} entries
 * @returns {Promise<object[]>} the created rows (empty when nothing passed)
 */
async function logEventBatch(entries) {
  const list = Array.isArray(entries) ? entries.filter(e => e && e.sample_id) : [];
  if (!list.length) return [];
  const rows = list.map(e => buildEventRow(e.sample_id, e.type, e.note || ''));
  try {
    const ok = await supabaseUpsert('events', rows);
    if (!ok) console.warn('[DB] Failed to log events to database');
  } catch (err) {
    console.warn('[DB] Failed to log events to database:', err.message);
  }
  DB.events.push(...rows);
  return rows;
}

function getEventsForSample(sample_id) {
  return DB.events.filter(e => e.sample_id === sample_id).sort((a,b) => new Date(a.timestamp)-new Date(b.timestamp));
}

// ── Re-fetch a table from Supabase (useful when another user made changes) ──
async function refreshTable(table) {
  const data = await supabaseFetch(table);
  if (data) {
    DB[table] = data;
    if (table === 'users' || table === 'labs' || table === 'tests') {
      DB[table] = DB[table].map(u => ({ ...u, active: u.active === true || u.active === 'true' }));
    }
  }
  return DB[table];
}

// ── Lookup helpers (synchronous, work on cached DB) ────────────
function getLab(id)    { return DB.labs.find(l => l.id === id); }
function getTest(id)   { return DB.tests.find(t => t.id === id); }
function getUser(id)   { return DB.users.find(u => u.id === id); }
function getSample(id) { return DB.samples.find(s => s.id === id || s.sampleId === id); }
function getReport(id) { return DB.reports.find(r => r.id === id); }

function getTestsForLab(lab_id) {
  return DB.tests.filter(t => t.lab_id === lab_id && t.active !== false);
}

function getSamplesForLab(lab_id) {
  return DB.samples.filter(s => s.lab_id === lab_id);
}

/**
 * Get samples for a lab grouped by submission.
 * Returns an array of submission-grouped objects.
 * @param {string} lab_id
 * @returns {Array<{submissionId: string, samples: Array, customer_name: string, lab_id: string, test_name: string, sampleCount: number, sampleIds: string[], statusSummary: string, firstSampleId: string, lastSampleId: string, created_at: string}>}
 */
function getSubmissionsForLab(lab_id) {
  const allSamples = getSamplesForLab(lab_id);
  const grouped = {};

  allSamples.forEach(s => {
    const subId = s.submissionId || 'standalone';
    if (!grouped[subId]) {
      grouped[subId] = {
        submissionId: subId,
        samples: [],
        customer_name: s.customer_name || '',
        lab_id: s.lab_id || '',
        test_name: s.test_name || '',
        created_at: s.created_at || '',
      };
    }
    grouped[subId].samples.push(s);
  });

  return Object.values(grouped).map(g => {
    const sampleIds = g.samples.map(s => s.sampleId || s.sampleNumber || s.id).filter(Boolean);
    // Aggregate status — anything needing attention wins, archived counts as completed
    const statusSummary   = summariseSampleStatuses(g.samples);
    const returnedSamples = g.samples.filter(isSampleReturned);
    const archivedSamples = g.samples.filter(isSampleArchived);

    // Sort samples by their sequence number within the sampleId
    const sorted = [...g.samples].sort((a, b) => {
      const aSeq = (a.sampleId || '').split('-').pop() || '';
      const bSeq = (b.sampleId || '').split('-').pop() || '';
      return aSeq.localeCompare(bSeq, undefined, { numeric: true });
    });

    const firstSampleId = sorted.length > 0 ? (sorted[0].sampleId || sorted[0].sampleNumber || '') : '';
    const lastSampleId  = sorted.length > 0 ? (sorted[sorted.length - 1].sampleId || sorted[sorted.length - 1].sampleNumber || '') : '';

    // Use earliest created_at among samples
    const dates = g.samples.map(s => s.created_at).filter(Boolean).sort();
    const created_at = dates[0] || g.created_at;

    return {
      submissionId: g.submissionId,
      samples: g.samples,
      customer_name: g.customer_name,
      lab_id: g.lab_id,
      test_name: g.test_name,
      sampleCount: g.samples.length,
      sampleIds,
      statusSummary,
      firstSampleId,
      lastSampleId,
      created_at,
      // Workflow flags
      hasReturned: returnedSamples.length > 0,
      returnedCount: returnedSamples.length,
      hasArchived: archivedSamples.length > 0,
      archivedCount: archivedSamples.length,
      allDone: g.samples.length > 0 && g.samples.every(isSampleDone),
    };
  }).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

function getReportForSample(sample_id) {
  return DB.reports.find(r => r.sample_id === sample_id);
}

function getReportsForSubmission(submissionId) {
  const sampleIds = DB.samples.filter(s => s.submissionId === submissionId).map(s => s.id);
  return DB.reports.filter(r => sampleIds.includes(r.sample_id));
}

/**
 * Generate reports for all completed samples in a submission.
 * Called by receptionist when all samples in a submission are complete.
 * @param {string} submissionId
 * @param {string} lab_id
 * @param {string} [actorId] - ID of the user generating the report
 * @param {string} [actorName] - Name of the user
 * @returns {Promise<Array>} Array of created report objects
 */
async function generateSubmissionReports(submissionId, lab_id, actorId, actorName) {
  const samples = DB.samples.filter(s => s.submissionId === submissionId);
  // Only analysed samples get a report. Archived samples (closed by reception
  // without analysis) are intentionally excluded — they still count as
  // "completed" in the progress report, but they have no analytical results.
  const completedSamples = samples.filter(s => s.status === 'completed');
  const lab = DB.labs.find(l => l.id === lab_id);
  const labCode = lab?.lab_code || 'LAB';

  const existingBySampleId = new Map();
  for (const r of DB.reports) {
    if (!existingBySampleId.has(r.sample_id)) existingBySampleId.set(r.sample_id, r);
  }

  const createdReports = [];
  const newReports = [];
  const reportEventEntries = [];
  const now = new Date().toISOString();
  const d = new Date(now);
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const baseCount = DB.reports ? DB.reports.length : 0;

  for (const sample of completedSamples) {
    const existingReport = existingBySampleId.get(sample.id);
    if (existingReport) {
      // Already has a report — skip
      createdReports.push(existingReport);
      continue;
    }

    const seq = String(baseCount + newReports.length + 1).padStart(4, '0');
    const report = {
      id: generateId('rpt'),
      sample_id: sample.id,
      lab_id: lab_id,
      engineer_id: actorId || 'system',
      report_number: `RPT-${(labCode || 'LAB').toUpperCase()}-${ymd}-${seq}`,
      report_notes: `Report auto-generated for completed sample`,
      report_file_name: 'system-generated',
      report_file_data: '',
      uploaded_at: now,
      created_at: now,
    };

    newReports.push(report);
    createdReports.push(report);
    reportEventEntries.push({
      sample_id: sample.id,
      type: 'report_generated',
      note: `Report ${report.report_number} generated by ${actorName || 'System'}`,
    });
  }

  if (newReports.length) {
    try {
      // Fast path: ONE bulk upsert instead of N sequential requests.
      const ok = await supabaseUpsert('reports', newReports);
      if (!ok) throw new Error('Bulk report insert was rejected by the database');
      DB.reports.push(...newReports);
      await logEventBatch(reportEventEntries);
    } catch (err) {
      console.warn('[DB] Bulk report insert failed, retrying per sample:', err.message);
      const fallbackReports = [];
      const fallbackEvents = [];
      for (const sample of completedSamples) {
        const existingReport = DB.reports.find(r => r.sample_id === sample.id);
        if (existingReport) {
          fallbackReports.push(existingReport);
          continue;
        }
        const report = {
          id: generateId('rpt'),
          sample_id: sample.id,
          lab_id: lab_id,
          engineer_id: actorId || 'system',
          report_number: generateReportNumber(labCode),
          report_notes: `Report auto-generated for completed sample`,
          report_file_name: 'system-generated',
          report_file_data: '',
          uploaded_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
        };
        const ok = await supabaseUpsert('reports', report);
        if (!ok) {
          console.warn(`[DB] Failed to create report for sample ${sample.id}`);
          continue;
        }
        DB.reports.push(report);
        fallbackEvents.push({
          sample_id: sample.id,
          type: 'report_generated',
          note: `Report ${report.report_number} generated by ${actorName || 'System'}`,
        });
        fallbackReports.push(report);
      }
      await logEventBatch(fallbackEvents);
      return fallbackReports;
    }
  }

  return createdReports;
}

function getActiveLabs() {
  return DB.labs.filter(l => l.active !== false);
}

// ── Saved Reports helpers ──────────────────────────────────────
/**
 * Derive the full submission ID (e.g. "26-07-AAS-1041") from a submission's
 * first sample ID by dropping the last sequence segment.
 * @param {object} sub - submission object from getSubmissionsForLab()
 * @returns {string}
 */
function getFullSubmissionId(sub) {
  if (!sub) return '';
  if (sub.firstSampleId) {
    const parts = sub.firstSampleId.split('-');
    if (parts.length >= 4) {
      return parts.slice(0, -1).join('-');
    }
    return sub.firstSampleId;
  }
  return sub.submissionId || '';
}

/**
 * Find a saved report by full submission ID and report type.
 * @param {string} fullSubmissionId - e.g. "26-07-AAS-1041"
 * @param {string} reportType - 'pnac' or 'qscert'
 * @returns {object|null}
 */
function getSavedReport(fullSubmissionId, reportType) {
  if (!fullSubmissionId || !reportType) return null;
  return DB.savedReports.find(
    r => r.submission_id === fullSubmissionId && r.report_type === reportType
  ) || null;
}

/**
 * Get all saved report types for a submission (for tick marks).
 * @param {string} fullSubmissionId - e.g. "26-07-AAS-1041"
 * @returns {Array<object>} array of saved report rows
 */
function getSavedReportsForSubmission(fullSubmissionId) {
  if (!fullSubmissionId) return [];
  return DB.savedReports.filter(r => r.submission_id === fullSubmissionId);
}

/**
 * Save (upsert) a report's data to the saved_reports table.
 * Uses a deterministic ID so re-saving overwrites the same row.
 * @param {object} data - full report data object
 * @returns {Promise<object>} the saved report object
 */
async function saveReportData(data) {
  const id = 'srpt-' + data.submission_id + '-' + data.report_type;
  const now = new Date().toISOString();
  const record = {
    id,
    submission_id: data.submission_id,
    report_type: data.report_type,
    report_number: data.report_number || '',
    report_issue_date: data.report_issue_date || '',
    customer_name: data.customer_name || '',
    sample_count: data.sample_count || 0,
    sample_location: data.sample_location || '',
    sample_receiving_date: data.sample_receiving_date || '',
    sample_description: data.sample_description || '',
    sample_analysis_date: data.sample_analysis_date || '',
    method_used: data.method_used || '',
    temperature_humidity: data.temperature_humidity || '',
    unit: data.unit || 'ppm',
    lab_id: data.lab_id || '',
    lab_name: data.lab_name || '',
    lab_code: data.lab_code || '',
    test_name: data.test_name || '',
    test_code: data.test_code || '',
    elements: data.elements || [],
    sample_ids: data.sample_ids || [],
    data_points: data.data_points || [],
    engineer_id: data.engineer_id || '',
    engineer_name: data.engineer_name || '',
    updated_at: now,
  };

  const ok = await supabaseUpsert('saved_reports', record, 'submission_id,report_type');
  if (!ok) throw new Error('Failed to save report data to database');

  // Update local cache
  const idx = DB.savedReports.findIndex(
    r => r.submission_id === data.submission_id && r.report_type === data.report_type
  );
  if (idx >= 0) {
    DB.savedReports[idx] = { ...DB.savedReports[idx], ...record };
  } else {
    DB.savedReports.push({ ...record, created_at: now });
  }

  return record;
}

/**
 * Find the saved Measurement Uncertainty (MU) report for a submission.
 * @param {string} fullSubmissionId - e.g. "26-07-AAS-1041"
 * @returns {object|null}
 */
function getSavedMUReport(fullSubmissionId) {
  if (!fullSubmissionId || !Array.isArray(DB.muReports)) return null;
  return DB.muReports.find(r => r.submission_id === fullSubmissionId) || null;
}

/**
 * Find the saved "Mass of Sample Taken (g)" rows for a submission.
 * @param {string} fullSubmissionId - e.g. "26-07-AAS-1041"
 * @returns {object[]} matching mu_sample_masses records
 */
function getSavedMUSampleMasses(fullSubmissionId) {
  if (!fullSubmissionId || !Array.isArray(DB.muSampleMasses)) return [];
  return DB.muSampleMasses.filter(r => r.submission_id === fullSubmissionId);
}

/**
 * Save (upsert) the MU report's data to the saved_mu_reports table.
 * Uses a deterministic ID so re-saving overwrites the same row.
 * Run sql/create_saved_mu_reports.sql in Supabase before the first save.
 * @param {object} data - full MU report data object
 * @returns {Promise<object>} the saved MU report record
 */
async function saveMUReportData(data) {
  const reportType = data.report_type || 'mu';
  const id = 'srpt-' + data.submission_id + '-mu';
  const now = new Date().toISOString();
  const record = {
    id,
    submission_id: data.submission_id,
    report_type: reportType,
    report_number: data.report_number || '',
    report_issue_date: data.report_issue_date || '',
    customer_name: data.customer_name || '',
    sample_count: data.sample_count || 0,
    sample_location: data.sample_location || '',
    sample_receiving_date: data.sample_receiving_date || '',
    sample_description: data.sample_description || '',
    sample_analysis_date: data.sample_analysis_date || '',
    method_used: data.method_used || '',
    temperature_humidity: data.temperature_humidity || '',
    unit: data.unit || 'ppm',
    lab_id: data.lab_id || '',
    lab_name: data.lab_name || '',
    lab_code: data.lab_code || '',
    test_name: data.test_name || '',
    test_code: data.test_code || '',
    elements: data.elements || [],
    sample_ids: data.sample_ids || [],
    mu_params: data.mu_params || {},
    mu_rows: data.mu_rows || [],
    engineer_id: data.engineer_id || '',
    engineer_name: data.engineer_name || '',
    updated_at: now,
  };

  const ok = await supabaseUpsert('saved_mu_reports', record, 'submission_id,report_type');
  if (!ok) throw new Error('Failed to save MU sheet data to database');

  // Update local cache
  const idx = DB.muReports.findIndex(
    r => r.submission_id === data.submission_id && r.report_type === reportType
  );
  if (idx >= 0) {
    DB.muReports[idx] = { ...DB.muReports[idx], ...record };
  } else {
    DB.muReports.push({ ...record, created_at: now });
  }

  return record;
}

/**
 * Save (upsert) the MU sheet's "Mass of Sample Taken (g)" rows to the
 * mu_sample_masses table. One row per sample x element; the id is
 * deterministic so re-saving overwrites the same rows.
 * Run sql/create_mu_sample_masses.sql in Supabase before the first save.
 * @param {object[]} records - rows built by saveMUReportDataToSupabase
 * @returns {Promise<boolean>} true when every row is stored
 */
async function saveMUSampleMasses(records) {
  if (!Array.isArray(records) || records.length === 0) return true;
  const ok = await supabaseUpsert('mu_sample_masses', records, 'id');
  if (!ok) throw new Error('Failed to save MU sample masses to database');

  // Update local cache
  if (!Array.isArray(DB.muSampleMasses)) DB.muSampleMasses = [];
  const stamp = new Date().toISOString();
  records.forEach(rec => {
    const i = DB.muSampleMasses.findIndex(r => r.id === rec.id);
    if (i >= 0) {
      DB.muSampleMasses[i] = { ...DB.muSampleMasses[i], ...rec };
    } else {
      DB.muSampleMasses.push({ ...rec, created_at: stamp });
    }
  });

  return true;
}

// ── Reset function (clears database for development) ────────────
function resetToCSV() {
  // This now only clears localStorage session and reloads
  localStorage.removeItem('garl_session');
  showToast('Session cleared. Reloading...', 'info');
  setTimeout(() => location.reload(), 1500);
}