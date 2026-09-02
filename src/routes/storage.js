import express from 'express';
import { config } from '../config.js';
import { getDb, getFilesCollection, getPadsCollection } from '../db.js';
import { wrap } from '../http.js';

export const storageRouter = express.Router();

/**
 * What the nav bar's meter reads from.
 *
 * The denominator depends on what the deployment can actually tell us:
 *   quota      — STORAGE_QUOTA_MB is set, so measure the vault against it.
 *   filesystem — dbStats reported the disk behind MongoDB (self-hosted).
 *   unknown    — neither. Atlas shared tiers withhold filesystem size, so the
 *                UI shows what is stored without pretending to know a ceiling.
 */
storageRouter.get('/', wrap(async (_req, res) => {
  const [fileRow] = await getFilesCollection()
    .aggregate([{ $group: { _id: null, count: { $sum: 1 }, bytes: { $sum: '$length' } } }])
    .toArray();

  const [padRow] = await getPadsCollection()
    .aggregate([{ $group: { _id: null, count: { $sum: 1 }, bytes: { $sum: '$chars' } } }])
    .toArray();

  let stats = {};
  try {
    stats = await getDb().command({ dbStats: 1, scale: 1 });
  } catch {
    // Some managed tiers refuse dbStats outright; the vault totals still work.
  }

  const files = { count: fileRow?.count || 0, bytes: fileRow?.bytes || 0 };
  const pads = { count: padRow?.count || 0, bytes: padRow?.bytes || 0 };

  // What this database physically occupies, indexes included — the honest
  // "occupied" number, always >= the raw bytes users uploaded.
  const dbTotal = stats.totalSize ?? ((stats.storageSize || 0) + (stats.indexSize || 0));
  const quotaBytes = config.storageQuotaMb * 1024 * 1024;

  let basis = 'unknown';
  let total = null;
  let used = dbTotal || files.bytes + pads.bytes;

  if (quotaBytes > 0) {
    basis = 'quota';
    total = quotaBytes;
    used = dbTotal || files.bytes + pads.bytes;
  } else if (stats.fsTotalSize > 0) {
    basis = 'filesystem';
    total = stats.fsTotalSize;
    used = stats.fsUsedSize ?? 0;
  }

  res.json({
    basis,
    total,
    used,
    available: total === null ? null : Math.max(0, total - used),
    // The vault's own share, drawn as the highlighted segment of the bar.
    vault: {
      bytes: dbTotal || files.bytes + pads.bytes,
      dataSize: stats.dataSize ?? null,
      files,
      pads,
    },
  });
}));
