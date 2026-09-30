import express from 'express';
import Busboy from 'busboy';
import { ObjectId } from 'mongodb';
import { config } from '../config.js';
import { getBucket, getDb, getFilesCollection } from '../db.js';
import { contentDisposition } from '../http.js';

export const filesRouter = express.Router();

/* ------------------------------------------------------------------ utils */

function toObjectId(value) {
  return ObjectId.isValid(value) ? new ObjectId(value) : null;
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Strip any path components a browser may have sent (e.g. folder uploads) and sanitize. */
function safeName(name) {
  if (!name || typeof name !== 'string') return `file-${Date.now()}`;
  // Strip null bytes and directory paths (prevent path traversal)
  const clean = name.replace(/\0/g, '').split(/[\\/]/).pop().trim();
  // Strip control characters while preserving unicode and standard filename characters
  const sanitized = clean.replace(/[\x00-\x1f\x7f]/g, '').trim();
  return sanitized.slice(0, 255) || `file-${Date.now()}`;
}

/** Shape a raw GridFS document into what the front-end consumes. */
function toPublic(doc) {
  return {
    id: doc._id.toString(),
    name: doc.filename,
    size: doc.length,
    contentType: doc.contentType || doc.metadata?.mimeType || 'application/octet-stream',
    uploadedAt: doc.uploadDate,
    downloadUrl: `/api/files/${doc._id.toString()}/download`,
    inlineUrl: `/api/files/${doc._id.toString()}/download?inline=1`,
  };
}

/**
 * Erase a file and its chunks by id. Used to roll back an upload that was
 * cut short — GridFS has no transaction around the two collections.
 */
async function removeFileData(id) {
  const db = getDb();
  await Promise.all([
    db.collection(`${config.bucketName}.files`).deleteOne({ _id: id }),
    db.collection(`${config.bucketName}.chunks`).deleteMany({ files_id: id }),
  ]);
}

/* ----------------------------------------------------------------- upload */

filesRouter.post('/upload', (req, res) => {
  if (!req.is('multipart/form-data')) {
    return res.status(400).json({ error: 'Expected a multipart/form-data request.' });
  }

  // Early check: if total Content-Length exceeds allowable batch limit, reject with 413 immediately
  const contentLength = Number(req.headers['content-length']);
  const maxTotalBytes = config.maxFileSizeBytes * config.maxFilesPerRequest;
  if (Number.isFinite(contentLength) && contentLength > maxTotalBytes) {
    return res.status(413).json({
      error: `Upload payload exceeds the maximum allowed request size of ${Math.round(maxTotalBytes / (1024 * 1024))} MB.`,
      code: 'PAYLOAD_TOO_LARGE',
    });
  }

  const bucket = getBucket();
  const busboy = Busboy({
    headers: req.headers,
    // Busboy decodes field/filename params as latin1 unless told otherwise,
    // which turns "报告.pdf" into mojibake before it ever reaches GridFS.
    defParamCharset: 'utf8',
    limits: {
      fileSize: config.maxFileSizeBytes,
      files: config.maxFilesPerRequest,
    },
  });

  const tasks = [];
  let filesRejected = 0;
  let responded = false;

  const finish = (status, body) => {
    if (responded) return;
    responded = true;
    res.status(status).json(body);
  };

  busboy.on('file', (_field, fileStream, info) => {
    const name = safeName(info.filename);
    const mimeType = info.mimeType || 'application/octet-stream';

    // A file input submitted with nothing selected still emits a part.
    if (!info.filename) {
      fileStream.resume();
      return;
    }

    const uploadStream = bucket.openUploadStream(name, {
      contentType: mimeType,
      metadata: {
        originalName: info.filename,
        mimeType,
        encoding: info.encoding,
        uploadedAt: new Date(),
      },
    });

    tasks.push(
      new Promise((resolve) => {
        let settled = false;
        let discarded = false;
        const settle = (result) => {
          if (settled) return;
          settled = true;
          resolve(result);
        };

        /*
         * Roll back a partial upload. abort() is not usable here: it races
         * with chunk inserts already in flight, which land after its delete
         * and strand orphan chunks. Detaching the source and calling end()
         * lets every buffered write flush first, so by the time the callback
         * runs nothing else can touch this file id.
         */
        const discard = (error, status = 400, code = 'UPLOAD_FAILED') => {
          if (discarded) return;
          discarded = true;
          fileStream.unpipe(uploadStream);
          fileStream.resume(); // let busboy read out the rest of the part
          uploadStream.end(() => {
            removeFileData(uploadStream.id)
              .catch(() => {})
              .finally(() => settle({ ok: false, name, error, status, code }));
          });
        };

        // Busboy truncates at the size limit and emits this.
        fileStream.on('limit', () =>
          discard(
            `File is too large for the current upload configuration. Maximum allowed size is ${config.maxFileSizeMb} MB.`,
            413,
            'PAYLOAD_TOO_LARGE',
          ),
        );

        fileStream.on('error', (err) => discard(err.message, 400, 'STREAM_ERROR'));

        uploadStream.on('error', (err) => settle({ ok: false, name, error: err.message, status: 500, code: 'STORAGE_ERROR' }));

        uploadStream.on('finish', () =>
          discarded ? undefined : settle({
            ok: true,
            file: toPublic({
              _id: uploadStream.id,
              filename: name,
              length: uploadStream.length,
              contentType: mimeType,
              uploadDate: new Date(),
            }),
          }),
        );

        fileStream.pipe(uploadStream);
      }),
    );
  });

  busboy.on('filesLimit', () => {
    filesRejected += 1;
  });

  busboy.on('error', (err) => finish(500, { error: err.message }));

  busboy.on('close', async () => {
    const results = await Promise.all(tasks);
    const uploaded = results.filter((r) => r.ok).map((r) => r.file);
    const failed = results.filter((r) => !r.ok).map(({ name, error, status, code }) => ({
      name,
      error,
      status: status || 400,
      code: code || 'UPLOAD_FAILED',
    }));

    if (filesRejected > 0) {
      failed.push({
        name: `${filesRejected} file(s)`,
        error: `Only ${config.maxFilesPerRequest} files are accepted per request.`,
        status: 400,
        code: 'TOO_MANY_FILES',
      });
    }

    if (uploaded.length === 0 && failed.length === 0) {
      return finish(400, { error: 'No files were included in the request.' });
    }

    // If all failed and any was over the limit, respond with HTTP 413 Payload Too Large
    let responseStatus = 200;
    if (failed.length && !uploaded.length) {
      const has413 = failed.some((f) => f.status === 413 || f.code === 'PAYLOAD_TOO_LARGE');
      responseStatus = has413 ? 413 : 400;
    }

    finish(responseStatus, {
      uploaded,
      failed,
      error: responseStatus === 413
        ? 'File is too large for the current upload configuration.'
        : (failed.length && !uploaded.length ? (failed[0]?.error || 'Upload failed.') : undefined),
    });
  });

  req.pipe(busboy);
});

/* ------------------------------------------------------------------- list */

filesRouter.get('/', async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const search = (req.query.search || '').toString().trim();

  const sortField = ['name', 'size', 'date'].includes(req.query.sort) ? req.query.sort : 'date';
  const sortDir = req.query.dir === 'asc' ? 1 : -1;
  const sortKey = { name: 'filename', size: 'length', date: 'uploadDate' }[sortField];

  const filter = search ? { filename: { $regex: escapeRegex(search), $options: 'i' } } : {};

  const collection = getFilesCollection();
  const [docs, total] = await Promise.all([
    collection
      .find(filter)
      .sort({ [sortKey]: sortDir, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
    collection.countDocuments(filter),
  ]);

  res.json({
    files: docs.map(toPublic),
    page,
    limit,
    total,
    pages: Math.max(1, Math.ceil(total / limit)),
  });
});

/* ------------------------------------------------------------------ stats */

filesRouter.get('/stats', async (_req, res) => {
  const [row] = await getFilesCollection()
    .aggregate([{ $group: { _id: null, count: { $sum: 1 }, bytes: { $sum: '$length' } } }])
    .toArray();

  res.json({ count: row?.count || 0, bytes: row?.bytes || 0 });
});

/* --------------------------------------------------------------- download */

filesRouter.get('/:id/download', async (req, res) => {
  const id = toObjectId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid file id.' });

  const doc = await getFilesCollection().findOne({ _id: id });
  if (!doc) return res.status(404).json({ error: 'File not found.' });

  const disposition = req.query.inline === '1' ? 'inline' : 'attachment';
  res.setHeader('Content-Type', doc.contentType || doc.metadata?.mimeType || 'application/octet-stream');
  res.setHeader('Content-Length', doc.length);
  res.setHeader('Content-Disposition', contentDisposition(disposition, doc.filename));
  // Untrusted user content: never let a browser second-guess the type.
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const stream = getBucket().openDownloadStream(id);
  stream.on('error', () => {
    if (!res.headersSent) res.status(500).json({ error: 'Failed to read file.' });
    else res.destroy();
  });
  // Stop MongoDB from streaming chunks nobody is listening for.
  res.on('close', () => stream.destroy());
  stream.pipe(res);
});

/* ----------------------------------------------------------------- delete */

filesRouter.delete('/:id', async (req, res) => {
  const id = toObjectId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid file id.' });

  try {
    await getBucket().delete(id);
    res.json({ deleted: true });
  } catch (err) {
    if (/file not found|FileNotFound/i.test(err.message)) {
      return res.status(404).json({ error: 'File not found.' });
    }
    throw err;
  }
});
