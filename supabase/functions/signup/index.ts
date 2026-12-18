// Edge Function: signup — نیا ڈیمو اکاؤنٹ (دکان + مالک). لاگ اِن کے بغیر کال ہوتی ہے.
// Deploy:  supabase functions deploy signup --no-verify-jwt
// Service-role key صرف یہیں (سرور پر) رہتی ہے. سپر ایڈمن کی سیٹنگز (signup_enabled، منظوری، ڈیمو پلان/دن، روزانہ حد) یہاں نافذ ہوتی ہیں.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import nodemailer from 'npm:nodemailer@^9';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
const fail = (code: string, s = 400) => json({ error: code }, s);
const DOMAIN = Deno.env.get('LOGIN_DOMAIN') ?? 'pos-login.app';
const IP_PER_HOUR = 5;
const toEmail = (p: string) => {
  let d = String(p || '').replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 0x6F0)).replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = '92' + d.slice(1);
  else if (d.length === 10 && d.startsWith('3')) d = '92' + d;
  if (!/^923\d{9}$/.test(d)) throw new Error('bad_phone');
  return { email: `${d}@${DOMAIN}`, phone: '0' + d.slice(2) };
};
const clean = (v: unknown, n: number) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n);

// Password rule — same as the Supabase Auth settings (min 8, "Letters and digits") and the app: 8 to 72 bytes, at least one English letter and one digit.
const validPassword = (p: unknown) => { const s = String(p ?? ''); return s.length >= 8 && new TextEncoder().encode(s).length <= 72 && /[A-Za-z]/.test(s) && /[0-9]/.test(s); };

const OTP_MINUTES = 10, OTP_MAX_ATTEMPTS = 5, OTP_PER_EMAIL_HOUR = 3, OTP_PER_IP_HOUR = 10;
const normEmail = (v: unknown) => String(v ?? '').trim().toLowerCase();
const validEmail = (e: string) => e.length <= 120 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(e);
const hash = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))).map(x => x.toString(16).padStart(2, '0')).join('');
const makeOtp = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
async function mailOtp(to: string, code: string) {
  const host = Deno.env.get('SMTP_HOST');
  const port = Number(Deno.env.get('SMTP_PORT') || '465');
  const user = Deno.env.get('SMTP_USER');
  const pass = Deno.env.get('SMTP_PASS');
  if (!host || !user || !pass || !Number.isFinite(port)) throw new Error('mail_not_configured');
  if (user.toLowerCase() !== 'universalpos.pk@gmail.com') throw new Error('unexpected_sender');
  const html = '<div style="font-family:Arial,sans-serif;direction:rtl;text-align:right"><h2>Universal POS</h2><p>آپ کا ای میل تصدیقی کوڈ:</p><p style="font-size:30px;letter-spacing:7px;direction:ltr;text-align:center"><b>' + code + '</b></p><p>یہ کوڈ 10 منٹ تک درست ہے۔ اگر آپ نے درخواست نہیں کی تو نظر انداز کریں۔</p><hr><p style="direction:ltr;text-align:left">Your verification code is valid for 10 minutes.</p></div>';
  const transport = nodemailer.createTransport({
    host, port, secure: port === 465, auth: { user, pass },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000
  });
  try {
    await transport.sendMail({
      from: user, to,
      subject: 'Universal POS — ای میل تصدیقی کوڈ / Email verification code',
      html
    });
  } catch (e) {
    const err = e as { code?: string };
    console.error('signup_smtp_failed', err.code || 'unknown');
    throw new Error('mail_failed');
  } finally {
    transport.close();
  }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail('method', 405);
  let created: string | null = null;
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  try {
    const b = await req.json();
    if (b.website) return json({ ok: true, pending: true });
    const ip = (req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip') || 'unknown').split(',')[0].trim().slice(0, 64);
    if (b.action === 'send_email_otp') {
      const email = normEmail(b.email);
      if (!validEmail(email)) return fail('bad_email');
      const since = new Date(Date.now() - 3600e3).toISOString();
      const [{ count: ipN }, { count: emailN }] = await Promise.all([
        admin.from('signup_email_otps').select('id', { count: 'exact', head: true }).eq('ip', ip).gte('created_at', since),
        admin.from('signup_email_otps').select('id', { count: 'exact', head: true }).eq('email', email).gte('created_at', since)
      ]);
      if ((ipN ?? 0) >= OTP_PER_IP_HOUR || (emailN ?? 0) >= OTP_PER_EMAIL_HOUR) return fail('too_many', 429);
      const code = makeOtp();
      await admin.from('signup_email_otps').update({ used: true }).eq('email', email).eq('used', false);
      const { error: ins } = await admin.from('signup_email_otps').insert({
        email, code_hash: await hash(code + ':' + email), expires_at: new Date(Date.now() + OTP_MINUTES * 60e3).toISOString(), ip
      });
      if (ins) throw new Error(ins.message);
      try { await mailOtp(email, code); } catch (e) { await admin.from('signup_email_otps').update({ used: true }).eq('email', email).eq('used', false); return fail(String((e as Error).message), 500); }
      return json({ ok: true });
    }
    if (b.action === 'verify_email_otp') {
      const email = normEmail(b.email), code = String(b.code ?? '').replace(/\D/g, '');
      if (!validEmail(email) || code.length !== 6) return fail('bad_code');
      const { data: otp } = await admin.from('signup_email_otps').select('*').eq('email', email).eq('used', false).order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (!otp || new Date(otp.expires_at).getTime() < Date.now()) return fail('code_expired');
      if (otp.attempts >= OTP_MAX_ATTEMPTS) { await admin.from('signup_email_otps').update({ used: true }).eq('id', otp.id); return fail('too_many', 429); }
      if (otp.code_hash !== await hash(code + ':' + email)) {
        await admin.from('signup_email_otps').update({ attempts: otp.attempts + 1 }).eq('id', otp.id); return fail('bad_code');
      }
      const token = crypto.randomUUID() + crypto.randomUUID();
      const { error: ve } = await admin.from('signup_email_otps').update({
        verified_at: new Date().toISOString(), verification_token_hash: await hash(token),
        expires_at: new Date(Date.now() + 30 * 60e3).toISOString()
      }).eq('id', otp.id);
      if (ve) throw new Error(ve.message);
      return json({ ok: true, verification_token: token });
    }                 // honeypot: بوٹس یہ خانہ بھر دیتے ہیں، انہیں جھوٹی کامیابی دکھائیں

    const { data: st } = await admin.from('platform_settings').select('*').eq('id', 1).maybeSingle();
    if (!st || !st.signup_enabled) return fail('signup_closed', 403);

    const name = clean(b.shop_name, 80), owner = clean(b.owner_name, 60), city = clean(b.city, 40), password = String(b.password ?? '');
    if (name.length < 2 || owner.length < 2) return fail('bad_input');
    if (!validPassword(password)) return fail('bad_password');
    let id; try { id = toEmail(b.phone); } catch { return fail('bad_phone'); }
    const recov = String(b.email ?? '').trim().toLowerCase();                  // ریکوری ای میل لازمی (لاگ اِن پھر بھی صرف موبائل نمبر سے)
    if (recov.length > 120 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(recov)) return fail('bad_email');
    const verifyToken = String(b.email_verification_token ?? '');
    if (!verifyToken) return fail('email_otp_required', 403);
    const { data: verifiedOtp } = await admin.from('signup_email_otps').select('id, verification_token_hash, expires_at, used')
      .eq('email', recov).not('verified_at', 'is', null).eq('used', false).order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (!verifiedOtp || new Date(verifiedOtp.expires_at).getTime() < Date.now() ||
        verifiedOtp.verification_token_hash !== await hash(verifyToken)) return fail('email_otp_required', 403);
    const { data: claimedOtp, error: claimError } = await admin.from('signup_email_otps')
      .update({ used: true, verification_token_hash: null }).eq('id', verifiedOtp.id).eq('used', false).select('id').maybeSingle();
    if (claimError) throw new Error(claimError.message);
    if (!claimedOtp) return fail('email_otp_required', 403);

    // فی IP: ایک گھنٹے میں زیادہ سے زیادہ IP_PER_HOUR کوششیں
    const since = new Date(Date.now() - 3600e3).toISOString();
    const { count: tries } = await admin.from('signup_attempts').select('id', { count: 'exact', head: true }).eq('ip', ip).gte('at', since);
    if ((tries ?? 0) >= IP_PER_HOUR) return fail('too_many', 429);
    await admin.from('signup_attempts').insert({ ip });

    // پلیٹ فارم کی روزانہ حد
    const day = new Date(Date.now() - 864e5).toISOString();
    const { count: today } = await admin.from('shops').select('id', { count: 'exact', head: true }).eq('source', 'signup').gte('created_at', day);
    if (st.signup_daily_limit > 0 && (today ?? 0) >= st.signup_daily_limit) return fail('signup_busy', 429);

    const { data: plan } = await admin.from('plans').select('id').eq('id', st.signup_plan).maybeSingle();
    if (!plan) return fail('no_demo_plan', 500);

    const pending = st.signup_approval !== false;
    const { data: u, error: ue } = await admin.auth.admin.createUser({ email: id.email, password, email_confirm: true });
    if (ue || !u?.user) return fail(/already|registered|exists/i.test(ue?.message || '') ? 'phone_exists' : 'create_failed');
    created = u.user.id;

    const { error: re } = await admin.from('account_recovery').insert({ user_id: created, email: recov });
    if (re) throw new Error(re.message);
    const shopId = crypto.randomUUID();
    const days = Math.max(0, Number(st.demo_days) || 0);
    const { error: se } = await admin.from('shops').insert({
      id: shopId, name, owner_name: owner, phone: id.phone, city, plan_id: plan.id, trial: true, source: 'signup',
      approval: pending ? 'pending' : 'approved', expires_at: new Date(Date.now() + days * 864e5).toISOString()
    });
    if (se) throw new Error(se.message);
    const { error: me } = await admin.from('shop_members').insert({ shop_id: shopId, user_id: created, name: owner, phone: id.phone, role: 'owner', active: true });
    if (me) { await admin.from('shops').delete().eq('id', shopId); throw new Error(me.message); }
    await admin.from('audit_log').insert({ id: crypto.randomUUID(), actor: 'signup', action: 'signup_new', target: name, detail: id.phone });
    created = null;                                                            // کامیاب: rollback نہیں چاہیے
    return json({ ok: true, pending, days });
  } catch (e) {
    if (created) { try { await admin.auth.admin.deleteUser(created); } catch (_) { /* best effort */ } }
    return fail('server: ' + String((e as Error).message || e), 500);
  }
});
