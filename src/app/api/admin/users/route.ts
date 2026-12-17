import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabaseClient';
import { addInMemoryAdmin, hashAdminPassword, listInMemoryAdmins } from '@/lib/adminAuth';
import { appendAuditLog } from '@/lib/auditLog';

export async function GET() {
  try {
    const supabase = getSupabaseServerClient();

    let adminList: any[] = [];
    try {
      const { data, error } = await supabase
        .from('admin_users')
        .select('id, email, full_name, role, created_at')
        .order('created_at', { ascending: false });
      if (!error && data && data.length > 0) adminList = data;
    } catch (e) {
      console.warn('Supabase admin_users fetch query fallback active:', e);
    }

    if (adminList.length === 0) adminList = listInMemoryAdmins();

    return NextResponse.json({ success: true, users: adminList });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to fetch admin users' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = req.headers.get('x-admin-email');
    if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { email, full_name, password, role } = await req.json();

    if (!email || !full_name || !password) {
      return NextResponse.json({ error: 'Full Name, Email, and Password are required.' }, { status: 400 });
    }
    if (String(password).length < 12) {
      return NextResponse.json({ error: 'Password must be at least 12 characters.' }, { status: 400 });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanName = String(full_name).trim();
    const supabase = getSupabaseServerClient();
    const hashedPassword = hashAdminPassword(String(password));
    const assignedRole = role || 'Admin';
    const created_at = new Date().toISOString();
    let id = `admin-${Date.now()}`;

    try {
      const { data, error } = await supabase
        .from('admin_users')
        .insert({ email: cleanEmail, full_name: cleanName, password_hash: hashedPassword, role: assignedRole })
        .select()
        .single();
      if (!error && data) id = data.id;
    } catch (dbErr) {
      console.warn('Supabase admin_users insert fallback active:', dbErr);
    }

    addInMemoryAdmin({
      id,
      email: cleanEmail,
      full_name: cleanName,
      role: assignedRole,
      created_at,
      password_hash: hashedPassword,
    });

    await appendAuditLog({
      admin_email: actor,
      action: 'ADMIN_USER_CREATED',
      target_resource: cleanEmail,
      details: { email: cleanEmail, full_name: cleanName, role: assignedRole },
    });

    return NextResponse.json({
      success: true,
      message: `Admin user ${cleanEmail} created successfully.`,
      user: { id, email: cleanEmail, full_name: cleanName, role: assignedRole, created_at },
    });
  } catch (err: any) {
    console.error('Create admin user error:', err);
    return NextResponse.json({ error: err.message || 'Error creating admin user' }, { status: 500 });
  }
}
