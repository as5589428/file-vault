// DOM Elements
const dropzone = document.getElementById('dropzone');
const dragOverlay = document.getElementById('drag-overlay');
const picker = document.getElementById('picker');
const browseBtn = document.getElementById('browse-btn');
const queueEl = document.getElementById('queue');
const actionsEl = document.getElementById('actions');
const uploadBtn = document.getElementById('upload-btn');
const retryFailedBtn = document.getElementById('retry-failed-btn');
const clearBtn = document.getElementById('clear-btn');
const libraryLink = document.getElementById('library-link');
const limitHint = document.getElementById('limit-hint');

const CONCURRENCY = 3;
let queue = [];
let nextId = 1;
let uploading = false;
let maxFileSizeMb = 100;
let maxFilesPerRequest = 25;

// Load server configuration
fetch('/api/config')
  .then((r) => r.json())
  .then((cfg) => {
    if (cfg.maxFileSizeMb) maxFileSizeMb = cfg.maxFileSizeMb;
    if (cfg.maxFilesPerRequest) maxFilesPerRequest = cfg.maxFilesPerRequest;
    if (limitHint) {
      limitHint.textContent = `Supported formats: Repositories, code, archives, screenshots, JSON & docs — up to ${maxFileSizeMb} MB each, ${maxFilesPerRequest} per upload.`;
    }
  })
  .catch(() => {});

/* ------------------------------------------------------------ Helpers */

function getExtension(filename = '') {
  const parts = filename.split('.');
  return parts.length > 1 ? parts.pop().toLowerCase() : '';
}

function generateScreenshotFilename(mimeType = 'image/png') {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const yyyy = now.getFullYear();
  const mm = pad(now.getMonth() + 1);
  const dd = pad(now.getDate());
  const hh = pad(now.getHours());
  const min = pad(now.getMinutes());
  const ss = pad(now.getSeconds());

  let ext = 'png';
  if (mimeType.includes('jpeg') || mimeType.includes('jpg')) ext = 'jpg';
  else if (mimeType.includes('webp')) ext = 'webp';
  else if (mimeType.includes('gif')) ext = 'gif';

  return `screenshot-${yyyy}-${mm}-${dd}-${hh}${min}${ss}.${ext}`;
}

function getHttpErrorMessage(status, serverMessage) {
  if (status === 413) {
    return serverMessage || `File is too large for the current upload configuration. Maximum allowed size is ${maxFileSizeMb} MB.`;
  }
  if (status === 400) {
    return serverMessage || 'Invalid file or upload request.';
  }
  if (status === 401 || status === 403) {
    return 'You are not authorized to upload this file.';
  }
  if (status === 408) {
    return 'Upload timed out. Please retry.';
  }
  if (status === 429) {
    return 'Too many upload requests. Please wait and try again.';
  }
  if (status >= 500 && status <= 599) {
    return 'Something went wrong while uploading the file.';
  }
  return serverMessage || `Upload failed (HTTP ${status || 'Error'}).`;
}

/* ------------------------------------------------------------ File Intake & Validation */

function addFiles(fileList, source = 'file') {
  if (!fileList || !fileList.length) return;

  let addedCount = 0;
  for (const file of fileList) {
    // Generate thumbnail preview if the file is an image
    const isImage = file.type.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(getExtension(file.name));
    let previewUrl = null;
    if (isImage) {
      try {
        previewUrl = URL.createObjectURL(file);
      } catch {
        previewUrl = null;
      }
    }

    // Pre-upload validation: file size limit check
    const isOverLimit = Boolean(maxFileSizeMb && file.size > maxFileSizeMb * 1024 * 1024);

    const item = {
      id: nextId++,
      file,
      name: file.name,
      size: file.size,
      type: file.type || 'application/octet-stream',
      previewUrl,
      status: isOverLimit ? 'error' : 'pending',
      progress: isOverLimit ? 100 : 0,
      message: isOverLimit ? `This file is too large. Maximum supported size: ${maxFileSizeMb} MB.` : '',
      errorCode: isOverLimit ? 413 : null,
      xhr: null,
      source,
    };

    queue.push(item);
    addedCount++;
  }

  if (source === 'paste') {
    toast('Screenshot captured from clipboard!', 'info');
  }

  render();
}

/* ------------------------------------------------------------ File Picker & Browse */

function openPicker() {
  picker.click();
}

if (browseBtn) {
  browseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openPicker();
  });
}

dropzone.addEventListener('click', (e) => {
  // If user clicked a button or interactive child, let that handle it
  if (e.target.closest('button') || e.target.closest('a')) return;
  openPicker();
});

dropzone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    openPicker();
  }
});

picker.addEventListener('change', () => {
  if (picker.files?.length) {
    addFiles(picker.files, 'picker');
    picker.value = '';
  }
});

/* ------------------------------------------------------------ Drag & Drop */

let dragCounter = 0;

dropzone.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragCounter++;
  dropzone.classList.add('dragging');
  if (dragOverlay) dragOverlay.hidden = false;
});

dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
});

dropzone.addEventListener('dragleave', (e) => {
  e.preventDefault();
  dragCounter--;
  if (dragCounter <= 0) {
    dragCounter = 0;
    dropzone.classList.remove('dragging');
    if (dragOverlay) dragOverlay.hidden = true;
  }
});

dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  dragCounter = 0;
  dropzone.classList.remove('dragging');
  if (dragOverlay) dragOverlay.hidden = true;

  if (e.dataTransfer?.files?.length) {
    addFiles(e.dataTransfer.files, 'drop');
  }
});

// Prevent browser from opening files dragged outside dropzone
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

/* ------------------------------------------------------------ Ctrl + V Screenshot Paste */

window.addEventListener('paste', (e) => {
  // Preserve default paste behavior if focused inside an input/textarea
  const activeEl = document.activeElement;
  const isInputActive = activeEl && (
    activeEl.tagName === 'INPUT' ||
    activeEl.tagName === 'TEXTAREA' ||
    activeEl.isContentEditable
  );

  const items = e.clipboardData?.items;
  if (!items || !items.length) return;

  let imageItem = null;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.type && item.type.startsWith('image/')) {
      imageItem = item;
      break;
    }
  }

  // If no image is found in clipboard, keep standard paste behavior untouched
  if (!imageItem) return;

  // Extract the image Blob
  const blob = imageItem.getAsFile();
  if (!blob) return;

  // Image found: intercept paste and upload as a screenshot
  e.preventDefault();

  const mimeType = blob.type || 'image/png';
  const filename = generateScreenshotFilename(mimeType);
  const screenshotFile = new File([blob], filename, { type: mimeType });

  addFiles([screenshotFile], 'paste');
});

/* ------------------------------------------------------------ Rendering */

function renderStatusMeta(item) {
  const sizeText = formatBytes(item.size);
  switch (item.status) {
    case 'pending':
      return { text: `${sizeText} · Ready to upload`, cls: 'pending' };
    case 'uploading':
      return { text: `${sizeText} · Uploading… ${item.progress}%`, cls: 'uploading' };
    case 'done':
      return { text: `${sizeText} · ✓ Uploaded successfully`, cls: 'done' };
    case 'error':
      return { text: `${sizeText} · ✕ ${item.message || 'Upload failed'}`, cls: 'error' };
    default:
      return { text: sizeText, cls: '' };
  }
}

function render() {
  const hasItems = queue.length > 0;
  actionsEl.hidden = !hasItems;

  const pendingCount = queue.filter((i) => i.status === 'pending').length;
  const errorCount = queue.filter((i) => i.status === 'error').length;
  const doneCount = queue.filter((i) => i.status === 'done').length;

  uploadBtn.disabled = uploading || (pendingCount === 0 && errorCount === 0);
  uploadBtn.innerHTML = uploading
    ? '<span class="fighter-jet">✈️</span> Uploading…'
    : (pendingCount + errorCount > 1 ? `Upload ${pendingCount + errorCount} files` : 'Upload all');

  if (retryFailedBtn) {
    retryFailedBtn.hidden = errorCount === 0 || uploading;
    retryFailedBtn.textContent = errorCount > 1 ? `Retry ${errorCount} failed` : 'Retry failed';
  }

  clearBtn.disabled = uploading;
  libraryLink.hidden = doneCount === 0;

  const jetBannerHtml = uploading
    ? `<div class="jet-banner"><span class="fighter-jet">✈️</span> <span class="jet-trail">Speed-uploading chunks into MongoDB GridFS...</span></div>`
    : '';

  queueEl.innerHTML = jetBannerHtml + queue.map((item) => {
    const { text, cls } = renderStatusMeta(item);
    const ext = getExtension(item.name).toUpperCase() || 'FILE';

    // Thumbnail for images or standard file type icon
    const iconHtml = item.previewUrl
      ? `<img src="${item.previewUrl}" alt="Preview" class="queue-thumbnail">`
      : `<span class="file-icon">${fileIcon(item.name, item.type)}</span>`;

    // Action buttons based on item status
    let actionButtonsHtml = '';
    if (item.status === 'uploading') {
      actionButtonsHtml = `<button class="btn small danger" data-cancel="${item.id}" title="Cancel this upload">Cancel</button>`;
    } else if (item.status === 'error') {
      actionButtonsHtml = `
        <button class="btn small primary" data-retry="${item.id}" title="Retry upload">Retry</button>
        <button class="btn small ghost" data-remove="${item.id}" title="Remove from queue">Remove</button>
      `;
    } else {
      actionButtonsHtml = `<button class="btn small ghost" data-remove="${item.id}" title="Remove from queue">${item.status === 'done' ? 'Dismiss' : 'Remove'}</button>`;
    }

    return `
      <div class="queue-item ${item.status}" id="queue-item-${item.id}">
        <div class="queue-leading">
          ${iconHtml}
        </div>
        <div class="info">
          <div class="name-row">
            <span class="name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span>
            <span class="file-badge">${escapeHtml(ext)}</span>
          </div>
          <div class="meta ${cls}">${escapeHtml(text)}</div>
          <div class="bar"><div style="width: ${item.progress}%"></div></div>
        </div>
        <div class="queue-actions">
          ${actionButtonsHtml}
        </div>
      </div>`;
  }).join('');
}

/* ------------------------------------------------------------ Queue Actions */

queueEl.addEventListener('click', (e) => {
  // Handle Remove / Dismiss
  const removeId = Number(e.target.closest('[data-remove]')?.dataset?.remove);
  if (removeId) {
    const item = queue.find((i) => i.id === removeId);
    if (item?.xhr) item.xhr.abort();
    if (item?.previewUrl) URL.revokeObjectURL(item.previewUrl);
    queue = queue.filter((i) => i.id !== removeId);
    render();
    return;
  }

  // Handle Cancel
  const cancelId = Number(e.target.closest('[data-cancel]')?.dataset?.cancel);
  if (cancelId) {
    const item = queue.find((i) => i.id === cancelId);
    if (item?.xhr) {
      item.xhr.abort();
      item.status = 'pending';
      item.progress = 0;
      item.message = 'Upload cancelled.';
      render();
    }
    return;
  }

  // Handle Individual Retry
  const retryId = Number(e.target.closest('[data-retry]')?.dataset?.retry);
  if (retryId) {
    const item = queue.find((i) => i.id === retryId);
    if (item) {
      item.status = 'pending';
      item.progress = 0;
      item.message = '';
      item.errorCode = null;
      render();
      if (!uploading) startUploadPool();
    }
  }
});

clearBtn.addEventListener('click', () => {
  if (uploading) return;
  // Cleanup object URLs
  for (const item of queue) {
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
  }
  queue = [];
  render();
});

if (retryFailedBtn) {
  retryFailedBtn.addEventListener('click', () => {
    if (uploading) return;
    for (const item of queue) {
      if (item.status === 'error') {
        item.status = 'pending';
        item.progress = 0;
        item.message = '';
        item.errorCode = null;
      }
    }
    render();
    startUploadPool();
  });
}

/* ------------------------------------------------------------ Upload Pipeline */

function uploadOne(item) {
  return new Promise((resolve) => {
    // Frontend pre-check: catch files exceeding maximum configured size
    if (maxFileSizeMb && item.file.size > maxFileSizeMb * 1024 * 1024) {
      item.status = 'error';
      item.errorCode = 413;
      item.message = `This file is too large. Maximum supported size: ${maxFileSizeMb} MB.`;
      item.progress = 100;
      render();
      return resolve();
    }

    // Direct multipart/form-data upload straight to MongoDB GridFS streaming endpoint
    const form = new FormData();
    form.append('files', item.file, item.file.name);

    const xhr = new XMLHttpRequest();
    item.xhr = xhr;
    item.status = 'uploading';
    item.progress = 0;
    item.message = '';
    item.errorCode = null;
    render();

    // Real progress calculation from XMLHttpRequest
    xhr.upload.addEventListener('progress', (e) => {
      if (!e.lengthComputable) return;
      item.progress = Math.min(99, Math.round((e.loaded / e.total) * 100));
      render();
    });

    // 3 minute timeout for huge files or slow networks
    xhr.timeout = 180000;
    xhr.addEventListener('timeout', () => {
      item.xhr = null;
      item.status = 'error';
      item.errorCode = 408;
      item.message = 'Upload timed out. Please retry.';
      item.progress = 100;
      render();
      resolve();
    });

    xhr.addEventListener('load', () => {
      item.xhr = null;
      let body = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* Non-JSON response */
      }

      const failure = body.failed?.[0];
      const isSuccess = xhr.status >= 200 && xhr.status < 300 && body.uploaded?.length;

      if (isSuccess) {
        item.status = 'done';
        item.progress = 100;
        item.newId = body.uploaded[0].id;
        item.message = 'Uploaded successfully';
      } else {
        item.status = 'error';
        item.errorCode = xhr.status;
        const serverError = failure?.error || body.error;
        item.message = getHttpErrorMessage(xhr.status, serverError);
        item.progress = 100;
      }

      render();
      resolve();
    });

    xhr.addEventListener('error', () => {
      item.xhr = null;
      item.status = 'error';
      item.message = 'Network connection failed. Please check your connection and retry.';
      item.progress = 100;
      render();
      resolve();
    });

    xhr.addEventListener('abort', () => {
      item.xhr = null;
      item.status = 'pending';
      item.progress = 0;
      item.message = 'Upload cancelled.';
      render();
      resolve();
    });

    xhr.open('POST', '/api/files/upload');
    xhr.send(form);
  });
}

async function startUploadPool() {
  const targets = queue.filter((i) => i.status === 'pending');
  if (!targets.length || uploading) return;

  uploading = true;
  render();

  // Worker pool for concurrency control
  const pool = Array.from({ length: Math.min(CONCURRENCY, targets.length) }, async () => {
    let item;
    while ((item = targets.shift())) {
      await uploadOne(item);
    }
  });

  await Promise.all(pool);

  uploading = false;
  render();

  // Track newly uploaded file IDs for highlighting in the library
  const okItems = queue.filter((i) => i.status === 'done' && i.newId);
  if (okItems.length && typeof trackNewFiles === 'function') {
    trackNewFiles(okItems.map((i) => i.newId));
  }

  const ok = queue.filter((i) => i.status === 'done').length;
  const bad = queue.filter((i) => i.status === 'error').length;

  if (typeof toast === 'function') {
    if (bad > 0) {
      toast(`${ok} uploaded, ${bad} failed. Click Retry to re-upload failed files.`, 'error');
    } else if (ok > 0) {
      toast(`${ok} file${ok === 1 ? '' : 's'} stored successfully in MongoDB.`);
    }
  }

  if (typeof refreshStorage === 'function') {
    refreshStorage();
  }
}

uploadBtn.addEventListener('click', () => {
  startUploadPool();
});

// Initial render
render();
