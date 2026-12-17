import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabaseClient';
import { readPaymentProof } from '@/lib/paymentProof';
import { appendAuditLog } from '@/lib/auditLog';

export const runtime = 'nodejs';

// Admin-only (protected by middleware): stream the private payment screenshot.
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const adminEmail = req.headers.get('x-admin-email');
  if (!adminEmail) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data } = await getSupabaseServerClient()
    .from('applications')
    .select('payment_proof_path, payment_proof_mime, application_number')
    .eq('id', params.id)
    .single();

  if (!data?.payment_proof_path) return NextResponse.json({ error: 'No payment proof found.' }, { status: 404 });

  const buf = await readPaymentProof(data.payment_proof_path);
  if (!buf) return NextResponse.json({ error: 'Proof file unavailable.' }, { status: 404 });

  await appendAuditLog({
    admin_email: adminEmail,
    action: 'VIEWED_PAYMENT_PROOF',
    target_resource: data.application_number || params.id,
  });

  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type': data.payment_proof_mime || 'application/octet-stream',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'inline',
    },
  });
}
