import { raw, type Request, type Response } from 'express';

const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
export const parseContentUpload = raw({ type: 'multipart/form-data', limit: '26mb', inflate: false });

export interface StoredAudio {
  mime_type: string;
  bytes: Buffer;
}

interface UploadedAudio extends StoredAudio {
  name: string;
}

function audioType(bytes: Buffer) {
  const ascii = (start: number, end: number) => bytes.toString('ascii', start, end);
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return 'audio/wav';
  if (ascii(0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 0x06))) return 'audio/mpeg';
  if (ascii(0, 4) === 'OggS') return 'audio/ogg';
  if (ascii(4, 8) === 'ftyp') return 'audio/mp4';
  if (ascii(0, 4) === 'fLaC') return 'audio/flac';
  if (bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return 'audio/webm';
  return undefined;
}

export async function readContentUpload(req: Request): Promise<{ body: unknown; audio?: UploadedAudio }> {
  if (!req.is('multipart/form-data')) return { body: req.body };
  const form = await new Request('http://localhost', {
    method: 'POST',
    headers: { 'Content-Type': req.get('Content-Type')! },
    body: new Uint8Array(req.body),
  }).formData();
  const payload = form.get('content');
  const file = form.get('audio');
  if (typeof payload !== 'string' || !file || typeof file === 'string') {
    throw new Error('Include one audio file and its listening content.');
  }
  if (file.size > MAX_AUDIO_BYTES) throw new Error('Choose an audio file up to 25 MB.');
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime_type = audioType(bytes);
  if (!mime_type) throw new Error('Choose an MP3, M4A, WAV, OGG, FLAC or WebM audio file.');
  let body: unknown;
  try {
    body = JSON.parse(payload);
  } catch {
    throw new Error('Invalid listening content.');
  }
  return { body, audio: { name: file.name.trim().slice(0, 255) || 'Recording', bytes, mime_type } };
}

export function sendListeningAudio(res: Response, audio: StoredAudio | undefined) {
  if (!audio) {
    res.status(404).json({ error: 'Audio not found' });
    return;
  }
  res.set('Cache-Control', 'private, no-store')
    .set('X-Content-Type-Options', 'nosniff')
    .type(audio.mime_type)
    .send(audio.bytes);
}
