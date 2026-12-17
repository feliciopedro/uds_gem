import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { getSupabaseServerClient } from '@/lib/supabaseClient';

export const MAX_PROOF_BYTES = 5 * 1024 * 1024; // 5 MB
const BUCKET = 'payment-proofs';
const LOCAL_DIR = path.join(process.cwd(), '.private-uploads', BUCKET);

/** Detect the real image type from magic bytes (never trust the client MIME/extension). */
export function detectImageType(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  if (buf.length > 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

export function sha256Hex(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

function safeName(key: string) {
  return key.replace(/[^a-zA-Z0-9._-]/g, '_');
}

/** Store the proof privately. Tries Supabase Storage, falls back to a non-public local folder. */
export async function storePaymentProof(key: string, buf: Buffer, mime: string): Promise<string> {
  const name = safeName(key);
  try {
    const supabase = getSupabaseServerClient();
    const { error } = await supabase.storage.from(BUCKET).upload(name, buf, { contentType: mime, upsert: false });
    if (!error) return `supabase:${name}`;
    console.warn('Supabase storage upload failed, using local fallback:', error.message);
  } catch (e) {
    console.warn('Supabase storage unavailable, using local fallback:', e);
  }
  await fs.mkdir(LOCAL_DIR, { recursive: true });
  await fs.writeFile(path.join(LOCAL_DIR, name), buf, { flag: 'wx' }); // never overwrite
  return `local:${name}`;
}

export async function readPaymentProof(stored: string): Promise<Buffer | null> {
  const [kind, ...rest] = stored.split(':');
  const name = safeName(rest.join(':'));
  try {
    if (kind === 'supabase') {
      const { data, error } = await getSupabaseServerClient().storage.from(BUCKET).download(name);
      if (error || !data) return null;
      return Buffer.from(await data.arrayBuffer());
    }
    if (kind === 'local') {
      return await fs.readFile(path.join(LOCAL_DIR, name));
    }
  } catch (e) {
    console.warn('Reading payment proof failed:', e);
  }
  return null;
}
