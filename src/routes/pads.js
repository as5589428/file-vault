import express from 'express';
import { config } from '../config.js';
import { getPadsCollection, getPadHistoryCollection } from '../db.js';
import { contentDisposition, wrap } from '../http.js';
import { cleanTitle, cleanColor, getDeterministicColor, countLines, limitError, padObjectId, toPublicPad } from '../pads.js';
import { notifyPadDeleted, readPad, writePad, restorePadVersion, getOnlineCount } from '../realtime.js';

export const padsRouter = express.Router();

/*
 * A full pad body can be megabytes, well past the 100 KB express.json()
 * default. Only this router accepts bodies that large.
 */
padsRouter.use(express.json({ limit: `${Math.ceil((config.maxPadChars * 4) / (1024 * 1024)) + 1}mb` }));

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* ------------------------------------------------------------------- list */

padsRouter.get('/', wrap(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const search = (req.query.search || '').toString().trim();

  const sortField = ['title', 'lines', 'date'].includes(req.query.sort) ? req.query.sort : 'date';
  const sortDir = req.query.dir === 'asc' ? 1 : -1;
  const sortKey = { title: 'title', lines: 'lines', date: 'updatedAt' }[sortField];

  const filter = search ? { title: { $regex: escapeRegex(search), $options: 'i' } } : {};

  const collection = getPadsCollection();
  const [docs, total] = await Promise.all([
    collection
      .find(filter)
      // The body is never needed for a listing and is the expensive field.
      .project({ text: 0 })
      .sort({ isPinned: -1, [sortKey]: sortDir, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
    collection.countDocuments(filter),
  ]);

  res.json({
    pads: docs.map((doc) => toPublicPad(doc, { withText: false })),
    page,
    limit,
    total,
    pages: Math.max(1, Math.ceil(total / limit)),
  });
}));

/* ----------------------------------------------------------------- create */

padsRouter.post('/', wrap(async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text : '';
  const overLimit = limitError(text);
  if (overLimit) return res.status(413).json({ error: overLimit });

  const title = cleanTitle(req.body?.title || 'Untitled');
  const color = cleanColor(req.body?.color) || getDeterministicColor(title);
  const isPinned = Boolean(req.body?.isPinned);
  const pinnedNote = typeof req.body?.pinnedNote === 'string' ? req.body.pinnedNote.slice(0, 1000) : '';
  const author = (req.body?.author || 'Anonymous').slice(0, 32);
  const userColor = req.body?.userColor || '#3b82f6';
  const now = new Date();
  const doc = {
    title,
    color,
    text,
    version: 1,
    lines: countLines(text),
    chars: text.length,
    isPinned,
    pinnedNote,
    lastAuthor: author,
    lastAuthorColor: userColor,
    lastChangeSummary: 'Initial setup',
    createdAt: now,
    updatedAt: now,
  };

  const { insertedId } = await getPadsCollection().insertOne(doc);
  res.status(201).json(toPublicPad({ ...doc, _id: insertedId }));
}));

/* ------------------------------------------------------------------ stats */

padsRouter.get('/stats', wrap(async (_req, res) => {
  const [row] = await getPadsCollection()
    .aggregate([{ $group: { _id: null, count: { $sum: 1 }, lines: { $sum: '$lines' } } }])
    .toArray();

  res.json({
    count: row?.count || 0,
    lines: row?.lines || 0,
    maxLines: config.maxPadLines,
    online: getOnlineCount(),
  });
}));

/* -------------------------------------------------------------------- read */

padsRouter.get('/:id', wrap(async (req, res) => {
  if (!padObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid pad id.' });

  const pad = await readPad(req.params.id);
  if (!pad) return res.status(404).json({ error: 'Pad not found.' });
  res.json(pad);
}));

/* ------------------------------------------------------------------ update */

/*
 * The polling fallback for clients that cannot hold a WebSocket open. Sends
 * the whole body with the version it was based on; a stale version comes back
 * as 409 with the current pad so the caller can resync instead of clobbering.
 */
padsRouter.put('/:id', wrap(async (req, res) => {
  if (!padObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid pad id.' });

  const { text, title, color, isPinned, pinnedNote, author, userColor } = req.body || {};
  if (text === undefined && title === undefined && color === undefined && isPinned === undefined && pinnedNote === undefined) {
    return res.status(400).json({ error: 'Nothing to update — send text, title, color, isPinned, or pinnedNote.' });
  }
  if (text !== undefined && typeof text !== 'string') {
    return res.status(400).json({ error: 'Text must be a string.' });
  }

  const baseVersion = req.body?.version;
  if (text !== undefined && !Number.isInteger(baseVersion)) {
    return res.status(400).json({ error: 'A text update needs the integer version it is based on.' });
  }

  const result = await writePad(req.params.id, { text, title, color, isPinned, pinnedNote, baseVersion, author, userColor });
  if (result.ok) return res.json(result.pad);

  if (result.kind === 'missing') return res.status(404).json({ error: 'Pad not found.' });
  if (result.kind === 'limit') return res.status(413).json({ error: result.error, pad: result.pad });
  if (result.kind === 'conflict') {
    return res.status(409).json({
      error: 'This pad changed since you loaded it. Take the current copy and re-apply your edit.',
      pad: result.pad,
    });
  }
  return res.status(400).json({ error: result.error || 'Could not apply that update.' });
}));

/* ---------------------------------------------------------------- download */

padsRouter.get('/:id/download', wrap(async (req, res) => {
  if (!padObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid pad id.' });

  const pad = await readPad(req.params.id);
  if (!pad) return res.status(404).json({ error: 'Pad not found.' });

  // Keep an extension the title already carries (app.js stays app.js).
  const name = /\.[a-z0-9]{1,8}$/i.test(pad.title) ? pad.title : `${pad.title}.txt`;
  const disposition = req.query.inline === '1' ? 'inline' : 'attachment';

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Length', Buffer.byteLength(pad.text, 'utf8'));
  res.setHeader('Content-Disposition', contentDisposition(disposition, name));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(pad.text);
}));

/* ------------------------------------------------------------------ history */

padsRouter.get('/:id/history', wrap(async (req, res) => {
  const id = padObjectId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid pad id.' });

  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const revisions = await getPadHistoryCollection()
    .find({ padId: id })
    .sort({ version: -1 })
    .limit(limit)
    .toArray();

  res.json({
    padId: req.params.id,
    revisions: revisions.map((r) => ({
      id: r._id.toString(),
      version: r.version,
      author: r.author || 'Anonymous',
      userColor: r.userColor || '#3b82f6',
      summary: r.summary || `Version ${r.version}`,
      title: r.title,
      text: r.text || '',
      lines: r.lines || 0,
      chars: r.chars || 0,
      createdAt: r.createdAt,
    })),
  });
}));

padsRouter.post('/:id/history/restore', wrap(async (req, res) => {
  const id = padObjectId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid pad id.' });

  const version = req.body?.version;
  if (!version || isNaN(Number(version))) {
    return res.status(400).json({ error: 'Valid version number required.' });
  }

  const restoredBy = req.body?.username || 'Anonymous';
  const restoredByColor = req.body?.userColor || '#3b82f6';

  const result = await restorePadVersion(req.params.id, version, restoredBy, restoredByColor);
  if (!result.ok) {
    return res.status(400).json({ error: result.error || 'Could not restore that version.' });
  }

  res.json({ success: true, pad: result.pad });
}));

/* ------------------------------------------------------------------ delete */

padsRouter.delete('/:id', wrap(async (req, res) => {
  const id = padObjectId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid pad id.' });

  const { deletedCount } = await getPadsCollection().deleteOne({ _id: id });
  if (!deletedCount) return res.status(404).json({ error: 'Pad not found.' });

  // Also remove history records
  await getPadHistoryCollection().deleteMany({ padId: id }).catch(() => {});

  // Then evict the in-memory copy.
  notifyPadDeleted(req.params.id);
  res.json({ deleted: true });
}));
