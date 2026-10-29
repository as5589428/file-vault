import fs from 'node:fs';
import path from 'node:path';
import { MongoClient, GridFSBucket, ObjectId } from 'mongodb';
import { config, redactedUri } from './config.js';

let client;
let db;
let bucket;
let reconnectTimer = null;

const FALLBACK_META_FILE = path.join(process.cwd(), '.package_builds', 'bundles_meta.json');

function ensureFallbackFile() {
  const dir = path.dirname(FALLBACK_META_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(FALLBACK_META_FILE)) {
    fs.writeFileSync(FALLBACK_META_FILE, '[]', 'utf8');
  }
}

function readFallbackBundles() {
  ensureFallbackFile();
  try {
    const raw = fs.readFileSync(FALLBACK_META_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function writeFallbackBundles(items) {
  ensureFallbackFile();
  try {
    fs.writeFileSync(FALLBACK_META_FILE, JSON.stringify(items, null, 2), 'utf8');
  } catch (err) {
    console.warn('[db:fallback] Failed to write bundles meta:', err.message);
  }
}

// Fallback collection for packages when MongoDB is offline
const fallbackPackagesCollection = {
  async insertOne(doc) {
    const bundles = readFallbackBundles();
    const item = {
      _id: doc._id || new ObjectId(),
      ...doc,
      createdAt: doc.createdAt || new Date(),
    };
    bundles.unshift(item);
    writeFallbackBundles(bundles);
    return { insertedId: item._id };
  },

  async countDocuments(query = {}) {
    const bundles = readFallbackBundles();
    if (!query || Object.keys(query).length === 0) return bundles.length;
    return this.find(query).toArray().then((a) => a.length);
  },

  find(query = {}) {
    let bundles = readFallbackBundles();

    if (query.$or) {
      bundles = bundles.filter((b) => {
        return query.$or.some((clause) => {
          for (const key of Object.keys(clause)) {
            const pattern = clause[key]?.$regex;
            if (pattern) {
              const reg = new RegExp(pattern, clause[key].$options || 'i');
              if (reg.test(String(b[key] || ''))) return true;
            } else if (String(b[key]) === String(clause[key])) {
              return true;
            }
          }
          return false;
        });
      });
    }

    let sortFn = (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0);

    const cursor = {
      sort(sortDoc) {
        if (sortDoc.name) {
          const dir = sortDoc.name;
          sortFn = (a, b) => (dir === 1 ? String(a.name).localeCompare(String(b.name)) : String(b.name).localeCompare(String(a.name)));
        } else if (sortDoc.zipSize) {
          const dir = sortDoc.zipSize;
          sortFn = (a, b) => (dir === 1 ? a.zipSize - b.zipSize : b.zipSize - a.zipSize);
        }
        return cursor;
      },
      skip(n) {
        bundles = bundles.slice(n);
        return cursor;
      },
      limit(n) {
        bundles = bundles.slice(0, n);
        return cursor;
      },
      async toArray() {
        return [...bundles].sort(sortFn);
      },
    };
    return cursor;
  },

  async findOne(query) {
    const bundles = readFallbackBundles();
    return bundles.find((b) => {
      if (query.buildId && b.buildId === query.buildId) return true;
      if (query._id && (String(b._id) === String(query._id) || String(b.buildId) === String(query._id))) return true;
      if (query.$or) {
        return query.$or.some((clause) => {
          if (clause._id && (String(b._id) === String(clause._id) || String(b.buildId) === String(clause._id))) return true;
          if (clause.buildId && b.buildId === clause.buildId) return true;
          return false;
        });
      }
      return false;
    }) || null;
  },

  async deleteOne(query) {
    let bundles = readFallbackBundles();
    const prevLen = bundles.length;
    bundles = bundles.filter((b) => {
      if (query._id && (String(b._id) === String(query._id) || String(b.buildId) === String(query._id))) return false;
      if (query.buildId && b.buildId === query.buildId) return false;
      return true;
    });
    writeFallbackBundles(bundles);
    return { deletedCount: prevLen - bundles.length };
  },

  aggregate(pipeline = []) {
    return {
      async toArray() {
        const bundles = readFallbackBundles();
        let totalZipBytes = 0;
        let totalRawBytes = 0;
        let totalModules = 0;
        for (const b of bundles) {
          totalZipBytes += Number(b.zipSize || 0);
          totalRawBytes += Number(b.rawSize || 0);
          totalModules += Number(b.fileCount || 0);
        }
        return [{ _id: null, totalZipBytes, totalRawBytes, totalModules }];
      },
    };
  },
};

export async function connect(retryOnFailure = true) {
  if (db) return db;

  try {
    client = new MongoClient(config.mongoUri, {
      serverSelectionTimeoutMS: 5000,
    });

    await client.connect();
    db = client.db(config.dbName);
    bucket = new GridFSBucket(db, { bucketName: config.bucketName });

    // Speeds up the library listing (sort by date) and the search box.
    await db.collection(`${config.bucketName}.files`).createIndexes([
      { key: { uploadDate: -1 } },
      { key: { filename: 1 } },
    ]);

    // Same idea for the pad list.
    await db.collection(config.padCollection).createIndexes([
      { key: { updatedAt: -1 } },
      { key: { title: 1 } },
    ]);

    // Indexing for enterprise payloads and sub-pads
    await db.collection('payloads').createIndexes([
      { key: { updatedAt: -1 } },
      { key: { region: 1 } },
      { key: { erp: 1 } },
      { key: { name: 1 } },
    ]);

    // Indexing for pad version history & audit logs
    await db.collection('pad_history').createIndexes([
      { key: { padId: 1, version: -1 } },
      { key: { createdAt: -1 } },
    ]);

    // Indexing for package bundles (offline node_modules builds)
    await db.collection('packages').createIndexes([
      { key: { createdAt: -1 } },
      { key: { name: 1 } },
      { key: { buildId: 1 }, unique: true, sparse: true },
    ]);

    if (reconnectTimer) {
      clearInterval(reconnectTimer);
      reconnectTimer = null;
    }

    console.log(`[db] Connected to MongoDB at ${redactedUri()} -> db "${config.dbName}", bucket "${config.bucketName}"`);
    return db;
  } catch (err) {
    client = undefined;
    db = undefined;
    bucket = undefined;

    if (!retryOnFailure) throw err;

    console.warn(`[db:notice] MongoDB not available at ${redactedUri()} (${err.message})`);
    console.warn(`[db:notice] File Vault running in Standalone/Offline mode. Packages & offline tools active!`);
    console.warn(`[db:notice] Auto-reconnect enabled (retrying in background every 10s)...`);

    if (!reconnectTimer) {
      reconnectTimer = setInterval(async () => {
        try {
          await connect(false);
        } catch {}
      }, 10000);
    }

    return null;
  }
}

export function isConnected() {
  return !!db;
}

export function getDb() {
  if (!db) throw new Error('Database not connected yet.');
  return db;
}

export function getBucket() {
  if (!bucket) throw new Error('GridFS bucket not available (database offline).');
  return bucket;
}

/** The GridFS metadata collection — one document per stored file. */
export function getFilesCollection() {
  return getDb().collection(`${config.bucketName}.files`);
}

/** Shared text/code pads — one document per pad. */
export function getPadsCollection() {
  return getDb().collection(config.padCollection);
}

/** Enterprise Payloads & Sub-Pads collection */
export function getPayloadsCollection() {
  return getDb().collection('payloads');
}

/** Pad Revision History & Audit Logs collection */
export function getPadHistoryCollection() {
  return getDb().collection('pad_history');
}

/** Offline node_modules packages & bundles collection (with offline fallback) */
export function getPackagesCollection() {
  if (!db) {
    return fallbackPackagesCollection;
  }
  return db.collection('packages');
}

export async function close() {
  if (reconnectTimer) {
    clearInterval(reconnectTimer);
    reconnectTimer = null;
  }
  if (client) await client.close();
  client = undefined;
  db = undefined;
  bucket = undefined;
}
