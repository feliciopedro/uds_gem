import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabaseClient';
import { appendAuditLog } from '@/lib/auditLog';

// Admin decision on a submitted payment proof (approve => 'paid', reject => 'rejected').
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const adminEmail = req.headers.get('x-admin-email');
  if (!adminEmail) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { decision, note } = await req.json();
  if (decision !== 'approve' && decision !== 'reject') {
    return NextResponse.json({ error: 'Decision must be approve or reject.' }, { status: 400 });
  }
  if (decision === 'reject' && !String(note || '').trim()) {
    return NextResponse.json({ error: 'A reason is required when rejecting.' }, { status: 400 });
  }

  const supabase = getSupabaseServerClient();
  const { data: app } = await supabase
    .from('applications')
    .select('id, application_number, payment_status')
    .eq('id', params.id)
    .single();

  if (!app) return NextResponse.json({ error: 'Application not found.' }, { status: 404 });
  if (app.payment_status !== 'proof_submitted') {
    return NextResponse.json({ error: 'No pending payment proof to review.' }, { status: 409 });
  }

  const newStatus = decision === 'approve' ? 'paid' : 'rejected';
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('applications')
    .update({
      payment_status: newStatus,
      payment_reviewed_by: adminEmail,
      payment_reviewed_at: now,
      payment_review_note: note ? String(note).slice(0, 500) : null,
      updated_at: now,
    })
    .eq('id', params.id);

  if (error) return NextResponse.json({ error: 'Could not save decision.' }, { status: 500 });

  await appendAuditLog({
    admin_email: adminEmail,
    action: decision === 'approve' ? 'PAYMENT_APPROVED' : 'PAYMENT_REJECTED',
    target_resource: app.application_number || params.id,
    details: { note: note ? String(note).slice(0, 500) : null },
  });

  return NextResponse.json({ success: true, payment_status: newStatus });
}
