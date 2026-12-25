import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { extForAudioMime } from '../lib/mediaFiles.js';

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'migrations');

function hasColumn(db: Database.Database, table: string, column: string): boolean {
  const rows = db.pragma(`table_info(${table})`) as Array<{ name: string }>;
  return rows.some(row => row.name === column);
}

function writeExtractedFile(fullPath: string, bytes: Buffer): void {
  mkdirSync(dirname(fullPath), { recursive: true });
  const temp = `${fullPath}.tmp-${randomUUID()}`;
  try {
    writeFileSync(temp, bytes);
    renameSync(temp, fullPath);
  } catch (err) {
    rmSync(temp, { force: true });
    throw err;
  }
}

function extractMediaBlobsToDisk(db: Database.Database, targetDir: string): number {
  let extracted = 0;

  if (hasColumn(db, 'content_audio', 'bytes')) {
    const stmt = db.prepare('SELECT content_id, mime_type, bytes FROM content_audio');
    for (const row of stmt.iterate() as Iterable<{ content_id: string; mime_type: string; bytes: Buffer }>) {
      const dest = join(targetDir, 'audio', `${row.content_id}.${extForAudioMime(row.mime_type)}`);
      writeExtractedFile(dest, row.bytes);
      extracted += 1;
    }
  }

  if (hasColumn(db, 'textbooks', 'data')) {
    const stmt = db.prepare('SELECT id, format, data FROM textbooks');
    for (const row of stmt.iterate() as Iterable<{ id: string; format: string; data: Buffer }>) {
      const dest = join(targetDir, 'textbooks', `${row.id}.${row.format}`);
      writeExtractedFile(dest, row.data);
      extracted += 1;
    }
  }

  return extracted;
}

export function runMigrations(db: Database.Database, dataDir?: string): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const applied = new Set(
    db.prepare('SELECT name FROM schema_migrations').all().map((row) => (row as { name: string }).name)
  );

  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  if (!db.memory && applied.size && files.some(file => !applied.has(file))) {
    const backup = db.name + '.before-' + Date.now() + '.sqlite3';
    db.prepare('VACUUM INTO ?').run(backup);
    const copy = new Database(backup, { readonly: true });
    try {
      if (copy.pragma('integrity_check', { simple: true }) !== 'ok') throw new Error('Invalid migration backup');
    } finally {
      copy.close();
    }
  }

  const targetDir = dataDir
    ? resolve(dataDir)
    : !db.memory
      ? dirname(db.name)
      : process.env.DATA_DIR
        ? resolve(process.env.DATA_DIR)
        : resolve('data');

  let shouldVacuum = false;

  for (const file of files) {
    if (applied.has(file)) continue;
    if (file === '017_disk_media.sql') {
      const extracted = extractMediaBlobsToDisk(db, targetDir);
      if (extracted > 0 && !db.memory) shouldVacuum = true;
    }
    const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
    const run = db.transaction(() => {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run(file);
    });
    // Foreign keys are off for the duration of the migration (never inside
    // the transaction — SQLite ignores this pragma mid-transaction). A
    // migration that rebuilds a table (e.g. to change a CHECK constraint)
    // has to DROP the old table, and SQLite's DROP TABLE performs an
    // implicit cascading DELETE against every referencing child row when
    // foreign keys are enforced — silently wiping unrelated data. Disabling
    // enforcement for the rebuild avoids that; it's restored immediately
    // after and never applies to normal app operation.
    db.pragma('foreign_keys = OFF');
    try {
      run();
    } finally {
      db.pragma('foreign_keys = ON');
    }
    console.log(`[migrate] applied ${file}`);
  }

  if (shouldVacuum) {
    db.exec('VACUUM');
  }
}
