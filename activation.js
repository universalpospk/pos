// Phone activation: admin-issued one-time code; phone ownership is confirmed out-of-band.
function phoneActivationOpen() {
  openModal(`<h2>فون نمبر کی تصدیق</h2>
    <p class="muted">سپر ایڈمن سے فون کی تصدیق کے بعد ملا ہوا 8 ہندسوں کا کوڈ درج کریں۔</p>
    <form id="phone-activation-form">
      <label>موبائل نمبر</label><input name="phone" type="tel" inputmode="tel" dir="ltr" placeholder="03001234567" required>
      <label>پاس ورڈ</label><input name="password" type="password" dir="ltr" autocomplete="current-password" required>
      <label>تصدیقی کوڈ</label><input name="code" inputmode="numeric" maxlength="8" dir="ltr" placeholder="12345678" required>
      <div class="errtext" id="phone-activation-error" hidden></div>
      <button class="btn block u-mt-14" id="phone-activation-submit" type="submit">تصدیق کریں</button>
      <button class="btn secondary block u-mt-8" type="button" data-close>بند کریں</button>
    </form>`);
  $('phone-activation-form').onsubmit = async ev => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target).entries()), err = $('phone-activation-error'), btn = $('phone-activation-submit');
    err.hidden = true;
    let email; try { email = loginIdToEmail(f.phone); } catch(e) { err.textContent = e.message; err.hidden = false; return; }
    btn.disabled = true; btn.textContent = '…';
    try {
      const sb = getSb();
      const { data, error } = await sb.auth.signInWithPassword({ email, password: String(f.password || '') });
      if (error || !data.session) throw new Error('موبائل نمبر یا پاس ورڈ درست نہیں۔');
      const { data: result, error: callError } = await sb.functions.invoke('phone-activation', { body: { phone: f.phone, code: f.code } });
      if (callError) throw new Error(callError.message || 'تصدیق ناکام ہوگئی۔');
      if (!result || !result.ok) throw new Error((result && result.error) || 'تصدیق ناکام ہوگئی۔');
      await sb.auth.signOut();
      closeModal();
      toast('فون نمبر کی تصدیق کامیاب ہوگئی۔ اب معمول کے مطابق لاگ اِن کریں۔', 4500);
    } catch(e) { err.textContent = e.message || 'تصدیق ناکام ہوگئی۔'; err.hidden = false; }
    finally { btn.disabled = false; btn.textContent = 'تصدیق کریں'; }
  };
}
document.addEventListener('click', ev => { if (ev.target.closest('#lnk-phone-activate')) { ev.preventDefault(); phoneActivationOpen(); } });
