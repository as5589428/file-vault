/*
 * Shared text/code pads.
 *
 * Edits travel as single-range replacements ({start, removed, inserted})
 * tagged with the version they were built against. The server accepts an edit
 * only if that version is still current, so two people typing at once resolve
 * last-write-wins: the loser is resynced from the server copy and told so.
 *
 * Transport is a WebSocket on the page's own port. If it cannot be opened —
 * a proxy or tunnel that blocks upgrades — the page falls back to polling the
 * REST routes and keeps retrying the socket in the background.
 */

const listEl = document.getElementById('pad-items');
const listEmptyEl = document.getElementById('pad-empty');
const padStatsEl = document.getElementById('pad-stats');
const searchEl = document.getElementById('pad-search');
const mainEl = document.getElementById('pad-main');
const placeholderEl = document.getElementById('pad-placeholder');
const titleEl = document.getElementById('pad-title');
const editorEl = document.getElementById('editor');
const gutterEl = document.getElementById('gutter');
const connPill = document.getElementById('conn-pill');
const viewersEl = document.getElementById('viewers');
const counterEl = document.getElementById('counter');
const savedAtEl = document.getElementById('saved-at');
const downloadEl = document.getElementById('download-pad');

const limits = { maxLines: 100000, maxChars: 20000000 };

const state = {
  padId: null,
  version: 0,
  /** Server text as of `version` — the base every diff is computed against. */
  shadow: '',
  /** Text handed to the server and not yet acknowledged. */
  inflight: null,
  mode: 'ws',
  viewers: 0,
  /** Set when a remote edit arrived that we could not apply yet. */
  stale: false,
  /** Last value the editor held that passed the limit check. */
  lastGood: '',
  lastSel: 0,
};

/* ---------------------------------------------------------------- utilities */

function countLines(text) {
  if (!text) return 0;
  let lines = 1;
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) lines += 1;
  }
  return lines;
}

/** Narrow a change to one replaced range by trimming the common ends. */
function diff(before, after) {
  let start = 0;
  const min = Math.min(before.length, after.length);
  while (start < min && before[start] === after[start]) start += 1;

  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore -= 1;
    endAfter -= 1;
  }

  return { start, removed: endBefore - start, inserted: after.slice(start, endAfter) };
}

function applyRange(text, { start, removed, inserted }) {
  return text.slice(0, start) + inserted + text.slice(start + removed);
}

/** Where a caret at `pos` lands after someone else's edit is applied. */
function shiftCaret(pos, { start, removed, inserted }) {
  if (pos <= start) return pos;
  if (pos >= start + removed) return pos + (inserted.length - removed);
  return start + inserted.length;
}

function limitProblem(text) {
  const lines = countLines(text);
  if (lines > limits.maxLines) {
    return `That is ${lines.toLocaleString()} lines — the limit is ${limits.maxLines.toLocaleString()}.`;
  }
  if (text.length > limits.maxChars) {
    return `That is ${text.length.toLocaleString()} characters — the limit is ${limits.maxChars.toLocaleString()}.`;
  }
  return null;
}

/* -------------------------------------------------------------- editor chrome */

let gutterLines = -1;
let gutterText = '';
function renderGutter(lines) {
  // A 100k-line gutter is a ~680 KB string. Only touch it when the count moves,
  // and grow or shrink by a single line — the Enter/Backspace case — instead of
  // rebuilding the whole thing on every newline.
  if (lines === gutterLines) return;
  const rows = Math.max(1, lines);

  if (gutterLines > 0 && rows === gutterLines + 1) {
    gutterText += `\n${rows}`;
  } else if (gutterLines > 1 && rows === gutterLines - 1) {
    gutterText = gutterText.slice(0, gutterText.lastIndexOf('\n'));
  } else {
    const out = new Array(rows);
    for (let i = 0; i < rows; i += 1) out[i] = i + 1;
    gutterText = out.join('\n');
  }

  gutterLines = rows;
  gutterEl.textContent = gutterText;
  gutterEl.scrollTop = editorEl.scrollTop;
}

function updateMeta() {
  const text = editorEl.value;
  const lines = countLines(text);
  renderGutter(lines);

  const pct = lines / limits.maxLines;
  counterEl.textContent = `${lines.toLocaleString()} / ${limits.maxLines.toLocaleString()} lines`;
  counterEl.className = `counter${pct >= 1 ? ' over' : pct >= 0.9 ? ' warn' : ''}`;
}

function setConn(kind) {
  const label = {
    live: 'Live',
    connecting: 'Connecting…',
    reconnecting: 'Reconnecting…',
    poll: 'Polling (no websocket)',
    off: 'Offline',
  }[kind];
  connPill.textContent = label;
  connPill.className = `pill ${kind === 'live' ? 'live' : kind === 'off' ? 'off' : 'warn'}`;
  viewersEl.textContent = kind === 'live' && state.viewers
    ? `${state.viewers} viewer${state.viewers === 1 ? '' : 's'}`
    : '';
}

function markSaved(when) {
  savedAtEl.textContent = when ? `saved ${formatDate(when)}` : '';
}

/** Replace the editor contents, keeping the caret and scroll where sensible. */
function putText(text, edit) {
  const selStart = editorEl.selectionStart;
  const selEnd = editorEl.selectionEnd;
  const scroll = editorEl.scrollTop;

  editorEl.value = text;
  state.lastGood = text;

  if (edit) {
    editorEl.selectionStart = shiftCaret(selStart, edit);
    editorEl.selectionEnd = shiftCaret(selEnd, edit);
  } else {
    const clamped = Math.min(selStart, text.length);
    editorEl.selectionStart = clamped;
    editorEl.selectionEnd = Math.min(selEnd, text.length);
  }
  editorEl.scrollTop = scroll;
  updateMeta();
}

/** Take the server's copy as truth, discarding any local attempt. */
function adoptServer(pad, reason) {
  const hadLocal = state.inflight !== null || editorEl.value !== state.shadow;

  state.version = pad.version;
  state.shadow = pad.text;
  state.inflight = null;
  state.stale = false;

  if (editorEl.value !== pad.text) putText(pad.text, null);
  if (document.activeElement !== titleEl) titleEl.value = pad.title;
  markSaved(pad.updatedAt);

  if (hadLocal && reason === 'conflict') {
    toast('Someone else edited this first — your last change was replaced.');
  }
}

/* ------------------------------------------------------------------- socket */

let ws = null;
let attempts = 0;
let reconnectTimer = null;
let pingTimer = null;

function socketReady() {
  return ws && ws.readyState === WebSocket.OPEN;
}

function connect() {
  clearTimeout(reconnectTimer);
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${location.host}/ws`);

  ws.onopen = () => {
    attempts = 0;
    state.mode = 'ws';
    stopPolling();
    setConn('live');
    if (state.padId) ws.send(JSON.stringify({ t: 'join', padId: state.padId }));
  };

  ws.onmessage = (event) => {
    let msg;
    try { msg = JSON.parse(event.data); } catch { return; }
    handleMessage(msg);
  };

  ws.onclose = () => {
    ws = null;
    scheduleReconnect();
  };

  // onclose always follows, so the retry is handled in one place.
  ws.onerror = () => {};
}

function scheduleReconnect() {
  attempts += 1;
  // One failure is a blip; two means something is in the way, so start
  // polling while the socket keeps retrying in the background.
  if (attempts >= 2) startPolling();
  else setConn('reconnecting');

  const delay = Math.min(10000, 500 * 2 ** (attempts - 1));
  reconnectTimer = setTimeout(connect, delay);
}

function handleMessage(msg) {
  if (msg.t === 'hello') {
    if (msg.limits?.maxLines) limits.maxLines = msg.limits.maxLines;
    if (msg.limits?.maxChars) limits.maxChars = msg.limits.maxChars;
    updateMeta();
    return;
  }

  if (msg.padId && msg.padId !== state.padId) return;

  switch (msg.t) {
    case 'state':
      state.viewers = msg.viewers ?? state.viewers;
      adoptServer(msg.pad, msg.reason);
      setConn('live');
      break;

    case 'ack':
      state.version = msg.version;
      state.shadow = state.inflight ?? state.shadow;
      state.inflight = null;
      markSaved(msg.updatedAt);
      // Keep up with fast typing: anything typed while we waited goes now.
      if (editorEl.value !== state.shadow) sendEdit();
      else maybeResync();
      break;

    case 'edit':
      if (state.inflight !== null || editorEl.value !== state.shadow) {
        // We have an unsent or unacknowledged change; applying a remote patch
        // on top would corrupt both. Flagging it stale is what guarantees we
        // still catch up if the local change never gets sent (an undo back to
        // the last synced text would otherwise leave us holding old text).
        state.stale = true;
        break;
      }
      state.shadow = applyRange(state.shadow, msg);
      state.version = msg.version;
      putText(state.shadow, msg);
      markSaved(msg.updatedAt);
      break;

    case 'presence':
      state.viewers = msg.viewers;
      if (socketReady()) setConn('live');
      break;

    case 'title':
      if (document.activeElement !== titleEl) titleEl.value = msg.title;
      state.version = msg.version;
      loadList();
      break;

    case 'limit':
      toast(msg.message);
      break;

    case 'deleted':
      toast('This pad was deleted by someone else.');
      closePad();
      loadList();
      break;

    case 'error':
      toast(msg.message);
      break;

    default:
      break;
  }
}

/* ------------------------------------------------------------------ sending */

let sendTimer = null;

/** Ask for the authoritative copy — used when we know we are behind. */
function requestResync() {
  if (!socketReady() || !state.padId) return;
  state.stale = false;
  ws.send(JSON.stringify({ t: 'join', padId: state.padId }));
}

function maybeResync() {
  if (state.stale && state.inflight === null && editorEl.value === state.shadow) requestResync();
}

function sendEdit() {
  if (state.mode !== 'ws' || !socketReady() || !state.padId) return;
  if (state.inflight !== null) return; // one edit in flight at a time

  const text = editorEl.value;
  if (text === state.shadow) {
    maybeResync();
    return;
  }

  const edit = diff(state.shadow, text);
  state.inflight = text;
  ws.send(JSON.stringify({
    t: 'edit',
    padId: state.padId,
    baseVersion: state.version,
    start: edit.start,
    removed: edit.removed,
    inserted: edit.inserted,
  }));
}

function scheduleSend() {
  clearTimeout(sendTimer);
  sendTimer = setTimeout(sendEdit, 180);
}

/* ------------------------------------------------------- polling fallback */

let pollTimer = null;

function startPolling() {
  if (pollTimer) return;
  state.mode = 'poll';
  setConn('poll');
  pollTimer = setInterval(pollTick, 1500);
  pollTick();
}

function stopPolling() {
  clearInterval(pollTimer);
  pollTimer = null;
}

async function pollTick() {
  if (!state.padId || state.inflight !== null) return;

  const dirty = editorEl.value !== state.shadow;
  try {
    if (dirty) {
      const text = editorEl.value;
      state.inflight = text;
      const res = await fetch(`/api/pads/${state.padId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, version: state.version }),
      });
      const body = await res.json();
      state.inflight = null;

      if (res.ok) {
        state.version = body.version;
        state.shadow = text;
        markSaved(body.updatedAt);
      } else if (res.status === 409) {
        adoptServer(body.pad, 'conflict');
      } else if (res.status === 413) {
        toast(body.error);
        if (body.pad) adoptServer(body.pad, 'limit');
      } else if (res.status === 404) {
        closePad();
        loadList();
      } else {
        toast(body.error || 'Could not save.');
      }
    } else {
      const res = await fetch(`/api/pads/${state.padId}`);
      if (res.status === 404) {
        toast('This pad was deleted.');
        closePad();
        loadList();
        return;
      }
      const pad = await res.json();
      if (pad.version !== state.version) adoptServer(pad, 'poll');
    }
  } catch {
    state.inflight = null;
    setConn('off');
  }
}

/* --------------------------------------------------------------- pad list */

let pads = [];

async function loadList() {
  const params = new URLSearchParams({ limit: '100' });
  const search = searchEl.value.trim();
  if (search) params.set('search', search);

  try {
    const res = await fetch(`/api/pads?${params}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not load pads.');
    pads = data.pads;
  } catch (err) {
    listEl.innerHTML = '';
    listEmptyEl.hidden = false;
    listEmptyEl.innerHTML = `<p>${escapeHtml(err.message)}</p>`;
    return;
  }

  listEmptyEl.hidden = pads.length > 0;
  if (!pads.length) {
    listEmptyEl.innerHTML = search
      ? `<p>No pads match “${escapeHtml(search)}”.</p>`
      : '<p>No pads yet.</p>';
  }

  listEl.innerHTML = pads.map((pad) => `
    <li>
      <button class="pad-item${pad.id === state.padId ? ' active' : ''}" data-id="${pad.id}">
        <span class="pad-item-title">${escapeHtml(pad.title)}</span>
        <span class="pad-item-meta">${pad.lines.toLocaleString()} lines · ${formatDate(pad.updatedAt)}</span>
      </button>
    </li>`).join('');

  loadPadStats();
}

async function loadPadStats() {
  try {
    const res = await fetch('/api/pads/stats');
    const { count } = await res.json();
    padStatsEl.textContent = count ? `${count} pad${count === 1 ? '' : 's'}` : '';
  } catch { /* decorative */ }
}

/* ------------------------------------------------------------ pad selection */

async function openPad(id) {
  if (state.padId === id) return;

  state.padId = id;
  state.version = 0;
  state.shadow = '';
  state.inflight = null;
  state.viewers = 0;
  if (location.hash.slice(1) !== id) location.hash = id;

  mainEl.hidden = false;
  placeholderEl.hidden = true;
  downloadEl.href = `/api/pads/${id}/download`;
  editorEl.value = '';
  updateMeta();
  setConn(socketReady() ? 'live' : 'connecting');

  // Load over REST first so the text shows even before the socket joins.
  try {
    const res = await fetch(`/api/pads/${id}`);
    const pad = await res.json();
    if (!res.ok) throw new Error(pad.error || 'Could not open pad.');
    if (state.padId !== id) return; // switched away while loading
    titleEl.value = pad.title;
    adoptServer(pad, 'open');
  } catch (err) {
    toast(err.message);
  }

  if (socketReady()) ws.send(JSON.stringify({ t: 'join', padId: id }));
  loadList();
}

function closePad() {
  state.padId = null;
  state.inflight = null;
  state.shadow = '';
  mainEl.hidden = true;
  placeholderEl.hidden = false;
  if (location.hash) location.hash = '';
}

async function createPad() {
  try {
    const res = await fetch('/api/pads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Untitled', text: '' }),
    });
    const pad = await res.json();
    if (!res.ok) throw new Error(pad.error || 'Could not create pad.');
    await loadList();
    await openPad(pad.id);
    titleEl.focus();
    titleEl.select();
  } catch (err) {
    toast(err.message);
  }
}

/* ------------------------------------------------------------------ events */

editorEl.addEventListener('input', () => {
  const problem = limitProblem(editorEl.value);
  if (problem) {
    // Refuse the change outright rather than silently truncating a paste.
    editorEl.value = state.lastGood;
    const caret = Math.min(state.lastSel, state.lastGood.length);
    editorEl.selectionStart = caret;
    editorEl.selectionEnd = caret;
    updateMeta();
    toast(problem);
    return;
  }

  state.lastGood = editorEl.value;
  state.lastSel = editorEl.selectionStart;
  updateMeta();
  scheduleSend();
});

// Keep the pre-change caret so a rejected paste can be put back where it was.
editorEl.addEventListener('beforeinput', () => {
  state.lastSel = editorEl.selectionStart;
});

editorEl.addEventListener('scroll', () => {
  gutterEl.scrollTop = editorEl.scrollTop;
});

// Tab should indent, not jump out of the editor.
editorEl.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || e.shiftKey) return;
  e.preventDefault();
  const { selectionStart: s, selectionEnd: end, value } = editorEl;
  editorEl.value = `${value.slice(0, s)}  ${value.slice(end)}`;
  editorEl.selectionStart = editorEl.selectionEnd = s + 2;
  editorEl.dispatchEvent(new Event('input'));
});

let titleTimer = null;
titleEl.addEventListener('input', () => {
  clearTimeout(titleTimer);
  titleTimer = setTimeout(async () => {
    if (!state.padId) return;
    const title = titleEl.value.trim() || 'Untitled';

    if (socketReady()) {
      ws.send(JSON.stringify({ t: 'title', padId: state.padId, title }));
    } else {
      try {
        await fetch(`/api/pads/${state.padId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title }),
        });
      } catch { /* the poll loop will retry the body; the title can wait */ }
    }
    loadList();
  }, 400);
});

listEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-id]');
  if (btn) openPad(btn.dataset.id);
});

let searchTimer = null;
searchEl.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadList, 250);
});

document.getElementById('new-pad').addEventListener('click', createPad);
document.getElementById('new-pad-2').addEventListener('click', createPad);

document.getElementById('copy-pad').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(editorEl.value);
    toast('Copied to clipboard.');
  } catch {
    // Clipboard access needs a secure context; over plain http on a tunnel it
    // will not be there, so fall back to selecting the text.
    editorEl.select();
    toast('Press ⌘/Ctrl+C to copy.');
  }
});

document.getElementById('delete-pad').addEventListener('click', async () => {
  if (!state.padId) return;
  const name = titleEl.value || 'this pad';
  if (!confirm(`Delete "${name}"? This removes it from the database permanently.`)) return;

  try {
    const res = await fetch(`/api/pads/${state.padId}`, { method: 'DELETE' });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || 'Delete failed.');
    toast(`Deleted "${name}".`);
    closePad();
    loadList();
    refreshStorage();
  } catch (err) {
    toast(err.message);
  }
});

window.addEventListener('hashchange', () => {
  const id = location.hash.slice(1);
  if (id && id !== state.padId) openPad(id);
  else if (!id) closePad();
});

/* --------------------------------------------------------------- start-up */

async function init() {
  try {
    const res = await fetch('/api/config');
    const cfg = await res.json();
    if (cfg.maxPadLines) limits.maxLines = cfg.maxPadLines;
    if (cfg.maxPadChars) limits.maxChars = cfg.maxPadChars;
  } catch { /* fall back to the built-in defaults */ }

  updateMeta();
  await loadList();

  const hashId = location.hash.slice(1);
  if (hashId) openPad(hashId);

  connect();

  // Idle tunnels drop quiet sockets; a ping every 25s keeps ours alive.
  pingTimer = setInterval(() => {
    if (socketReady()) ws.send(JSON.stringify({ t: 'ping' }));
  }, 25000);

  // Safety net for a client that went quiet while marked stale.
  setInterval(maybeResync, 3000);

  // Cheap because the listing never includes pad bodies.
  setInterval(() => { if (!document.hidden) loadList(); }, 15000);
}

window.addEventListener('beforeunload', () => {
  clearInterval(pingTimer);
});

init();
