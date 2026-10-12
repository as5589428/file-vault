/*
 * Realtime hub for shared text/code pads with Live Multi-User Presence & History Tracking.
 *
 * A pad that somebody has open lives in memory here, and this module is the
 * only writer for it — the REST routes delegate through writePad() so a stray
 * PUT can never leave the in-memory copy stale. Edits are single-range
 * replacements gated on a version number: an edit built against a stale
 * version is refused and the client is resynced from the authoritative copy.
 *
 * Transport is a WebSocket on the same port as the HTTP server (path /ws).
 */

import { WebSocketServer } from 'ws';
import { config } from './config.js';
import { getPadsCollection, getPadHistoryCollection } from './db.js';
import {
  applyEdit,
  cleanTitle,
  cleanColor,
  getDeterministicColor,
  countLines,
  editRangeError,
  limitError,
  padObjectId,
  toPublicPad,
} from './pads.js';

const SAVE_DEBOUNCE_MS = 700;
const SAVE_MAX_DELAY_MS = 5000;
const HEARTBEAT_MS = 30000;

/** padId -> room. A room exists only while it has clients or unsaved edits. */
const rooms = new Map();
/** padId -> in-flight load promise, so simultaneous joins load once. */
const loading = new Map();

let wss;
let heartbeat;

function cleanUsername(name) {
  const s = String(name || '').replace(/[\r\n\t]+/g, ' ').trim();
  return s.slice(0, 32) || 'Anonymous';
}

function cleanUserColor(col) {
  return typeof col === 'string' && /^#[0-9a-f]{6}$/i.test(col) ? col : '#3b82f6';
}

function roomUsers(room) {
  const users = [];
  const seen = new Set();
  for (const client of room.clients) {
    const u = {
      username: client.username || 'Anonymous',
      userColor: client.userColor || '#3b82f6',
    };
    const key = `${u.username}-${u.userColor}`;
    if (!seen.has(key)) {
      seen.add(key);
      users.push(u);
    }
  }
  return users;
}

/* ------------------------------------------------------------------- rooms */

function roomState(room) {
  return {
    _id: room.id,
    title: room.title,
    color: room.color,
    text: room.text,
    version: room.version,
    lines: room.lines,
    chars: room.text.length,
    isPinned: Boolean(room.isPinned),
    pinnedNote: room.pinnedNote || '',
    lastAuthor: room.lastAuthor || 'Original Author',
    lastAuthorColor: room.lastAuthorColor || '#3b82f6',
    lastChangeSummary: room.lastChangeSummary || '',
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
  };
}

async function loadRoom(padIdStr) {
  const existing = rooms.get(padIdStr);
  if (existing) return existing;

  const pending = loading.get(padIdStr);
  if (pending) return pending;

  const promise = (async () => {
    const id = padObjectId(padIdStr);
    if (!id) return null;

    const doc = await getPadsCollection().findOne({ _id: id });
    if (!doc) return null;

    // Another caller may have finished loading while we awaited Mongo.
    const raced = rooms.get(padIdStr);
    if (raced) return raced;

    const room = {
      id,
      key: padIdStr,
      title: doc.title,
      color: doc.color || getDeterministicColor(padIdStr || doc.title || ''),
      text: doc.text || '',
      version: doc.version || 1,
      lines: countLines(doc.text || ''),
      isPinned: Boolean(doc.isPinned),
      pinnedNote: doc.pinnedNote || '',
      lastAuthor: doc.lastAuthor || 'Original Author',
      lastAuthorColor: doc.lastAuthorColor || '#3b82f6',
      lastChangeSummary: doc.lastChangeSummary || 'Initial setup',
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
      clients: new Set(),
      dirty: false,
      saving: false,
      saveTimer: null,
      lastSaved: null,
    };
    rooms.set(padIdStr, room);
    return room;
  })().finally(() => loading.delete(padIdStr));

  loading.set(padIdStr, promise);
  return promise;
}

/** Drop a room once nobody holds it open and nothing is left to write. */
function releaseRoom(room) {
  if (room.clients.size === 0 && !room.dirty && !room.saving) {
    if (room.saveTimer) clearTimeout(room.saveTimer);
    rooms.delete(room.key);
  }
}

/* -------------------------------------------------------------- persistence */

async function saveRoom(room) {
  if (room.saving || !room.dirty) return;
  room.saving = true;
  room.dirty = false;
  if (room.saveTimer) {
    clearTimeout(room.saveTimer);
    room.saveTimer = null;
  }

  const snapshot = {
    text: room.text,
    title: room.title,
    color: room.color,
    version: room.version,
    isPinned: Boolean(room.isPinned),
    pinnedNote: room.pinnedNote || '',
    lastAuthor: room.lastAuthor || 'Anonymous',
    lastAuthorColor: room.lastAuthorColor || '#3b82f6',
    lastChangeSummary: room.lastChangeSummary || `Version ${room.version}`,
    updatedAt: room.updatedAt,
  };

  try {
    await getPadsCollection().updateOne(
      { _id: room.id },
      {
        $set: {
          text: snapshot.text,
          title: snapshot.title,
          color: snapshot.color,
          version: snapshot.version,
          lines: countLines(snapshot.text),
          chars: snapshot.text.length,
          isPinned: snapshot.isPinned,
          pinnedNote: snapshot.pinnedNote,
          lastAuthor: snapshot.lastAuthor,
          lastAuthorColor: snapshot.lastAuthorColor,
          lastChangeSummary: snapshot.lastChangeSummary,
          updatedAt: snapshot.updatedAt,
        },
      },
    );

    // Record revision in pad_history
    await getPadHistoryCollection().updateOne(
      { padId: room.id, version: snapshot.version },
      {
        $setOnInsert: {
          padId: room.id,
          version: snapshot.version,
          author: snapshot.lastAuthor,
          userColor: snapshot.lastAuthorColor,
          summary: snapshot.lastChangeSummary,
          title: snapshot.title,
          text: snapshot.text,
          lines: countLines(snapshot.text),
          chars: snapshot.text.length,
          createdAt: snapshot.updatedAt || new Date(),
        }
      },
      { upsert: true }
    );

    room.lastSaved = new Date();
  } catch (err) {
    room.dirty = true;
    console.error('[pads] save failed', err.message);
  } finally {
    room.saving = false;
    if (room.dirty) scheduleSave(room);
    else releaseRoom(room);
  }
}

function scheduleSave(room) {
  room.dirty = true;
  if (room.saveTimer) return;

  const waited = room.lastSaved ? Date.now() - room.lastSaved.getTime() : SAVE_MAX_DELAY_MS;
  const delay = waited >= SAVE_MAX_DELAY_MS ? 0 : SAVE_DEBOUNCE_MS;

  room.saveTimer = setTimeout(() => {
    room.saveTimer = null;
    saveRoom(room);
  }, delay);
}

/* -------------------------------------------------------------- broadcasting */

function send(ws, payload) {
  if (ws.readyState === 1) {
    try {
      ws.send(JSON.stringify(payload));
    } catch { /* socket closing */ }
  }
}

function broadcast(room, payload, except) {
  for (const client of room.clients) {
    if (client !== except) send(client, payload);
  }
}

function broadcastPresence(room) {
  const users = roomUsers(room);
  broadcast(room, {
    t: 'presence',
    padId: room.key,
    viewers: room.clients.size,
    users,
  });
}

function sendState(ws, room, reason) {
  send(ws, {
    t: 'state',
    reason,
    pad: toPublicPad(roomState(room)),
    viewers: room.clients.size,
    users: roomUsers(room),
  });
}

/* ---------------------------------------------------------------- pad writes */

function applyToRoom(room, { edit, text, title, color, isPinned, pinnedNote, baseVersion, author, userColor }) {
  if (baseVersion !== undefined && baseVersion !== room.version) {
    return { ok: false, kind: 'conflict' };
  }

  let nextText = room.text;
  if (edit) {
    const rangeError = editRangeError(room.text, edit);
    if (rangeError) return { ok: false, kind: 'invalid', error: rangeError };
    nextText = applyEdit(room.text, edit);
  } else if (typeof text === 'string') {
    nextText = text;
  }

  if (nextText !== room.text) {
    const overLimit = limitError(nextText);
    if (overLimit) return { ok: false, kind: 'limit', error: overLimit };
  }

  const nextTitle = title === undefined ? room.title : cleanTitle(title);
  const nextColor = color === undefined ? room.color : (cleanColor(color) || room.color);
  const nextPinned = isPinned === undefined ? room.isPinned : Boolean(isPinned);
  const nextPinnedNote = pinnedNote === undefined ? room.pinnedNote : String(pinnedNote || '').slice(0, 1000);

  const textChanged = nextText !== room.text;
  const titleChanged = nextTitle !== room.title;
  const colorChanged = nextColor !== room.color;
  const pinnedChanged = isPinned !== undefined && nextPinned !== room.isPinned;
  const pinnedNoteChanged = pinnedNote !== undefined && nextPinnedNote !== room.pinnedNote;

  if (!textChanged && !titleChanged && !colorChanged && !pinnedChanged && !pinnedNoteChanged) {
    return { ok: true, changed: false };
  }

  room.text = nextText;
  room.title = nextTitle;
  room.color = nextColor;
  room.isPinned = nextPinned;
  room.pinnedNote = nextPinnedNote;
  room.lines = countLines(nextText);
  room.version += 1;
  room.updatedAt = new Date();

  if (author) {
    room.lastAuthor = author;
    room.lastAuthorColor = userColor || '#3b82f6';
    if (edit) {
      if (edit.inserted && edit.removed) {
        room.lastChangeSummary = `Replaced ${edit.removed} chars with ${edit.inserted.length} chars`;
      } else if (edit.inserted) {
        room.lastChangeSummary = `Inserted ${edit.inserted.length} chars`;
      } else if (edit.removed) {
        room.lastChangeSummary = `Deleted ${edit.removed} chars`;
      }
    } else if (textChanged) {
      room.lastChangeSummary = 'Updated document text';
    } else if (titleChanged) {
      room.lastChangeSummary = `Renamed to "${nextTitle}"`;
    } else if (pinnedChanged) {
      room.lastChangeSummary = nextPinned ? 'Pinned pad to top 📌' : 'Unpinned pad';
    } else if (pinnedNoteChanged) {
      room.lastChangeSummary = 'Updated pinned pad note';
    }
  }

  scheduleSave(room);

  return { ok: true, changed: true, textChanged, titleChanged, colorChanged, pinnedChanged, pinnedNoteChanged };
}

export async function writePad(padIdStr, { text, title, color, isPinned, pinnedNote, baseVersion, author, userColor }) {
  const room = rooms.get(padIdStr) || (await loadRoom(padIdStr));
  if (!room) return { ok: false, kind: 'missing' };

  const result = applyToRoom(room, { text, title, color, isPinned, pinnedNote, baseVersion, author, userColor });
  if (!result.ok) {
    return { ...result, pad: toPublicPad(roomState(room)) };
  }

  const pad = toPublicPad(roomState(room));
  if (result.changed) {
    broadcast(room, {
      t: 'state',
      reason: 'external-write',
      pad,
      viewers: room.clients.size,
      users: roomUsers(room),
    });
  }
  releaseRoom(room);
  return { ok: true, pad };
}


export async function restorePadVersion(padIdStr, version, restoredBy = 'Anonymous', restoredByColor = '#3b82f6') {
  const room = rooms.get(padIdStr) || (await loadRoom(padIdStr));
  if (!room) return { ok: false, error: 'Pad not found.' };

  const id = padObjectId(padIdStr);
  const rev = await getPadHistoryCollection().findOne({ padId: id, version: Number(version) });
  if (!rev) return { ok: false, error: 'Version not found in history.' };

  const result = applyToRoom(room, {
    text: rev.text,
    title: rev.title || room.title,
    color: rev.color || room.color,
    author: `${restoredBy} (Restored v${version})`,
    userColor: restoredByColor,
  });

  if (!result.ok) return result;

  const pad = toPublicPad(roomState(room));
  broadcast(room, {
    t: 'state',
    reason: 'restored',
    pad,
    restoredVersion: version,
    restoredBy,
    viewers: room.clients.size,
    users: roomUsers(room),
  });
  releaseRoom(room);
  return { ok: true, pad, version: room.version };
}

export async function readPad(padIdStr) {
  const room = rooms.get(padIdStr);
  if (room) return toPublicPad(roomState(room));

  const id = padObjectId(padIdStr);
  if (!id) return null;
  const doc = await getPadsCollection().findOne({ _id: id });
  return doc ? toPublicPad(doc) : null;
}

export function notifyPadDeleted(padIdStr) {
  const room = rooms.get(padIdStr);
  if (!room) return;

  room.dirty = false;
  if (room.saveTimer) clearTimeout(room.saveTimer);
  broadcast(room, { t: 'deleted', padId: padIdStr });
  for (const client of room.clients) client.padId = null;
  room.clients.clear();
  rooms.delete(padIdStr);
}

/* ------------------------------------------------------------------ sockets */

function leaveRoom(ws) {
  if (!ws.padId) return;
  const room = rooms.get(ws.padId);
  ws.padId = null;
  if (!room) return;

  room.clients.delete(ws);
  broadcastPresence(room);
  if (room.clients.size === 0) {
    if (room.dirty) saveRoom(room);
    else releaseRoom(room);
  }
}

async function handleJoin(ws, msg) {
  leaveRoom(ws);

  const padIdStr = String(msg.padId || '');
  const room = await loadRoom(padIdStr);
  if (!room) return send(ws, { t: 'error', message: 'Pad not found.' });
  if (ws.readyState !== 1) return;

  ws.username = cleanUsername(msg.username);
  ws.userColor = cleanUserColor(msg.userColor);

  room.clients.add(ws);
  ws.padId = padIdStr;

  sendState(ws, room, 'join');
  broadcastPresence(room);
}

function handleEdit(ws, msg) {
  const room = rooms.get(ws.padId);
  if (!room || msg.padId !== ws.padId) {
    return send(ws, { t: 'error', message: 'Join a pad before editing it.' });
  }

  const author = cleanUsername(msg.username || ws.username);
  const userColor = cleanUserColor(msg.userColor || ws.userColor);
  ws.username = author;
  ws.userColor = userColor;

  const result = applyToRoom(room, {
    edit: { start: msg.start, removed: msg.removed, inserted: msg.inserted },
    baseVersion: msg.baseVersion,
    author,
    userColor,
  });

  if (!result.ok) {
    if (result.kind === 'limit') send(ws, { t: 'limit', message: result.error });
    else if (result.kind === 'invalid') send(ws, { t: 'error', message: result.error });
    return sendState(ws, room, result.kind);
  }

  send(ws, {
    t: 'ack',
    padId: room.key,
    version: room.version,
    lines: room.lines,
    chars: room.text.length,
    updatedAt: room.updatedAt,
    lastAuthor: author,
    lastAuthorColor: userColor,
  });

  if (result.textChanged) {
    broadcast(room, {
      t: 'edit',
      padId: room.key,
      version: room.version,
      start: msg.start,
      removed: msg.removed,
      inserted: msg.inserted,
      lines: room.lines,
      chars: room.text.length,
      updatedAt: room.updatedAt,
      username: author,
      userColor: userColor,
      changeSummary: room.lastChangeSummary,
    }, ws);
  }
}

function handleTyping(ws, msg) {
  const room = rooms.get(ws.padId);
  if (!room || msg.padId !== ws.padId) return;

  const username = cleanUsername(msg.username || ws.username);
  const userColor = cleanUserColor(msg.userColor || ws.userColor);

  broadcast(room, {
    t: 'typing',
    padId: room.key,
    username,
    userColor,
    line: typeof msg.line === 'number' ? msg.line : 1,
  }, ws);
}

function handleMeta(ws, msg) {
  const room = rooms.get(ws.padId);
  if (!room || msg.padId !== ws.padId) return;

  const author = cleanUsername(msg.username || ws.username);
  const userColor = cleanUserColor(msg.userColor || ws.userColor);

  const result = applyToRoom(room, {
    title: msg.title,
    color: msg.color,
    isPinned: msg.isPinned,
    pinnedNote: msg.pinnedNote,
    author,
    userColor,
  });
  if (result.ok && result.changed) {
    broadcast(room, {
      t: 'meta',
      padId: room.key,
      title: room.title,
      color: room.color,
      isPinned: room.isPinned,
      pinnedNote: room.pinnedNote,
      version: room.version,
      lastAuthor: author,
      lastAuthorColor: userColor,
    });
  }
}

function handleUserProfile(ws, msg) {
  ws.username = cleanUsername(msg.username);
  ws.userColor = cleanUserColor(msg.userColor);

  if (ws.padId) {
    const room = rooms.get(ws.padId);
    if (room) broadcastPresence(room);
  }
}

export function getOnlineCount() {
  return wss ? wss.clients.size : 0;
}

export function broadcastGlobalPresence() {
  if (!wss) return;
  const count = wss.clients.size;
  const payload = { t: 'presence_global', online: count };
  for (const client of wss.clients) {
    send(client, payload);
  }
}

export function attachRealtime(httpServer) {
  wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
    maxPayload: 4 * config.maxPadChars + 4096,
  });

  wss.on('connection', (ws) => {
    ws.padId = null;
    ws.username = 'Anonymous';
    ws.userColor = '#3b82f6';
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });

    send(ws, {
      t: 'hello',
      limits: { maxLines: config.maxPadLines, maxChars: config.maxPadChars },
      online: wss.clients.size,
    });
    broadcastGlobalPresence();

    ws.on('message', async (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return send(ws, { t: 'error', message: 'Expected JSON.' });
      }

      try {
        if (msg.t === 'join') await handleJoin(ws, msg);
        else if (msg.t === 'edit') handleEdit(ws, msg);
        else if (msg.t === 'typing') handleTyping(ws, msg);
        else if (msg.t === 'profile') handleUserProfile(ws, msg);
        else if (msg.t === 'title' || msg.t === 'color' || msg.t === 'meta') handleMeta(ws, msg);
        else if (msg.t === 'ping') send(ws, { t: 'pong' });
      } catch (err) {
        console.error('[pads] socket error', err.message);
        send(ws, { t: 'error', message: 'Server failed to apply that.' });
      }
    });

    ws.on('close', () => {
      leaveRoom(ws);
      broadcastGlobalPresence();
    });
    ws.on('error', () => {
      leaveRoom(ws);
      broadcastGlobalPresence();
    });
  });

  heartbeat = setInterval(() => {
    let dropped = false;
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        dropped = true;
        continue;
      }
      ws.isAlive = false;
      try { ws.ping(); } catch { dropped = true; }
    }
    if (dropped) broadcastGlobalPresence();
  }, HEARTBEAT_MS);
  heartbeat.unref?.();

  return wss;
}

export async function closeRealtime() {
  if (heartbeat) clearInterval(heartbeat);

  const pending = [...rooms.values()].filter((room) => room.dirty || room.saving);
  await Promise.all(pending.map((room) => saveRoom(room)));

  if (wss) {
    for (const ws of wss.clients) ws.close(1001, 'Server shutting down');
    await new Promise((resolve) => wss.close(resolve));
    wss = undefined;
  }
  rooms.clear();
}
