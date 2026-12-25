import { randomUUID } from 'node:crypto';
import {
  appendFileSync,
  closeSync,
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import type { Request, Response } from 'express';
import { config } from '../config.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STAGING_TTL_MS = 60 * 60 * 1000;

export function extForAudioMime(mimeType: string): string {
  switch (mimeType) {
    case 'audio/wav': return 'wav';
    case 'audio/mpeg': return 'mp3';
    case 'audio/ogg': return 'ogg';
    case 'audio/mp4': return 'm4a';
    case 'audio/flac': return 'flac';
    case 'audio/webm': return 'webm';
    default: return 'bin';
  }
}

export function resolveMediaPath(relativePointer: string, baseDir = config.dataDir): string {
  const root = resolve(baseDir);
  const full = resolve(root, relativePointer);
  if (full !== root && !full.startsWith(root + sep)) {
    throw new Error('Invalid media path');
  }
  return full;
}

function stagingDir(baseDir = config.dataDir): string {
  return join(baseDir, 'textbooks', '.staging');
}

function writeAtomic(fullPath: string, bytes: Buffer): void {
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

export function writeAudioFile(bytes: Buffer, mimeType: string, baseDir = config.dataDir): { filePath: string; byteSize: number } {
  const filePath = `audio/${randomUUID()}.${extForAudioMime(mimeType)}`;
  writeAtomic(resolveMediaPath(filePath, baseDir), bytes);
  return { filePath, byteSize: bytes.length };
}

export function copyAudioFile(sourcePointer: string, mimeType: string, baseDir = config.dataDir): { filePath: string; byteSize: number } {
  const source = resolveMediaPath(sourcePointer, baseDir);
  const filePath = `audio/${randomUUID()}.${extForAudioMime(mimeType)}`;
  const dest = resolveMediaPath(filePath, baseDir);
  mkdirSync(dirname(dest), { recursive: true });
  const temp = `${dest}.tmp-${randomUUID()}`;
  try {
    copyFileSync(source, temp);
    renameSync(temp, dest);
  } catch (err) {
    rmSync(temp, { force: true });
    throw err;
  }
  return { filePath, byteSize: statSync(dest).size };
}

export function validateDocumentBytes(bytes: Buffer, format: 'pdf' | 'epub'): boolean {
  if (format === 'pdf') return bytes.subarray(0, 1024).includes('%PDF-');
  return bytes.subarray(0, 4).equals(Buffer.from('PK\x03\x04'))
    && bytes.includes('META-INF/container.xml')
    && bytes.includes('application/epub+zip');
}

export function validateDocumentFile(filePath: string, format: 'pdf' | 'epub'): boolean {
  if (format === 'pdf') {
    const fd = openSync(filePath, 'r');
    try {
      const header = Buffer.alloc(1024);
      const read = readSync(fd, header, 0, header.length, 0);
      return header.subarray(0, read).includes('%PDF-');
    } finally {
      closeSync(fd);
    }
  }
  const bytes = readFileSync(filePath);
  return validateDocumentBytes(bytes, 'epub');
}

export function writeTextbookFile(id: string, format: 'pdf' | 'epub', bytes: Buffer, baseDir = config.dataDir): { filePath: string; byteSize: number } {
  const filePath = `textbooks/${id}.${format}`;
  writeAtomic(resolveMediaPath(filePath, baseDir), bytes);
  return { filePath, byteSize: bytes.length };
}

function purgeStaleUploads(dir: string): void {
  try {
    const cutoff = Date.now() - STAGING_TTL_MS;
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      try {
        if (statSync(full).mtimeMs < cutoff) rmSync(full, { force: true });
      } catch { /* Ignore concurrently removed staging file. */ }
    }
  } catch { /* Directory may not exist yet. */ }
}

function stagedPath(uploadId: string, baseDir = config.dataDir): string {
  if (!UUID_RE.test(uploadId)) throw new Error('Invalid upload ID');
  return join(stagingDir(baseDir), `${uploadId}.part`);
}

export function createStagedUpload(baseDir = config.dataDir): string {
  const dir = stagingDir(baseDir);
  mkdirSync(dir, { recursive: true });
  purgeStaleUploads(dir);
  const uploadId = randomUUID();
  writeFileSync(stagedPath(uploadId, baseDir), Buffer.alloc(0));
  return uploadId;
}

export function appendStagedChunk(
  uploadId: string,
  expectedOffset: number,
  chunk: Buffer,
  maxBytes: number,
  baseDir = config.dataDir,
): number {
  const part = stagedPath(uploadId, baseDir);
  if (!existsSync(part)) throw Object.assign(new Error('Upload session not found'), { status: 404 });
  const current = statSync(part).size;
  if (current !== expectedOffset) {
    throw Object.assign(new Error('Upload offset mismatch'), { status: 409, offset: current });
  }
  const next = current + chunk.length;
  if (next > maxBytes) {
    throw Object.assign(new Error('File exceeds the maximum allowed size'), { status: 413 });
  }
  appendFileSync(part, chunk);
  return next;
}

export function finalizeStagedTextbook(
  uploadId: string,
  id: string,
  format: 'pdf' | 'epub',
  expectedSize: number,
  baseDir = config.dataDir,
): { filePath: string; byteSize: number } {
  const part = stagedPath(uploadId, baseDir);
  if (!existsSync(part)) throw Object.assign(new Error('Upload session not found'), { status: 404 });
  const size = statSync(part).size;
  if (size !== expectedSize || size <= 0) {
    rmSync(part, { force: true });
    throw Object.assign(new Error('Uploaded file size does not match'), { status: 400 });
  }
  if (!validateDocumentFile(part, format)) {
    rmSync(part, { force: true });
    throw Object.assign(new Error('Choose a valid PDF or EPUB file'), { status: 400 });
  }
  const filePath = `textbooks/${id}.${format}`;
  const dest = resolveMediaPath(filePath, baseDir);
  mkdirSync(dirname(dest), { recursive: true });
  renameSync(part, dest);
  return { filePath, byteSize: size };
}

export function removeStagedUpload(uploadId: string, baseDir = config.dataDir): void {
  try {
    rmSync(stagedPath(uploadId, baseDir), { force: true });
  } catch { /* Ignore invalid or missing staging file. */ }
}

export function removeMediaFile(relativePointer: string | null | undefined, baseDir = config.dataDir): void {
  if (!relativePointer) return;
  try {
    rmSync(resolveMediaPath(relativePointer, baseDir), { force: true });
  } catch { /* Ignore invalid or already-deleted media files. */ }
}

export function streamMediaFile(
  req: Request,
  res: Response,
  opts: {
    filePath: string;
    byteSize: number;
    contentType: string;
    cacheControl: string;
    disposition?: string;
    baseDir?: string;
  },
): void {
  let fullPath: string;
  try {
    fullPath = resolveMediaPath(opts.filePath, opts.baseDir);
  } catch {
    res.status(404).json({ error: 'File unavailable' });
    return;
  }
  if (!existsSync(fullPath)) {
    res.status(404).json({ error: 'File unavailable' });
    return;
  }
  const size = opts.byteSize;
  res.set('Accept-Ranges', 'bytes');
  if (size === 0) {
    res.set({
      'Content-Type': opts.contentType,
      'Content-Length': '0',
      'Cache-Control': opts.cacheControl,
      'X-Content-Type-Options': 'nosniff',
      ...(opts.disposition ? { 'Content-Disposition': opts.disposition } : {}),
    });
    res.end();
    return;
  }
  let start = 0;
  let end = size - 1;
  const ranges = req.range(size);
  if (ranges !== undefined) {
    if (typeof ranges === 'number' || ranges.type !== 'bytes' || ranges.length !== 1) {
      res.status(416).set('Content-Range', 'bytes */' + size).end();
      return;
    }
    ({ start, end } = ranges[0]);
    res.status(206).set('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  const length = end - start + 1;
  res.set({
    'Content-Type': opts.contentType,
    'Content-Length': String(length),
    'Cache-Control': opts.cacheControl,
    'X-Content-Type-Options': 'nosniff',
    ...(opts.disposition ? { 'Content-Disposition': opts.disposition } : {}),
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = createReadStream(fullPath, { start, end });
  res.on('close', () => stream.destroy());
  stream.on('error', () => {
    if (!res.headersSent) res.status(404).end();
    else res.destroy();
  });
  stream.pipe(res);
}
