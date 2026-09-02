/* Helpers shared by the upload and library pages. */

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

/** Short label for the type column: "image/png" -> "PNG". */
function shortType(name = '', type = '') {
  const ext = name.includes('.') ? name.split('.').pop().toUpperCase() : '';
  if (ext && ext.length <= 5) return ext;
  if (type && type !== 'application/octet-stream') return type.split('/').pop().toUpperCase();
  return 'FILE';
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => (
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
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

/* ------------------------------------------------------------ storage meter */

/*
 * The bar in the middle of the nav bar. Three zones, left to right:
 * everything else on the disk, this vault's share, then free space. When the
 * deployment cannot report a capacity, the bar is dropped and only the
 * stored-bytes figure is shown rather than inventing a ceiling.
 */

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
  /*
   * Two different measurements, so they are labelled as such: the headline is
   * what MongoDB physically occupies (compressed, and what a quota is charged
   * against), while the breakdown is raw content size. On compressible data the
   * breakdown can exceed the headline, which looks like a bug unless it says
   * which is which.
   */
  const detail = [
    `Vault: ${formatBytes(vaultBytes)} on disk`,
    `Content: ${files?.count || 0} file${files?.count === 1 ? '' : 's'} — ${formatBytes(files?.bytes || 0)}`,
    `         ${pads?.count || 0} pad${pads?.count === 1 ? '' : 's'} — ${formatBytes(pads?.bytes || 0)}`,
  ];

  if (data.total === null) {
    bar.hidden = true;
    labelEl.textContent = `${formatBytes(vaultBytes)} stored`;
    detail.push('', 'Capacity is not reported by this database.',
      'Set STORAGE_QUOTA_MB to measure against a known limit.');
    wrap.title = detail.join('\n');
    wrap.hidden = false;
    return;
  }

  const pct = (n) => Math.max(0, Math.min(100, (n / data.total) * 100));
  // The vault sits inside the used total, so the rest of the disk is what is
  // left after subtracting it — never let rounding push the pair over 100%.
  const vaultPct = pct(Math.min(vaultBytes, data.used));
  const otherPct = Math.max(0, pct(data.used) - vaultPct);
  const usedPct = Math.round(pct(data.used));

  bar.hidden = false;
  otherEl.style.width = `${otherPct}%`;
  vaultEl.style.width = `${vaultPct}%`;
  // A vault too small to see still deserves a visible sliver.
  vaultEl.classList.toggle('hairline', vaultBytes > 0 && vaultPct < 0.6);

  bar.setAttribute('aria-valuenow', String(usedPct));
  bar.setAttribute('aria-valuetext',
    `${formatBytes(data.used)} of ${formatBytes(data.total)} used`);

  labelEl.textContent = `${formatBytes(data.used)} / ${formatBytes(data.total)}`;
  labelEl.classList.toggle('tight', usedPct >= 90);

  detail.push('',
    data.basis === 'quota'
      ? `Quota: ${formatBytes(data.used)} of ${formatBytes(data.total)} used`
      : `Disk behind MongoDB: ${formatBytes(data.used)} of ${formatBytes(data.total)} used`,
    `Free: ${formatBytes(data.available)}`);
  wrap.title = detail.join('\n');
  wrap.hidden = false;
}

async function refreshStorage() {
  if (!document.getElementById('storage-meter')) return;
  try {
    const res = await fetch('/api/storage');
    if (!res.ok) return;
    renderStorage(await res.json());
  } catch { /* the meter is ambient — never interrupt the page for it */ }
}

function initStorageMeter() {
  if (!document.getElementById('storage-meter')) return;
  refreshStorage();
  clearInterval(storagePollTimer);
  storagePollTimer = setInterval(() => {
    if (!document.hidden) refreshStorage();
  }, 20000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshStorage();
  });
}

document.addEventListener('DOMContentLoaded', initStorageMeter);
