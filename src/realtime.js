/*
 * Realtime hub for shared text/code pads.
 *
 * A pad that somebody has open lives in memory here, and this module is the
 * only writer for it — the REST routes delegate through writePad() so a stray
 * PUT can never leave the in-memory copy stale. Edits are single-range
 * replacements gated on a version number: an edit built against a stale
 * version is refused and the client is resynced from the authoritative copy.
 * That makes concurrent typing last-write-wins rather than merged, which is
 * the honest trade for a share-a-snippet tool (no OT/CRDT machinery).
 *
 * Transport is a WebSocket on the same port as the HTTP server (path /ws), so
 * anything that can reach the site — including a tunnel — gets realtime too.
 * Clients that cannot open a WebSocket fall back to polling the REST routes.
 */

import { WebSocketServer } from 'ws';
import { config } from './config.js';
import { getPadsCollection } from './db.js';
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
          updatedAt: snapshot.updatedAt,
        },
      },
    );
    room.lastSaved = new Date();
  } catch (err) {
    // Keep the edit in memory and let the next tick retry rather than lose it.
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

  // Debounce while someone types, but never let an unsaved edit sit longer
  // than SAVE_MAX_DELAY_MS — a dropped connection should not cost work.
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
    } catch { /* the socket is going away; the close handler cleans up */ }
  }
}

function broadcast(room, payload, except) {
  for (const client of room.clients) {
    if (client !== except) send(client, payload);
  }
}

function broadcastPresence(room) {
  broadcast(room, { t: 'presence', padId: room.key, viewers: room.clients.size });
}

function sendState(ws, room, reason) {
  send(ws, { t: 'state', reason, pad: toPublicPad(roomState(room)), viewers: room.clients.size });
}

/* ---------------------------------------------------------------- pad writes */

/**
 * Apply an edit to a live room. Returns the outcome so both the WebSocket
 * handler and the REST route can report it in their own vocabulary.
 */
function applyToRoom(room, { edit, text, title, color, baseVersion }) {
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
  const textChanged = nextText !== room.text;
  const titleChanged = nextTitle !== room.title;
  const colorChanged = nextColor !== room.color;
  if (!textChanged && !titleChanged && !colorChanged) return { ok: true, changed: false };

  room.text = nextText;
  room.title = nextTitle;
  room.color = nextColor;
  room.lines = countLines(nextText);
  room.version += 1;
  room.updatedAt = new Date();
  scheduleSave(room);

  return { ok: true, changed: true, textChanged, titleChanged, colorChanged };
}

/**
 * The write path shared by REST and WebSocket clients. Routes call this
 * instead of touching Mongo so that a pad held open in memory stays the
 * single source of truth.
 */
export async function writePad(padIdStr, { text, title, color, baseVersion }) {
  const room = rooms.get(padIdStr) || (await loadRoom(padIdStr));
  if (!room) return { ok: false, kind: 'missing' };

  const result = applyToRoom(room, { text, title, color, baseVersion });
  if (!result.ok) {
    return { ...result, pad: toPublicPad(roomState(room)) };
  }

  const pad = toPublicPad(roomState(room));
  if (result.changed) {
    // A REST write has no socket to exclude, so everyone watching resyncs.
    broadcast(room, { t: 'state', reason: 'external-write', pad, viewers: room.clients.size });
  }
  releaseRoom(room);
  return { ok: true, pad };
}

/** Read through the in-memory copy when there is one, else straight from Mongo. */
export async function readPad(padIdStr) {
  const room = rooms.get(padIdStr);
  if (room) return toPublicPad(roomState(room));

  const id = padObjectId(padIdStr);
  if (!id) return null;
  const doc = await getPadsCollection().findOne({ _id: id });
  return doc ? toPublicPad(doc) : null;
}

/** Evict a deleted pad and tell anyone watching that it is gone. */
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
  if (ws.readyState !== 1) return; // client left while Mongo was loading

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

  const result = applyToRoom(room, {
    edit: { start: msg.start, removed: msg.removed, inserted: msg.inserted },
    baseVersion: msg.baseVersion,
  });

  if (!result.ok) {
    if (result.kind === 'limit') send(ws, { t: 'limit', message: result.error });
    else if (result.kind === 'invalid') send(ws, { t: 'error', message: result.error });
    // Conflict, over-limit and malformed edits all end the same way: the
    // client throws away its attempt and takes the server's copy.
    return sendState(ws, room, result.kind);
  }

  send(ws, {
    t: 'ack',
    padId: room.key,
    version: room.version,
    lines: room.lines,
    chars: room.text.length,
    updatedAt: room.updatedAt,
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
    }, ws);
  }
}

function handleMeta(ws, msg) {
  const room = rooms.get(ws.padId);
  if (!room || msg.padId !== ws.padId) return;

  const result = applyToRoom(room, { title: msg.title, color: msg.color });
  if (result.ok && (result.titleChanged || result.colorChanged)) {
    broadcast(room, {
      t: 'meta',
      padId: room.key,
      title: room.title,
      color: room.color,
      version: room.version,
    });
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
    // A single paste can carry a whole pad, so allow the char cap plus slack
    // for multi-byte characters and the JSON envelope.
    maxPayload: 4 * config.maxPadChars + 4096,
  });

  wss.on('connection', (ws) => {
    ws.padId = null;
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

  // Tunnels and sleeping laptops leave half-open sockets that never close;
  // without this they would keep inflating the viewer count.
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

/** Flush unsaved edits and drop every socket. Called on shutdown. */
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
