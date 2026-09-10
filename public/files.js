const rowsEl = document.getElementById('rows');
const gridContainer = document.getElementById('grid-container');
const tableContainer = document.getElementById('table-container');
const emptyEl = document.getElementById('empty');
const emptyMessage = document.getElementById('empty-message');
const statsEl = document.getElementById('stats');
const searchEl = document.getElementById('search');
const sortEl = document.getElementById('sort');
const pagerEl = document.getElementById('pager');
const prevBtn = document.getElementById('prev');
const nextBtn = document.getElementById('next');
const pageLabel = document.getElementById('page-label');
const selectAllCb = document.getElementById('select-all');

const viewTableBtn = document.getElementById('view-table');
const viewGridBtn = document.getElementById('view-grid');
const batchBar = document.getElementById('batch-bar');
const batchInfo = document.getElementById('batch-info');
const batchDownloadBtn = document.getElementById('batch-download');
const batchDeleteBtn = document.getElementById('batch-delete');

const previewModal = document.getElementById('preview-modal');
const modalCloseBtn = document.getElementById('modal-close');
const modalFilename = document.getElementById('modal-filename');
const previewBox = document.getElementById('preview-box');
const detailId = document.getElementById('detail-id');
const detailType = document.getElementById('detail-type');
const detailSize = document.getElementById('detail-size');
const detailDate = document.getElementById('detail-date');
const modalCopyLink = document.getElementById('modal-copy-link');
const modalDownload = document.getElementById('modal-download');
const modalDelete = document.getElementById('modal-delete');

const state = {
  page: 1,
  limit: 24,
  search: '',
  sort: 'date',
  dir: 'desc',
  category: 'all',
  view: 'table',
  pages: 1,
  files: [],
  selectedIds: new Set(),
  currentFile: null,
};

function getCategory(name = '', type = '') {
  const ext = name.split('.').pop().toLowerCase();
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('video/') || type.startsWith('audio/')) return 'media';
  if (['doc', 'docx', 'pdf', 'txt', 'rtf', 'odt', 'xls', 'xlsx', 'ppt', 'pptx', 'csv'].includes(ext)) return 'document';
  if (['js', 'ts', 'jsx', 'tsx', 'py', 'java', 'c', 'cpp', 'html', 'css', 'json', 'xml', 'yml', 'yaml', 'sh', 'sql', 'rs', 'go', 'php'].includes(ext)) return 'code';
  if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz'].includes(ext)) return 'archive';
  return 'other';
}

async function load() {
  rowsEl.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:32px;"><div class="jet-banner"><span class="fighter-jet">✈️</span> <span class="jet-trail">Retrieving files from MongoDB GridFS...</span></div></td></tr>`;
  gridContainer.innerHTML = `<div class="jet-banner" style="grid-column: 1 / -1;"><span class="fighter-jet">✈️</span> <span class="jet-trail">Retrieving files from MongoDB GridFS...</span></div>`;

  const params = new URLSearchParams({
    page: state.page,
    limit: state.limit,
    sort: state.sort,
    dir: state.dir,
  });
  if (state.search) params.set('search', state.search);

  let data;
  try {
    const res = await fetch(`/api/files?${params}`);
    data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Request failed');
  } catch (err) {
    rowsEl.innerHTML = '';
    gridContainer.innerHTML = '';
    emptyEl.hidden = false;
    emptyMessage.textContent = `Could not load files: ${err.message}`;
    pagerEl.hidden = true;
    return;
  }

  let filtered = data.files;
  if (state.category !== 'all') {
    filtered = filtered.filter((f) => getCategory(f.name, f.contentType) === state.category);
  }

  state.files = filtered;
  state.pages = data.pages;
  render();

  const hasResults = filtered.length > 0;
  emptyEl.hidden = hasResults;
  tableContainer.hidden = !hasResults || state.view !== 'table';
  gridContainer.hidden = !hasResults || state.view !== 'grid';

  if (!hasResults && (state.search || state.category !== 'all')) {
    emptyMessage.textContent = `No files match your current filters.`;
  } else if (!hasResults) {
    emptyMessage.textContent = `No files uploaded yet.`;
  }

  pagerEl.hidden = data.pages <= 1;
  pageLabel.textContent = `Page ${data.page} of ${data.pages}`;
  prevBtn.disabled = data.page <= 1;
  nextBtn.disabled = data.page >= data.pages;

  loadStats();
}

function render() {
  const newIds = new Set(getNewFileIds());
  updateBatchBar();

  if (state.view === 'table') {
    rowsEl.innerHTML = state.files.map((f) => {
      const isNew = newIds.has(f.id);
      const isChecked = state.selectedIds.has(f.id);
      return `
        <tr data-id="${f.id}" class="${isNew ? 'new-file-highlight' : ''}">
          <td><input type="checkbox" class="file-cb" data-cb-id="${f.id}" ${isChecked ? 'checked' : ''} aria-label="Select file"></td>
          <td>
            <div class="fname">
              <span class="file-icon">${fileIcon(f.name, f.contentType)}</span>
              <span class="label" data-preview="${f.id}" title="Click to view details">${escapeHtml(f.name)}</span>
              ${isNew ? '<span class="badge-new">NEW</span>' : ''}
            </div>
          </td>
          <td><span class="type-chip" title="${escapeHtml(f.contentType)}">${escapeHtml(shortType(f.name, f.contentType))}</span></td>
          <td class="nowrap">${formatBytes(f.size)}</td>
          <td class="nowrap" title="${formatDate(f.uploadedAt)}">${timeAgo(f.uploadedAt)}</td>
          <td class="row-actions">
            <button class="btn small" data-preview="${f.id}">View</button>
            <a class="btn small primary" href="${f.downloadUrl}" download>Download</a>
            <button class="btn small danger" data-delete="${f.id}" data-name="${escapeHtml(f.name)}">Delete</button>
          </td>
        </tr>`;
    }).join('');
  } else {
    gridContainer.innerHTML = state.files.map((f) => {
      const isNew = newIds.has(f.id);
      const isChecked = state.selectedIds.has(f.id);
      return `
        <div class="card-item ${isNew ? 'new-file-highlight' : ''}" data-id="${f.id}">
          <div class="card-head">
            <div class="icon-box">${fileIcon(f.name, f.contentType)}</div>
            <input type="checkbox" class="file-cb" data-cb-id="${f.id}" ${isChecked ? 'checked' : ''} aria-label="Select file">
          </div>
          <div class="card-title" data-preview="${f.id}" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</div>
          ${isNew ? '<div style="margin-bottom:6px;"><span class="badge-new">NEW FILE</span></div>' : ''}
          <div class="card-meta">
            <span class="type-chip">${escapeHtml(shortType(f.name, f.contentType))} • ${formatBytes(f.size)}</span>
            <span title="${formatDate(f.uploadedAt)}">${timeAgo(f.uploadedAt)}</span>
          </div>
          <div class="card-actions">
            <button class="btn small" data-preview="${f.id}">View</button>
            <a class="btn small primary" href="${f.downloadUrl}" download>Download</a>
            <button class="btn small danger" data-delete="${f.id}" data-name="${escapeHtml(f.name)}">Delete</button>
          </div>
        </div>`;
    }).join('');
  }
}

function updateBatchBar() {
  const count = state.selectedIds.size;
  batchBar.hidden = count === 0;
  batchInfo.textContent = `${count} file${count === 1 ? '' : 's'} selected`;
  if (selectAllCb) {
    selectAllCb.checked = state.files.length > 0 && state.files.every((f) => state.selectedIds.has(f.id));
  }
}

async function loadStats() {
  try {
    const res = await fetch('/api/files/stats');
    const { count, bytes } = await res.json();
    statsEl.textContent = count ? `${count} total file${count === 1 ? '' : 's'} · ${formatBytes(bytes)}` : '';
  } catch {}
}

/* ------------------------------------------------ Modal Preview & Details */

function openPreview(file) {
  state.currentFile = file;
  modalFilename.textContent = file.name;
  detailId.textContent = file.id;
  detailType.textContent = file.contentType || 'application/octet-stream';
  detailSize.textContent = `${formatBytes(file.size)} (${file.size.toLocaleString()} bytes)`;
  detailDate.textContent = formatDate(file.uploadedAt);
  modalDownload.href = file.downloadUrl;

  previewBox.innerHTML = '';
  const type = file.contentType || '';
  if (type.startsWith('image/')) {
    previewBox.innerHTML = `<img src="${file.inlineUrl}" alt="${escapeHtml(file.name)}">`;
  } else if (type.startsWith('video/')) {
    previewBox.innerHTML = `<video src="${file.inlineUrl}" controls autoplay muted></video>`;
  } else if (type.startsWith('audio/')) {
    previewBox.innerHTML = `<audio src="${file.inlineUrl}" controls autoplay></audio>`;
  } else if (type === 'application/pdf') {
    previewBox.innerHTML = `<iframe src="${file.inlineUrl}"></iframe>`;
  } else {
    previewBox.innerHTML = `<div class="empty small"><div class="icon">${fileIcon(file.name, type)}</div><p>No inline preview for this file type.</p></div>`;
  }

  previewModal.classList.add('open');
}

modalCloseBtn.addEventListener('click', () => previewModal.classList.remove('open'));
previewModal.addEventListener('click', (e) => {
  if (e.target === previewModal) previewModal.classList.remove('open');
});

modalCopyLink.addEventListener('click', () => {
  if (!state.currentFile) return;
  const fullUrl = new URL(state.currentFile.downloadUrl, window.location.origin).href;
  copyToClipboard(fullUrl);
});

modalDelete.addEventListener('click', async () => {
  if (!state.currentFile) return;
  const ok = await showConfirmModal({
    title: 'Delete File',
    message: `Are you sure you want to permanently delete "${state.currentFile.name}"? This cannot be undone.`,
    confirmText: 'Delete File',
    danger: true,
  });
  if (!ok) return;
  await deleteFile(state.currentFile.id, state.currentFile.name);
  previewModal.classList.remove('open');
});

/* ------------------------------------------------ Actions & Event Handlers */

async function deleteFile(id, name) {
  try {
    const res = await fetch(`/api/files/${id}`, { method: 'DELETE' });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || 'Delete failed');
    toast(`Deleted "${name}".`, 'info');
    state.selectedIds.delete(id);
    refreshStorage();
    if (state.files.length === 1 && state.page > 1) state.page -= 1;
    load();
  } catch (err) {
    toast(err.message, 'error');
  }
}

document.addEventListener('click', async (e) => {
  const previewBtn = e.target.closest('[data-preview]');
  if (previewBtn) {
    const id = previewBtn.dataset.preview;
    const file = state.files.find((f) => f.id === id);
    if (file) openPreview(file);
    return;
  }

  const deleteBtn = e.target.closest('[data-delete]');
  if (deleteBtn) {
    const { delete: id, name } = deleteBtn.dataset;
    const ok = await showConfirmModal({
      title: 'Delete File',
      message: `Permanently delete "${name}" from MongoDB GridFS?`,
      confirmText: 'Delete',
      danger: true,
    });
    if (ok) {
      await deleteFile(id, name);
    }
    return;
  }

  const cb = e.target.closest('.file-cb');
  if (cb) {
    const id = cb.dataset.cbId;
    if (cb.checked) state.selectedIds.add(id);
    else state.selectedIds.delete(id);
    updateBatchBar();
  }
});

selectAllCb?.addEventListener('change', () => {
  if (selectAllCb.checked) {
    state.files.forEach((f) => state.selectedIds.add(f.id));
  } else {
    state.files.forEach((f) => state.selectedIds.delete(f.id));
  }
  render();
});

batchDownloadBtn?.addEventListener('click', () => {
  state.files
    .filter((f) => state.selectedIds.has(f.id))
    .forEach((f) => {
      const a = document.createElement('a');
      a.href = f.downloadUrl;
      a.download = f.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    });
  toast(`Started downloading ${state.selectedIds.size} files.`, 'info');
});

batchDeleteBtn?.addEventListener('click', async () => {
  const count = state.selectedIds.size;
  const ok = await showConfirmModal({
    title: 'Delete Selected Files',
    message: `Are you sure you want to permanently delete all ${count} selected files?`,
    confirmText: `Delete ${count} Files`,
    danger: true,
  });
  if (!ok) return;

  const ids = Array.from(state.selectedIds);
  let deleted = 0;
  for (const id of ids) {
    try {
      const res = await fetch(`/api/files/${id}`, { method: 'DELETE' });
      if (res.ok) deleted += 1;
    } catch {}
  }
  state.selectedIds.clear();
  toast(`Deleted ${deleted} of ${count} files.`, 'info');
  refreshStorage();
  load();
});

/* ------------------------------------------------ Toolbar Filters */

viewTableBtn.addEventListener('click', () => {
  state.view = 'table';
  viewTableBtn.classList.add('active');
  viewGridBtn.classList.remove('active');
  tableContainer.hidden = false;
  gridContainer.hidden = true;
  render();
});

viewGridBtn.addEventListener('click', () => {
  state.view = 'grid';
  viewGridBtn.classList.add('active');
  viewTableBtn.classList.remove('active');
  tableContainer.hidden = true;
  gridContainer.hidden = false;
  render();
});

document.querySelectorAll('.filter-chips .chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('.filter-chips .chip').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    state.category = chip.dataset.category;
    render();
  });
});

let searchTimer;
searchEl.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.search = searchEl.value.trim();
    state.page = 1;
    load();
  }, 250);
});

// "/" shortcut to focus search
window.addEventListener('keydown', (e) => {
  if (e.key === '/' && document.activeElement !== searchEl && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
    e.preventDefault();
    searchEl.focus();
    searchEl.select();
  }
});

sortEl.addEventListener('change', () => {
  [state.sort, state.dir] = sortEl.value.split(':');
  state.page = 1;
  load();
});

prevBtn.addEventListener('click', () => {
  if (state.page > 1) { state.page -= 1; load(); }
});

nextBtn.addEventListener('click', () => {
  if (state.page < state.pages) { state.page += 1; load(); }
});

load();
