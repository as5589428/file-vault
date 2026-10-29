import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { config, redactedUri } from './src/config.js';
import { connect, close } from './src/db.js';
import { filesRouter } from './src/routes/files.js';
import { padsRouter } from './src/routes/pads.js';
import { payloadsRouter } from './src/routes/payloads.js';
import { packagesRouter } from './src/routes/packages.js';
import { storageRouter } from './src/routes/storage.js';
import { attachRealtime, closeRealtime, getOnlineCount } from './src/realtime.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.disable('x-powered-by');

// The pads router brings its own JSON parser because a pad body can be
// megabytes; mounting it first keeps it clear of the 100 KB default below.
app.use('/api/pads', padsRouter);
app.use('/api/payloads', payloadsRouter);
app.use('/api/packages', packagesRouter);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/config', (_req, res) => {
  res.json({
    maxFileSizeMb: config.maxFileSizeMb,
    maxFilesPerRequest: config.maxFilesPerRequest,
    maxPadLines: config.maxPadLines,
    maxPadChars: config.maxPadChars,
    online: getOnlineCount(),
  });
});

app.get('/api/stats/online', (_req, res) => {
  res.json({ online: getOnlineCount() });
});

app.use('/api/files', filesRouter);
app.use('/api/storage', storageRouter);

app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('/files', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'files.html')));
app.get('/text', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'text.html')));
app.get('/payloads', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'payloads.html')));
app.get('/packages', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'packages.html')));

app.use((_req, res) => res.status(404).json({ error: 'Not found.' }));

// Express 4 forwards rejected promises here only via the 4-arg signature.
app.use((err, _req, res, _next) => {
  console.error('[error]', err);
  if (res.headersSent) return res.destroy();

  const status = err.status || err.statusCode || 500;
  if (status === 413 || err.type === 'entity.too.large') {
    return res.status(413).json({
      error: 'File is too large for the current upload configuration.',
      code: 'PAYLOAD_TOO_LARGE',
    });
  }

  res.status(status).json({ error: err.message || 'Internal server error.' });
});

const server = await start();

async function start() {
  try {
    await connect(true);
  } catch (err) {
    console.warn(`[db:notice] Initial MongoDB connect failed (${err.message}). Starting server in standalone mode...`);
  }

  const listener = app.listen(config.port, () => {
    console.log(`\n  File Vault is running`);
    console.log(`  Upload   ->  http://localhost:${config.port}/`);
    console.log(`  Library  ->  http://localhost:${config.port}/files`);
    console.log(`  Shared   ->  http://localhost:${config.port}/text`);
    console.log(`  Payloads ->  http://localhost:${config.port}/payloads`);
    console.log(`  Packages ->  http://localhost:${config.port}/packages`);
    console.log(`  Limit    ->  ${config.maxFileSizeMb} MB per file, ${config.maxFilesPerRequest} files per upload`);
    console.log(`  Pads     ->  ${config.maxPadLines.toLocaleString()} lines max, live over /ws\n`);
  });

  // Shares the HTTP port, so realtime works anywhere the site is reachable.
  attachRealtime(listener);

  listener.on('error', async (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\n[fatal] Port ${config.port} is already in use.`);
      console.error('        Stop the other process, or set a different PORT in .env.\n');
    } else {
      console.error('\n[fatal]', err.message, '\n');
    }
    await close();
    process.exit(1);
  });

  return listener;
}

async function shutdown(signal) {
  console.log(`\n[server] ${signal} received, shutting down gracefully...`);
  try {
    closeRealtime();
    await new Promise((resolve) => server.close(resolve));
    await close();
    console.log('[server] clean shutdown complete');
    process.exit(0);
  } catch (err) {
    console.error('[server] error during shutdown', err);
    process.exit(1);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
