import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminCredentials } from '@/lib/adminAuth';
import { appendAuditLog } from '@/lib/auditLog';
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, createSessionToken } from '@/lib/session';

// Basic in-memory throttling: 5 failures per IP+username per 15 minutes
const attempts = new Map<string, { count: number; first: number }>();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 5;

export async function POST(req: NextRequest) {
  try {
    const { username, password } = await req.json();
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    const key = `${ip}|${String(username || '').trim().toLowerCase()}`;

    const rec = attempts.get(key);
    if (rec && Date.now() - rec.first < WINDOW_MS && rec.count >= MAX_FAILS) {
      return NextResponse.json({ error: 'Too many failed attempts. Try again later.' }, { status: 429 });
    }

    const email = await verifyAdminCredentials(String(username || ''), String(password || ''));

    if (!email) {
      const fresh = rec && Date.now() - rec.first < WINDOW_MS ? rec : { count: 0, first: Date.now() };
      fresh.count += 1;
      attempts.set(key, fresh);
      await appendAuditLog({
        admin_email: String(username || 'unknown').slice(0, 120),
        action: 'ADMIN_LOGIN_FAILED',
        target_resource: 'Admin Portal',
        details: { ip },
      });
      return NextResponse.json(
        { error: 'Invalid admin credentials. Please check your email and password.' },
        { status: 401 }
      );
    }

    attempts.delete(key);
    await appendAuditLog({
      admin_email: email,
      action: 'ADMIN_LOGIN',
      target_resource: 'Admin Portal',
      details: { ip },
    });

    const response = NextResponse.json({ success: true, message: 'Admin authenticated successfully' });
    response.cookies.set(SESSION_COOKIE, await createSessionToken(email), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: SESSION_MAX_AGE_SECONDS,
      path: '/',
    });
    return response;
  } catch (err: any) {
    console.error('Admin login error:', err);
    return NextResponse.json({ error: 'Server login error' }, { status: 500 });
  }
}
