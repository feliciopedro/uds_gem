import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/session';
import { appendAuditLog } from '@/lib/auditLog';

export async function POST(req: NextRequest) {
  const session = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value).catch(() => null);
  if (session) {
    await appendAuditLog({ admin_email: session.email, action: 'ADMIN_LOGOUT', target_resource: 'Admin Portal' });
  }
  const response = NextResponse.json({ success: true });
  response.cookies.set(SESSION_COOKIE, '', { httpOnly: true, maxAge: 0, path: '/' });
  return response;
}
