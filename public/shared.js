/* Helpers shared across all pages of File Vault. */

/* ------------------------------------------------ Theme Switcher */
function getPreferredTheme() {
  const saved = localStorage.getItem('fv_theme');
  if (saved === 'dark' || saved === 'light') return saved;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function setTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('fv_theme', theme);
  updateThemeButton(theme);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || getPreferredTheme();
  const next = current === 'dark' ? 'light' : 'dark';
  setTheme(next);
}

function updateThemeButton(theme) {
  const btn = document.getElementById('theme-toggle');
  if (!btn) return;
  const isDark = theme === 'dark';
  btn.innerHTML = isDark
    ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>'
    : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  btn.title = `Switch to ${isDark ? 'light' : 'dark'} mode`;
  btn.setAttribute('aria-label', `Switch to ${isDark ? 'light' : 'dark'} mode`);
}

// Immediately set theme to avoid flicker
(function () {
  const t = getPreferredTheme();
  document.documentElement.setAttribute('data-theme', t);
})();

/* ------------------------------------------------ Formatters */

function formatBytes(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** i;
  return `${value.toFixed(i === 0 || value >= 100 ? 0 : 1)} ${units[i]}`;
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function timeAgo(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const now = new Date();
  const diffSec = Math.floor((now - date) / 1000);

  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return formatDate(value);
}

/* ---------------------------------------------------------------- Icon set */

/*
 * Inline SVG (Feather-style, 24x24, stroke = currentColor). Emoji rendered
 * differently on every OS and sat badly next to text; these line up and scale.
 */
const FV_ICONS = {
  search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.66" y2="16.66"/>',
  list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  film: '<rect x="2" y="2" width="20" height="20" rx="2.2"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="2" y1="7" x2="7" y2="7"/><line x1="2" y1="17" x2="7" y2="17"/><line x1="17" y1="17" x2="22" y2="17"/><line x1="17" y1="7" x2="22" y2="7"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  archive: '<polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/>',
  'file-text': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
  file: '<path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/>',
  folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
  box: '<line x1="16.5" y1="9.4" x2="7.5" y2="4.21"/><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
  terminal: '<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  refresh: '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
  server: '<rect x="2" y="2" width="20" height="8" rx="2" ry="2"/><rect x="2" y="14" width="20" height="8" rx="2" ry="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/>',
  external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
};

/** One icon as inline SVG — sized by CSS (.ico), coloured by currentColor. */
function fvIcon(name, className = '') {
  const body = FV_ICONS[name];
  if (!body) return '';
  const cls = className ? `ico ${className}` : 'ico';
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}

/** Swap every empty <span data-icon="…"> in static markup for its SVG. */
function hydrateIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((el) => {
    const svg = fvIcon(el.dataset.icon);
    if (svg) el.innerHTML = svg;
  });
}

function fileIcon(name = '', type = '') {
  const mime = String(type || '');
  const ext = ((name || '').split('.').pop() || '').toLowerCase();
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'avif', 'ico'].includes(ext)) return fvIcon('image');
  if (mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv', 'avi'].includes(ext)) return fvIcon('film');
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'flac'].includes(ext)) return fvIcon('music');
  if (mime === 'application/pdf' || ext === 'pdf') return fvIcon('file-text');
  if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz'].includes(ext)) return fvIcon('archive');
  if (['doc', 'docx', 'odt', 'rtf', 'xls', 'xlsx', 'ods', 'csv', 'ppt', 'pptx', 'odp'].includes(ext)) return fvIcon('file-text');
  if (['json', 'js', 'ts', 'jsx', 'tsx', 'py', 'java', 'c', 'cpp', 'cs', 'go', 'rs', 'rb', 'php', 'html', 'css', 'xml', 'yml', 'yaml', 'sh', 'sql'].includes(ext)) return fvIcon('code');
  if (mime.startsWith('text/') || ['txt', 'md', 'log'].includes(ext)) return fvIcon('file-text');
  return fvIcon('file');
}

// Static markup is already parsed by the time this script runs (it sits at the
// end of <body>), so icons can be swapped in before the first paint settles.
hydrateIcons();

function shortType(name = '', type = '') {
  const ext = name.includes('.') ? name.split('.').pop().toUpperCase() : '';
  if (ext && ext.length <= 5) return ext;
  if (type && type !== 'application/octet-stream') return type.split('/').pop().toUpperCase();
  return 'FILE';
}

function escapeHtml(text) {
  return String(text || '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

let toastTimer;
function toast(message, type = 'info') {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.className = `toast show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

async function copyToClipboard(text, successMsg = 'Copied to clipboard!') {
  try {
    await navigator.clipboard.writeText(text);
    toast(successMsg);
  } catch {
    const input = document.createElement('textarea');
    input.value = text;
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    document.execCommand('copy');
    document.body.removeChild(input);
    toast(successMsg);
  }
}

/* ------------------------------------------------ Custom Animated Cat Confirmation Modal */

function createCatModalElement() {
  const div = document.createElement('div');
  div.id = 'custom-confirm-modal';
  div.className = 'cat-modal-overlay';
  div.hidden = true;
  div.innerHTML = `
    <div class="cat-modal-card" role="dialog" aria-modal="true" aria-labelledby="cat-modal-title">
      <div class="cat-anim-stage">
        <div class="cat-wrapper">
          <svg class="cat-svg" viewBox="0 0 160 120" xmlns="http://www.w3.org/2000/svg">
            <g class="cat-body-group">
              <!-- Tail -->
              <path class="cat-tail" d="M 115,90 Q 145,80 138,55 Q 132,42 120,48" fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>
              <!-- Body -->
              <ellipse class="cat-body" cx="80" cy="86" rx="40" ry="25" fill="currentColor"/>
              <!-- Head Group -->
              <g class="cat-head-group">
                <ellipse class="cat-head" cx="80" cy="50" rx="28" ry="22" fill="currentColor"/>
                <!-- Ears -->
                <polygon class="cat-ear ear-left" points="56,36 50,14 70,28" fill="currentColor"/>
                <polygon class="cat-ear ear-right" points="104,36 110,14 90,28" fill="currentColor"/>
                <polygon class="cat-inner-ear" points="58,34 53,19 68,28" fill="#f472b6"/>
                <polygon class="cat-inner-ear" points="102,34 107,19 92,28" fill="#f472b6"/>
                <!-- Eyes -->
                <ellipse class="cat-eye eye-left" cx="68" cy="48" rx="3.5" ry="4.5" fill="#1e293b"/>
                <ellipse class="cat-eye eye-right" cx="92" cy="48" rx="3.5" ry="4.5" fill="#1e293b"/>
                <circle cx="69.5" cy="46.5" r="1.5" fill="#ffffff"/>
                <circle cx="93.5" cy="46.5" r="1.5" fill="#ffffff"/>
                <!-- Nose & Mouth -->
                <polygon points="80,54 77,51 83,51" fill="#f472b6"/>
                <path d="M 76,56 Q 80,60 80,54 Q 80,60 84,56" fill="none" stroke="#f472b6" stroke-width="1.6" stroke-linecap="round"/>
                <!-- Whiskers -->
                <line x1="48" y1="49" x2="62" y2="52" stroke="#64748b" stroke-width="1.4" opacity="0.75"/>
                <line x1="46" y1="55" x2="62" y2="54" stroke="#64748b" stroke-width="1.4" opacity="0.75"/>
                <line x1="112" y1="49" x2="98" y2="52" stroke="#64748b" stroke-width="1.4" opacity="0.75"/>
                <line x1="114" y1="55" x2="98" y2="54" stroke="#64748b" stroke-width="1.4" opacity="0.75"/>
              </g>
              <!-- Paws -->
              <ellipse class="cat-paw" cx="65" cy="98" rx="9" ry="6" fill="currentColor"/>
              <ellipse class="cat-paw" cx="95" cy="98" rx="9" ry="6" fill="currentColor"/>
            </g>
          </svg>
        </div>
      </div>
      <div class="cat-modal-content">
        <h3 class="cat-modal-title" id="cat-modal-title">Confirm Action</h3>
        <p class="cat-modal-desc" id="cat-modal-desc">Are you sure you want to delete this?</p>
        <div class="cat-modal-actions">
          <button class="btn" id="cat-modal-cancel">Cancel</button>
          <button class="btn danger" id="cat-modal-confirm">Delete</button>
        </div>
      </div>
    </div>
  `;
  return div;
}

function showConfirmModal({
  title = 'Delete item?',
  message = 'Are you sure you want to proceed? This cannot be undone.',
  confirmText = 'Delete',
  cancelText = 'Cancel',
  danger = true,
} = {}) {
  return new Promise((resolve) => {
    let modal = document.getElementById('custom-confirm-modal');
    if (!modal) {
      modal = createCatModalElement();
      document.body.appendChild(modal);
    }

    const titleEl = modal.querySelector('#cat-modal-title');
    const descEl = modal.querySelector('#cat-modal-desc');
    const confirmBtn = modal.querySelector('#cat-modal-confirm');
    const cancelBtn = modal.querySelector('#cat-modal-cancel');

    titleEl.textContent = title;
    descEl.textContent = message;
    confirmBtn.textContent = confirmText;
    cancelBtn.textContent = cancelText;

    confirmBtn.className = `btn ${danger ? 'danger' : 'primary'}`;

    modal.hidden = false;
    requestAnimationFrame(() => modal.classList.add('open'));
    confirmBtn.focus();

    function cleanup(result) {
      modal.classList.remove('open');
      setTimeout(() => {
        modal.hidden = true;
      }, 220);
      window.removeEventListener('keydown', handleKey);
      resolve(result);
    }

    function handleKey(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        cleanup(false);
      }
    }

    confirmBtn.onclick = () => cleanup(true);
    cancelBtn.onclick = () => cleanup(false);
    modal.onclick = (e) => {
      if (e.target === modal) cleanup(false);
    };

    window.addEventListener('keydown', handleKey);
  });
}

/* ------------------------------------------------ Session Active Timer */

let sessionActiveSeconds = Number(sessionStorage.getItem('fv_session_active_seconds')) || 0;
let sessionTimerInterval;

function formatSessionTime(totalSec) {
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function initSessionTimer() {
  const el = document.getElementById('session-timer-text');
  if (!el) return;

  el.textContent = formatSessionTime(sessionActiveSeconds);

  clearInterval(sessionTimerInterval);
  sessionTimerInterval = setInterval(() => {
    if (!document.hidden) {
      sessionActiveSeconds += 1;
      sessionStorage.setItem('fv_session_active_seconds', String(sessionActiveSeconds));
      el.textContent = formatSessionTime(sessionActiveSeconds);
    }
  }, 1000);
}

/* ------------------------------------------------ Track Newly Uploaded Files */

function trackNewFiles(fileIds = []) {
  if (!fileIds.length) return;
  let existing = [];
  try {
    existing = JSON.parse(sessionStorage.getItem('fv_new_file_ids') || '[]');
  } catch {}
  const combined = Array.from(new Set([...existing, ...fileIds]));
  sessionStorage.setItem('fv_new_file_ids', JSON.stringify(combined));
}

function getNewFileIds() {
  try {
    return JSON.parse(sessionStorage.getItem('fv_new_file_ids') || '[]');
  } catch {
    return [];
  }
}

/* ------------------------------------------------ Storage Meter */

let storagePollTimer;

function renderStorage(data) {
  const wrap = document.getElementById('storage-meter');
  if (!wrap) return;

  const bar = document.getElementById('storage-bar');
  const otherEl = document.getElementById('storage-other');
  const vaultEl = document.getElementById('storage-vault');
  const labelEl = document.getElementById('storage-label');

  const vaultBytes = data.vault?.bytes || 0;
  const { files, pads } = data.vault || {};

  const detail = [
    `Vault: ${formatBytes(vaultBytes)} on disk`,
    `Content: ${files?.count || 0} file${files?.count === 1 ? '' : 's'} — ${formatBytes(files?.bytes || 0)}`,
    `         ${pads?.count || 0} pad${pads?.count === 1 ? '' : 's'} — ${formatBytes(pads?.bytes || 0)}`,
  ];

  if (data.total === null) {
    if (bar) bar.hidden = true;
    if (labelEl) labelEl.textContent = `${formatBytes(vaultBytes)} stored`;
    wrap.title = detail.join('\n');
    wrap.hidden = false;
    return;
  }

  const pct = (n) => Math.max(0, Math.min(100, (n / data.total) * 100));
  const vaultPct = pct(Math.min(vaultBytes, data.used));
  const otherPct = Math.max(0, pct(data.used) - vaultPct);

  if (bar) bar.hidden = false;
  if (otherEl) otherEl.style.width = `${otherPct}%`;
  if (vaultEl) {
    vaultEl.style.width = `${vaultPct}%`;
    vaultEl.classList.toggle('hairline', vaultBytes > 0 && vaultPct < 0.6);
  }

  if (labelEl) labelEl.textContent = `${formatBytes(data.used)} / ${formatBytes(data.total)}`;
  wrap.title = detail.join('\n');
  wrap.hidden = false;
}

async function refreshStorage() {
  if (!document.getElementById('storage-meter')) return;
  try {
    const res = await fetch('/api/storage');
    if (!res.ok) return;
    renderStorage(await res.json());
  } catch {}
}

function initStorageMeter() {
  if (!document.getElementById('storage-meter')) return;
  refreshStorage();
  clearInterval(storagePollTimer);
  storagePollTimer = setInterval(() => {
    if (!document.hidden) refreshStorage();
  }, 20000);
}

/* ------------------------------------------------ Online Users Presence */

let currentOnlineCount = 1;

function updateGlobalOnlineCount(count) {
  const safeCount = Math.max(1, Number(count) || 1);
  currentOnlineCount = safeCount;
  const badgeEl = document.getElementById('online-users-badge');
  const countEl = document.getElementById('online-users-count');
  const labelEl = document.getElementById('online-users-label');

  if (countEl) countEl.textContent = safeCount;
  if (labelEl) labelEl.textContent = safeCount === 1 ? 'online' : 'online';
  if (badgeEl) {
    badgeEl.title = `${safeCount} active user${safeCount === 1 ? '' : 's'} connected right now`;
  }
}

let sharedWs = null;
let sharedPresenceTimer = null;

async function fetchOnlineStats() {
  try {
    const res = await fetch('/api/stats/online');
    if (!res.ok) return;
    const { online } = await res.json();
    if (typeof online === 'number') updateGlobalOnlineCount(online);
  } catch {}
}

function initOnlinePresence() {
  const badgeEl = document.getElementById('online-users-badge');
  if (!badgeEl) return;

  fetchOnlineStats();

  // On pages other than /text (which manages its own editor socket), open a lightweight presence socket
  if (!location.pathname.startsWith('/text')) {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    try {
      sharedWs = new WebSocket(`${proto}//${location.host}/ws`);
      sharedWs.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if ((msg.t === 'hello' || msg.t === 'presence_global') && typeof msg.online === 'number') {
            updateGlobalOnlineCount(msg.online);
          }
        } catch {}
      };
      sharedWs.onclose = () => {
        sharedWs = null;
      };
    } catch {}
  }

  clearInterval(sharedPresenceTimer);
  sharedPresenceTimer = setInterval(() => {
    if (!document.hidden) fetchOnlineStats();
  }, 12000);
}

/* ------------------------------------------------ Mandatory User Identity Gate */

const DEFAULT_USER_COLORS = ['#3b82f6', '#a855f7', '#10b981', '#f59e0b', '#f43f5e', '#06b6d4', '#f97316', '#ec4899'];

function getCurrentUser() {
  const username = (localStorage.getItem('fv_username') || '').trim();
  const userColor = localStorage.getItem('fv_user_color') || '#3b82f6';
  return { username, userColor };
}

function updateTopBarUserBadge(username, userColor) {
  const badge = document.getElementById('user-profile-badge');
  if (!badge) return;
  const nameEl = badge.querySelector('.user-name-text') || document.getElementById('user-name-text');
  const dotEl = badge.querySelector('.user-avatar-dot') || document.getElementById('user-avatar-dot');

  if (nameEl) nameEl.textContent = username || 'You';
  if (dotEl) {
    dotEl.style.backgroundColor = userColor || '#3b82f6';
    dotEl.style.color = userColor || '#3b82f6';
  }
}

function openUserIdentityModal(isMandatory = false) {
  let modal = document.getElementById('global-user-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'global-user-modal';
    modal.className = 'modal-backdrop';
    document.body.appendChild(modal);
  }

  const { username, userColor } = getCurrentUser();
  const selectedColor = userColor || DEFAULT_USER_COLORS[0];

  modal.innerHTML = `
    <div class="modal-card user-gate-modal-card" style="max-width: 440px;">
      <div class="modal-header">
        <h3>${isMandatory ? '👋 Welcome to File Vault' : '👤 Edit Display Profile'}</h3>
        ${!isMandatory ? '<button class="btn-close-modal" id="btn-gate-close">✕</button>' : ''}
      </div>
      <div class="modal-body">
        <p class="modal-subtext">
          ${isMandatory
            ? 'Please enter your name / handle to continue. Your name will identify your live edits on shared pads, uploads, and payloads.'
            : 'Update your display name and avatar color for collaborators.'}
        </p>
        <div class="form-group">
          <label for="input-gate-username">Your Name / Handle *</label>
          <input type="text" id="input-gate-username" placeholder="e.g. Aman, Alex, DevLead" maxlength="30" autocomplete="name" required value="${escapeHtml(username)}">
        </div>
        <div class="form-group">
          <label>Avatar Color</label>
          <div class="color-palette-row" id="gate-color-palette">
            ${DEFAULT_USER_COLORS.map((c) => `
              <button type="button" class="color-dot-opt${c === selectedColor ? ' active' : ''}" data-color="${c}" style="background:${c}" title="Color ${c}"></button>
            `).join('')}
          </div>
        </div>
      </div>
      <div class="modal-footer">
        ${!isMandatory ? '<button type="button" class="btn ghost" id="btn-gate-cancel">Cancel</button>' : ''}
        <button type="button" class="btn primary" id="btn-gate-submit">${isMandatory ? 'Enter File Vault →' : 'Save Changes'}</button>
      </div>
    </div>
  `;

  modal.hidden = false;
  const input = modal.querySelector('#input-gate-username');
  const palette = modal.querySelector('#gate-color-palette');
  const submitBtn = modal.querySelector('#btn-gate-submit');
  const closeBtn = modal.querySelector('#btn-gate-close');
  const cancelBtn = modal.querySelector('#btn-gate-cancel');

  let chosenColor = selectedColor;

  palette?.addEventListener('click', (e) => {
    const dot = e.target.closest('.color-dot-opt');
    if (!dot) return;
    palette.querySelectorAll('.color-dot-opt').forEach((d) => d.classList.remove('active'));
    dot.classList.add('active');
    chosenColor = dot.dataset.color;
  });

  function saveAndClose() {
    const name = (input?.value || '').trim();
    if (!name || name.length < 2) {
      toast('Please enter a name with at least 2 characters.', 'warn');
      input?.focus();
      return;
    }

    localStorage.setItem('fv_username', name);
    localStorage.setItem('fv_user_color', chosenColor);

    updateTopBarUserBadge(name, chosenColor);
    modal.hidden = true;
    toast(`Welcome, ${name}!`, 'success');

    window.dispatchEvent(new CustomEvent('fv_user_updated', {
      detail: { username: name, userColor: chosenColor }
    }));
  }

  submitBtn?.addEventListener('click', saveAndClose);
  input?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveAndClose();
    }
  });

  if (!isMandatory) {
    const closeFn = () => { modal.hidden = true; };
    closeBtn?.addEventListener('click', closeFn);
    cancelBtn?.addEventListener('click', closeFn);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeFn();
    });
  }

  setTimeout(() => {
    input?.focus();
    input?.select();
  }, 100);
}

function initUserIdentityGate() {
  const { username, userColor } = getCurrentUser();
  if (!username) {
    openUserIdentityModal(true);
  } else {
    updateTopBarUserBadge(username, userColor);
  }

  const badge = document.getElementById('user-profile-badge');
  if (badge) {
    badge.addEventListener('click', () => {
      openUserIdentityModal(false);
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const theme = document.documentElement.getAttribute('data-theme') || getPreferredTheme();
  updateThemeButton(theme);

  const themeBtn = document.getElementById('theme-toggle');
  if (themeBtn) {
    themeBtn.addEventListener('click', toggleTheme);
  }

  initStorageMeter();
  initSessionTimer();
  initOnlinePresence();
  initUserIdentityGate();
});

