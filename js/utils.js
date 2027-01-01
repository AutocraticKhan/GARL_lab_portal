/* ============================================================
   utils.js — Shared helpers
   ============================================================ */

'use strict';

// ── Persistent Debug Logging & file:// Protocol Helper ──────────
(function() {
  try {
    const storedLogs = localStorage.getItem('garl_debug_logs');
    if (storedLogs) {
      const logs = JSON.parse(storedLogs);
      console.log('%c[PREV SESSION LOGS]', 'background: #334155; color: #cbd5e1; padding: 2px 5px; border-radius: 3px;');
      logs.forEach(log => {
        const style = log.type === 'error' ? 'color: #ef4444; font-weight: bold;' : log.type === 'warn' ? 'color: #f59e0b' : 'color: #94a3b8';
        console.log(`%c[PREV] [${log.type.toUpperCase()}] ${log.msg}`, style);
      });
      console.log('%c[END PREV SESSION LOGS]', 'background: #334155; color: #cbd5e1; padding: 2px 5px; border-radius: 3px;');
      localStorage.removeItem('garl_debug_logs');
    }
  } catch (e) {}

  window.persistLog = function(type, msg) {
    try {
      const raw = localStorage.getItem('garl_debug_logs');
      const logs = raw ? JSON.parse(raw) : [];
      logs.push({ type, msg, ts: Date.now() });
      if (logs.length > 50) logs.shift();
      localStorage.setItem('garl_debug_logs', JSON.stringify(logs));
    } catch (e) {}
  };

  // Intercept window errors and unhandled promise rejections
  window.addEventListener('error', function(e) {
    window.persistLog('error', `Uncaught: ${e.message} at ${e.filename}:${e.lineno}:${e.colno}`);
  });
  window.addEventListener('unhandledrejection', function(e) {
    window.persistLog('error', `Unhandled Rejection: ${e.reason}`);
  });

  // Intercept console functions to persist them automatically (errors/warnings only on web origins to avoid storing sensitive data)
  const _log = console.log;
  const _warn = console.warn;
  const _error = console.error;
  const _persistInfoLogs = window.location.protocol === 'file:';

  console.log = function(...args) {
    _log.apply(console, args);
    if (_persistInfoLogs) {
      const msg = args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ');
      window.persistLog('log', msg);
    }
  };
  console.warn = function(...args) {
    _warn.apply(console, args);
    const msg = args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ');
    window.persistLog('warn', msg);
  };
  console.error = function(...args) {
    _error.apply(console, args);
    const msg = args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ');
    window.persistLog('error', msg);
  };

  // Intercept clicks on links and elements with inline onclick to append session query parameter on file:// protocol
  if (window.location.protocol === 'file:') {
    document.addEventListener('click', function(e) {
      const el = e.target.closest('[onclick], a');
      if (!el) return;

      // Check if we have an active session
      let session = null;
      try {
        const raw = localStorage.getItem('garl_session');
        session = raw ? JSON.parse(raw) : null;
      } catch (err) {}

      if (!session) {
        // Fallback: check query param of current URL
        try {
          const params = new URLSearchParams(window.location.search);
          const sessionParam = params.get('session');
          if (sessionParam) session = JSON.parse(decodeURIComponent(sessionParam));
        } catch (err) {}
      }

      if (!session) return;

      const sessionStr = `session=${encodeURIComponent(JSON.stringify(session))}`;

      // Case 1: <a> tag with relative path
      if (el.tagName === 'A' && el.href) {
        const url = new URL(el.href);
        if (url.protocol === 'file:') {
          if (!url.searchParams.has('session')) {
            e.preventDefault();
            url.searchParams.set('session', JSON.stringify(session));
            window.location.href = url.toString();
          }
        }
      }

      // Case 2: inline window.location.href redirect in onclick
      const onclickStr = el.getAttribute('onclick');
      if (onclickStr && onclickStr.includes('window.location.href')) {
        const match = onclickStr.match(/window\.location\.href\s*=\s*['"]([^'"]+)['"]/);
        if (match) {
          e.preventDefault();
          e.stopPropagation();
          const target = match[1];
          const joinChar = target.includes('?') ? '&' : '?';
          window.location.href = `${target}${joinChar}${sessionStr}`;
        }
      }
    }, true);
  }
})();

// ── Date / Time ───────────────────────────────────────────────
function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d)) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatDateTime(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d)) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    + ' ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

function toISOLocal(date = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}T`
       + `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function daysBetween(a, b) {
  const msPerDay = 86400000;
  const da = new Date(a), db = new Date(b);
  return Math.max(0, Math.round((db - da) / msPerDay));
}

// ── ID Generation ─────────────────────────────────────────────
function generateId(prefix = 'id') {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts   = Date.now().toString(36).slice(-4);
  return `${prefix}-${ts}${rand}`;
}

function generateSampleNumber() {
  const year = new Date().getFullYear();
  const existing = DB.samples ? DB.samples.length : 0;
  const seq = String(existing + 1).padStart(5, '0');
  return `LAB-${year}-${seq}`;
}

function generateReportNumber(labCode, date) {
  const d = new Date(date || Date.now());
  const ymd = `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`;
  const existing = DB.reports ? DB.reports.length : 0;
  const seq = String(existing + 1).padStart(4, '0');
  return `RPT-${(labCode || 'LAB').toUpperCase()}-${ymd}-${seq}`;
}

// ── Toast Notifications ───────────────────────────────────────
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  // Show only one toast at a time so rapid updates never stack popups
  container.innerHTML = '';
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  const icons = { success: '✓', error: '✕', warning: '⚠', info: 'ℹ' };
  const iconSpan = document.createElement('span');
  iconSpan.textContent = icons[type] || 'ℹ';
  const msgSpan = document.createElement('span');
  msgSpan.textContent = String(message ?? '');
  toast.appendChild(iconSpan);
  toast.appendChild(msgSpan);
  container.appendChild(toast);
  setTimeout(() => {
    if (toast.parentNode !== container) return;
    toast.classList.add('hide');
    setTimeout(() => toast.remove(), 350);
  }, 3500);
}

// ── DOM Helpers ───────────────────────────────────────────────
function qs(sel, parent = document) { return parent.querySelector(sel); }
function qsa(sel, parent = document) { return [...parent.querySelectorAll(sel)]; }

function el(tag, attrs = {}, ...children) {
  const elem = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') elem.className = v;
    else if (k === 'html') elem.innerHTML = v;
    else if (k.startsWith('on')) elem.addEventListener(k.slice(2), v);
    else elem.setAttribute(k, v);
  }
  children.forEach(c => {
    if (typeof c === 'string') elem.insertAdjacentHTML('beforeend', c);
    else if (c) elem.appendChild(c);
  });
  return elem;
}

function openModal(id) {
  const m = document.getElementById(id);
  if (m) m.classList.add('open');
}

function closeModal(id) {
  const m = document.getElementById(id);
  if (m) {
    m.classList.remove('open');
    const form = m.querySelector('form');
    if (form) form.reset();
  }
}

function openPanel(id) {
  const p = document.getElementById(id);
  if (p) p.classList.add('open');
}

function closePanel(id) {
  const p = document.getElementById(id);
  if (p) p.classList.remove('open');
}

// ── Sample status helpers (shared across dashboards) ──────────
// The full lifecycle is:
//   received → assigned → in_progress → completed
//                            ↘ returned ↗ (lab → reception review)
//                        returned → archived (closed without analysis)
//                        archived → assigned (restored by reception)
const SAMPLE_STATUS_LABELS = {
  received:    'Received',
  assigned:    'Assigned',
  in_progress: 'In Progress',
  completed:   'Completed',
  returned:    'Returned to Reception',
  archived:    'Archived',
};

// Priority order used when a whole submission is summarised into one badge.
// Anything that needs attention wins over progress states.
const SAMPLE_STATUS_ORDER = ['returned', 'received', 'assigned', 'in_progress', 'completed'];

/** Archived or completed — the lab no longer has any work to do. */
function isSampleDone(s) {
  return !!s && (s.status === 'completed' || s.status === 'archived');
}

/** Sent back by the lab, currently sitting in the reception review queue. */
function isSampleReturned(s) {
  return !!s && s.status === 'returned';
}

/** Closed by reception without analysis (counts as completed in reports). */
function isSampleArchived(s) {
  return !!s && s.status === 'archived';
}

/** Still with the lab: received, assigned, or being analysed. */
function isSampleActionable(s) {
  return !!s && (s.status === 'received' || s.status === 'assigned' || s.status === 'in_progress');
}

// ── Reopen (completed → assigned) correction window ────────────
// A lab engineer may reopen a sample they accidentally marked
// complete without giving a reason, for up to 3 days after the
// completion. Once that window has passed a reason is required
// (reanalysis).
const REOPEN_FREE_WINDOW_DAYS = 3;

/**
 * Work out whether a completed sample is still inside the free
 * reopen window (measured from `completed_at`).
 * Samples without a usable `completed_at` are treated as expired so
 * a reason is always required for them.
 * @param {object} sample
 * @returns {{completedAt: Date|null, deadline: Date|null, withinWindow: boolean}}
 */
function getReopenWindowInfo(sample) {
  const parsed = sample && sample.completed_at ? new Date(sample.completed_at) : null;
  const completedAt = parsed && !isNaN(parsed) ? parsed : null;
  const deadline = completedAt
    ? new Date(completedAt.getTime() + REOPEN_FREE_WINDOW_DAYS * 86400000)
    : null;
  const withinWindow = !!deadline && Date.now() <= deadline.getTime();
  return { completedAt, deadline, withinWindow };
}

/**
 * Collapse a list of samples into a single summary status.
 * Archived samples are treated as completed for display purposes.
 * @param {Array<object>} samples
 * @returns {string}
 */
function summariseSampleStatuses(samples) {
  const list = samples || [];
  const normalised = list.map(s => (isSampleArchived(s) ? 'completed' : s.status));
  for (const st of SAMPLE_STATUS_ORDER) {
    if (normalised.includes(st)) return st;
  }
  return normalised[0] || 'received';
}

function sampleStatusLabel(status) {
  return SAMPLE_STATUS_LABELS[status] || status || '—';
}

// ── Status Badge ──────────────────────────────────────────────
function statusBadge(status) {
  return `<span class="badge badge-${status}">${sampleStatusLabel(status)}</span>`;
}

/**
 * Disable a button while an async operation runs, showing a busy label.
 * Restores the original label and re-enables afterwards.
 * @param {string} id - button element id
 * @param {boolean} busy
 * @param {string} [label] - text to show while busy
 */
function setBusy(id, busy, label) {
  const btn = typeof id === 'string' ? document.getElementById(id) : id;
  if (!btn) return;
  if (busy) {
    if (!btn.dataset.origHtml) btn.dataset.origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '⏳ ' + (label || 'Working…');
  } else {
    btn.disabled = false;
    if (btn.dataset.origHtml) {
      btn.innerHTML = btn.dataset.origHtml;
      delete btn.dataset.origHtml;
    }
  }
}

function roleBadge(role) {
  return `<span class="badge badge-${role}">${role.replace('_', ' ')}</span>`;
}

// ── Debounce ──────────────────────────────────────────────────
function debounce(fn, ms = 250) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

// ── CSV Export ────────────────────────────────────────────────
function downloadCSV(filename, rows) {
  if (!rows || !rows.length) { showToast('No data to export', 'warning'); return; }
  const headers = Object.keys(rows[0]);
  const csvRows = [
    headers.join(','),
    ...rows.map(row =>
      headers.map(h => {
        const raw = row[h] ?? '';
        let str = raw.toString();
        // Neutralize CSV formula injection for spreadsheet apps while keeping real numbers numeric
        if (typeof raw === 'string' && /^[=+\-@\t\r]/.test(str) && !/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(str)) {
          str = "'" + str;
        }
        const val = str.replace(/"/g, '""');
        return val.includes(',') || val.includes('"') || val.includes('\n') || val.includes('\r')
          ? `"${val}"` : val;
      }).join(',')
    )
  ];
  // Prepend a UTF-8 BOM so Excel/Windows detects UTF-8 instead of assuming the
  // ANSI codepage — otherwise multi-byte characters (e.g. the em dash "—" shown
  // for missing Avg Turnaround) get mis-decoded into mojibake like "â€"".
  // CRLF line endings keep Excel happy on Windows.
  const csv = '\uFEFF' + csvRows.join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url  = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href     = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

// ── Avatar initials ───────────────────────────────────────────
function initials(name) {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  return parts.length >= 2
    ? (parts[0][0] + parts[parts.length-1][0]).toUpperCase()
    : parts[0].slice(0, 2).toUpperCase();
}

// ── Escape HTML ───────────────────────────────────────────────
function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ── Address + Note packing (single existing DB column) ────────
/**
 * Combine the reception "Address" and "Note" entries into the single
 * existing samples.customer_address column using a "|" delimiter.
 * No Supabase schema change is required.
 * @param {string} address
 * @param {string} note
 * @returns {string}
 */
function combineAddressWithNote(address, note) {
  const a = String(address ?? '').trim();
  const n = String(note ?? '').trim();
  if (!a && !n) return '';
  // A pipe inside the address would be mistaken for the delimiter
  return a.replace(/\|/g, '/') + '|' + n;
}

/**
 * Split a stored customer_address back into { address, note }.
 * Splits on the FIRST "|" only, so pipes typed inside the note are kept.
 * Legacy rows without a "|" return the whole value as the address.
 * @param {string} raw
 * @returns {{address: string, note: string}}
 */
function splitAddressNote(raw) {
  const str = String(raw ?? '');
  const idx = str.indexOf('|');
  if (idx === -1) return { address: str.trim(), note: '' };
  return {
    address: str.slice(0, idx).trim(),
    note: str.slice(idx + 1).trim(),
  };
}

// ── Reason + Note packing (single existing DB column) ─────────
/**
 * Combine a dropdown reason and an optional/other note into a single
 * existing TEXT column (samples.return_reason or samples.archive_reason)
 * using a "|" delimiter. No Supabase schema change is required.
 * @param {string} reason
 * @param {string} note
 * @returns {string}
 */
function combineReasonWithNote(reason, note) {
  const r = String(reason ?? '').trim();
  const n = String(note ?? '').trim();
  if (!r && !n) return '';
  if (!n) return r.replace(/\|/g, '/');
  // A pipe inside the reason would be mistaken for the delimiter
  return r.replace(/\|/g, '/') + '|' + n;
}

/**
 * Split a stored return_reason or archive_reason back into { reason, note }.
 * Splits on the FIRST "|" only, so pipes typed inside the note are kept.
 * Legacy rows without a "|" return the whole value as the reason.
 * @param {string} raw
 * @returns {{reason: string, note: string}}
 */
function splitReasonNote(raw) {
  const str = String(raw ?? '');
  const idx = str.indexOf('|');
  if (idx === -1) return { reason: str.trim(), note: '' };
  return {
    reason: str.slice(0, idx).trim(),
    note: str.slice(idx + 1).trim(),
  };
}

/**
 * Format a packed reason + note for display.
 * When "Other (specify in notes)" was chosen with a note, display the note
 * directly; otherwise show "reason — note" when both are present.
 * @param {string} raw
 * @returns {string}
 */
function formatReasonWithNote(raw) {
  const { reason, note } = splitReasonNote(raw);
  if (!reason && !note) return '';
  if (reason === 'Other (specify in notes)' && note) return note;
  if (reason && note) return reason + ' — ' + note;
  return reason || note;
}

// ── Number formatting ─────────────────────────────────────────
function zeroPad(n, len = 2) { return String(n).padStart(len, '0'); }

// ── Normalise element symbol to proper capitalisation ─────────
/**
 * Given a raw element symbol string (e.g. "AU", "au", "Au"),
 * return the properly capitalised form from the elements library.
 * Falls back to capitalising first letter + lowercasing the rest.
 * @param {string} symbol
 * @returns {string}
 */
function normalizeElementSymbol(symbol) {
  if (!symbol) return '';
  const info = getElementInfo(symbol);
  if (info) return info.symbol;
  // Fallback: capitalise first letter, lowercase the rest
  return symbol.charAt(0).toUpperCase() + symbol.slice(1).toLowerCase();
}

// ── New Data Structure: Submission/Sample ID Generator ─────────
/**
 * Return YYYY-MM-DD in the browser's LOCAL timezone (avoids UTC day/year shift
 * caused by `new Date().toISOString().slice(0, 10)` around midnight).
 * @param {Date} [date]
 * @returns {string}
 */
function localDateISO(date = new Date()) {
  const d = date instanceof Date && !isNaN(date) ? date : new Date();
  return `${d.getFullYear()}-${zeroPad(d.getMonth() + 1, 2)}-${zeroPad(d.getDate(), 2)}`;
}

/**
 * Parse year and 1-indexed month from a date string without timezone shifting.
 * Handles "YYYY-MM-DD" strings literally; falls back to local date otherwise.
 * @param {string} [dateString]
 * @returns {{year: number, month: number}}
 */
function parseDateParts(dateString) {
  if (typeof dateString === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateString.trim());
    if (m) {
      return { year: parseInt(m[1], 10), month: parseInt(m[2], 10) };
    }
  }
  const dateObj = dateString ? new Date(dateString) : new Date();
  const valid = !isNaN(dateObj) ? dateObj : new Date();
  return { year: valid.getFullYear(), month: valid.getMonth() + 1 };
}

/**
 * Extract the trailing numeric sequence from a submissionId.
 * Supports both year-prefixed ("27-1006" -> 1006) and legacy ("1006" -> 1006).
 * @param {number|string} submissionId
 * @returns {number}
 */
function extractSubmissionSequence(submissionId) {
  if (typeof submissionId === 'number') return submissionId;
  const parts = String(submissionId || '').trim().split('-');
  const num = parseInt(parts[parts.length - 1], 10);
  return isNaN(num) ? 0 : num;
}

/**
 * Format a year-scoped submissionId ("YY-NNNN", e.g. "27-1006") so counters
 * that reset to 1001 each year never collide with previous years' rows.
 * @param {number} year - 4-digit year (e.g. 2027)
 * @param {number|string} seq - numeric sequence (e.g. 1006)
 * @returns {string}
 */
function formatSubmissionId(year, seq) {
  const yy = zeroPad(Number(year) % 100, 2);
  const num = zeroPad(extractSubmissionSequence(seq), 4);
  return `${yy}-${num}`;
}

/**
 * Generate structured sample IDs in format: YY-MM-LAB-SUBID-SEQ
 * @param {string} labCode - 3-char lab code (e.g. "HEM", "MIC")
 * @param {number|string} submissionId - year-prefixed ("27-1006") or numeric submission ID
 * @param {number} totalSamples - how many samples to generate
 * @param {string} [dateString] - optional date string ("YYYY-MM-DD")
 * @returns {Array<{fullId: string, sampleNumber: string}>}
 */
function generateSampleIDs(labCode, submissionId, totalSamples, dateString) {
  const { year, month } = parseDateParts(dateString);
  const yy = zeroPad(year % 100, 2);
  const mm = zeroPad(month, 2);
  const lab = labCode.toUpperCase().substring(0, 3);
  const sub = zeroPad(extractSubmissionSequence(submissionId), 4);

  const generatedIds = [];
  for (let i = 1; i <= totalSamples; i++) {
    const sid = zeroPad(i, 3);
    const fullId = `${yy}-${mm}-${lab}-${sub}-${sid}`;
    generatedIds.push({
      fullId: fullId,
      sampleNumber: sid
    });
  }
  return generatedIds;
}

// ── Lab code derivation from lab name or lab object ────────────
/**
 * Derive a short code from a lab, checking lab_code field first.
 * Falls back to deriving from lab name (first 3 chars of first word).
 * @param {string|Object} lab - Lab object with lab_code field, or lab name string
 * @returns {string}
 */
function deriveLabCode(lab) {
  if (!lab) return 'LAB';
  // If given a lab object with a lab_code, use it directly
  if (typeof lab === 'object' && lab.lab_code) {
    return lab.lab_code.toUpperCase().substring(0, 3);
  }
  // If given a string, derive from name
  if (typeof lab === 'string') {
    const firstWord = lab.trim().split(/\s+/)[0];
    return firstWord.toUpperCase().substring(0, 3);
  }
  // If given a lab object without lab_code, derive from lab_name
  if (typeof lab === 'object' && lab.lab_name) {
    const firstWord = lab.lab_name.trim().split(/\s+/)[0];
    return firstWord.toUpperCase().substring(0, 3);
  }
  return 'LAB';
}

// ── Template Renderer ─────────────────────────────────────────
/**
 * Clone a <template>, populate data-bind elements, and return the fragment.
 * Usage: <template id="foo"><p data-bind="name"></p></template>
 *        const frag = bindTemplate('foo', { name: 'John' });
 *        container.appendChild(frag);
 * @param {string} templateId - The ID of the <template> element
 * @param {object} data - Key/value pairs matching data-bind attributes
 * @param {object} [options] - Optional settings
 * @param {boolean} [options.sanitize=true] - Whether to escape HTML in values
 * @returns {DocumentFragment}
 */
function bindTemplate(templateId, data, options = {}) {
  const { sanitize = true } = options;
  const tmpl = document.getElementById(templateId);
  if (!tmpl) {
    console.error(`[TEMPLATE] Template #${templateId} not found`);
    return document.createDocumentFragment();
  }
  const clone = tmpl.content.cloneNode(true);

  // Fill data-bind elements
  clone.querySelectorAll('[data-bind]').forEach(el => {
    const key = el.getAttribute('data-bind');
    const fallback = el.getAttribute('data-fallback') || '—';
    let val = data[key] ?? fallback;
    // For INPUT/textarea/select and textContent, the DOM already treats values as plain text.
    // Only HTML-escape when inserting via innerHTML (data-html).
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') {
      el.value = val;
    } else if (el.hasAttribute('data-html')) {
      if (sanitize && typeof val === 'string' && !el.hasAttribute('data-raw')) {
        val = escHtml(val);
      }
      el.innerHTML = val;
    } else {
      el.textContent = val;
    }
  });

  // Fill data-href attributes
  clone.querySelectorAll('[data-href]').forEach(el => {
    const key = el.getAttribute('data-href');
    const val = data[key] || '';
    el.href = val;
  });

  // Fill data-src attributes
  clone.querySelectorAll('[data-src]').forEach(el => {
    const key = el.getAttribute('data-src');
    const val = data[key] || '';
    el.src = val;
  });

  return clone;
}

/**
 * Create a single element with text content from a simplified HTML template.
 * @param {string} html - HTML string (no interpolation, just structure)
 * @returns {DocumentFragment}
 */
function htmlToFragment(html) {
  const tmpl = document.createElement('template');
  tmpl.innerHTML = html.trim();
  return tmpl.content.cloneNode(true);
}

// ── Mobile / Tablet Navigation (Hamburger Sidebar) ────────────
/**
 * Make the fixed sidebar accessible on small screens.
 * - Injects a hamburger button into the topbar (visible ≤768px via CSS)
 * - Creates a dimmed overlay behind the sidebar when open
 * - Closes on overlay tap, nav-item click, or Escape key
 * Works with dynamically rendered sidebars (e.g. progress-report.html)
 * because toggling uses classes and closing uses event delegation.
 */
function initMobileNav() {
  const sidebar = document.querySelector('.sidebar');
  const topbar = document.querySelector('.topbar');
  if (!sidebar || !topbar || document.getElementById('mobile-nav-toggle')) return;

  // Hamburger button (first item in topbar)
  const toggle = document.createElement('button');
  toggle.className = 'menu-toggle';
  toggle.id = 'mobile-nav-toggle';
  toggle.type = 'button';
  toggle.setAttribute('aria-label', 'Toggle navigation menu');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.innerHTML = '<span></span><span></span><span></span>';
  topbar.insertBefore(toggle, topbar.firstChild);

  // Dimmed overlay behind the open sidebar
  const overlay = document.createElement('div');
  overlay.className = 'sidebar-overlay';
  overlay.id = 'sidebar-overlay';
  document.body.appendChild(overlay);

  const openSidebar = () => {
    sidebar.classList.add('open');
    overlay.classList.add('open');
    toggle.classList.add('active');
    toggle.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
  };
  const closeSidebar = () => {
    sidebar.classList.remove('open');
    overlay.classList.remove('open');
    toggle.classList.remove('open');
    toggle.classList.remove('active');
    toggle.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
  };

  toggle.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = sidebar.classList.contains('open');
    isOpen ? closeSidebar() : openSidebar();
  });

  overlay.addEventListener('click', closeSidebar);

  // Close when a nav item is clicked (delegation covers dynamic sidebars)
  sidebar.addEventListener('click', (e) => {
    if (e.target.closest('.nav-item, a')) closeSidebar();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSidebar();
  });

  // Reset state when resizing back to desktop
  window.addEventListener('resize', debounce(() => {
    if (window.innerWidth > 768) closeSidebar();
  }, 150));
}

// Auto-initialise mobile navigation on every page that loads utils.js
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initMobileNav);
} else {
  initMobileNav();
}

// ── Hybrid Branded Splash Overlay + Skeleton Reveal Helper ────
(function () {
  const OVERLAY_ID = 'garl-loader-overlay';
  const MIN_DISPLAY_MS = 0;
  let shownAt = 0;
  let hideTimer = null;
  let currentPct = 0;

  function resolveLogoPath() {
    const p = (window.location.pathname || '').replace(/\\/g, '/');
    return p.includes('/pages/') ? '../logo/logo.png' : 'logo/logo.png';
  }

  function ensureOverlay() {
    let el = document.getElementById(OVERLAY_ID);
    if (el) return el;

    el = document.createElement('div');
    el.id = OVERLAY_ID;
    el.className = 'garl-loader-overlay';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = [
      '<div class="garl-loader-card">',
      '  <div class="garl-orbital-stage" aria-hidden="true">',
      '    <div class="garl-orbital-aura"></div>',
      '    <div class="garl-orbital-ring garl-orbital-ring--outer">',
      '      <span class="garl-orbit-node garl-orbit-node--1">Au</span>',
      '      <span class="garl-orbit-node garl-orbit-node--2">Si</span>',
      '      <span class="garl-orbit-node garl-orbit-node--3">Fe</span>',
      '      <span class="garl-orbit-node garl-orbit-node--4">Cu</span>',
      '    </div>',
      '    <div class="garl-orbital-ring garl-orbital-ring--mid">',
      '      <span class="garl-orbit-node garl-orbit-node--inner"></span>',
      '    </div>',
      '    <div class="garl-orbital-ring garl-orbital-ring--tilt"></div>',
      '    <div class="garl-orbital-core">',
      '      <img src="' + resolveLogoPath() + '" alt="GARL" />',
      '      <span class="garl-orbital-check">✓</span>',
      '    </div>',
      '  </div>',
      '  <div class="garl-loader-title" id="garl-loader-title">Geoscience Advanced Research Laboratories</div>',
      '  <div class="garl-loader-subtitle" id="garl-loader-subtitle">Synchronizing laboratory workspace…</div>',
      '  <div class="garl-loader-progress-wrap">',
      '    <div class="garl-loader-meta">',
      '      <span class="garl-loader-status">',
      '        <span class="garl-loader-dot"></span>',
      '        <span id="garl-loader-status-text">Establishing secure connection…</span>',
      '      </span>',
      '      <span class="garl-loader-pct" id="garl-loader-pct">4%</span>',
      '    </div>',
      '    <div class="garl-loader-track">',
      '      <div class="garl-loader-bar" id="garl-loader-bar"></div>',
      '    </div>',
      '    <div class="garl-loader-chips" id="garl-loader-chips">',
      '      <span class="garl-loader-chip" data-chip="connection">Link</span>',
      '      <span class="garl-loader-chip" data-chip="directory">Staff & Labs</span>',
      '      <span class="garl-loader-chip" data-chip="samples">Samples</span>',
      '      <span class="garl-loader-chip" data-chip="reports">Reports</span>',
      '      <span class="garl-loader-chip" data-chip="analysis">Analytics</span>',
      '    </div>',
      '  </div>',
      '  <div class="garl-loader-error-box" id="garl-loader-error-box">',
      '    <strong>Unable to load workspace</strong>',
      '    <p id="garl-loader-error-msg" style="margin:6px 0 0;"></p>',
      '    <button type="button" class="btn btn-primary btn-sm garl-loader-retry" onclick="location.reload()">↻ Retry Connection</button>',
      '  </div>',
      '</div>',
    ].join('\n');

    document.body.appendChild(el);
    return el;
  }

  function markChip(chipKey) {
    if (!chipKey) return;
    const chip = document.querySelector('#garl-loader-chips [data-chip="' + chipKey + '"]');
    if (chip) chip.classList.add('is-loaded');
  }

  function updateChipFromLabel(label) {
    if (!label) return;
    const l = label.toLowerCase();
    if (l.includes('connect') || l.includes('system')) markChip('connection');
    if (l.includes('user') || l.includes('lab') || l.includes('test')) markChip('directory');
    if (l.includes('sample') || l.includes('submission') || l.includes('analyst')) markChip('samples');
    if (l.includes('report')) markChip('reports');
    if (l.includes('instrument') || l.includes('uncertainty') || l.includes('mass') || l.includes('event')) markChip('analysis');
  }

  function setProgress(completed, total, statusText) {
    ensureOverlay();
    const safeTotal = Math.max(1, Number(total) || 1);
    const ratio = Math.min(1, Math.max(0, (Number(completed) || 0) / safeTotal));
    const pct = Math.max(currentPct, Math.round(ratio * 100));
    currentPct = Math.min(100, pct);

    const bar = document.getElementById('garl-loader-bar');
    const pctEl = document.getElementById('garl-loader-pct');
    const statusEl = document.getElementById('garl-loader-status-text');

    if (bar) bar.style.width = currentPct + '%';
    if (pctEl) pctEl.textContent = currentPct + '%';
    if (statusEl && statusText) statusEl.textContent = statusText;
    updateChipFromLabel(statusText);
  }

  function show(options) {
    const opts = options || {};
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }

    const overlay = ensureOverlay();
    overlay.classList.remove('is-leaving', 'is-done', 'is-error');
    currentPct = opts.initialPct != null ? opts.initialPct : 6;

    const titleEl = document.getElementById('garl-loader-title');
    const subEl = document.getElementById('garl-loader-subtitle');
    const statusEl = document.getElementById('garl-loader-status-text');
    const bar = document.getElementById('garl-loader-bar');
    const pctEl = document.getElementById('garl-loader-pct');

    if (titleEl && opts.title) titleEl.textContent = opts.title;
    if (subEl && opts.subtitle) subEl.textContent = opts.subtitle;
    if (statusEl && opts.status) statusEl.textContent = opts.status;
    if (bar) bar.style.width = currentPct + '%';
    if (pctEl) pctEl.textContent = currentPct + '%';

    overlay.querySelectorAll('.garl-loader-chip').forEach(c => c.classList.remove('is-loaded'));
    if (opts.status) updateChipFromLabel(opts.status);

    // Force reflow so transition always plays cleanly
    void overlay.offsetWidth;
    overlay.classList.add('is-visible');
    shownAt = Date.now();
  }

  function hide(options) {
    const overlay = document.getElementById(OVERLAY_ID);
    if (!overlay) return;
    const opts = options || {};

    const elapsed = Date.now() - shownAt;
    const waitMs = Math.max(0, MIN_DISPLAY_MS - elapsed);

    const finalize = () => {
      const bar = document.getElementById('garl-loader-bar');
      const pctEl = document.getElementById('garl-loader-pct');
      const statusEl = document.getElementById('garl-loader-status-text');

      if (bar) bar.style.width = '100%';
      if (pctEl) pctEl.textContent = '100%';
      if (statusEl) statusEl.textContent = opts.doneText || 'Workspace ready';
      overlay.querySelectorAll('.garl-loader-chip').forEach(c => c.classList.add('is-loaded'));
      overlay.classList.add('is-done');

      hideTimer = setTimeout(() => {
        overlay.classList.add('is-leaving');
        overlay.classList.remove('is-visible');
        hideTimer = setTimeout(() => {
          overlay.remove();
          hideTimer = null;
          currentPct = 0;
        }, 220);
      }, opts.celebrateMs != null ? opts.celebrateMs : 0);
    };

    if (waitMs > 0) {
      hideTimer = setTimeout(finalize, waitMs);
    } else {
      finalize();
    }
  }

  function error(message) {
    const overlay = ensureOverlay();
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    overlay.classList.remove('is-done', 'is-leaving');
    overlay.classList.add('is-visible', 'is-error');
    const msgEl = document.getElementById('garl-loader-error-msg');
    if (msgEl) msgEl.textContent = message || 'Could not reach the laboratory database. Please check your connection and try again.';
  }

  function renderTableSkeleton(target, colCount, rowCount) {
    const tbody = typeof target === 'string' ? document.getElementById(target) : target;
    if (!tbody) return;
    const cols = Math.max(1, Number(colCount) || 6);
    const rows = Math.max(1, Number(rowCount) || 6);
    const widths = ['garl-skeleton-bar--md', 'garl-skeleton-bar--lg', 'garl-skeleton-bar--sm', 'garl-skeleton-bar--md', 'garl-skeleton-bar--pill garl-skeleton-bar--sm', 'garl-skeleton-bar--xs'];
    let html = '';
    for (let r = 0; r < rows; r++) {
      html += '<tr class="garl-skeleton-row" aria-hidden="true">';
      for (let c = 0; c < cols; c++) {
        const cls = widths[(r + c) % widths.length];
        html += '<td><span class="garl-skeleton-bar ' + cls + '" style="animation-delay:' + ((r * 80) + (c * 35)) + 'ms;"></span></td>';
      }
      html += '</tr>';
    }
    tbody.innerHTML = html;
  }

  function reveal(target) {
    const el = typeof target === 'string' ? document.getElementById(target) : target;
    if (!el) return;
    el.classList.remove('garl-reveal-in');
    void el.offsetWidth;
    el.classList.add('garl-reveal-in');
  }

  window.GARLLoader = { show, setProgress, hide, error, renderTableSkeleton, reveal };
})();
