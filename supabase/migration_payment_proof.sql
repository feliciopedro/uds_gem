-- Manual payment (screenshot proof) migration
-- payment_status values: 'pending' | 'proof_submitted' | 'paid' (approved by admin) | 'rejected'

ALTER TABLE applications ADD COLUMN IF NOT EXISTS payment_reference TEXT;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS payment_proof_path TEXT;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS payment_proof_mime TEXT;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS payment_proof_hash TEXT;       -- SHA-256 of the uploaded file
ALTER TABLE applications ADD COLUMN IF NOT EXISTS payment_proof_uploaded_at TIMESTAMPTZ;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS payment_reviewed_by TEXT;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS payment_reviewed_at TIMESTAMPTZ;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS payment_review_note TEXT;

-- Hash chain column for the admin audit trail
ALTER TABLE admin_audit_logs ADD COLUMN IF NOT EXISTS prev_hash TEXT;

-- Private storage bucket for payment screenshots (no public access)
INSERT INTO storage.buckets (id, name, public)
VALUES ('payment-proofs', 'payment-proofs', false)
ON CONFLICT (id) DO NOTHING;

-- Proofs are only ever read/written by the server using the service role key.
-- Do NOT add storage policies for anon/authenticated roles.
