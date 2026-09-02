import 'dotenv/config';

function num(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const config = {
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017',
  dbName: process.env.DB_NAME || 'file_vault',
  bucketName: process.env.GRIDFS_BUCKET || 'uploads',
  port: num(process.env.PORT, 3000),
  maxFileSizeMb: num(process.env.MAX_FILE_SIZE_MB, 100),
  maxFilesPerRequest: num(process.env.MAX_FILES_PER_REQUEST, 25),

  /* Shared text/code pads. */
  padCollection: process.env.PADS_COLLECTION || 'pads',
  maxPadLines: num(process.env.MAX_PAD_LINES, 100000),
  // Backstop for the line limit: 100k lines of minified code can still be huge,
  // and every open pad is held in memory to broadcast edits. Sized to leave
  // 200 characters per line of headroom at the line limit.
  maxPadChars: num(process.env.MAX_PAD_CHARS, 20_000_000),
  maxPadTitleLength: 120,

  /*
   * Denominator for the storage bar. Left at 0, the bar measures the disk
   * behind MongoDB (via dbStats). Set it when that number is meaningless or
   * hidden — Atlas shared tiers do not report filesystem size, and an M0 is
   * capped at 512 MB regardless of the disk underneath it.
   */
  storageQuotaMb: num(process.env.STORAGE_QUOTA_MB, 0),
};

config.maxFileSizeBytes = Math.round(config.maxFileSizeMb * 1024 * 1024);

/** Connection string with the password blanked out, safe to print in logs. */
export function redactedUri() {
  return config.mongoUri.replace(/\/\/([^:@/]+):([^@/]+)@/, '//$1:****@');
}
