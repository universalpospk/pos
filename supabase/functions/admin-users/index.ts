// Edge Function: admin-users — auth یوزر بنانا / پاس ورڈ ری سیٹ / نمبر بدلنا / حذف کرنا۔
// صرف platform_admins کال کر سکتے ہیں۔ Service-role key صرف یہیں (سرور پر) رہتی ہے۔
// Deploy:  supabase functions deploy admin-users
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import nodemailer from 'npm:nodemailer@^9';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
const DOMAIN = Deno.env.get('LOGIN_DOMAIN') ?? 'pos-login.app';
const toEmail = (p: string) => {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = '92' + d.slice(1);
  else if (d.length === 10 && d.startsWith('3')) d = '92' + d;
  if (!/^923\d{9}$/.test(d)) throw new Error('bad phone');
  return `${d}@${DOMAIN}`;
};
// the app sends the exact email its login screen will use, so a different LOGIN_DOMAIN secret here can never cause a mismatch
const pickEmail = (b: any) => { const e = String(b.email || '').trim().toLowerCase(); return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? e : toEmail(b.phone); };
// temporary password: 10 chars, always at least one letter and one digit (so it passes the Supabase rule: min 8, letters + digits)
const genPw = () => { const L = 'abcdefghjkmnpqrstuvwxyz', D = '23456789', A = L + D, r = (n: number) => crypto.getRandomValues(new Uint32Array(1))[0] % n; const c = [L[r(L.length)], D[r(D.length)]]; while (c.length < 10) c.push(A[r(A.length)]); for (let i = c.length - 1; i > 0; i--) { const j = r(i + 1); [c[i], c[j]] = [c[j], c[i]]; } return c.join(''); };
// Password rule — same as the Supabase Auth settings (min 8, "Letters and digits") and the app: 8 to 72 bytes, at least one English letter and one digit.
const validPassword = (p: unknown) => { const s = String(p ?? ''); return s.length >= 8 && new TextEncoder().encode(s).length <= 72 && /[A-Za-z]/.test(s) && /[0-9]/.test(s); };

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
    const { data: u } = await caller.auth.getUser();
    if (!u?.user) return json({ error: 'unauthorized' }, 401);
    const b = await req.json();
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    if (b.action === 'my_phone') {                     // {phone, password} — دکان کا مالک اپنا لاگ اِن نمبر خود بدلے (پاس ورڈ سے تصدیق)
      const { data: own } = await admin.from('shop_members').select('id').eq('user_id', u.user.id).eq('role', 'owner').eq('active', true).limit(1);
      if (!own?.length) return json({ error: 'owner_only' }, 403);
      const email = pickEmail(b);
      const probe = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false } });
      const { error: pe } = await probe.auth.signInWithPassword({ email: u.user.email!, password: String(b.password || '') });
      if (pe) return json({ error: 'bad_password' }, 400);
      const { error } = await admin.auth.admin.updateUserById(u.user.id, { email, email_confirm: true });
      if (error) return json({ error: error.message }, 400);
      await admin.from('shop_members').update({ phone: b.phone }).eq('user_id', u.user.id);
      return json({ ok: true, email });
    }

    const { data: isAdmin } = await caller.rpc('is_platform_admin');

    if (!isAdmin) return json({ error: 'forbidden' }, 403);

    // SMTP diagnostic: platform-admin only; recipient is supplied by the Super Admin UI.
    if (b.action === 'smtp_test') {
      const email = String(b.email || '').trim().toLowerCase();
      if (email.length > 120 || !/^[^\\s@<>]+@[^\\s@<>]+\\.[^\\s@<>]{2,}$/.test(email)) return json({ error: 'bad_email' }, 400);
      const host = Deno.env.get('SMTP_HOST');
      const port = Number(Deno.env.get('SMTP_PORT') || '465');
      const user = Deno.env.get('SMTP_USER');
      const pass = Deno.env.get('SMTP_PASS');
      if (!host || !user || !pass || !Number.isFinite(port)) return json({ error: 'mail_not_configured' }, 500);
      if (user.toLowerCase() !== 'universalpos.pk@gmail.com') return json({ error: 'unexpected_sender' }, 500);
      const transport = nodemailer.createTransport({
        host, port, secure: port === 465, auth: { user, pass },
        connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000
      });
      try {
        const info = await transport.sendMail({
          from: user, to: email,
          subject: 'Universal POS — SMTP connection test',
          text: 'یہ Universal POS کی طرف سے SMTP کنکشن ٹیسٹ ای میل ہے۔ اگر یہ پیغام موصول ہوا ہے تو ای میل بھیجنے کا کنکشن کام کر رہا ہے۔',
          html: '<div style="font-family:Arial,sans-serif;direction:rtl;text-align:right"><h2>Universal POS</h2><p>یہ SMTP کنکشن ٹیسٹ ای میل ہے۔</p><p>اگر یہ پیغام موصول ہوا ہے تو ای میل بھیجنے کا کنکشن کام کر رہا ہے۔</p><hr><p style="direction:ltr;text-align:left">SMTP connection test successful.</p></div>'
        });
        await admin.from('audit_log').insert({
          id: crypto.randomUUID(), actor: u.user.id, action: 'smtp_test_sent',
          target: email, detail: 'platform_admin_custom_recipient'
        });
        return json({ ok: true, recipient: email, messageId: info.messageId });
      } catch (e) {
        const err = e as { code?: string; command?: string };
        console.error('smtp_test_failed', err.code || 'unknown', err.command || '');
        return json({ error: 'mail_failed', code: err.code || 'unknown' }, 500);
      } finally {
        transport.close();
      }
    }

    if (b.action === 'issue_phone_activation') {
      const userId = String(b.user_id || '');
      let phone = String(b.phone || '').replace(/\D/g, '');
      if (phone.startsWith('0092')) phone = '0' + phone.slice(4);
      else if (phone.startsWith('92')) phone = '0' + phone.slice(2);
      if (!/^03\d{9}$/.test(phone) || !/^[0-9a-f-]{36}$/i.test(userId)) return json({ error: 'bad_input' }, 400);
      const { data, error } = await caller.rpc('issue_phone_activation', { p_user_id: userId, p_phone: phone });
      if (error) return json({ error: error.message.includes('phone_already_claimed') ? 'phone_already_claimed' : error.message.includes('phone_mismatch') ? 'phone_mismatch' : 'activation_issue_failed' }, 400);
      return json(data || { error: 'activation_issue_failed' });
    }
    if (b.action === 'list_phone_status') {
      const { data, error } = await caller.rpc('admin_list_phone_status');
      if (error) return json({ error: error.message || 'phone_status_unavailable' }, 500);
      return json(data || { verified: [], pending: [] });
    }
    if (b.action === 'list_recovery_emails') {       // صرف platform admin: ریکوری ای میلز کی masked فہرست
      const { data: rows, error } = await admin.from('account_recovery').select('user_id,email').limit(5000);
      if (error) return json({ error: error.message }, 500);
      return json({ emails: (rows || []).map(r => ({ user_id: r.user_id, email: String(r.email || '').trim() })).filter(r => r.email) });
    }

    if (b.action === 'recovery_update' || b.action === 'recovery_delete') {
      const userId = String(b.user_id || '');
      if (!/^[0-9a-f-]{36}$/i.test(userId)) return json({ error: 'bad_user' }, 400);
      const { data: member } = await admin.from('shop_members').select('id').eq('user_id', userId).limit(1).maybeSingle();
      if (!member) return json({ error: 'user_not_found' }, 404);
      if (b.action === 'recovery_update') {
        const email = String(b.email || '').trim().toLowerCase();
        if (email.length > 120 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(email)) return json({ error: 'bad_email' }, 400);
        const { error } = await admin.from('account_recovery').upsert({ user_id: userId, email, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
        if (error) return json({ error: error.message }, 500);
        await admin.from('audit_log').insert({ id: crypto.randomUUID(), actor: u.user.id, action: 'recovery_email_updated', target: userId, detail: 'platform_admin' });
        return json({ ok: true });
      }
      const { error } = await admin.from('account_recovery').delete().eq('user_id', userId);
      if (error) return json({ error: error.message }, 500);
      await admin.from('audit_log').insert({ id: crypto.randomUUID(), actor: u.user.id, action: 'recovery_email_deleted', target: userId, detail: 'platform_admin' });
      return json({ ok: true });
    }
    if (b.action === 'create') {                       // {member_id, shop_id, name, phone, role, active, password?}
      const email = pickEmail(b), password = b.password || genPw();
      if (!validPassword(password)) return json({ error: 'bad_password', message: 'Password must be 8 to 72 characters with at least one letter and one digit.' }, 400);
      // The same phone number may already have a login (e.g. the same person works in two shops). In that case we only ADD the
      // new shop membership: the existing password and email are NEVER touched, so the other shop's user is not locked out.
      const { data: exRows } = await admin.from('shop_members').select('user_id, shop_id').eq('phone', b.phone).limit(50);
      const ex = exRows?.[0];
      if (exRows?.some(r => r.shop_id === b.shop_id)) return json({ error: 'already_member' }, 400);
      let user_id = ex?.user_id as string | undefined;
      if (!user_id) {
        const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
        if (error) return json({ error: error.message }, 400);
        user_id = data.user.id;
      }
      // prove the account really works before the app shows the login details
      if (!ex?.user_id) {
        const probe2 = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false } });
        const { error: pe2 } = await probe2.auth.signInWithPassword({ email, password });
        if (pe2) { await admin.auth.admin.deleteUser(user_id); return json({ error: 'login_check_failed: ' + pe2.message + ' (' + email + ')' }, 400); }
      }
      const { error: e2 } = await admin.from('shop_members').insert({ id: b.member_id, shop_id: b.shop_id, user_id, name: b.name, phone: b.phone, role: b.role, active: b.active !== false });
      if (e2) { if (!ex?.user_id) await admin.auth.admin.deleteUser(user_id); return json({ error: e2.message }, 400); }
      return ex?.user_id ? json({ user_id, existing: true }) : json({ user_id, password });
    }
    if (b.action === 'reset') {                        // {user_id, password?}
      const password = b.password || genPw();
      if (!validPassword(password)) return json({ error: 'bad_password', message: 'Password must be 8 to 72 characters with at least one letter and one digit.' }, 400);
      const upd: Record<string, unknown> = { password };
      if (b.email) { upd.email = pickEmail(b); upd.email_confirm = true; }      // also repairs accounts created with a wrong email
      const { error } = await admin.auth.admin.updateUserById(b.user_id, upd);
      if (error) return json({ error: error.message }, 400);
      return json({ password });
    }
    if (b.action === 'phone') {                        // {user_id, phone}
      const { error } = await admin.auth.admin.updateUserById(b.user_id, { email: pickEmail(b), email_confirm: true });
      if (error) return json({ error: error.message }, 400);
      await admin.from('shop_members').update({ phone: b.phone }).eq('user_id', b.user_id);
      return json({ ok: true });
    }
    if (b.action === 'ban') {                          // {user_id, banned}  — غیر فعال اکاؤنٹ لاگ اِن نہ کر سکے
      const { error } = await admin.auth.admin.updateUserById(b.user_id, { ban_duration: b.banned ? '876000h' : 'none' });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }
    if (b.action === 'delete') {                       // {member_id}
      const { data: m } = await admin.from('shop_members').select('user_id,role').eq('id', b.member_id).maybeSingle();
      if (m?.role === 'owner') return json({ error: 'owner_transfer_required' }, 409);
      await admin.from('shop_members').delete().eq('id', b.member_id);
      if (m?.user_id) {
        const { count } = await admin.from('shop_members').select('id', { count: 'exact', head: true }).eq('user_id', m.user_id);
        if (!count) await admin.auth.admin.deleteUser(m.user_id);
      }
      return json({ ok: true });
    }
    return json({ error: 'unknown action' }, 400);
  } catch (e) { return json({ error: String((e as Error).message || e) }, 400); }
});
