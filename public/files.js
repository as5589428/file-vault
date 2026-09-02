const rowsEl = document.getElementById('rows');
const emptyEl = document.getElementById('empty');
const statsEl = document.getElementById('stats');
const searchEl = document.getElementById('search');
const sortEl = document.getElementById('sort');
const pagerEl = document.getElementById('pager');
const prevBtn = document.getElementById('prev');
const nextBtn = document.getElementById('next');
const pageLabel = document.getElementById('page-label');

const state = { page: 1, limit: 25, search: '', sort: 'date', dir: 'desc', pages: 1 };

async function load() {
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
    emptyEl.hidden = false;
    emptyEl.innerHTML = `<div class="icon">⚠️</div><p>Could not load files: ${escapeHtml(err.message)}</p>`;
    pagerEl.hidden = true;
    return;
  }

  state.pages = data.pages;
  renderRows(data.files);

  const hasResults = data.files.length > 0;
  emptyEl.hidden = hasResults;
  if (!hasResults && state.search) {
    emptyEl.innerHTML = `<div class="icon">🔍</div><p>No files match “${escapeHtml(state.search)}”.</p>`;
  }

  pagerEl.hidden = data.pages <= 1;
  pageLabel.textContent = `Page ${data.page} of ${data.pages}`;
  prevBtn.disabled = data.page <= 1;
  nextBtn.disabled = data.page >= data.pages;

  loadStats();
}

function renderRows(files) {
  rowsEl.innerHTML = files.map((f) => `
    <tr data-id="${f.id}">
      <td>
        <div class="fname">
          <span class="file-icon">${fileIcon(f.name, f.contentType)}</span>
          <span class="label" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</span>
        </div>
      </td>
      <td><span class="type-chip" title="${escapeHtml(f.contentType)}">${escapeHtml(shortType(f.name, f.contentType))}</span></td>
      <td class="nowrap">${formatBytes(f.size)}</td>
      <td class="nowrap">${formatDate(f.uploadedAt)}</td>
      <td class="row-actions">
        <a class="btn small primary" href="${f.downloadUrl}" download>Download</a>
        <a class="btn small" href="${f.inlineUrl}" target="_blank" rel="noopener">Open</a>
        <button class="btn small danger" data-delete="${f.id}" data-name="${escapeHtml(f.name)}">Delete</button>
      </td>
    </tr>`).join('');
}

async function loadStats() {
  try {
    const res = await fetch('/api/files/stats');
    const { count, bytes } = await res.json();
    statsEl.textContent = count
      ? `${count} file${count === 1 ? '' : 's'} · ${formatBytes(bytes)} stored`
      : '';
  } catch { /* the stats line is decorative — stay quiet */ }
}

/* --------------------------------------------------------------- controls */

rowsEl.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-delete]');
  if (!btn) return;

  const { delete: id, name } = btn.dataset;
  if (!confirm(`Delete "${name}"? This removes it from the database permanently.`)) return;

  btn.disabled = true;
  try {
    const res = await fetch(`/api/files/${id}`, { method: 'DELETE' });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || 'Delete failed');
    toast(`Deleted "${name}".`);
    refreshStorage();
    // Stepping back avoids landing on a page that no longer exists.
    if (rowsEl.children.length === 1 && state.page > 1) state.page -= 1;
    load();
  } catch (err) {
    btn.disabled = false;
    toast(err.message);
  }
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
