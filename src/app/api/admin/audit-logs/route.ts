import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabaseClient';
import { appendAuditLog, getMemoryAuditLog } from '@/lib/auditLog';

// Read-only listing + append-only creation. No update/delete endpoints exist.
export async function GET() {
  try {
    const supabase = getSupabaseServerClient();

    let auditLogs: any[] = [];
    try {
      const { data, error } = await supabase
        .from('admin_audit_logs')
        .select('*')
        .order('timestamp', { ascending: false });
      if (!error && data && data.length > 0) auditLogs = data;
    } catch (e) {
      console.warn('Supabase admin_audit_logs fetch fallback active:', e);
    }

    if (auditLogs.length === 0) auditLogs = getMemoryAuditLog();

    return NextResponse.json({ success: true, logs: auditLogs });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error fetching audit logs' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    // Identity comes from the verified session (set by middleware), never from the client body.
    const adminEmail = req.headers.get('x-admin-email');
    if (!adminEmail) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { action, target_resource, details } = await req.json();
    const log = await appendAuditLog({
      admin_email: adminEmail,
      action: String(action || 'ADMIN_ACTION'),
      target_resource: target_resource ? String(target_resource) : 'System',
      details: details || {},
    });
    return NextResponse.json({ success: true, log });
  } catch (err: any) {
    console.error('Create admin audit log error:', err);
    return NextResponse.json({ error: err.message || 'Error creating audit log' }, { status: 500 });
  }
}
