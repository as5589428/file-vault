/*
 * Shared helpers for text/code pads. Both the REST routes and the WebSocket
 * hub validate through here, so a pad can never exceed the limits regardless
 * of which path an edit arrives on.
 */

import { ObjectId } from 'mongodb';
import { config } from './config.js';

/** Counting newlines beats split('\n') here — no array for a 10k-line pad. */
export function countLines(text) {
  if (!text) return 0;
  let lines = 1;
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) lines += 1;
  }
  return lines;
}

export function padObjectId(value) {
  return ObjectId.isValid(value) ? new ObjectId(value) : null;
}

export function cleanTitle(value) {
  const title = String(value ?? '').replace(/[\r\n\t]+/g, ' ').trim();
  return title.slice(0, config.maxPadTitleLength) || 'Untitled';
}

/**
 * The one gate every edit passes through. Returns an error string when the
 * text is over budget, or null when it is safe to store.
 */
export function limitError(text) {
  if (typeof text !== 'string') return 'Text must be a string.';

  const lines = countLines(text);
  if (lines > config.maxPadLines) {
    return `Over the ${config.maxPadLines.toLocaleString()} line limit (this is ${lines.toLocaleString()} lines).`;
  }
  if (text.length > config.maxPadChars) {
    return `Over the ${config.maxPadChars.toLocaleString()} character limit (this is ${text.length.toLocaleString()} characters).`;
  }
  return null;
}

/** Apply a single-range replacement — the edit shape clients send. */
export function applyEdit(text, { start, removed, inserted }) {
  return text.slice(0, start) + inserted + text.slice(start + removed);
}

/**
 * Validate an incoming edit's range against the text it claims to patch.
 * A bad range would silently corrupt the document, so reject rather than clamp.
 */
export function editRangeError(text, edit) {
  if (!edit || typeof edit !== 'object') return 'Malformed edit.';
  const { start, removed, inserted } = edit;
  if (!Number.isInteger(start) || start < 0) return 'Malformed edit: start.';
  if (!Number.isInteger(removed) || removed < 0) return 'Malformed edit: removed.';
  if (typeof inserted !== 'string') return 'Malformed edit: inserted.';
  if (start + removed > text.length) return 'Edit range is outside the document.';
  return null;
}

export const PAD_COLORS = ['blue', 'purple', 'emerald', 'amber', 'rose', 'cyan', 'indigo', 'pink', 'orange', 'teal'];

export function getDeterministicColor(str = '') {
  let hash = 0;
  const s = String(str || '');
  for (let i = 0; i < s.length; i += 1) {
    hash = (hash << 5) - hash + s.charCodeAt(i);
    hash |= 0;
  }
  return PAD_COLORS[Math.abs(hash) % PAD_COLORS.length];
}

export function cleanColor(val) {
  return PAD_COLORS.includes(val) ? val : null;
}

/** Shape a stored pad for the API, optionally without the (large) body. */
export function toPublicPad(doc, { withText = true } = {}) {
  const docId = doc._id ? doc._id.toString() : (doc.id || '');
  const pad = {
    id: docId,
    title: doc.title,
    color: doc.color || getDeterministicColor(docId || doc.title || ''),
    lines: doc.lines ?? countLines(doc.text || ''),
    chars: doc.chars ?? (doc.text || '').length,
    version: doc.version || 0,
    isPinned: Boolean(doc.isPinned),
    pinnedNote: typeof doc.pinnedNote === 'string' ? doc.pinnedNote : '',
    lastAuthor: doc.lastAuthor || 'Original Author',
    lastAuthorColor: doc.lastAuthorColor || '#3b82f6',
    lastChangeSummary: doc.lastChangeSummary || '',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    downloadUrl: `/api/pads/${docId}/download`,
  };
  if (withText) pad.text = doc.text || '';
  return pad;
}
