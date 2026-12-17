import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { getSupabaseServerClient } from '@/lib/supabaseClient';

interface StoredAdmin {
  id: string;
  email: string;
  full_name: string;
  role: string;
  created_at: string;
  password_hash: string;
}

// Runtime fallback store (used when Supabase is unavailable). Hashes never leave this module.
const adminStore: StoredAdmin[] = [];

/** Public (hash-free) view of fallback admins. */
export function listInMemoryAdmins() {
  return adminStore.map(({ password_hash, ...rest }) => rest);
}

export function addInMemoryAdmin(a: StoredAdmin) {
  if (!adminStore.some((x) => x.email === a.email)) adminStore.unshift(a);
}

// scrypt with a random per-password salt. Format: scrypt$<saltHex>$<hashHex>
export function hashAdminPassword(plainText: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(plainText, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function verifyPassword(plainText: string, stored: string | undefined | null): boolean {
  if (!stored) return false;
  const [scheme, saltHex, hashHex] = stored.split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false; // legacy/unknown hashes rejected
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(plainText, Buffer.from(saltHex, 'hex'), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function safeEqualStr(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Returns the canonical admin email on success, otherwise null. */
export async function verifyAdminCredentials(email: string, plainPass: string): Promise<string | null> {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail || !plainPass) return null;

  // 1. Master admin from environment (no hardcoded default password)
  const masterEmail = (process.env.ADMIN_EMAIL || 'admin@uds.edu.gh').toLowerCase();
  const masterPass = process.env.ADMIN_PASSWORD;
  if (masterPass && (cleanEmail === masterEmail || cleanEmail === 'admin')) {
    if (safeEqualStr(plainPass, masterPass)) return masterEmail;
  }

  // 2. Supabase admin_users
  try {
    const supabase = getSupabaseServerClient();
    const { data } = await supabase.from('admin_users').select('*').eq('email', cleanEmail).single();
    if (data && verifyPassword(plainPass, data.password_hash)) return cleanEmail;
  } catch {
    // fall through to in-memory
  }

  // 3. In-memory fallback: password is always verified
  const found = adminStore.find((a) => a.email === cleanEmail);
  if (found && verifyPassword(plainPass, found.password_hash)) return cleanEmail;

  return null;
}
