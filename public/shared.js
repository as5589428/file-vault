/* Helpers shared across all pages of File Vault. */

function formatBytes(bytes) {
  if (!bytes) return '0 B';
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

function fileIcon(name = '', type = '') {
  const ext = name.split('.').pop().toLowerCase();
  if (type.startsWith('image/')) return '🖼️';
  if (type.startsWith('video/')) return '🎬';
  if (type.startsWith('audio/')) return '🎵';
  if (type === 'application/pdf' || ext === 'pdf') return '📕';
  if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz'].includes(ext)) return '🗜️';
  if (['doc', 'docx', 'odt', 'rtf'].includes(ext)) return '📘';
  if (['xls', 'xlsx', 'ods', 'csv'].includes(ext)) return '📗';
  if (['ppt', 'pptx', 'odp'].includes(ext)) return '📙';
  if (['exe', 'msi', 'dmg', 'apk', 'deb', 'rpm'].includes(ext)) return '⚙️';
  if (['js', 'ts', 'py', 'java', 'c', 'cpp', 'cs', 'go', 'rs', 'rb', 'php', 'html', 'css', 'json', 'xml', 'yml', 'yaml', 'sh'].includes(ext)) return '📜';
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
function toast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied link to clipboard!');
  } catch {
    const input = document.createElement('input');
    input.value = text;
    document.body.appendChild(input);
    input.select();
    document.execCommand('copy');
    document.body.removeChild(input);
    toast('Copied link to clipboard!');
  }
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

/* ------------------------------------------------------------ Storage Meter */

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
    bar.hidden = true;
    labelEl.textContent = `${formatBytes(vaultBytes)} stored`;
    wrap.title = detail.join('\n');
    wrap.hidden = false;
    return;
  }

  const pct = (n) => Math.max(0, Math.min(100, (n / data.total) * 100));
  const vaultPct = pct(Math.min(vaultBytes, data.used));
  const otherPct = Math.max(0, pct(data.used) - vaultPct);
  const usedPct = Math.round(pct(data.used));

  bar.hidden = false;
  otherEl.style.width = `${otherPct}%`;
  vaultEl.style.width = `${vaultPct}%`;
  vaultEl.classList.toggle('hairline', vaultBytes > 0 && vaultPct < 0.6);

  labelEl.textContent = `${formatBytes(data.used)} / ${formatBytes(data.total)}`;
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

document.addEventListener('DOMContentLoaded', () => {
  initStorageMeter();
  initSessionTimer();
});
