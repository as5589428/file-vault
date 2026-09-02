const dropzone = document.getElementById('dropzone');
const picker = document.getElementById('picker');
const queueEl = document.getElementById('queue');
const actionsEl = document.getElementById('actions');
const uploadBtn = document.getElementById('upload-btn');
const clearBtn = document.getElementById('clear-btn');
const libraryLink = document.getElementById('library-link');
const limitHint = document.getElementById('limit-hint');

const CONCURRENCY = 3;
let queue = [];
let nextId = 1;
let uploading = false;
let maxFileSizeMb = null;

fetch('/api/config')
  .then((r) => r.json())
  .then((cfg) => {
    maxFileSizeMb = cfg.maxFileSizeMb;
    limitHint.textContent =
      `Any file type — up to ${cfg.maxFileSizeMb} MB each, ${cfg.maxFilesPerRequest} at a time.`;
  })
  .catch(() => {});

/* ------------------------------------------------------------ file intake */

function addFiles(fileList) {
  for (const file of fileList) {
    queue.push({ id: nextId++, file, status: 'pending', progress: 0, message: '', xhr: null });
  }
  render();
}

dropzone.addEventListener('click', () => picker.click());
dropzone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    picker.click();
  }
});

picker.addEventListener('change', () => {
  addFiles(picker.files);
  picker.value = '';
});

for (const type of ['dragenter', 'dragover']) {
  dropzone.addEventListener(type, (e) => {
    e.preventDefault();
    dropzone.classList.add('dragging');
  });
}

for (const type of ['dragleave', 'drop']) {
  dropzone.addEventListener(type, (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragging');
  });
}

dropzone.addEventListener('drop', (e) => {
  if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
});

// Without this, dropping a file anywhere else navigates away from the page.
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

/* -------------------------------------------------------------- rendering */

function statusLine(item) {
  const size = formatBytes(item.file.size);
  switch (item.status) {
    case 'pending': return { text: `${size} · ready`, cls: '' };
    case 'uploading': return { text: `${size} · ${item.progress}%`, cls: '' };
    case 'done': return { text: `${size} · uploaded`, cls: 'done' };
    case 'error': return { text: item.message || 'Upload failed', cls: 'error' };
    default: return { text: size, cls: '' };
  }
}

function render() {
  actionsEl.hidden = queue.length === 0;
  const pending = queue.filter((i) => i.status === 'pending' || i.status === 'error').length;
  uploadBtn.disabled = uploading || pending === 0;
  uploadBtn.innerHTML = uploading
    ? '<span class="fighter-jet">✈️</span> Uploading…'
    : pending > 1 ? `Upload ${pending} files` : 'Upload';
  clearBtn.disabled = uploading;
  libraryLink.hidden = !queue.some((i) => i.status === 'done');

  const jetBannerHtml = uploading
    ? `<div class="jet-banner"><span class="fighter-jet">✈️</span> <span class="jet-trail">Speed-uploading chunks into MongoDB GridFS...</span></div>`
    : '';

  queueEl.innerHTML = jetBannerHtml + queue.map((item) => {
    const { text, cls } = statusLine(item);
    const icon = item.status === 'uploading' ? '<span class="fighter-jet">✈️</span>' : fileIcon(item.file.name, item.file.type);
    return `
      <div class="queue-item ${item.status}">
        <span class="file-icon">${icon}</span>
        <div class="info">
          <div class="name" title="${escapeHtml(item.file.name)}">${escapeHtml(item.file.name)}</div>
          <div class="meta ${cls}">${escapeHtml(text)}</div>
          <div class="bar"><div style="width:${item.progress}%"></div></div>
        </div>
        <button class="btn small danger" data-remove="${item.id}">
          ${item.status === 'uploading' ? 'Cancel' : 'Remove'}
        </button>
      </div>`;
  }).join('');
}

queueEl.addEventListener('click', (e) => {
  const id = Number(e.target.dataset?.remove);
  if (!id) return;
  const item = queue.find((i) => i.id === id);
  if (item?.xhr) item.xhr.abort();
  queue = queue.filter((i) => i.id !== id);
  render();
});

clearBtn.addEventListener('click', () => {
  queue = [];
  render();
});

/* ------------------------------------------------------------- the upload */

function uploadOne(item) {
  return new Promise((resolve) => {
    if (maxFileSizeMb && item.file.size > maxFileSizeMb * 1024 * 1024) {
      item.status = 'error';
      item.message = `Too large — the limit is ${maxFileSizeMb} MB.`;
      item.progress = 100;
      render();
      return resolve();
    }

    const form = new FormData();
    form.append('files', item.file, item.file.name);

    const xhr = new XMLHttpRequest();
    item.xhr = xhr;
    item.status = 'uploading';
    item.progress = 0;
    render();

    xhr.upload.addEventListener('progress', (e) => {
      if (!e.lengthComputable) return;
      item.progress = Math.round((e.loaded / e.total) * 100);
      render();
    });

    xhr.addEventListener('load', () => {
      item.xhr = null;
      let body = {};
      try { body = JSON.parse(xhr.responseText); } catch { /* non-JSON error page */ }

      const failure = body.failed?.[0];
      if (xhr.status >= 200 && xhr.status < 300 && body.uploaded?.length) {
        item.status = 'done';
        item.progress = 100;
        item.newId = body.uploaded[0].id;
      } else {
        item.status = 'error';
        item.message = failure?.error || body.error || `Upload failed (HTTP ${xhr.status}).`;
        item.progress = 100;
      }
      render();
      resolve();
    });

    xhr.addEventListener('error', () => {
      item.xhr = null;
      item.status = 'error';
      item.message = 'Network error — is the server still running?';
      item.progress = 100;
      render();
      resolve();
    });

    xhr.addEventListener('abort', () => {
      item.xhr = null;
      item.status = 'pending';
      item.progress = 0;
      render();
      resolve();
    });

    xhr.open('POST', '/api/files/upload');
    xhr.send(form);
  });
}

uploadBtn.addEventListener('click', async () => {
  const targets = queue.filter((i) => i.status === 'pending' || i.status === 'error');
  if (!targets.length || uploading) return;

  uploading = true;
  render();

  // Small worker pool so a dozen selected files don't open a dozen sockets.
  const pool = Array.from({ length: Math.min(CONCURRENCY, targets.length) }, async () => {
    let item;
    while ((item = targets.shift())) await uploadOne(item);
  });
  await Promise.all(pool);

  uploading = false;
  render();

  const okItems = queue.filter((i) => i.status === 'done' && i.newId);
  if (okItems.length) {
    trackNewFiles(okItems.map(i => i.newId));
  }
  const ok = queue.filter((i) => i.status === 'done').length;
  const bad = queue.filter((i) => i.status === 'error').length;
  toast(bad ? `${ok} uploaded, ${bad} failed.` : `${ok} file${ok === 1 ? '' : 's'} stored in MongoDB.`);
  refreshStorage();
});

render();
