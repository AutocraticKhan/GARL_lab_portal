/* ============================================================
   admin.js — Admin dashboard logic
   ============================================================ */
'use strict';

let adminSession = null;

// ── Init ──────────────────────────────────────────────────────
async function initAdmin() {
  adminSession = requireAuth('admin');
  if (!adminSession) return;

  renderSidebarUser();
  if (window.GARLLoader) {
    GARLLoader.renderTableSkeleton('users-tbody', 6, 7);
    GARLLoader.show({
      title: 'Admin Command Center',
      subtitle: 'Synchronizing users, labs & sample records…',
      status: 'Verifying database connection…',
    });
  }

  try {
    await initDB({
      onProgress: (done, total, label) => {
        if (window.GARLLoader) GARLLoader.setProgress(done, total, label);
      },
    });
    renderSidebarUser();
    wireLogout();
    switchTab('tab-users');
    wireAdminEvents();
    if (window.GARLLoader) {
      GARLLoader.reveal('tab-users');
      GARLLoader.hide({ doneText: 'Dashboard ready' });
    }
  } catch (err) {
    console.error('[ADMIN] Init failed:', err);
    if (window.GARLLoader) GARLLoader.error(err.message);
  }
}

// ── Tab switching ─────────────────────────────────────────────
function switchTab(tabId) {
  // Update active state of top tab buttons
  document.querySelectorAll('.tab-btn').forEach(b => {
    if (b.dataset.tab === tabId) {
      b.classList.add('active');
    } else {
      b.classList.remove('active');
    }
  });

  // Update active state of sidebar navigation items
  const isDashboardTab = ['tab-users', 'tab-labs', 'tab-tests', 'tab-samples', 'tab-settings'].includes(tabId);
  const dashboardBtn = document.getElementById('nav-admin-dashboard');
  if (dashboardBtn) {
    if (isDashboardTab) {
      dashboardBtn.classList.add('active');
    } else {
      dashboardBtn.classList.remove('active');
    }
  }

  // Update active state of tab panels
  document.querySelectorAll('.tab-panel').forEach(p => {
    if (p.id === tabId) {
      p.classList.add('active');
    } else {
      p.classList.remove('active');
    }
  });

  // Update topbar title to match selected tab
  const titles = { 
    'tab-users': 'User Management', 
    'tab-labs': 'Lab Management', 
    'tab-tests': 'Test Management', 
    'tab-samples': 'All Samples',
    'tab-settings': 'Settings'
  };
  const titleEl = document.getElementById('topbar-title');
  if (titleEl) {
    titleEl.textContent = titles[tabId] || 'Admin';
  }

  // Render the active tab's data
  if (tabId === 'tab-users')   renderUsers();
  if (tabId === 'tab-labs')    renderLabs();
  if (tabId === 'tab-tests')   renderTests();
  if (tabId === 'tab-samples') renderAllSamples();
  if (tabId === 'tab-settings') loadNoticeSettingsForm();
}

// ── Wire events ───────────────────────────────────────────────
function wireAdminEvents() {
  // Tabs
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      switchTab(btn.dataset.tab);
    });
  });

  // Notice popup settings (Settings tab)
  const noticeForm = document.getElementById('notice-settings-form');
  if (noticeForm) {
    noticeForm.addEventListener('submit', handleSaveNoticeSettings);
    document.getElementById('btn-preview-notice').addEventListener('click', handlePreviewNotice);
    loadNoticeSettingsForm();
  }

  // Create User
  document.getElementById('btn-create-user').addEventListener('click', () => {
    document.getElementById('create-user-form').reset();
    document.getElementById('user-modal-title').textContent = 'Create User';
    document.getElementById('create-user-id').value = '';
    toggleLabField();
    openModal('modal-user');
  });
  document.getElementById('user-role-select').addEventListener('change', toggleLabField);
  document.getElementById('create-user-form').addEventListener('submit', handleCreateUser);
  document.getElementById('close-user-modal').addEventListener('click', () => closeModal('modal-user'));
  document.getElementById('cancel-user-modal').addEventListener('click', () => closeModal('modal-user'));

  // Create Lab
  document.getElementById('btn-create-lab').addEventListener('click', () => {
    document.getElementById('create-lab-form').reset();
    document.getElementById('lab-modal-title').textContent = 'Create Lab';
    document.getElementById('create-lab-id').value = '';
    openModal('modal-lab');
  });
  document.getElementById('create-lab-form').addEventListener('submit', handleCreateLab);
  document.getElementById('close-lab-modal').addEventListener('click', () => closeModal('modal-lab'));
  document.getElementById('cancel-lab-modal').addEventListener('click', () => closeModal('modal-lab'));

  // Create Test
  document.getElementById('btn-create-test').addEventListener('click', () => {
    document.getElementById('create-test-form').reset();
    document.getElementById('test-modal-title').textContent = 'Add Lab Test';
    document.getElementById('create-test-id').value = '';
    document.querySelector('#create-test-form [type=submit]').textContent = 'Add Test';
    populateLabSelect('test-lab-select');
    populateTestTypeSelect();
    toggleDefaultEstimationField();
    openModal('modal-test');
  });
  document.getElementById('create-test-form').addEventListener('submit', handleCreateTest);
  document.getElementById('close-test-modal').addEventListener('click', () => closeModal('modal-test'));
  document.getElementById('cancel-test-modal').addEventListener('click', () => closeModal('modal-test'));
  document.getElementById('input-requires-elements').addEventListener('change', toggleDefaultEstimationField);

  // Search/filter
  document.getElementById('user-search').addEventListener('input', debounce(renderUsers, 250));
  document.getElementById('sample-search').addEventListener('input', debounce(renderAllSamples, 250));
  document.getElementById('sample-status-filter').addEventListener('change', renderAllSamples);
  document.getElementById('sample-lab-filter').addEventListener('change', renderAllSamples);

  // Export buttons (never export password hashes or internal auth UIDs)
  document.getElementById('btn-export-users').addEventListener('click', () => {
    const safeUsers = (DB.users || []).map(({ password, auth_uid, ...rest }) => rest);
    downloadCSV('users.csv', safeUsers);
  });
  document.getElementById('btn-export-samples').addEventListener('click', () => downloadCSV('samples.csv', DB.samples));
}

// ── Populate test type dropdown ────────────────────────────────
function populateTestTypeSelect() {
  const sel = document.getElementById('test-type-select');
  if (!sel) return;
  const types = getTestTypes();
  sel.innerHTML = '<option value="">Select Test Type</option>' +
    types.map(t => '<option value="' + t.value + '">' + escHtml(t.label) + '</option>').join('');
}

// ── USER MANAGEMENT ───────────────────────────────────────────
function toggleLabField() {
  const role = document.getElementById('user-role-select').value;
  const wrap = document.getElementById('lab-field-wrap');
  wrap.style.display = role === 'lab_engineer' ? 'block' : 'none';
  if (role === 'lab_engineer') populateLabSelect('user-lab-select');
}

function renderUsers() {
  const query = (document.getElementById('user-search').value || '').toLowerCase();
  const tbody = document.getElementById('users-tbody');
  let rows = DB.users;
  if (query) rows = rows.filter(u =>
    u.full_name?.toLowerCase().includes(query) ||
    u.username?.toLowerCase().includes(query) ||
    u.role?.toLowerCase().includes(query)
  );
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="6"><div class="empty-state"><div class="empty-icon">👥</div><p>No users found</p></div></td></tr>';
    return;
  }
  tbody.innerHTML = rows.map(u => {
    const lab = u.lab_id ? getLab(u.lab_id) : null;
    return '<tr>' +
      '<td><strong>' + escHtml(u.full_name) + '</strong></td>' +
      '<td class="muted">' + escHtml(u.username) + (u.auth_uid ? ' <span class="badge badge-info" style="font-size:0.62rem;text-transform:none;">Auth</span>' : '') + '</td>' +
      '<td>' + roleBadge(u.role) + '</td>' +
      '<td class="muted">' + (lab ? escHtml(lab.lab_name) : '—') + '</td>' +
      '<td>' + (u.active ? '<span class="badge badge-completed">Active</span>' : '<span class="badge badge-inactive">Inactive</span>') + '</td>' +
      '<td>' +
        '<div style="display:flex;gap:6px;">' +
          '<button class="btn btn-ghost btn-sm" onclick="editUser(\'' + u.id + '\')">Edit</button>' +
          '<button class="btn btn-' + (u.active ? 'danger' : 'success') + ' btn-sm" onclick="handleToggleUser(\'' + u.id + '\')">' +
            (u.active ? 'Deactivate' : 'Activate') +
          '</button>' +
        '</div>' +
      '</td>' +
    '</tr>';
  }).join('');
}

async function handleCreateUser(e) {
  e.preventDefault();
  const form = e.target;
  const id   = document.getElementById('create-user-id').value;

  const username  = form.username.value.trim();
  const role      = form.role.value;
  const fullName  = form.full_name.value.trim();
  const password  = form.password.value;
  const labId     = role === 'lab_engineer' ? form.lab_id.value : '';

  if (!username || !role || !fullName) { showToast('Please fill all required fields.', 'error'); return; }

  const submitBtn = form.querySelector('[type=submit]');
  submitBtn.disabled = true;
  submitBtn.innerHTML = '<span class="spinner"></span> Saving…';

  try {
    if (id) {
      const target = getUser(id);
      if (target && target.auth_uid) {
        // Auth-managed account: credentials/profile live in Supabase Auth.
        // Function runs FIRST - if it fails, nothing changes (login keeps working).
        const usernameLower = username.toLowerCase();
        await supabaseUpdateAuthUser({
          auth_uid: target.auth_uid,
          username: usernameLower,
          role,
          full_name: fullName,
          lab_id: labId,
          password: password || undefined,
        });
        // Profile row stays the source of truth while it exists - never
        // store a plaintext password for auth-managed rows.
        await updateUser(id, { username: usernameLower, role, full_name: fullName, lab_id: labId });
        showToast('User updated successfully.', 'success');
      } else {
        // Local (non-Auth) account: hash password server-side via pgcrypto RPC when available.
        const usernameLower = username.toLowerCase();
        const patch = { username: usernameLower, role, full_name: fullName, lab_id: labId };
        if (password) {
          let hashed = { ok: false, missing: true };
          if (typeof supabaseSetUserPasswordHash === 'function') {
            hashed = await supabaseSetUserPasswordHash(id, password);
          }
          if (!hashed.ok && hashed.missing) {
            // Fallback until sql/migration_secure_login.sql is executed.
            patch.password = password;
          }
        }
        await updateUser(id, patch);
        showToast('User updated successfully.', 'success');
      }
    } else {
      if (!password) { showToast('Password is required for new users.', 'error'); submitBtn.disabled = false; submitBtn.innerHTML = 'Save User'; return; }
      const usernameLower = username.toLowerCase();
      const existing = DB.users.find(u => u.username === usernameLower || u.username === username);
      if (existing) { showToast('Username already exists.', 'error'); submitBtn.disabled = false; submitBtn.innerHTML = 'Save User'; return; }

      // Provision credentials in Supabase Auth FIRST. When the Edge Function
      // is unavailable (not deployed, secret missing, or this admin is not
      // Auth-managed yet), fall back to the original plain-text creation so
      // an admin is NEVER blocked from onboarding users. Input/duplicate
      // errors are never masked by the fallback - they are rethrown.
      const FATAL_PROVISION_RE = /already exists|Password must be|Username must be|Invalid role|Full name is required/i;
      let provisioned = null;
      let provisionReason = '';
      try {
        provisioned = await supabaseCreateAuthUser({
          username: usernameLower,
          password,
          role,
          full_name: fullName,
          lab_id: labId,
        });
      } catch (err) {
        const msg = err && err.message ? err.message : '';
        if (FATAL_PROVISION_RE.test(msg)) throw err;
        provisionReason = msg || 'unknown error';
        console.warn('[ADMIN] Auth provisioning unavailable, creating plain-text user:', provisionReason);
      }
      if (provisioned && !provisioned.uid) {
        provisioned = null;
        provisionReason = provisionReason || 'provisioning returned no account id';
      }

      if (provisioned && provisioned.uid) {
        await createUser({
          username: usernameLower,
          password: 'AUTH#no-login#' + generateId('pw'), // dummy: blocks the legacy login path
          role,
          full_name: fullName,
          lab_id: labId,
          auth_uid: provisioned.uid,
        });
        showToast('User created successfully (Auth-managed).', 'success');
      } else {
        // Local (non-Auth) account: prefer server-side pgcrypto hashing RPC so
        // plaintext passwords are never stored in the users table.
        let hashedCreate = { ok: false, missing: true };
        if (typeof supabaseCreateLocalUserHashed === 'function') {
          hashedCreate = await supabaseCreateLocalUserHashed({
            id: generateId('usr'),
            username: usernameLower,
            password,
            role,
            full_name: fullName,
            lab_id: labId,
            created_by: (typeof currentUser === 'function' && currentUser()?.id) || 'system',
          });
        }
        if (hashedCreate.ok && hashedCreate.user) {
          const normalized = { ...hashedCreate.user, active: hashedCreate.user.active === true || hashedCreate.user.active === 'true' };
          DB.users.push(normalized);
          showToast('User created successfully (hashed login).', 'success');
        } else {
          // Fallback until sql/migration_secure_login.sql is executed.
          await createUser({
            username: usernameLower,
            password,
            role,
            full_name: fullName,
            lab_id: labId,
            auth_uid: '',
          });
          showToast('User created successfully (plain-text login)' +
            (provisionReason ? ' - Auth provisioning skipped: ' + provisionReason : '') + '.', 'warning');
        }
      }
    }
    closeModal('modal-user');
    renderUsers();
  } catch (err) {
    console.error('[ADMIN] Error saving user:', err);
    showToast('Error saving user: ' + err.message, 'error');
  }
  submitBtn.disabled = false;
  submitBtn.innerHTML = 'Save User';
}

function editUser(id) {
  const user = getUser(id);
  if (!user) return;
  const form = document.getElementById('create-user-form');
  document.getElementById('user-modal-title').textContent = 'Edit User';
  document.getElementById('create-user-id').value = id;
  form.username.value  = user.username;
  form.role.value      = user.role;
  form.full_name.value = user.full_name;
  form.password.value  = '';
  toggleLabField();
  if (user.lab_id) form.lab_id.value = user.lab_id;
  openModal('modal-user');
}

async function handleToggleUser(id) {
  try {
    // Re-read the rows first: DB.users can be stale (another admin tab,
    // a previously failed toggle), and the flip is computed from the
    // cached value — toggling against stale data silently re-activates
    // a user that is already deactivated. Fall back to the cache offline.
    try { await refreshTable('users'); } catch (_) { /* offline: keep cache */ }
    if (!DB.users.find(u => u.id === id)) {
      showToast('User not found — it may have been deleted.', 'error');
      renderUsers();
      return;
    }
    await toggleUserActive(id);
    renderUsers();
    showToast('User status updated.', 'info');
  } catch (err) {
    showToast('Error updating user status: ' + err.message, 'error');
  }
}

// ── LAB MANAGEMENT ───────────────────────────────────────────
function renderLabs() {
  const tbody = document.getElementById('labs-tbody');
  const labs  = DB.labs;
  if (!labs.length) {
    tbody.innerHTML = '<tr><td colspan="5"><div class="empty-state"><div class="empty-icon">🏥</div><p>No labs found</p></div></td></tr>';
    return;
  }
  tbody.innerHTML = labs.map(lab => {
    const engineers = DB.users.filter(u => u.lab_id === lab.id && u.active).length;
    const pending   = DB.samples.filter(s => s.lab_id === lab.id && s.status !== 'completed').length;
    return '<tr>' +
      '<td><strong>' + escHtml(lab.lab_name) + '</strong></td>' +
      '<td class="muted">' + escHtml(lab.lab_code) + '</td>' +
      '<td class="muted">' + escHtml(lab.description || '—') + '</td>' +
      '<td class="muted">' + engineers + ' engineers · ' + pending + ' pending</td>' +
      '<td>' + (lab.active ? '<span class="badge badge-completed">Active</span>' : '<span class="badge badge-inactive">Inactive</span>') + '</td>' +
      '<td>' +
        '<div style="display:flex;gap:6px;">' +
          '<button class="btn btn-ghost btn-sm" onclick="editLab(\'' + lab.id + '\')">Edit</button>' +
          '<button class="btn btn-' + (lab.active ? 'danger' : 'success') + ' btn-sm" onclick="handleToggleLab(\'' + lab.id + '\')">' +
            (lab.active ? 'Deactivate' : 'Activate') +
          '</button>' +
          '<button class="btn btn-delete btn-sm" onclick="handleDeleteLab(\'' + lab.id + '\')">Delete</button>' +
        '</div>' +
      '</td>' +
    '</tr>';
  }).join('');
}

async function handleCreateLab(e) {
  e.preventDefault();
  const form = e.target;
  const id   = document.getElementById('create-lab-id').value;
  const data = {
    lab_name:    form.lab_name.value.trim(),
    lab_code:    form.lab_code.value.trim().toUpperCase(),
    description: form.description.value.trim(),
  };
  if (!data.lab_name || !data.lab_code) { showToast('Lab name and code are required.', 'error'); return; }
  try {
    if (id) {
      await updateLab(id, data);
      showToast('Lab updated.', 'success');
    } else {
      await createLab(data);
      showToast('Lab created.', 'success');
    }
    closeModal('modal-lab');
    renderLabs();
  } catch (err) {
    console.error('[ADMIN] Error saving lab:', err);
    showToast('Error saving lab: ' + err.message, 'error');
  }
}

function editLab(id) {
  const lab = getLab(id);
  if (!lab) return;
  const form = document.getElementById('create-lab-form');
  document.getElementById('lab-modal-title').textContent = 'Edit Lab';
  document.getElementById('create-lab-id').value = id;
  form.lab_name.value    = lab.lab_name;
  form.lab_code.value    = lab.lab_code;
  form.description.value = lab.description || '';
  openModal('modal-lab');
}

async function handleToggleLab(id) {
  const lab = getLab(id);
  if (!lab) return;
  try {
    await updateLab(id, { active: !lab.active });
    renderLabs();
    showToast('Lab status updated.', 'info');
  } catch (err) {
    showToast('Error updating lab: ' + err.message, 'error');
  }
}

async function handleDeleteLab(id) {
  const lab = getLab(id);
  if (!lab) return;
  const labTests = DB.tests.filter(t => t.lab_id === id);
  let warningMessage = 'Are you sure you want to delete lab "' + lab.lab_name + '"? This action cannot be undone.';
  if (labTests.length > 0) {
    warningMessage += '\n\nWARNING: This lab has ' + labTests.length + ' associated test(s). Deleting this lab will CASCADE and delete all of these tests too!';
  }
  if (!confirm(warningMessage)) return;
  try {
    await deleteLab(id);
    renderLabs();
    showToast('Lab deleted successfully.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ── TEST MANAGEMENT ───────────────────────────────────────────
function renderTests() {
  const tbody = document.getElementById('tests-tbody');
  if (!DB.tests.length) {
    tbody.innerHTML = '<tr><td colspan="7"><div class="empty-state"><div class="empty-icon">🔬</div><p>No tests defined</p></div></td></tr>';
    return;
  }
  tbody.innerHTML = DB.tests.map(t => {
    const lab = getLab(t.lab_id);
    const typeLabel = t.test_type ? getTestTypeLabel(t.test_type) : '—';
    const requiresElems = t.requires_elements !== false;
    return '<tr>' +
      '<td><strong>' + escHtml(t.test_name) + '</strong></td>' +
      '<td class="muted"><code>' + escHtml(t.test_code) + '</code></td>' +
      '<td class="muted">' + (lab ? escHtml(lab.lab_name) : '—') + '</td>' +
      '<td><span class="badge badge-info" style="font-size:0.7rem;">' + escHtml(typeLabel) + '</span></td>' +
      '<td class="muted">' + t.turnaround_days + ' day' + (t.turnaround_days == 1 ? '' : 's') + '</td>' +
      '<td>' + (requiresElems ? '<span class="badge badge-completed" style="background:rgba(16,185,129,0.1);color:#059669;">Elements</span>' : '<span class="badge badge-inactive" style="background:rgba(239,68,68,0.1);color:#dc2626;">No Elements</span>') + '</td>' +
      '<td>' + (t.active !== false ? '<span class="badge badge-completed">Active</span>' : '<span class="badge badge-inactive">Inactive</span>') + '</td>' +
      '<td>' +
        '<div style="display:flex;gap:6px;">' +
          '<button class="btn btn-ghost btn-sm" onclick="editTest(\'' + t.id + '\')">Edit</button>' +
          '<button class="btn btn-' + (t.active !== false ? 'danger' : 'success') + ' btn-sm" onclick="handleToggleTest(\'' + t.id + '\')">' +
            (t.active !== false ? 'Deactivate' : 'Activate') +
          '</button>' +
          '<button class="btn btn-delete btn-sm" onclick="handleDeleteTest(\'' + t.id + '\')">Delete</button>' +
        '</div>' +
      '</td>' +
    '</tr>';
  }).join('');
}

async function handleCreateTest(e) {
  e.preventDefault();
  const form = e.target;
  const id   = document.getElementById('create-test-id').value;
  const requiresElements = document.getElementById('input-requires-elements').checked;
  const data = {
    lab_id:          form.lab_id.value,
    test_type:       form.test_type.value,
    test_name:       form.test_name.value.trim(),
    test_code:       form.test_code.value.trim().toUpperCase(),
    turnaround_days: form.turnaround_days.value,
    requires_elements: requiresElements,
  };
  if (!requiresElements) {
    const estVal = parseInt(document.getElementById('input-default-estimation').value, 10);
    if (!isNaN(estVal) && estVal > 0) {
      data.default_estimation = estVal;
    }
  }
  if (!data.lab_id || !data.test_type || !data.test_name || !data.test_code) { showToast('All fields are required.', 'error'); return; }
  try {
    if (id) {
      await updateTest(id, data);
      showToast('Test updated.', 'success');
    } else {
      await createTest(data);
      showToast('Test created.', 'success');
    }
    closeModal('modal-test');
    renderTests();
  } catch (err) {
    showToast('Error saving test: ' + err.message, 'error');
  }
}

function editTest(id) {
  const test = getTest(id);
  if (!test) return;
  const form = document.getElementById('create-test-form');
  document.getElementById('test-modal-title').textContent = 'Edit Test';
  document.getElementById('create-test-id').value = id;
  populateLabSelect('test-lab-select');
  populateTestTypeSelect();
  form.lab_id.value          = test.lab_id;
  form.test_type.value       = test.test_type;
  form.test_name.value       = test.test_name;
  form.test_code.value       = test.test_code;
  form.turnaround_days.value = test.turnaround_days;
  const requiresCheckbox = document.getElementById('input-requires-elements');
  requiresCheckbox.checked = test.requires_elements !== false;
  document.getElementById('input-default-estimation').value = test.default_estimation || 0;
  toggleDefaultEstimationField();
  form.querySelector('[type=submit]').textContent = 'Save Test';
  openModal('modal-test');
}

function toggleDefaultEstimationField() {
  const requires = document.getElementById('input-requires-elements').checked;
  const wrap = document.getElementById('default-estimation-wrap');
  if (wrap) {
    wrap.style.display = requires ? 'none' : 'block';
  }
}

async function handleDeleteTest(id) {
  const test = getTest(id);
  if (!test) return;
  if (!confirm('Delete test "' + test.test_name + '"? This action cannot be undone.')) return;
  try {
    await deleteTest(id);
    renderTests();
    showToast('Test deleted successfully.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleToggleTest(id) {
  const t = getTest(id);
  if (!t) return;
  try {
    await updateTest(id, { active: !(t.active !== false) });
    renderTests();
    showToast('Test status updated.', 'info');
  } catch (err) {
    showToast('Error updating test: ' + err.message, 'error');
  }
}

// ── ALL SAMPLES ───────────────────────────────────────────────
function renderAllSamples() {
  populateSampleFilters();
  const query  = (document.getElementById('sample-search').value || '').toLowerCase();
  const status = document.getElementById('sample-status-filter').value;
  const labId  = document.getElementById('sample-lab-filter').value;
  const tbody  = document.getElementById('samples-tbody');

  let rows = [...DB.samples].sort((a,b) => new Date(b.created_at)-new Date(a.created_at));
  if (query)  rows = rows.filter(s => s.sample_number?.toLowerCase().includes(query) || s.customer_name?.toLowerCase().includes(query) || s.cnic?.toLowerCase().includes(query));
  if (status) rows = rows.filter(s => s.status === status);
  if (labId)  rows = rows.filter(s => s.lab_id === labId);

  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="8"><div class="empty-state"><div class="empty-icon">🧫</div><p>No samples found</p></div></td></tr>';
    return;
  }
  tbody.innerHTML = rows.map(s => {
    const lab  = getLab(s.lab_id);
    const test = getTest(s.test_id);
    return '<tr>' +
      '<td><strong>' + escHtml(s.sample_number) + '</strong></td>' +
      '<td>' + escHtml(s.customer_name) + '</td>' +
      '<td class="muted">' + escHtml(s.cnic || '—') + '</td>' +
      '<td class="muted">' + (lab ? escHtml(lab.lab_name) : '—') + '</td>' +
      '<td class="muted">' + (test ? escHtml(test.test_name) : '—') + '</td>' +
      '<td>' + statusBadge(s.status) + '</td>' +
      '<td class="muted">' + formatDate(s.created_at) + '</td>' +
      '<td>' +
        '<select class="filter-control" style="font-size:0.75rem;" onchange="adminOverrideStatus(\'' + s.id + '\', this.value)">' +
          ['received','assigned','in_progress','returned','completed','archived'].map(st =>
            '<option value="' + st + '" ' + (s.status === st ? 'selected' : '') + '>' + st.replace('_',' ') + '</option>'
          ).join('') +
        '</select>' +
      '</td>' +
    '</tr>';
  }).join('');
}

function populateSampleFilters() {
  const sel = document.getElementById('sample-lab-filter');
  const current = sel.value;
  sel.innerHTML = '<option value="">All Labs</option>' +
    DB.labs.map(l => '<option value="' + l.id + '" ' + (current===l.id?'selected':'') + '>' + escHtml(l.lab_name) + '</option>').join('');
}

async function adminOverrideStatus(sampleId, newStatus) {
  try {
    await setSampleStatus(sampleId, newStatus, 'Status overridden by admin (' + adminSession.full_name + ')');
    // Keep the analyst claim row consistent with the override so a sample
    // forced out of In Progress does not stay locked as 'in_progress' in the
    // claims table. Ownership itself can never be reassigned (DB trigger) —
    // peer lab engineers still cannot undo each other's toggles.
    try {
      await Promise.all([
        refreshOneSampleAnalyst(sampleId),
        refreshOneSampleInstrumentUsage(sampleId),
      ]);
      await Promise.all([
        syncSampleAnalystStatus(sampleId, newStatus),
        syncSampleInstrumentUsageStatus(sampleId, newStatus),
      ]);
    } catch (claimErr) {
      console.warn('[ADMIN] Analyst claim/instrument usage not synced after override:', claimErr.message);
    }
    showToast('Sample status updated to "' + newStatus.replace('_',' ') + '".', 'success');
    renderAllSamples();
  } catch (err) {
    showToast('Error updating status: ' + err.message, 'error');
  }
}

// ── Shared: populate lab select dropdowns ─────────────────────
function populateLabSelect(selectId) {
  const sel = document.getElementById(selectId);
  if (!sel) return;
  sel.innerHTML = '<option value="">Select Lab</option>' +
    DB.labs.filter(l => l.active !== false).map(l =>
      '<option value="' + l.id + '">' + escHtml(l.lab_name) + '</option>'
    ).join('');
}

// ── Notice popup settings (Settings tab) ─────────────────────
// Persisted in system_state under the notice_* keys; the shared
// notice-popup.js module reads them on every dashboard.
function readNoticeForm() {
  const enabledEl = document.getElementById('notice-enabled');
  return {
    enabled: !!(enabledEl && enabledEl.checked),
    title: document.getElementById('notice-title').value.trim(),
    message: document.getElementById('notice-message').value.trim(),
    btnPrimary: document.getElementById('notice-btn-primary').value.trim(),
    btnSecondary: document.getElementById('notice-btn-secondary').value.trim(),
  };
}

function loadNoticeSettingsForm() {
  const enabledEl = document.getElementById('notice-enabled');
  if (!enabledEl) return;
  const s = (typeof DB !== 'undefined' && DB.systemState && DB.systemState.notice)
    || { enabled: false, title: '', message: '', btnPrimary: '', btnSecondary: '' };
  enabledEl.checked = !!s.enabled;
  document.getElementById('notice-title').value = s.title || '';
  document.getElementById('notice-message').value = s.message || '';
  document.getElementById('notice-btn-primary').value = s.btnPrimary || '';
  document.getElementById('notice-btn-secondary').value = s.btnSecondary || '';
}

async function handleSaveNoticeSettings(e) {
  e.preventDefault();
  const data = readNoticeForm();
  if (data.enabled && (!data.title || !data.message)) {
    showToast('Add a title and a message before enabling the popup.', 'error');
    return;
  }
  try {
    await supabaseUpsert('system_state', [
      { key: 'notice_enabled',       value: data.enabled ? 'true' : 'false' },
      { key: 'notice_title',         value: data.title },
      { key: 'notice_message',       value: data.message },
      { key: 'notice_btn_primary',   value: data.btnPrimary },
      { key: 'notice_btn_secondary', value: data.btnSecondary },
    ], 'key');
    // Update the in-memory copy so preview / next cycles see it instantly.
    DB.systemState.notice = parseNoticeState({
      notice_enabled: data.enabled ? 'true' : 'false',
      notice_title: data.title,
      notice_message: data.message,
      notice_btn_primary: data.btnPrimary,
      notice_btn_secondary: data.btnSecondary,
    });
    showToast('Notice popup settings saved.', 'success');
  } catch (err) {
    console.error('[ADMIN] Error saving notice settings:', err);
    showToast('Error saving settings: ' + err.message, 'error');
  }
}

function handlePreviewNotice() {
  const data = readNoticeForm();
  if (typeof showNoticeCard !== 'function') return;
  const shown = showNoticeCard({
    title: data.title,
    message: data.message,
    btnPrimary: data.btnPrimary,
    btnSecondary: data.btnSecondary,
  });
  if (!shown) showToast('A popup is already on screen.', 'info');
}

// ── Bootstrap ────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', initAdmin);