import { createHash } from 'node:crypto';
import { getSupabaseServerClient } from '@/lib/supabaseClient';

export interface AdminAuditRecord {
  id: string;
  admin_email: string;
  action: string;
  target_resource: string;
  details: unknown;
  timestamp: string;
  prev_hash: string;
  entry_hash: string;
}

const GENESIS = '0'.repeat(64);

// Append-only: there is intentionally no update/delete function.
const memoryLog: AdminAuditRecord[] = [];

export function getMemoryAuditLog(): AdminAuditRecord[] {
  return [...memoryLog].reverse();
}

function computeHash(r: Omit<AdminAuditRecord, 'entry_hash'>): string {
  return createHash('sha256')
    .update(
      JSON.stringify([r.id, r.admin_email, r.action, r.target_resource, r.details, r.timestamp, r.prev_hash])
    )
    .digest('hex');
}

/** Append a hash-chained entry (each entry commits to the previous one). */
export async function appendAuditLog(input: {
  admin_email: string;
  action: string;
  target_resource?: string;
  details?: unknown;
}): Promise<AdminAuditRecord> {
  const supabase = getSupabaseServerClient();

  let prev_hash = memoryLog.length ? memoryLog[memoryLog.length - 1].entry_hash : GENESIS;
  try {
    const { data } = await supabase
      .from('admin_audit_logs')
      .select('entry_hash')
      .order('timestamp', { ascending: false })
      .limit(1);
    if (data && data.length > 0) prev_hash = data[0].entry_hash;
  } catch {
    // use in-memory chain head
  }

  const base = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    admin_email: input.admin_email,
    action: input.action,
    target_resource: input.target_resource || 'System',
    details: input.details ?? {},
    timestamp: new Date().toISOString(),
    prev_hash,
  };
  const record: AdminAuditRecord = { ...base, entry_hash: computeHash(base) };

  try {
    await supabase.from('admin_audit_logs').insert(record);
  } catch (e) {
    console.warn('admin_audit_logs insert fallback active:', e);
  }
  memoryLog.push(record);
  return record;
}
