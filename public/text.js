/*
 * Shared text/code pads with Smart Code & JSON Detection, Formatting, and Syntax Highlighting.
 *
 * Edits travel as single-range replacements ({start, removed, inserted})
 * tagged with the version they were built against. The server accepts an edit
 * only if that version is still current, so two people typing at once resolve
 * last-write-wins: the loser is resynced from the server copy and told so.
 *
 * Transport is a WebSocket on the page's own port with REST polling fallback.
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
const highlightEl = document.getElementById('editor-highlight');
const highlightCodeEl = document.getElementById('highlight-code');
const connPill = document.getElementById('conn-pill');
const viewersEl = document.getElementById('viewers');
const counterEl = document.getElementById('counter');
const cursorPosEl = document.getElementById('cursor-pos');
const savedAtEl = document.getElementById('saved-at');
const downloadEl = document.getElementById('download-pad');
const copyPadBtn = document.getElementById('copy-pad');
const deletePadBtn = document.getElementById('delete-pad');
const clearPadBtn = document.getElementById('clear-pad-btn');
const fullscreenBtn = document.getElementById('fullscreen-btn');
const wrapToggleBtn = document.getElementById('wrap-toggle-btn');
const formatBtn = document.getElementById('format-btn');
const minifyBtn = document.getElementById('minify-btn');
const langSelect = document.getElementById('lang-select');
const langBadge = document.getElementById('lang-badge');
const padColorBadgeBtn = document.getElementById('pad-color-badge-btn');
const padColorCurrent = document.getElementById('pad-color-current');
const padColorDropdown = document.getElementById('pad-color-dropdown');

// User Profile & Collaborator Elements
const userProfileBadge = document.getElementById('user-profile-badge');
const userAvatarDot = document.getElementById('user-avatar-dot');
const userNameText = document.getElementById('user-name-text');
const modalUserProfile = document.getElementById('modal-user-profile');
const inputDisplayName = document.getElementById('input-display-name');
const userColorPalette = document.getElementById('user-color-palette');
const btnProfileSave = document.getElementById('btn-profile-save');
const btnProfileClose = document.getElementById('btn-profile-close');
const collaboratorsStrip = document.getElementById('collaborators-strip');
const typingIndicatorBar = document.getElementById('typing-indicator-bar');
const typingText = document.getElementById('typing-text');
const lastAuthorPill = document.getElementById('last-author-pill');

// Pinning & Pinned Note Elements
const pinPadBtn = document.getElementById('pin-pad-btn');
const padPinnedNoteBar = document.getElementById('pad-pinned-note-bar');
const pinnedNoteContent = document.getElementById('pinned-note-content');
const pinnedNoteText = document.getElementById('pinned-note-text');
const btnEditPinnedNote = document.getElementById('btn-edit-pinned-note');

// Revision History Elements
const historyBtn = document.getElementById('history-btn');
const modalHistory = document.getElementById('modal-history');
const btnHistoryClose = document.getElementById('btn-history-close');
const historyPadName = document.getElementById('history-pad-name');
const historyCount = document.getElementById('history-count');
const historyTimelineList = document.getElementById('history-timeline-list');
const historyPreviewMeta = document.getElementById('history-preview-meta');
const historyPreviewActions = document.getElementById('history-preview-actions');
const historySnapshotView = document.getElementById('history-snapshot-view');
const btnCopyHistorySnapshot = document.getElementById('btn-copy-history-snapshot');
const btnRestoreVersion = document.getElementById('btn-restore-version');

const PAD_COLOR_HEX = {
  blue: '#3b82f6',
  purple: '#a855f7',
  emerald: '#10b981',
  amber: '#f59e0b',
  rose: '#f43f5e',
  cyan: '#06b6d4',
  indigo: '#6366f1',
  pink: '#ec4899',
  orange: '#f97316',
  teal: '#14b8a6',
};

const USER_COLORS = ['#3b82f6', '#a855f7', '#10b981', '#f59e0b', '#f43f5e', '#06b6d4', '#f97316', '#ec4899'];

// Search elements
const searchToggleBtn = document.getElementById('search-toggle-btn');
const searchBar = document.getElementById('search-bar');
const findInput = document.getElementById('find-input');
const findCount = document.getElementById('find-count');
const findPrevBtn = document.getElementById('find-prev-btn');
const findNextBtn = document.getElementById('find-next-btn');
const findCaseBtn = document.getElementById('find-case-btn');
const findCloseBtn = document.getElementById('find-close-btn');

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
  // Pinning & Pinned Note
  isPinned: false,
  pinnedNote: '',
  // User profile
  username: 'Anonymous',
  userColor: '#3b82f6',
  // Active room collaborators
  roomUsers: [],
  // Developer Editor State
  languageMode: 'auto',
  activeLanguage: 'text',
  color: 'blue',
  isFormatted: false,
  isWrapped: false,
  isFullscreen: false,
  // Find state
  findMatches: [],
  currentFindIndex: -1,
  matchCase: false,
  // Revision history state
  historyRevisions: [],
  selectedRevision: null,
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

function getEffectiveLanguage(text) {
  if (state.languageMode !== 'auto') {
    return state.languageMode;
  }
  if (!window.CodeTools) return 'text';
  const detected = CodeTools.detectLanguage(text);
  return detected.language;
}

let highlightDebounce = null;
function renderHighlight() {
  const text = editorEl.value;
  const lang = getEffectiveLanguage(text);
  state.activeLanguage = lang;

  updateLanguageBadge(lang);
  updateDownloadLink(lang);

  if (lang === 'text' || text.length > 200000) {
    editorEl.classList.add('plain-mode');
    highlightCodeEl.innerHTML = '';
    return;
  }

  editorEl.classList.remove('plain-mode');
  if (window.CodeTools) {
    highlightCodeEl.innerHTML = CodeTools.highlight(text, lang) + '\n';
  }

  syncHighlightScroll();
}

function scheduleHighlight() {
  clearTimeout(highlightDebounce);
  highlightDebounce = setTimeout(renderHighlight, 40);
}

function syncHighlightScroll() {
  if (!highlightEl || !gutterEl) return;
  highlightEl.scrollTop = editorEl.scrollTop;
  highlightEl.scrollLeft = editorEl.scrollLeft;
  gutterEl.scrollTop = editorEl.scrollTop;
}

function updateLanguageBadge(lang) {
  if (!langBadge) return;
  const meta = window.CodeTools ? CodeTools.LANGUAGES.find(l => l.id === lang) : null;
  const name = meta ? meta.name : lang.toUpperCase();

  if (state.isFormatted) {
    langBadge.textContent = `${name} • Formatted`;
    langBadge.className = 'lang-badge formatted';
  } else {
    langBadge.textContent = state.languageMode === 'auto' ? `${name} detected` : name;
    langBadge.className = 'lang-badge';
  }

  // Show/hide minify button for JSON
  if (minifyBtn) {
    minifyBtn.style.display = lang === 'json' ? 'inline-flex' : 'none';
  }
}

function updateDownloadLink(lang) {
  if (!state.padId || !downloadEl) return;
  const meta = window.CodeTools ? CodeTools.LANGUAGES.find(l => l.id === lang) : null;
  const ext = meta?.ext || 'txt';
  const baseTitle = (titleEl.value.trim() || 'untitled').replace(/[^a-zA-Z0-9_\-\.]/g, '_');
  const filename = baseTitle.includes('.') ? baseTitle : `${baseTitle}.${ext}`;

  downloadEl.href = `/api/pads/${state.padId}/download`;
  downloadEl.download = filename;
}

function updateCursorPos() {
  if (!cursorPosEl) return;
  const val = editorEl.value;
  const selStart = editorEl.selectionStart;
  const textBefore = val.slice(0, selStart);
  const line = (textBefore.match(/\n/g) || []).length + 1;
  const col = selStart - textBefore.lastIndexOf('\n');
  cursorPosEl.textContent = `Ln ${line}, Col ${col}`;
}

function updateMeta() {
  const text = editorEl.value;
  const lines = countLines(text);
  const chars = text.length;
  const bytes = new Blob([text]).size;

  renderGutter(lines);
  scheduleHighlight();
  updateCursorPos();

  const pct = lines / limits.maxLines;
  counterEl.textContent = `${lines.toLocaleString()} lines · ${chars.toLocaleString()} chars · ${formatBytes(bytes)}`;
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
    ? `👥 ${state.viewers} viewing this pad`
    : '';
}

function markSaved(when) {
  savedAtEl.textContent = when ? `saved ${timeAgo(when)}` : '';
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

function updatePadColorBadge(colorName) {
  const hex = PAD_COLOR_HEX[colorName] || '#3b82f6';
  if (padColorCurrent) {
    padColorCurrent.style.backgroundColor = hex;
  }
  if (padColorBadgeBtn) {
    const label = colorName ? colorName.charAt(0).toUpperCase() + colorName.slice(1) : 'Blue';
    padColorBadgeBtn.title = `Color: ${label} (click to change)`;
  }
}

/* ----------------------------------------------------------- user profile & presence */

function initUserProfile() {
  let name = localStorage.getItem('fv_username');
  let color = localStorage.getItem('fv_user_color');
  if (!name) {
    name = 'User_' + Math.floor(1000 + Math.random() * 9000);
    localStorage.setItem('fv_username', name);
  }
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) {
    color = USER_COLORS[Math.floor(Math.random() * USER_COLORS.length)];
    localStorage.setItem('fv_user_color', color);
  }
  state.username = name;
  state.userColor = color;
  updateUserProfileUI();
}

function updateUserProfileUI() {
  if (userNameText) userNameText.textContent = state.username;
  if (userAvatarDot) {
    userAvatarDot.style.backgroundColor = state.userColor;
    userAvatarDot.style.color = state.userColor;
  }
}

function openUserProfileModal() {
  if (!modalUserProfile) return;
  if (inputDisplayName) inputDisplayName.value = state.username;

  // Highlight active color in palette
  if (userColorPalette) {
    const dots = userColorPalette.querySelectorAll('.color-dot-opt');
    dots.forEach((dot) => {
      dot.classList.toggle('active', dot.dataset.color.toLowerCase() === state.userColor.toLowerCase());
    });
  }
  modalUserProfile.hidden = false;
  if (inputDisplayName) {
    inputDisplayName.focus();
    inputDisplayName.select();
  }
}

function closeUserProfileModal() {
  if (modalUserProfile) modalUserProfile.hidden = true;
}

function saveUserProfile() {
  const name = (inputDisplayName?.value || '').trim();
  if (!name) {
    toast('Please enter a display name.', 'warn');
    return;
  }

  const activeDot = userColorPalette?.querySelector('.color-dot-opt.active');
  const color = activeDot?.dataset.color || state.userColor;

  state.username = name;
  state.userColor = color;
  localStorage.setItem('fv_username', name);
  localStorage.setItem('fv_user_color', color);

  updateUserProfileUI();
  closeUserProfileModal();
  toast(`Profile saved as ${name}`, 'success');

  // Broadcast updated user profile to active WebSocket session
  if (socketReady()) {
    ws.send(JSON.stringify({
      t: 'profile',
      username: state.username,
      userColor: state.userColor,
    }));
  }
  // Re-render presence in current room
  renderCollaborators(state.roomUsers);
}

function renderCollaborators(users) {
  if (!collaboratorsStrip) return;
  state.roomUsers = Array.isArray(users) ? users : [];
  if (!state.roomUsers.length) {
    collaboratorsStrip.innerHTML = '';
    return;
  }

  collaboratorsStrip.innerHTML = state.roomUsers.map((u) => {
    const isSelf = u.username === state.username && u.userColor === state.userColor;
    const name = escapeHtml(u.username) + (isSelf ? ' (You)' : '');
    const color = u.userColor || '#3b82f6';
    return `
      <div class="collaborator-avatar${isSelf ? ' is-self' : ''}" title="${name} in this pad">
        <span class="avatar-dot" style="background-color: ${color}"></span>
        <span>${name}</span>
      </div>
    `;
  }).join('');
}

function updateLastAuthor(author, color, summary) {
  if (!lastAuthorPill) return;
  if (!author) {
    lastAuthorPill.innerHTML = '';
    return;
  }
  const colorHex = color || '#3b82f6';
  const desc = summary ? ` · ${escapeHtml(summary)}` : '';
  lastAuthorPill.innerHTML = `
    <span class="author-dot" style="background-color: ${colorHex}"></span>
    <span>Last edit by <strong>${escapeHtml(author)}</strong>${desc}</span>
  `;
}

/* ------------------------------------------------------------- typing pulses */

let typingBroadcastTimer = null;
function sendTypingSignal() {
  if (!socketReady() || !state.padId) return;
  clearTimeout(typingBroadcastTimer);
  typingBroadcastTimer = setTimeout(() => {
    const val = editorEl.value;
    const selStart = editorEl.selectionStart;
    const line = (val.slice(0, selStart).match(/\n/g) || []).length + 1;
    ws.send(JSON.stringify({
      t: 'typing',
      padId: state.padId,
      username: state.username,
      userColor: state.userColor,
      line,
    }));
  }, 300);
}

let typingHideTimer = null;
function showTypingIndicator(user, color, line) {
  if (!typingIndicatorBar || !typingText) return;
  clearTimeout(typingHideTimer);
  const lineInfo = line ? ` (line ${line})` : '';
  typingText.textContent = `${user} is editing${lineInfo}…`;
  typingIndicatorBar.hidden = false;
  typingHideTimer = setTimeout(() => {
    typingIndicatorBar.hidden = true;
  }, 2500);
}

function updatePinUI(isPinned, pinnedNote) {
  if (pinPadBtn) {
    pinPadBtn.textContent = isPinned ? '📍 Pinned' : '📌 Pin';
    pinPadBtn.classList.toggle('active', Boolean(isPinned));
    pinPadBtn.title = isPinned ? 'Unpin this pad from top' : 'Pin this pad to top of sidebar';
  }
  if (pinnedNoteText) {
    if (pinnedNote && pinnedNote.trim()) {
      pinnedNoteText.textContent = pinnedNote;
      pinnedNoteText.classList.add('has-content');
    } else {
      pinnedNoteText.textContent = 'No pinned note. Click to add a memo for collaborators…';
      pinnedNoteText.classList.remove('has-content');
    }
  }
}

/** Take the server's copy as truth, discarding any local attempt. */
function adoptServer(pad, reason) {
  const hadLocal = state.inflight !== null || editorEl.value !== state.shadow;

  state.version = pad.version;
  state.shadow = pad.text;
  state.inflight = null;
  state.stale = false;
  if (pad.color) {
    state.color = pad.color;
    updatePadColorBadge(pad.color);
  }
  if (pad.isPinned !== undefined) {
    state.isPinned = Boolean(pad.isPinned);
  }
  if (pad.pinnedNote !== undefined) {
    state.pinnedNote = pad.pinnedNote || '';
  }
  updatePinUI(state.isPinned, state.pinnedNote);

  if (editorEl.value !== pad.text) putText(pad.text, null);
  if (document.activeElement !== titleEl) titleEl.value = pad.title;
  markSaved(pad.updatedAt);
  updateLastAuthor(pad.lastAuthor, pad.lastAuthorColor, pad.lastChangeSummary);

  if (hadLocal && reason === 'conflict') {
    toast('Someone else edited this first — your last change was replaced.', 'warn');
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
    if (state.padId) {
      ws.send(JSON.stringify({
        t: 'join',
        padId: state.padId,
        username: state.username,
        userColor: state.userColor,
      }));
    }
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

  ws.onerror = () => {};
}

function scheduleReconnect() {
  attempts += 1;
  if (attempts >= 2) startPolling();
  else setConn('reconnecting');

  const delay = Math.min(10000, 500 * 2 ** (attempts - 1));
  reconnectTimer = setTimeout(connect, delay);
}

function handleMessage(msg) {
  if (msg.t === 'hello') {
    if (msg.limits?.maxLines) limits.maxLines = msg.limits.maxLines;
    if (msg.limits?.maxChars) limits.maxChars = msg.limits.maxChars;
    if (typeof msg.online === 'number') {
      updateGlobalOnlineCount(msg.online);
      loadPadStats();
    }
    updateMeta();
    return;
  }

  if (msg.t === 'presence_global') {
    if (typeof msg.online === 'number') {
      updateGlobalOnlineCount(msg.online);
      loadPadStats();
    }
    return;
  }

  if (msg.padId && msg.padId !== state.padId) return;

  switch (msg.t) {
    case 'state':
      state.viewers = msg.viewers ?? state.viewers;
      if (msg.users) renderCollaborators(msg.users);
      adoptServer(msg.pad, msg.reason);
      setConn('live');
      break;

    case 'ack':
      state.version = msg.version;
      state.shadow = state.inflight ?? state.shadow;
      state.inflight = null;
      markSaved(msg.updatedAt);
      if (msg.lastAuthor) updateLastAuthor(msg.lastAuthor, msg.lastAuthorColor, 'Saved');
      if (editorEl.value !== state.shadow) sendEdit();
      else maybeResync();
      break;

    case 'edit':
      updateLastAuthor(msg.username, msg.userColor, msg.changeSummary);
      if (state.inflight !== null || editorEl.value !== state.shadow) {
        state.stale = true;
        break;
      }
      state.shadow = applyRange(state.shadow, msg);
      state.version = msg.version;
      putText(state.shadow, msg);
      markSaved(msg.updatedAt);
      break;

    case 'typing':
      showTypingIndicator(msg.username, msg.userColor, msg.line);
      break;

    case 'presence':
      state.viewers = msg.viewers;
      if (msg.users) renderCollaborators(msg.users);
      if (socketReady()) setConn('live');
      break;

    case 'title':
    case 'color':
    case 'meta':
      if (msg.title && document.activeElement !== titleEl) titleEl.value = msg.title;
      if (msg.color) {
        state.color = msg.color;
        updatePadColorBadge(msg.color);
      }
      if (msg.isPinned !== undefined) {
        state.isPinned = Boolean(msg.isPinned);
      }
      if (msg.pinnedNote !== undefined) {
        state.pinnedNote = msg.pinnedNote || '';
      }
      updatePinUI(state.isPinned, state.pinnedNote);
      if (msg.lastAuthor) updateLastAuthor(msg.lastAuthor, msg.lastAuthorColor, 'Updated settings');
      if (msg.version) state.version = msg.version;
      loadList();
      break;

    case 'limit':
      toast(msg.message, 'error');
      break;

    case 'deleted':
      toast('This pad was deleted by someone else.', 'warn');
      closePad();
      loadList();
      break;

    case 'error':
      toast(msg.message, 'error');
      break;

    default:
      break;
  }
}

/* ------------------------------------------------------------------ sending */

let sendTimer = null;

function requestResync() {
  if (!socketReady() || !state.padId) return;
  state.stale = false;
  ws.send(JSON.stringify({
    t: 'join',
    padId: state.padId,
    username: state.username,
    userColor: state.userColor,
  }));
}

function maybeResync() {
  if (state.stale && state.inflight === null && editorEl.value === state.shadow) requestResync();
}

function sendEdit() {
  if (state.mode !== 'ws' || !socketReady() || !state.padId) return;
  if (state.inflight !== null) return;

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
    username: state.username,
    userColor: state.userColor,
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
        body: JSON.stringify({
          text,
          version: state.version,
          author: state.username,
          userColor: state.userColor,
        }),
      });
      const body = await res.json();
      state.inflight = null;

      if (res.ok) {
        state.version = body.version;
        state.shadow = text;
        markSaved(body.updatedAt);
        updateLastAuthor(body.lastAuthor, body.lastAuthorColor, body.lastChangeSummary);
      } else if (res.status === 409) {
        adoptServer(body.pad, 'conflict');
      } else if (res.status === 413) {
        toast(body.error, 'error');
        if (body.pad) adoptServer(body.pad, 'limit');
      } else if (res.status === 404) {
        closePad();
        loadList();
      } else {
        toast(body.error || 'Could not save.', 'error');
      }
    } else {
      const res = await fetch(`/api/pads/${state.padId}`);
      if (res.status === 404) {
        toast('This pad was deleted.', 'warn');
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
    pads = data.pads || [];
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

  let localPins = [];
  try {
    localPins = JSON.parse(localStorage.getItem('fv_pinned_pads') || '[]');
  } catch {}

  pads.forEach((p) => {
    p.isPinned = Boolean(p.isPinned || localPins.includes(p.id));
  });

  // Sort pinned pads strictly first, then by date
  pads.sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    return new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0);
  });

  listEl.innerHTML = pads.map((pad) => {
    const colorHex = PAD_COLOR_HEX[pad.color] || '#3b82f6';
    const colorName = pad.color || 'blue';
    const isPinned = Boolean(pad.isPinned);
    return `
    <li>
      <div class="pad-item-wrap${pad.id === state.padId ? ' active' : ''}${isPinned ? ' is-pinned' : ''}">
        <button class="pad-item${pad.id === state.padId ? ' active' : ''}" data-id="${pad.id}" style="--pad-color: ${colorHex}">
          <div class="pad-item-header">
            <span class="pad-color-dot" style="background-color: ${colorHex}" title="Tag: ${colorName}"></span>
            <span class="pad-item-title">${escapeHtml(pad.title)}</span>
            ${isPinned ? '<span class="pad-pin-badge" title="Pinned to top">📌</span>' : ''}
          </div>
          <span class="pad-item-meta">${pad.lines.toLocaleString()} lines · ${timeAgo(pad.updatedAt)}</span>
        </button>
        <button class="pad-item-pin-btn${isPinned ? ' active' : ''}" data-pin-id="${pad.id}" title="${isPinned ? 'Unpin from top' : 'Pin to top'}">${isPinned ? '📍' : '📌'}</button>
      </div>
    </li>`;
  }).join('');

  loadPadStats();
}

async function loadPadStats() {
  try {
    const res = await fetch('/api/pads/stats');
    const { count, online } = await res.json();
    if (typeof online === 'number') updateGlobalOnlineCount(online);
    const padStr = count ? `${count} pad${count === 1 ? '' : 's'}` : '';
    const onlineCount = typeof online === 'number' ? online : (typeof currentOnlineCount !== 'undefined' ? currentOnlineCount : 1);
    const onlineStr = onlineCount ? ` · 🟢 ${onlineCount} online` : '';
    padStatsEl.textContent = `${padStr}${onlineStr}`;
  } catch { /* decorative */ }
}

/* ------------------------------------------------------------ pad selection & pinning */

async function togglePinPad(padId) {
  const targetId = padId || state.padId;
  if (!targetId) return;

  let localPins = [];
  try {
    localPins = JSON.parse(localStorage.getItem('fv_pinned_pads') || '[]');
  } catch {}

  const isCurrentlyPinned = localPins.includes(targetId) || (targetId === state.padId && state.isPinned);
  const nextPinned = !isCurrentlyPinned;

  if (nextPinned) {
    if (!localPins.includes(targetId)) localPins.push(targetId);
  } else {
    localPins = localPins.filter((id) => id !== targetId);
  }
  localStorage.setItem('fv_pinned_pads', JSON.stringify(localPins));

  if (targetId === state.padId) {
    state.isPinned = nextPinned;
    updatePinUI(nextPinned, state.pinnedNote);
  }

  // Sync with server via WS or PUT
  if (socketReady() && targetId === state.padId) {
    ws.send(JSON.stringify({
      t: 'meta',
      padId: targetId,
      isPinned: nextPinned,
      username: state.username,
      userColor: state.userColor,
    }));
  } else {
    try {
      await fetch(`/api/pads/${targetId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isPinned: nextPinned,
          author: state.username,
          userColor: state.userColor,
        }),
      });
    } catch {}
  }

  loadList();
  toast(nextPinned ? 'Pad pinned to top 📌' : 'Pad unpinned', 'info');
}

async function editPinnedNote() {
  if (!state.padId) return;
  const currentNote = state.pinnedNote || '';
  const newNote = prompt('Enter a pinned note or team discussion memo for this pad:', currentNote);
  if (newNote === null) return; // cancelled

  const cleanNote = newNote.trim();
  state.pinnedNote = cleanNote;
  updatePinUI(state.isPinned, cleanNote);

  if (socketReady()) {
    ws.send(JSON.stringify({
      t: 'meta',
      padId: state.padId,
      pinnedNote: cleanNote,
      username: state.username,
      userColor: state.userColor,
    }));
  } else {
    try {
      await fetch(`/api/pads/${state.padId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pinnedNote: cleanNote,
          author: state.username,
          userColor: state.userColor,
        }),
      });
    } catch {}
  }
  toast(cleanNote ? 'Pinned note saved 📌' : 'Pinned note cleared', 'success');
}

async function openPad(id) {
  if (state.padId === id) return;

  state.padId = id;
  state.version = 0;
  state.shadow = '';
  state.inflight = null;
  state.viewers = 0;
  state.isFormatted = false;
  if (location.hash.slice(1) !== id) location.hash = id;

  mainEl.hidden = false;
  placeholderEl.hidden = true;
  editorEl.value = '';
  updateMeta();
  setConn(socketReady() ? 'live' : 'connecting');

  try {
    const res = await fetch(`/api/pads/${id}`);
    const pad = await res.json();
    if (!res.ok) throw new Error(pad.error || 'Could not open pad.');
    if (state.padId !== id) return;
    titleEl.value = pad.title;
    if (pad.color) {
      state.color = pad.color;
      updatePadColorBadge(pad.color);
    }
    adoptServer(pad, 'open');
  } catch (err) {
    toast(err.message, 'error');
  }

  if (socketReady()) {
    ws.send(JSON.stringify({
      t: 'join',
      padId: id,
      username: state.username,
      userColor: state.userColor,
    }));
  }
  loadList();
}

function closePad() {
  state.padId = null;
  state.inflight = null;
  state.shadow = '';
  state.roomUsers = [];
  state.isPinned = false;
  state.pinnedNote = '';
  if (collaboratorsStrip) collaboratorsStrip.innerHTML = '';
  if (typingIndicatorBar) typingIndicatorBar.hidden = true;
  if (lastAuthorPill) lastAuthorPill.innerHTML = '';
  updatePinUI(false, '');
  mainEl.hidden = true;
  placeholderEl.hidden = false;
  if (location.hash) location.hash = '';
}

async function createPad() {
  try {
    const res = await fetch('/api/pads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Untitled',
        text: '',
        author: state.username,
        userColor: state.userColor,
      }),
    });
    const pad = await res.json();
    if (!res.ok) throw new Error(pad.error || 'Could not create pad.');
    await loadList();
    await openPad(pad.id);
    titleEl.focus();
    titleEl.select();
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ------------------------------------------------ Smart Paste & Formatting */

function handleSmartPaste(e) {
  const clipboardText = (e.clipboardData || window.clipboardData)?.getData('text');
  if (!clipboardText) return;

  const detected = window.CodeTools ? CodeTools.detectLanguage(clipboardText) : { language: 'text', isJson: false };

  // Case 1: Valid JSON
  if (detected.isJson) {
    e.preventDefault();
    const result = CodeTools.formatJson(clipboardText, 2);
    const textToInsert = result.success ? result.text : clipboardText;

    insertTextAtSelection(textToInsert);
    state.isFormatted = result.success;
    state.activeLanguage = 'json';

    if (langSelect) langSelect.value = 'json';
    state.languageMode = 'json';

    updateMeta();
    scheduleSend();

    if (result.success) {
      toast('JSON detected • Formatted cleanly', 'success');
    }
    return;
  }

  // Case 2: Code detected (JS, TS, SQL, HTML, CSS, Python, etc.)
  if (detected.language !== 'text' && window.CodeTools) {
    state.activeLanguage = detected.language;
    if (state.languageMode === 'auto') {
      updateLanguageBadge(detected.language);
    }
    toast(`${detected.label} detected`, 'info');
  }
}

function insertTextAtSelection(text) {
  const start = editorEl.selectionStart;
  const end = editorEl.selectionEnd;
  const val = editorEl.value;

  const nextVal = val.slice(0, start) + text + val.slice(end);
  const problem = limitProblem(nextVal);
  if (problem) {
    toast(problem, 'error');
    return;
  }

  editorEl.value = nextVal;
  state.lastGood = nextVal;
  editorEl.selectionStart = editorEl.selectionEnd = start + text.length;
}

function formatDocument() {
  if (!window.CodeTools) return;
  const text = editorEl.value;
  if (!text.trim()) return;

  const lang = getEffectiveLanguage(text);
  const result = CodeTools.formatCode(text, lang);

  if (result.success && result.text !== text) {
    state.isFormatted = true;
    putText(result.text, null);
    scheduleSend();
    toast(`Formatted ${lang.toUpperCase()}`, 'success');
  } else if (!result.success) {
    toast('Unable to format automatically — original content preserved.', 'warn');
  } else {
    toast('Already formatted.', 'info');
  }
}

function minifyDocument() {
  if (!window.CodeTools) return;
  const text = editorEl.value;
  if (!text.trim()) return;

  const result = CodeTools.minifyJson(text);
  if (result.success) {
    state.isFormatted = false;
    putText(result.text, null);
    scheduleSend();
    toast('Minified JSON', 'success');
  } else {
    toast('Unable to minify invalid JSON — original content preserved.', 'warn');
  }
}

/* ------------------------------------------------ Search & Find Overlay */

function toggleSearchBar(show) {
  const visible = show !== undefined ? show : searchBar.hidden;
  searchBar.hidden = !visible;
  if (visible) {
    findInput.focus();
    findInput.select();
    performFind(false);
  } else {
    editorEl.focus();
    clearFindHighlights();
  }
}

function performFind(focusEditor = false) {
  const query = findInput.value;
  if (!query) {
    findCount.textContent = '0 of 0';
    state.findMatches = [];
    state.currentFindIndex = -1;
    return;
  }

  const text = editorEl.value;
  const flags = state.matchCase ? 'g' : 'gi';
  const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(escapedQuery, flags);

  const matches = [];
  let match;
  while ((match = regex.exec(text)) !== null) {
    matches.push({ start: match.index, end: match.index + match[0].length });
  }

  state.findMatches = matches;
  if (matches.length > 0) {
    if (state.currentFindIndex < 0 || state.currentFindIndex >= matches.length) {
      state.currentFindIndex = 0;
    }
    jumpToMatch(state.currentFindIndex, focusEditor);
  } else {
    state.currentFindIndex = -1;
    findCount.textContent = '0 of 0';
  }
}

function jumpToMatch(index, focusEditor = false) {
  if (index < 0 || index >= state.findMatches.length) return;
  state.currentFindIndex = index;
  const match = state.findMatches[index];

  if (focusEditor) {
    editorEl.focus();
  }
  editorEl.setSelectionRange(match.start, match.end);
  findCount.textContent = `${index + 1} of ${state.findMatches.length}`;
}

function findNext(focusEditor = false) {
  if (!state.findMatches.length) return;
  const next = (state.currentFindIndex + 1) % state.findMatches.length;
  jumpToMatch(next, focusEditor);
}

function findPrev(focusEditor = false) {
  if (!state.findMatches.length) return;
  const prev = (state.currentFindIndex - 1 + state.findMatches.length) % state.findMatches.length;
  jumpToMatch(prev, focusEditor);
}

function clearFindHighlights() {
  state.findMatches = [];
  state.currentFindIndex = -1;
}

/* ----------------------------------------------------------- Revision History & Audit */

async function openHistoryModal() {
  if (!state.padId) {
    toast('Select a pad first to view history.', 'info');
    return;
  }
  if (modalHistory) modalHistory.hidden = false;
  if (historyPadName) historyPadName.textContent = titleEl.value || 'Untitled';
  if (historyTimelineList) historyTimelineList.innerHTML = '<li class="muted-text" style="padding:16px; text-align:center;">Loading revisions…</li>';
  if (historySnapshotView) historySnapshotView.textContent = 'Select a revision on the left to inspect and restore.';
  if (historyPreviewActions) historyPreviewActions.hidden = true;
  if (historyPreviewMeta) historyPreviewMeta.innerHTML = '<span>Select a version to inspect</span>';
  state.selectedRevision = null;

  try {
    const res = await fetch(`/api/pads/${state.padId}/history`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load revision history.');

    state.historyRevisions = data.revisions || [];
    if (historyCount) historyCount.textContent = state.historyRevisions.length;
    renderHistoryTimeline();
    if (state.historyRevisions.length > 0) {
      selectHistoryRevision(state.historyRevisions[0]);
    }
  } catch (err) {
    if (historyTimelineList) {
      historyTimelineList.innerHTML = `<li class="text-danger" style="padding:16px;">${escapeHtml(err.message)}</li>`;
    }
  }
}

function closeHistoryModal() {
  if (modalHistory) modalHistory.hidden = true;
}

function renderHistoryTimeline() {
  if (!historyTimelineList) return;
  if (!state.historyRevisions.length) {
    historyTimelineList.innerHTML = '<li class="muted-text" style="padding:16px; text-align:center;">No recorded revisions yet. Changes are snapshotted automatically.</li>';
    return;
  }

  historyTimelineList.innerHTML = state.historyRevisions.map((rev) => {
    const isSelected = state.selectedRevision && state.selectedRevision.version === rev.version;
    const authorColor = rev.userColor || '#3b82f6';
    return `
      <li class="history-timeline-item${isSelected ? ' active' : ''}" data-version="${rev.version}">
        <div class="history-item-top">
          <span class="history-version-badge">v${rev.version}</span>
          <span class="history-item-author">
            <span class="avatar-dot" style="background-color: ${authorColor}"></span>
            <span>${escapeHtml(rev.author)}</span>
          </span>
        </div>
        <div class="history-item-summary">${escapeHtml(rev.summary || `Version ${rev.version}`)}</div>
        <div class="history-item-meta">
          <span>${timeAgo(rev.createdAt)}</span>
          <span>${rev.lines.toLocaleString()} lines · ${formatBytes(rev.chars || 0)}</span>
        </div>
      </li>
    `;
  }).join('');
}

function selectHistoryRevision(rev) {
  state.selectedRevision = rev;
  renderHistoryTimeline();

  if (historySnapshotView) {
    historySnapshotView.textContent = rev.text || '';
  }
  if (historyPreviewMeta) {
    const authorColor = rev.userColor || '#3b82f6';
    historyPreviewMeta.innerHTML = `
      <span class="history-version-badge">v${rev.version}</span>
      <span class="history-item-author">
        <span class="avatar-dot" style="background-color: ${authorColor}"></span>
        <span>${escapeHtml(rev.author)}</span>
      </span>
      <span class="muted-text">· ${timeAgo(rev.createdAt)}</span>
    `;
  }
  if (historyPreviewActions) {
    historyPreviewActions.hidden = false;
  }
}

async function restoreSelectedVersion() {
  if (!state.padId || !state.selectedRevision) return;
  const ver = state.selectedRevision.version;
  const ok = await showConfirmModal({
    title: `Restore Version ${ver}?`,
    message: `Are you sure you want to revert this pad to Version ${ver} by ${state.selectedRevision.author}? The current text will be updated and recorded as a new revision for all collaborators.`,
    confirmText: `Restore v${ver}`,
  });
  if (!ok) return;

  try {
    const res = await fetch(`/api/pads/${state.padId}/history/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        version: ver,
        username: state.username,
        userColor: state.userColor,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Restore failed.');

    toast(`Pad successfully restored to Version ${ver}!`, 'success');
    closeHistoryModal();
    adoptServer(data.pad, 'restore');
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function copyHistorySnapshot() {
  if (!state.selectedRevision) return;
  await copyToClipboard(state.selectedRevision.text || '', `Copied snapshot (v${state.selectedRevision.version}) to clipboard!`);
}

/* ------------------------------------------------------------------ events */

editorEl.addEventListener('paste', (e) => {
  handleSmartPaste(e);
});

editorEl.addEventListener('input', () => {
  state.isFormatted = false;
  const problem = limitProblem(editorEl.value);
  if (problem) {
    editorEl.value = state.lastGood;
    const caret = Math.min(state.lastSel, state.lastGood.length);
    editorEl.selectionStart = caret;
    editorEl.selectionEnd = caret;
    updateMeta();
    toast(problem, 'error');
    return;
  }

  state.lastGood = editorEl.value;
  state.lastSel = editorEl.selectionStart;
  updateMeta();
  sendTypingSignal();
  scheduleSend();
});

editorEl.addEventListener('beforeinput', () => {
  state.lastSel = editorEl.selectionStart;
});

editorEl.addEventListener('scroll', syncHighlightScroll);

// Cursor movement tracking
['keyup', 'click', 'select'].forEach((evt) => {
  editorEl.addEventListener(evt, updateCursorPos);
});

// Tab indentation and keyboard shortcuts inside editor
editorEl.addEventListener('keydown', (e) => {
  // Tab key: indent 2 spaces
  if (e.key === 'Tab' && !e.shiftKey) {
    e.preventDefault();
    const { selectionStart: s, selectionEnd: end, value } = editorEl;
    editorEl.value = `${value.slice(0, s)}  ${value.slice(end)}`;
    editorEl.selectionStart = editorEl.selectionEnd = s + 2;
    editorEl.dispatchEvent(new Event('input'));
    return;
  }

  // Shift + Tab: unindent
  if (e.key === 'Tab' && e.shiftKey) {
    e.preventDefault();
    const { selectionStart: s, selectionEnd: end, value } = editorEl;
    if (value.slice(s - 2, s) === '  ') {
      editorEl.value = `${value.slice(0, s - 2)}${value.slice(end)}`;
      editorEl.selectionStart = editorEl.selectionEnd = s - 2;
      editorEl.dispatchEvent(new Event('input'));
    }
    return;
  }
});

// Global Keyboard Shortcuts
window.addEventListener('keydown', (e) => {
  // Ctrl/Cmd + S -> Save feedback
  if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
    e.preventDefault();
    if (state.padId) {
      sendEdit();
      toast('Saved to database', 'success');
    }
    return;
  }

  // Shift + Alt + F -> Format
  if (e.shiftKey && e.altKey && (e.key === 'f' || e.key === 'F')) {
    e.preventDefault();
    formatDocument();
    return;
  }

  // Ctrl/Cmd + F -> Search
  if ((e.ctrlKey || e.metaKey) && (e.key === 'f' || e.key === 'F')) {
    e.preventDefault();
    toggleSearchBar(true);
    return;
  }

  // Esc -> Close search / modals / exit fullscreen
  if (e.key === 'Escape') {
    if (!searchBar.hidden) {
      toggleSearchBar(false);
    } else if (modalHistory && !modalHistory.hidden) {
      closeHistoryModal();
    } else if (modalUserProfile && !modalUserProfile.hidden) {
      closeUserProfileModal();
    } else if (state.isFullscreen) {
      toggleFullscreen(false);
    }
  }
});

// Title input handler
let titleTimer = null;
titleEl.addEventListener('input', () => {
  clearTimeout(titleTimer);
  titleTimer = setTimeout(async () => {
    if (!state.padId) return;
    const title = titleEl.value.trim() || 'Untitled';

    if (socketReady()) {
      ws.send(JSON.stringify({
        t: 'title',
        padId: state.padId,
        title,
        username: state.username,
        userColor: state.userColor,
      }));
    } else {
      try {
        await fetch(`/api/pads/${state.padId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            author: state.username,
            userColor: state.userColor,
          }),
        });
      } catch {}
    }
    loadList();
    updateDownloadLink(state.activeLanguage);
  }, 400);
});

listEl.addEventListener('click', (e) => {
  const pinBtn = e.target.closest('[data-pin-id]');
  if (pinBtn) {
    e.stopPropagation();
    togglePinPad(pinBtn.dataset.pinId);
    return;
  }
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

// Pad Pinning & Pinned Note Listeners
pinPadBtn?.addEventListener('click', () => togglePinPad());
btnEditPinnedNote?.addEventListener('click', editPinnedNote);
pinnedNoteContent?.addEventListener('click', editPinnedNote);

// Listen to global username updates from shared.js
window.addEventListener('fv_user_updated', (e) => {
  if (e.detail?.username) {
    state.username = e.detail.username;
    state.userColor = e.detail.userColor || '#3b82f6';
    updateUserProfileUI();
    if (socketReady()) {
      ws.send(JSON.stringify({
        t: 'profile',
        username: state.username,
        userColor: state.userColor,
      }));
    }
  }
});

// Pad Color Picker Dropdown Events
padColorBadgeBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (padColorDropdown) padColorDropdown.hidden = !padColorDropdown.hidden;
});

document.addEventListener('click', (e) => {
  if (!e.target.closest('.pad-color-picker-wrap')) {
    if (padColorDropdown) padColorDropdown.hidden = true;
  }
});

padColorDropdown?.addEventListener('click', async (e) => {
  const opt = e.target.closest('.color-dot-opt');
  if (!opt || !state.padId) return;
  const newColor = opt.dataset.color;
  if (padColorDropdown) padColorDropdown.hidden = true;
  if (!newColor || newColor === state.color) return;

  state.color = newColor;
  updatePadColorBadge(newColor);

  if (socketReady()) {
    ws.send(JSON.stringify({
      t: 'color',
      padId: state.padId,
      color: newColor,
      username: state.username,
      userColor: state.userColor,
    }));
  } else {
    try {
      await fetch(`/api/pads/${state.padId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          color: newColor,
          author: state.username,
          userColor: state.userColor,
        }),
      });
    } catch {}
  }
  loadList();
  toast(`Pad color set to ${newColor}`, 'success');
});

// User Profile Event Listeners
userProfileBadge?.addEventListener('click', openUserProfileModal);
btnProfileClose?.addEventListener('click', closeUserProfileModal);
btnProfileSave?.addEventListener('click', saveUserProfile);
modalUserProfile?.addEventListener('click', (e) => {
  if (e.target === modalUserProfile) closeUserProfileModal();
});

inputDisplayName?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    saveUserProfile();
  }
});

userColorPalette?.addEventListener('click', (e) => {
  const dot = e.target.closest('.color-dot-opt');
  if (!dot) return;
  userColorPalette.querySelectorAll('.color-dot-opt').forEach((d) => d.classList.remove('active'));
  dot.classList.add('active');
});

// Revision History Event Listeners
historyBtn?.addEventListener('click', openHistoryModal);
btnHistoryClose?.addEventListener('click', closeHistoryModal);
modalHistory?.addEventListener('click', (e) => {
  if (e.target === modalHistory) closeHistoryModal();
});

historyTimelineList?.addEventListener('click', (e) => {
  const item = e.target.closest('.history-timeline-item');
  if (!item) return;
  const version = Number(item.dataset.version);
  const rev = state.historyRevisions.find((r) => r.version === version);
  if (rev) selectHistoryRevision(rev);
});

btnCopyHistorySnapshot?.addEventListener('click', copyHistorySnapshot);
btnRestoreVersion?.addEventListener('click', restoreSelectedVersion);

// Copy action
copyPadBtn.addEventListener('click', async () => {
  await copyToClipboard(editorEl.value, 'Copied pad text to clipboard!');
});

// Delete action
deletePadBtn.addEventListener('click', async () => {
  if (!state.padId) return;
  const name = titleEl.value || 'this pad';
  const ok = await showConfirmModal({
    title: 'Delete Shared Pad',
    message: `Are you sure you want to permanently delete "${name}"? This removes it from the database for everyone.`,
    confirmText: 'Delete Pad',
    danger: true,
  });
  if (!ok) return;

  try {
    const res = await fetch(`/api/pads/${state.padId}`, { method: 'DELETE' });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || 'Delete failed.');
    toast(`Deleted "${name}".`, 'info');
    closePad();
    loadList();
    refreshStorage();
  } catch (err) {
    toast(err.message, 'error');
  }
});

// Clear pad action
clearPadBtn?.addEventListener('click', async () => {
  if (!editorEl.value) return;
  const ok = await showConfirmModal({
    title: 'Clear Pad Content',
    message: 'Are you sure you want to clear all text in this pad?',
    confirmText: 'Clear Text',
    danger: true,
  });
  if (!ok) return;
  editorEl.value = '';
  editorEl.dispatchEvent(new Event('input'));
  toast('Pad cleared', 'info');
});

// Word wrap toggle
wrapToggleBtn?.addEventListener('click', () => {
  state.isWrapped = !state.isWrapped;
  editorEl.setAttribute('wrap', state.isWrapped ? 'soft' : 'off');
  editorEl.classList.toggle('wrap', state.isWrapped);
  highlightEl.classList.toggle('wrap', state.isWrapped);
  wrapToggleBtn.textContent = state.isWrapped ? 'Wrap: On' : 'Wrap: Off';
  wrapToggleBtn.classList.toggle('active', state.isWrapped);
  syncHighlightScroll();
});

// Fullscreen toggle
function toggleFullscreen(force) {
  state.isFullscreen = force !== undefined ? force : !state.isFullscreen;
  const container = document.getElementById('editor-container');
  container.classList.toggle('fullscreen', state.isFullscreen);
  fullscreenBtn.textContent = state.isFullscreen ? 'Exit Fullscreen' : '⛶ Fullscreen';
  fullscreenBtn.classList.toggle('active', state.isFullscreen);
}

fullscreenBtn?.addEventListener('click', () => toggleFullscreen());

// Format button
formatBtn?.addEventListener('click', formatDocument);

// Minify button
minifyBtn?.addEventListener('click', minifyDocument);

// Language select dropdown change
langSelect?.addEventListener('change', () => {
  state.languageMode = langSelect.value;
  renderHighlight();
});

// Search bar events
searchToggleBtn?.addEventListener('click', () => toggleSearchBar());
findCloseBtn?.addEventListener('click', () => toggleSearchBar(false));

findInput?.addEventListener('input', () => performFind(false));
findInput?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    if (e.shiftKey) findPrev(false);
    else findNext(false);
  }
});

findNextBtn?.addEventListener('click', () => findNext(false));
findPrevBtn?.addEventListener('click', () => findPrev(false));

findCaseBtn?.addEventListener('click', () => {
  state.matchCase = !state.matchCase;
  findCaseBtn.classList.toggle('active', state.matchCase);
  performFind(false);
});

window.addEventListener('hashchange', () => {
  const id = location.hash.slice(1);
  if (id && id !== state.padId) openPad(id);
  else if (!id) closePad();
});

/* --------------------------------------------------------------- start-up */

async function init() {
  initUserProfile();

  try {
    const res = await fetch('/api/config');
    const cfg = await res.json();
    if (cfg.maxPadLines) limits.maxLines = cfg.maxPadLines;
    if (cfg.maxPadChars) limits.maxChars = cfg.maxPadChars;
  } catch {}

  updateMeta();
  await loadList();

  const hashId = location.hash.slice(1);
  if (hashId) openPad(hashId);

  connect();

  pingTimer = setInterval(() => {
    if (socketReady()) ws.send(JSON.stringify({ t: 'ping' }));
  }, 25000);

  setInterval(maybeResync, 3000);
  setInterval(() => { if (!document.hidden) loadList(); }, 15000);
}

window.addEventListener('beforeunload', () => {
  clearInterval(pingTimer);
});

init();
