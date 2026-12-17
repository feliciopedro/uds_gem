import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { getSupabaseServerClient } from '@/lib/supabaseClient';
import { sendConfirmationSMS } from '@/lib/mnotify';
import { MAX_PROOF_BYTES, detectImageType, sha256Hex, storePaymentProof } from '@/lib/paymentProof';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const draftId = String(form.get('draftId') || '');
    const reference = String(form.get('reference') || '').trim().slice(0, 100);
    const file = form.get('proof');

    if (!draftId) return NextResponse.json({ error: 'Missing application draft.' }, { status: 400 });
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Please upload a screenshot of your payment.' }, { status: 400 });
    }
    if (file.size === 0 || file.size > MAX_PROOF_BYTES) {
      return NextResponse.json({ error: 'Screenshot must be an image of at most 5 MB.' }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const type = detectImageType(buf);
    if (!type) {
      return NextResponse.json({ error: 'Only PNG, JPG or WEBP images are accepted.' }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();
    const currentYear = new Date().getFullYear();

    let draft: any = null;
    try {
      const { data } = await supabase.from('applications').select('*').eq('id', draftId).single();
      if (data) draft = data;
    } catch {
      // DB unavailable: continue in fallback mode
    }

    if (draft && (draft.payment_status === 'paid' || draft.payment_status === 'proof_submitted')) {
      return NextResponse.json(
        { error: 'A payment proof has already been submitted for this application.' },
        { status: 409 }
      );
    }

    // Store the file privately (never publicly reachable), keyed by draft + content hash
    const proofHash = sha256Hex(buf);
    const storedPath = await storePaymentProof(`${draftId}-${proofHash.slice(0, 16)}.${type.ext}`, buf, type.mime);

    // Application number (atomic DB sequence, with fallback)
    let appNumber: string | null = draft?.application_number || null;
    if (!appNumber) {
      try {
        const { data: dbNumber, error } = await supabase.rpc('generate_next_application_number');
        if (!error && dbNumber) appNumber = dbNumber;
      } catch {
        // fall back below
      }
    }
    if (!appNumber) {
      appNumber = `NSCD-${currentYear}-${Math.floor(10000 + Math.random() * 90000)}`;
    }

    const now = new Date().toISOString();
    const update = {
      application_number: appNumber,
      payment_status: 'proof_submitted',
      application_status: 'submitted',
      payment_reference: reference || null,
      payment_proof_path: storedPath,
      payment_proof_mime: type.mime,
      payment_proof_hash: proofHash,
      payment_proof_uploaded_at: now,
      updated_at: now,
    };
    const dataHash = createHash('sha256')
      .update(JSON.stringify({ ...(draft || { id: draftId }), ...update }))
      .digest('hex');

    if (draft) {
      const { error } = await supabase
        .from('applications')
        .update({ ...update, data_hash: dataHash })
        .eq('id', draftId);
      if (error) {
        console.error('Failed to save payment proof metadata:', error.message);
        return NextResponse.json({ error: 'Could not save your submission. Please try again.' }, { status: 500 });
      }
    }

    // Append-only audit entry
    try {
      await supabase.from('application_audit_logs').insert({
        application_id: draft ? draftId : null,
        action: 'PAYMENT_PROOF_SUBMITTED',
        details: {
          application_number: appNumber,
          payment_status: 'proof_submitted',
          proof_sha256: proofHash,
          payment_reference: reference || null,
        },
        timestamp: now,
        entry_hash: dataHash,
      });
    } catch (auditErr) {
      console.warn('Audit log insert warning:', auditErr);
    }

    // Acknowledgement SMS (does not affect submission)
    let smsStatus: 'sent' | 'failed' = 'failed';
    const phone = draft?.phone || String(form.get('phone') || '');
    const firstName = draft?.first_name || String(form.get('firstName') || 'Applicant');
    if (phone) {
      try {
        const sms = await sendConfirmationSMS({ firstName, phone, applicationNumber: appNumber });
        smsStatus = sms.success ? 'sent' : 'failed';
      } catch {
        smsStatus = 'failed';
      }
      if (draft) await supabase.from('applications').update({ sms_status: smsStatus }).eq('id', draftId);
    }

    return NextResponse.json({
      success: true,
      applicationNumber: appNumber,
      payment_status: 'proof_submitted',
      application_status: 'submitted',
      sms_status: smsStatus,
      dataHash,
      submittedAt: now,
    });
  } catch (err: any) {
    console.error('Payment proof endpoint error:', err);
    return NextResponse.json({ error: 'Payment proof upload failed. Please try again.' }, { status: 500 });
  }
}
