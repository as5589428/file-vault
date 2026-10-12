import { MongoClient, GridFSBucket } from 'mongodb';
import { config, redactedUri } from './config.js';

let client;
let db;
let bucket;

export async function connect() {
  if (db) return db;

  client = new MongoClient(config.mongoUri, {
    serverSelectionTimeoutMS: 10000,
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

  console.log(`[db] connected to ${redactedUri()} -> db "${config.dbName}", bucket "${config.bucketName}"`);
  return db;
}

export function getDb() {
  if (!db) throw new Error('Database not connected yet. Call connect() first.');
  return db;
}

export function getBucket() {
  if (!bucket) throw new Error('Database not connected yet. Call connect() first.');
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

export async function close() {
  if (client) await client.close();
  client = undefined;
  db = undefined;
  bucket = undefined;
}
