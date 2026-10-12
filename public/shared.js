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

function fileIcon(name = '', type = '') {
  const ext = name.split('.').pop().toLowerCase();
  if (type.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'avif', 'ico'].includes(ext)) return '🖼️';
  if (type.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv', 'avi'].includes(ext)) return '🎬';
  if (type.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'flac'].includes(ext)) return '🎵';
  if (type === 'application/pdf' || ext === 'pdf') return '📕';
  if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz'].includes(ext)) return '🗜️';
  if (['doc', 'docx', 'odt', 'rtf'].includes(ext)) return '📘';
  if (['xls', 'xlsx', 'ods', 'csv'].includes(ext)) return '📗';
  if (['ppt', 'pptx', 'odp'].includes(ext)) return '📙';
  if (['exe', 'msi', 'dmg', 'apk', 'deb', 'rpm'].includes(ext)) return '⚙️';
  if (['json'].includes(ext)) return '🔧';
  if (['js', 'ts', 'jsx', 'tsx', 'py', 'java', 'c', 'cpp', 'cs', 'go', 'rs', 'rb', 'php', 'html', 'css', 'xml', 'yml', 'yaml', 'sh', 'sql'].includes(ext)) return '💻';
  if (type.startsWith('text/') || ['txt', 'md', 'log'].includes(ext)) return '📄';
  return '📦';
}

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

