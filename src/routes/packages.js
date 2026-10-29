import express from 'express';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ZipArchive } from 'archiver';
import { ObjectId } from 'mongodb';
import { getBucket, getDb, getPackagesCollection } from '../db.js';
import { contentDisposition, wrap } from '../http.js';
import { config } from '../config.js';

export const packagesRouter = express.Router();

packagesRouter.use(express.json({ limit: '20mb' }));

/* ---------------------------------------------------------------- Constants & State */

const BUILDS_DIR = path.join(process.cwd(), '.package_builds');

// Ensure base builds directory exists
if (!fs.existsSync(BUILDS_DIR)) {
  fs.mkdirSync(BUILDS_DIR, { recursive: true });
}

// In-memory active builds tracker
const activeBuilds = new Map();

// In-memory search cache (query -> { data, ts })
const searchCache = new Map();
const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

// Popular presets for instant 1-click stack creation
const PRESET_STACKS = [
  {
    id: 'express-rest',
    name: 'Express REST API Core',
    icon: 'server',
    description: 'Essential production stack for building Express APIs with CORS and logging',
    packages: ['express@^4.21.2', 'cors@^2.8.5', 'dotenv@^16.4.7', 'morgan@^1.10.0', 'helmet@^8.0.0'],
    devDependencies: ['nodemon@^3.1.9'],
  },
  {
    id: 'full-mongo-api',
    name: 'Full Stack Node + MongoDB',
    icon: 'database',
    description: 'Express, Mongoose ODM, JWT authentication, Bcrypt and Zod validation',
    packages: ['express@^4.21.2', 'mongoose@^8.9.5', 'dotenv@^16.4.7', 'cors@^2.8.5', 'jsonwebtoken@^9.0.2', 'bcryptjs@^2.4.3', 'zod@^3.24.1'],
    devDependencies: ['nodemon@^3.1.9', '@types/node@^22.10.7'],
  },
  {
    id: 'dev-utilities',
    name: 'Developer Swiss Army Knife',
    icon: 'tool',
    description: 'High performance data wrangling, HTTP requests, date math, colors and UUIDs',
    packages: ['lodash@^4.17.21', 'axios@^1.7.9', 'dayjs@^1.11.13', 'uuid@^11.0.5', 'chalk@^5.4.1', 'dotenv@^16.4.7'],
    devDependencies: [],
  },
  {
    id: 'frontend-vite-react',
    name: 'React + Vite Frontend Core',
    icon: 'layout',
    description: 'Modern lightning-fast React 19 UI library with Vite build tool and Lucide icons',
    packages: ['react@^19.0.0', 'react-dom@^19.0.0', 'lucide-react@^0.473.0'],
    devDependencies: ['vite@^6.0.7', '@vitejs/plugin-react@^4.3.4'],
  },
  {
    id: 'test-suite',
    name: 'Jest Testing Suite',
    icon: 'check-circle',
    description: 'Complete automated test harness for Node.js with Supertest API assertions',
    packages: [],
    devDependencies: ['jest@^29.7.0', 'supertest@^7.0.0'],
  },
  {
    id: 'web-automation',
    name: 'Web Scraping & Automation',
    icon: 'globe',
    description: 'Cheerio HTML parser, Axios crawler, and Puppeteer Core browser automation',
    packages: ['cheerio@^1.0.0', 'axios@^1.7.9', 'puppeteer-core@^24.1.0'],
    devDependencies: [],
  },
];

/* ---------------------------------------------------------------- Cross-Platform Process Runner */

/**
 * Finds the native npm cli script or binary to spawn directly with Node.
 * This completely avoids Windows shell execution bugs (CVE-2024-27980 EINVAL and DEP0190 warnings).
 */
function getNpmRunner() {
  const nodeDir = path.dirname(process.execPath);

  // Standard Windows Node.js installer: <nodeDir>/node_modules/npm/bin/npm-cli.js
  const winNpmCli = path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js');
  if (fs.existsSync(winNpmCli)) {
    return { command: process.execPath, args: [winNpmCli], shell: false };
  }

  // Unix / macOS / nvm layout: <nodeDir>/../lib/node_modules/npm/bin/npm-cli.js
  const unixNpmCli = path.join(nodeDir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js');
  if (fs.existsSync(unixNpmCli)) {
    return { command: process.execPath, args: [unixNpmCli], shell: false };
  }

  // Fallback to cmd.exe wrapper on Windows or npm binary on Unix
  const isWindows = process.platform === 'win32';
  if (isWindows) {
    return { command: 'cmd.exe', args: ['/d', '/s', '/c', 'npm'], shell: false };
  }
  return { command: 'npm', args: [], shell: false };
}

function stripAnsi(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]/g, '');
}

/* ---------------------------------------------------------------- Utilities */

function safeFileName(name) {
  if (!name || typeof name !== 'string') return `node_modules-${Date.now()}`;
  return name.replace(/[^\w.-]/g, '_').slice(0, 100);
}

function sanitizePackageName(pkg) {
  if (typeof pkg !== 'string') return null;
  const trimmed = pkg.trim();
  // Valid npm package name with optional version/tag
  const match = trimmed.match(/^(@[a-z0-9_.-]+\/[a-z0-9_.-]+|[a-z0-9_.-]+)(?:@(.+))?$/i);
  if (!match) return null;
  return {
    raw: trimmed,
    name: match[1],
    version: match[2] || 'latest',
  };
}

function formatBytes(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(1)} ${units[i]}`;
}

async function getDirStats(dirPath) {
  let totalBytes = 0;
  let fileCount = 0;
  let dirCount = 0;

  async function walk(current) {
    let entries;
    try {
      entries = await fsp.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        dirCount++;
        await walk(full);
      } else if (entry.isFile()) {
        fileCount++;
        try {
          const st = await fsp.stat(full);
          totalBytes += st.size;
        } catch {}
      }
    }
  }

  await walk(dirPath);
  return { totalBytes, fileCount, dirCount };
}

/* ---------------------------------------------------------------- SSE Logging Hub */

function broadcastBuildEvent(buildId, event) {
  const build = activeBuilds.get(buildId);
  if (!build) return;

  if (event.type === 'log') {
    build.logs.push(event.message);
    if (build.logs.length > 1000) build.logs.shift(); // keep last 1000 lines
  } else if (event.type === 'status') {
    build.status = event.status;
  } else if (event.type === 'complete') {
    build.status = 'ready';
    build.result = event.result;
  } else if (event.type === 'error') {
    build.status = 'failed';
    build.error = event.error;
  }

  const payload = `data: ${JSON.stringify(event)}\n\n`;
  for (const client of build.clients) {
    try {
      client.write(payload);
    } catch {
      build.clients.delete(client);
    }
  }
}

/* ---------------------------------------------------------------- Background Build Worker */

async function runBuildProcess(buildId, params) {
  const { name, dependencies, devDependencies, saveToVault } = params;
  const buildDir = path.join(BUILDS_DIR, buildId);
  const startTime = Date.now();

  const emitLog = (msg) => broadcastBuildEvent(buildId, { type: 'log', message: msg, ts: Date.now() });
  const emitStatus = (status) => broadcastBuildEvent(buildId, { type: 'status', status });

  try {
    emitStatus('installing');
    emitLog(`[init] Workspace directory created: ${buildDir}`);
    await fsp.mkdir(buildDir, { recursive: true });

    // Generate package.json
    const safeName = (name || 'custom-bundle').toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 60);
    const pkgJson = {
      name: safeName,
      version: '1.0.0',
      private: true,
      description: 'Bundled offline node_modules generated by File Vault',
      dependencies: dependencies || {},
    };

    if (devDependencies && Object.keys(devDependencies).length > 0) {
      pkgJson.devDependencies = devDependencies;
    }

    await fsp.writeFile(path.join(buildDir, 'package.json'), JSON.stringify(pkgJson, null, 2), 'utf8');
    emitLog(`[init] package.json created with ${Object.keys(pkgJson.dependencies).length} dependencies`);

    // Create a local .npmrc to speed up installation and suppress fund/audit overhead
    const npmrcContent = 'audit=false\nfund=false\nprogress=false\nupdate-notifier=false\n';
    await fsp.writeFile(path.join(buildDir, '.npmrc'), npmrcContent, 'utf8');

    emitLog(`[npm] Running: npm install --no-audit --no-fund...`);

    // Spawn native npm process without shell wrapper
    const runner = getNpmRunner();

    await new Promise((resolve, reject) => {
      const child = spawn(runner.command, [...runner.args, 'install', '--no-audit', '--no-fund'], {
        cwd: buildDir,
        shell: runner.shell,
        env: { ...process.env, NODE_ENV: 'development' },
      });

      child.stdout.on('data', (chunk) => {
        const text = stripAnsi(chunk.toString());
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
        for (const line of lines) {
          emitLog(`[npm] ${line}`);
        }
      });

      child.stderr.on('data', (chunk) => {
        const text = stripAnsi(chunk.toString());
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
        for (const line of lines) {
          emitLog(`[npm:warn] ${line}`);
        }
      });

      child.on('error', (err) => {
        reject(new Error(`Failed to start npm process: ${err.message}`));
      });

      child.on('close', (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`npm install exited with status code ${code}`));
        }
      });

      // 8 minute timeout safety limit
      const timeoutTimer = setTimeout(() => {
        child.kill();
        reject(new Error('npm install timed out after 8 minutes.'));
      }, 8 * 60 * 1000);

      child.on('close', () => clearTimeout(timeoutTimer));
    });

    emitLog(`[npm] npm install completed successfully!`);

    const nodeModulesDir = path.join(buildDir, 'node_modules');
    if (!fs.existsSync(nodeModulesDir)) {
      throw new Error('node_modules directory was not created. Check your package dependencies.');
    }

    emitStatus('compressing');
    emitLog(`[zip] Analyzing uncompressed node_modules directory...`);
    const { totalBytes: rawSize, fileCount, dirCount } = await getDirStats(nodeModulesDir);
    emitLog(`[zip] Found ${fileCount.toLocaleString()} files across ${dirCount.toLocaleString()} directories (~${formatBytes(rawSize)}).`);
    emitLog(`[zip] Packaging into node_modules.zip archive...`);

    const zipFilename = `${safeFileName(name || 'node_modules')}.zip`;
    const zipPath = path.join(buildDir, zipFilename);
    const zipWriteStream = fs.createWriteStream(zipPath);

    const archive = new ZipArchive({ zlib: { level: 6 } });

    await new Promise((resolve, reject) => {
      zipWriteStream.on('close', resolve);
      archive.on('error', reject);

      archive.pipe(zipWriteStream);

      // Include node_modules directory inside zip root
      archive.directory(nodeModulesDir, 'node_modules');

      // Also include the original package.json and lockfile for provenance
      archive.file(path.join(buildDir, 'package.json'), { name: 'package.json' });
      const lockPath = path.join(buildDir, 'package-lock.json');
      if (fs.existsSync(lockPath)) {
        archive.file(lockPath, { name: 'package-lock.json' });
      }

      archive.finalize();
    });

    const zipStat = await fsp.stat(zipPath);
    const zipSize = zipStat.size;
    emitLog(`[zip] Archive completed! Compressed size: ${formatBytes(zipSize)} (${((zipSize / rawSize) * 100).toFixed(0)}% of original).`);

    // Copy zip to persistent root cache in .package_builds/<buildId>.zip
    const persistentZipPath = path.join(BUILDS_DIR, `${buildId}.zip`);
    try {
      await fsp.copyFile(zipPath, persistentZipPath);
    } catch {}

    let gridFsId = null;
    if (saveToVault !== false) {
      try {
        emitStatus('saving');
        emitLog(`[vault] Streaming node_modules.zip to MongoDB GridFS...`);
        const bucket = getBucket();
        const uploadStream = bucket.openUploadStream(zipFilename, {
          contentType: 'application/zip',
          metadata: {
            originalName: zipFilename,
            mimeType: 'application/zip',
            isPackageBundle: true,
            buildId,
            packageCount: Object.keys(pkgJson.dependencies).length,
            uploadedAt: new Date(),
          },
        });

        const readStream = fs.createReadStream(zipPath);
        await new Promise((resolve, reject) => {
          readStream.pipe(uploadStream)
            .on('error', reject)
            .on('finish', () => {
              gridFsId = uploadStream.id;
              resolve();
            });
        });
        emitLog(`[vault] Saved permanently to File Vault Library (GridFS ID: ${gridFsId}).`);
      } catch (err) {
        emitLog(`[vault:notice] MongoDB GridFS offline. Bundle stored safely on local filesystem.`);
      }
    }

    const durationMs = Date.now() - startTime;
    const packagesColl = getPackagesCollection();

    const bundleRecord = {
      buildId,
      name: safeName,
      filename: zipFilename,
      dependencies: pkgJson.dependencies,
      devDependencies: pkgJson.devDependencies || {},
      packageCount: Object.keys(pkgJson.dependencies).length + Object.keys(pkgJson.devDependencies || {}).length,
      fileCount,
      dirCount,
      zipSize,
      rawSize,
      buildDurationMs: durationMs,
      gridFsId: gridFsId ? gridFsId.toString() : null,
      downloadUrl: `/api/packages/bundles/${buildId}/download`,
      status: 'ready',
      createdAt: new Date(),
    };

    try {
      await packagesColl.insertOne(bundleRecord);
    } catch (err) {
      console.warn('[packages] Insert bundle meta warning:', err.message);
    }

    emitLog(`[complete] Bundle ready in ${(durationMs / 1000).toFixed(1)}s! 1-Click offline installation ready for Cloud PC.`);
    broadcastBuildEvent(buildId, {
      type: 'complete',
      result: {
        ...bundleRecord,
        _id: bundleRecord._id?.toString(),
      },
    });

    // Clean up temporary workspace directory after a brief delay (keeps persistentZipPath)
    setTimeout(async () => {
      try {
        await fsp.rm(buildDir, { recursive: true, force: true });
      } catch (err) {
        console.warn(`[packages] Clean up warning for ${buildDir}:`, err.message);
      }
    }, 15000);
  } catch (err) {
    console.error(`[packages:build:error] Build ${buildId} failed:`, err);
    emitLog(`[fatal:error] ${err.message}`);
    broadcastBuildEvent(buildId, { type: 'error', error: err.message });

    // Clean up on failure
    try {
      await fsp.rm(buildDir, { recursive: true, force: true });
    } catch {}
  }
}

/* ---------------------------------------------------------------- Routes */

/** Search npm registry with in-memory caching */
packagesRouter.get('/search', wrap(async (req, res) => {
  const query = (req.query.q || '').toString().trim();
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 25);

  if (!query) {
    return res.json({ query: '', results: [] });
  }

  const cacheKey = `${query.toLowerCase()}__${limit}`;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < SEARCH_CACHE_TTL_MS) {
    return res.json({ query, results: cached.data, cached: true });
  }

  try {
    const url = `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(query)}&size=${limit}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);

    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!resp.ok) {
      throw new Error(`npm registry returned status ${resp.status}`);
    }

    const data = await resp.json();
    const results = (data.objects || []).map((item) => {
      const pkg = item.package || {};
      return {
        name: pkg.name,
        version: pkg.version,
        description: pkg.description || '',
        keywords: pkg.keywords || [],
        date: pkg.date,
        publisher: pkg.publisher?.username || pkg.author?.name || 'unknown',
        links: pkg.links || {},
      };
    });

    searchCache.set(cacheKey, { data: results, ts: Date.now() });
    res.json({ query, results, cached: false });
  } catch (err) {
    // If npm API fails or is blocked, fallback to query match among presets
    const fallback = [];
    for (const preset of PRESET_STACKS) {
      for (const p of preset.packages) {
        const parsed = sanitizePackageName(p);
        if (parsed && parsed.name.toLowerCase().includes(query.toLowerCase())) {
          fallback.push({
            name: parsed.name,
            version: parsed.version,
            description: `Popular package from ${preset.name}`,
            keywords: ['offline-fallback'],
            publisher: 'curated',
            links: { npm: `https://www.npmjs.com/package/${parsed.name}` },
          });
        }
      }
    }
    res.json({ query, results: fallback, error: err.message, fallback: true });
  }
}));

/** Preset stacks */
packagesRouter.get('/presets', (_req, res) => {
  res.json({ presets: PRESET_STACKS });
});

/** Start a new node_modules bundle build */
packagesRouter.post('/build', wrap(async (req, res) => {
  const { name, packages, packageJsonRaw, includeDev, devPackages, saveToVault } = req.body;

  let dependencies = {};
  let devDependencies = {};

  // 1. If raw package.json provided, parse it
  if (packageJsonRaw && typeof packageJsonRaw === 'string') {
    try {
      const parsed = JSON.parse(packageJsonRaw.trim());
      if (parsed.dependencies && typeof parsed.dependencies === 'object') {
        dependencies = { ...parsed.dependencies };
      }
      if (includeDev && parsed.devDependencies && typeof parsed.devDependencies === 'object') {
        devDependencies = { ...parsed.devDependencies };
      }
    } catch (e) {
      return res.status(400).json({ error: `Invalid package.json content: ${e.message}` });
    }
  }

  // 2. Add packages from array
  if (Array.isArray(packages)) {
    for (const item of packages) {
      const parsed = sanitizePackageName(item);
      if (parsed) {
        dependencies[parsed.name] = parsed.version;
      }
    }
  }

  if (Array.isArray(devPackages)) {
    for (const item of devPackages) {
      const parsed = sanitizePackageName(item);
      if (parsed) {
        devDependencies[parsed.name] = parsed.version;
      }
    }
  }

  const depCount = Object.keys(dependencies).length;
  const devCount = Object.keys(devDependencies).length;

  if (depCount === 0 && devCount === 0) {
    return res.status(400).json({ error: 'Please specify at least one valid package to install.' });
  }

  const buildId = `bld_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const bundleName = safeFileName(name || `bundle-${Object.keys(dependencies)[0] || 'packages'}`);

  activeBuilds.set(buildId, {
    id: buildId,
    status: 'queued',
    logs: [`[queued] Build ${buildId} queued for ${bundleName}`],
    clients: new Set(),
    createdAt: Date.now(),
  });

  // Launch async worker
  runBuildProcess(buildId, {
    name: bundleName,
    dependencies,
    devDependencies,
    saveToVault: saveToVault !== false,
  });

  res.status(202).json({
    ok: true,
    buildId,
    name: bundleName,
    packageCount: depCount + devCount,
    status: 'queued',
    streamUrl: `/api/packages/builds/${buildId}/stream`,
    statusUrl: `/api/packages/builds/${buildId}/status`,
  });
}));

/** SSE Stream for live build logs */
packagesRouter.get('/builds/:id/stream', (req, res) => {
  const buildId = req.params.id;
  const build = activeBuilds.get(buildId);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');

  if (!build) {
    res.write(`data: ${JSON.stringify({ type: 'error', error: 'Build session not found or expired.' })}\n\n`);
    return res.end();
  }

  build.clients.add(res);

  // Send initial back-log
  res.write(`data: ${JSON.stringify({ type: 'status', status: build.status })}\n\n`);
  for (const line of build.logs) {
    res.write(`data: ${JSON.stringify({ type: 'log', message: line })}\n\n`);
  }

  if (build.status === 'ready' && build.result) {
    res.write(`data: ${JSON.stringify({ type: 'complete', result: build.result })}\n\n`);
  } else if (build.status === 'failed') {
    res.write(`data: ${JSON.stringify({ type: 'error', error: build.error || 'Build failed.' })}\n\n`);
  }

  // Heartbeat ping
  const pingInterval = setInterval(() => {
    try {
      res.write(': heartbeat\n\n');
    } catch {
      clearInterval(pingInterval);
    }
  }, 15000);

  req.on('close', () => {
    clearInterval(pingInterval);
    build.clients.delete(res);
  });
});

/** Polling fallback for build status */
packagesRouter.get('/builds/:id/status', (req, res) => {
  const buildId = req.params.id;
  const build = activeBuilds.get(buildId);

  if (!build) {
    return res.status(404).json({ error: 'Build not found.' });
  }

  res.json({
    id: build.id,
    status: build.status,
    logs: build.logs,
    result: build.result || null,
    error: build.error || null,
  });
});

/** List saved package bundles from database */
packagesRouter.get('/bundles', wrap(async (req, res) => {
  const packagesColl = getPackagesCollection();
  const search = (req.query.search || '').toString().trim();
  const sort = req.query.sort || 'date';
  const dir = req.query.dir === 'asc' ? 1 : -1;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(Math.max(1, parseInt(req.query.limit, 10) || 20), 50);

  const query = {};
  if (search) {
    query.$or = [
      { name: { $regex: search, $options: 'i' } },
      { filename: { $regex: search, $options: 'i' } },
      { buildId: { $regex: search, $options: 'i' } },
    ];
  }

  let sortDoc = { createdAt: -1 };
  if (sort === 'name') sortDoc = { name: dir };
  if (sort === 'size') sortDoc = { zipSize: dir };
  if (sort === 'packages') sortDoc = { packageCount: dir };

  const [total, bundles] = await Promise.all([
    packagesColl.countDocuments(query),
    packagesColl.find(query).sort(sortDoc).skip((page - 1) * limit).limit(limit).toArray(),
  ]);

  res.json({
    bundles: bundles.map((b) => ({
      ...b,
      _id: b._id.toString(),
    })),
    total,
    page,
    limit,
    pages: Math.max(1, Math.ceil(total / limit)),
  });
}));

/** Helper to serve local zip file */
function serveLocalZipFile(res, filePath, filename, zipSize) {
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', contentDisposition('attachment', filename));
  if (zipSize) res.setHeader('Content-Length', zipSize);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return fs.createReadStream(filePath).pipe(res);
}

/** Download a package bundle zip file */
packagesRouter.get('/bundles/:id/download', wrap(async (req, res) => {
  const id = req.params.id;
  const packagesColl = getPackagesCollection();

  // Can be Mongo _id or buildId
  const query = ObjectId.isValid(id)
    ? { $or: [{ _id: new ObjectId(id) }, { buildId: id }] }
    : { buildId: id };

  const bundle = await packagesColl.findOne(query);
  if (!bundle) {
    return res.status(404).json({ error: 'Package bundle not found.' });
  }

  const filename = bundle.filename || `${bundle.name || 'node_modules'}.zip`;

  // 1. If stored in GridFS, try streaming directly from GridFS
  if (bundle.gridFsId && ObjectId.isValid(bundle.gridFsId)) {
    try {
      const bucket = getBucket();
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', contentDisposition('attachment', filename));
      if (bundle.zipSize) res.setHeader('Content-Length', bundle.zipSize);
      res.setHeader('X-Content-Type-Options', 'nosniff');

      const downloadStream = bucket.openDownloadStream(new ObjectId(bundle.gridFsId));
      downloadStream.on('error', (_err) => {
        // Fallback to local file if GridFS fails
        checkLocalFallbacks(res, bundle, filename);
      });
      return downloadStream.pipe(res);
    } catch {
      // Fall through to local
    }
  }

  // 2. Fallback to local files
  checkLocalFallbacks(res, bundle, filename);
}));

function checkLocalFallbacks(res, bundle, filename) {
  const persistentZip = path.join(BUILDS_DIR, `${bundle.buildId}.zip`);
  if (fs.existsSync(persistentZip)) {
    return serveLocalZipFile(res, persistentZip, filename, bundle.zipSize);
  }

  const workspaceZip = path.join(BUILDS_DIR, bundle.buildId, filename);
  if (fs.existsSync(workspaceZip)) {
    return serveLocalZipFile(res, workspaceZip, filename, bundle.zipSize);
  }

  if (!res.headersSent) {
    res.status(404).json({ error: 'Bundle storage file could not be located.' });
  }
}

/** Delete a package bundle */
packagesRouter.delete('/bundles/:id', wrap(async (req, res) => {
  const id = req.params.id;
  const packagesColl = getPackagesCollection();

  const query = ObjectId.isValid(id)
    ? { $or: [{ _id: new ObjectId(id) }, { buildId: id }] }
    : { buildId: id };

  const bundle = await packagesColl.findOne(query);
  if (!bundle) {
    return res.status(404).json({ error: 'Package bundle not found.' });
  }

  // Delete from GridFS if present
  if (bundle.gridFsId && ObjectId.isValid(bundle.gridFsId)) {
    try {
      const bucket = getBucket();
      await bucket.delete(new ObjectId(bundle.gridFsId));
    } catch (err) {
      console.warn('[packages:delete:gridfs]', err.message);
    }
  }

  // Delete persistent local zip
  const persistentZip = path.join(BUILDS_DIR, `${bundle.buildId}.zip`);
  try {
    if (fs.existsSync(persistentZip)) fs.unlinkSync(persistentZip);
  } catch {}

  // Remove database / fallback record
  await packagesColl.deleteOne({ _id: bundle._id });

  res.json({ ok: true, deleted: bundle._id.toString() });
}));

/** 1-Click single package .tgz tarball pack */
packagesRouter.get('/pack', wrap(async (req, res) => {
  const pkg = (req.query.package || '').toString().trim();
  const parsed = sanitizePackageName(pkg);

  if (!parsed) {
    return res.status(400).json({ error: 'Invalid package name specified.' });
  }

  const packDir = path.join(BUILDS_DIR, `pack_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`);
  await fsp.mkdir(packDir, { recursive: true });

  try {
    const runner = getNpmRunner();
    const spec = parsed.version === 'latest' ? parsed.name : `${parsed.name}@${parsed.version}`;

    await new Promise((resolve, reject) => {
      const child = spawn(runner.command, [...runner.args, 'pack', spec], { cwd: packDir, shell: runner.shell });
      let output = '';
      child.stdout.on('data', (c) => (output += c.toString()));
      child.stderr.on('data', (c) => (output += c.toString()));
      child.on('close', (code) => {
        if (code === 0) resolve(output.trim());
        else reject(new Error(`npm pack failed: ${output}`));
      });
    });

    const files = await fsp.readdir(packDir);
    const tgzFile = files.find((f) => f.endsWith('.tgz'));
    if (!tgzFile) {
      throw new Error('No .tgz file generated.');
    }

    const tgzPath = path.join(packDir, tgzFile);
    const st = await fsp.stat(tgzPath);

    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', contentDisposition('attachment', tgzFile));
    res.setHeader('Content-Length', st.size);

    const stream = fs.createReadStream(tgzPath);
    stream.pipe(res);

    stream.on('close', async () => {
      try {
        await fsp.rm(packDir, { recursive: true, force: true });
      } catch {}
    });
  } catch (err) {
    try {
      await fsp.rm(packDir, { recursive: true, force: true });
    } catch {}
    res.status(500).json({ error: err.message });
  }
}));

/** Zscaler corporate cloud PC guide and configuration cheatsheet */
packagesRouter.get('/zscaler-guide', (_req, res) => {
  res.json({
    title: 'Zscaler & Corporate Cloud PC Workarounds',
    reasons: [
      'Corporate Zscaler proxies perform deep SSL inspection, intercepting HTTPS connections with a private corporate Root Certificate Authority.',
      'npm registry checks reject self-signed or enterprise SSL interception certificates with "SELF_SIGNED_CERT_IN_CHAIN" or "UNABLE_TO_VERIFY_LEAF_SIGNATURE".',
      'Corporate firewall rules often entirely block socket/REST connections to registry.npmjs.org on Cloud PCs.',
    ],
    solutions: [
      {
        method: '1-Click Offline node_modules.zip (Recommended & Guaranteed)',
        description: 'Download the complete node_modules.zip generated by File Vault and unzip directly in your project on Cloud PC. Node.js executes completely offline with zero network requests or Zscaler interference.',
        powershell: 'Invoke-WebRequest -Uri "{{URL}}" -OutFile "node_modules.zip" -UseBasicParsing; Expand-Archive -Path "node_modules.zip" -DestinationPath . -Force; Remove-Item "node_modules.zip"',
        bash: 'curl.exe -L -o node_modules.zip "{{URL}}" && tar.exe -xf node_modules.zip && del node_modules.zip',
      },
      {
        method: 'Bypass npm Strict SSL in Cloud PC',
        description: 'Tells npm on Cloud PC to accept corporate SSL inspection without verifying certificates against public CAs.',
        powershell: 'npm config set strict-ssl false\n$env:NODE_TLS_REJECT_UNAUTHORIZED = "0"',
        bash: 'npm config set strict-ssl false\nexport NODE_TLS_REJECT_UNAUTHORIZED=0',
      },
      {
        method: 'Configure Corporate Proxy',
        description: 'Points npm through the local Zscaler proxy port (usually 127.0.0.1:9000).',
        powershell: 'npm config set proxy http://127.0.0.1:9000\nnpm config set https-proxy http://127.0.0.1:9000',
        bash: 'npm config set proxy http://127.0.0.1:9000\nnpm config set https-proxy http://127.0.0.1:9000',
      },
      {
        method: 'Trust Zscaler Root CA Certificate',
        description: 'Export "Zscaler Root CA" from Windows Certificate Manager (certmgr.msc) as a .cer/.crt file and configure npm cafile.',
        powershell: 'npm config set cafile "C:\\certs\\ZscalerRootCA.crt"',
        bash: 'npm config set cafile "/etc/ssl/certs/zscaler.crt"',
      },
    ],
  });
});

/** Overall package stats */
packagesRouter.get('/stats', wrap(async (_req, res) => {
  const packagesColl = getPackagesCollection();
  const [totalBundles, aggregateStats] = await Promise.all([
    packagesColl.countDocuments({}),
    packagesColl.aggregate([
      {
        $group: {
          _id: null,
          totalZipBytes: { $sum: '$zipSize' },
          totalRawBytes: { $sum: '$rawSize' },
          totalModules: { $sum: '$fileCount' },
        },
      },
    ]).toArray(),
  ]);

  const agg = aggregateStats[0] || { totalZipBytes: 0, totalRawBytes: 0, totalModules: 0 };
  res.json({
    totalBundles,
    totalZipBytes: agg.totalZipBytes,
    totalRawBytes: agg.totalRawBytes,
    totalFiles: agg.totalModules,
  });
}));
