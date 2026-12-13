// Universal POS — Help & Support hub. Every card has a distinct destination or action.
function renderHelpSupport() {
  const cards = [
    ['support','chat','hs_support'],
    ['guides','book','hs_guides'],
    ['contact','phone','hs_contact'],
    ['support','chat','hs_support'],
    ['account','user','hs_account'],
    ['sync','wifi','hs_sync'],
    ['plan','wallet','hs_plan'],
    ['legal','key','hs_legal'],
    ['about','store','hs_about']
  ];
  $('view-help-support').innerHTML = `
    <div class="u-mb-12"><h2 class="u-m-0">${t('hs_title')}</h2><div class="muted u-mt-4">${t('hs_sub')}</div></div>
    <div class="mods hs-grid">${cards.map(([id, icon, label]) => `
      <button class="mod" type="button" data-hs="${id}">
        <span class="mi">${ic(icon, 28)}</span>${t(label)}
      </button>`).join('')}</div>`;
}

function hsChooseFeedback() {
  openModal('<h2>' + t('hs_support') + '</h2><div class="muted u-mb-8">' + t('hs_support_sub') + '</div>' +
    '<button class="btn block" type="button" data-hs-ticket="inbox">' + t('hs_inbox') + '</button>' +
    '<button class="btn secondary block u-mt-8" type="button" data-hs-kind="problem">' + t('hs_problem') + '</button>' +
    '<button class="btn secondary block u-mt-8" type="button" data-hs-kind="suggestion">' + t('hs_suggest') + '</button>' +
    '<div class="u-mt-12"><button class="btn secondary block" data-close>' + t('close') + '</button></div>');
}
function hsChooseContact() {
  openModal('<h2>' + t('hs_contact') + '</h2><div class="muted u-mb-8">' + t('hs_contact_sub') + '</div>' +
    '<button class="btn block" type="button" data-hs-contact="whatsapp">' + t('hs_whatsapp') + '</button>' +
    '<button class="btn secondary block u-mt-8" type="button" data-hs-contact="call">' + t('hs_call') + '</button>' +
    '<div class="u-mt-12"><button class="btn secondary block" data-close>' + t('close') + '</button></div>');
}
function hsRole() {
  if (S.isAdmin || (S.session && S.session.admin && !['owner','manager','cashier'].includes(S.session.role))) return 'superadmin';
  return (S.session && S.session.role) || 'cashier';
}
function hsGuideHtml(sections) {
  const L = LANG === 'ur' ? 0 : 1;
  return `<div class="help">${sections.filter(Boolean).map((s,i) => `<details ${i === 0 ? 'open' : ''}><summary>${esc(s[L])}</summary><ul>${s[2].map(x => `<li>${esc(x[L])}</li>`).join('')}</ul></details>`).join('')}</div>`;
}
async function hsOpenTickets(kind) {
  await ctOpen();
  if (kind && $('ct-body')) {
    ctNewForm();
    const form = $('ct-form');
    if (form) {
      const k = form.elements.namedItem('kind');
      if (k) k.value = kind;
      const sub = form.elements.namedItem('subject');
      if (sub) sub.placeholder = kind === 'suggestion' ? t('hs_suggest') : kind === 'question' ? t('hs_support') : t('hs_problem');
    }
  }
}
async function hsOpenContactLink(type) {
  const phone = await ctApi.phone();
  const wa = waNumber(phone);
  if (!phone) return toast(t('hs_no_phone'), 4000);
  if (type === 'call') location.href = 'tel:' + phone;
  else if (wa) location.href = 'https://wa.me/' + wa;
  else toast(t('hs_no_phone'), 4000);
}
function hsOpenAccountGuide() {
  openModal(`<h2>${t('hs_account')}</h2><div class="muted u-mb-8">${t('hs_topic_account_sub')}</div>
    ${hsGuideHtml([HELP_SHARED_LOGIN, HELP_PROFILE])}
    <div class="u-mt-12"><button class="btn secondary block" data-close>${t('close')}</button></div>`);
}
async function hsOpenSyncGuide() {
  const role = hsRole(), pending = window.POS_DEMO ? 0 : await pendingCount(), failed = window.POS_DEMO ? 0 : await failedCount();
  const last = window.POS_DEMO ? null : await getSetting('last_sync_at', null);
  const syncSection = [
    ['سنک کی موجودہ حالت', 'Current sync status', [
      [`زیرِ انتظار ریکارڈ: ${pending} · ناکام ریکارڈ: ${failed}`, `Pending records: ${pending} · Failed records: ${failed}`],
      [last ? 'آخری کامیاب سنک: ' + fmtDate(last) : 'ابھی تک کامیاب سنک کا وقت محفوظ نہیں۔', last ? 'Last successful sync: ' + fmtDate(last) : 'No successful sync time is recorded yet.'],
      ['سنک کے لیے انٹرنیٹ ضروری ہے۔ سنک مکمل ہونے تک ایپ کا ڈیٹا فون میں محفوظ رہتا ہے۔', 'Internet is required for sync. Until it completes, app data remains saved on this phone.']
    ]]
  ];
  const action = !window.POS_DEMO ? `<button class="btn block u-mt-12" type="button" data-hs-sync>${ic('wifi',18)} ${t('sync_now')}</button>` : '';
  openModal(`<h2>${t('hs_sync')}</h2><div class="muted u-mb-8">${t('hs_topic_sync_sub')}</div>
    ${hsGuideHtml([syncSection[0], HELP_BACKUP])}
    ${action}<div class="u-mt-12"><button class="btn secondary block" data-close>${t('close')}</button></div>`);
}
async function hsRunSync(btn) {
  if (!navigator.onLine) return toast(t('offline'), 3500);
  if (!btn || btn.disabled) return;
  btn.disabled = true; btn.textContent = t('sync_running');
  try {
    const r = await syncRun();
    const p = await pendingCount(), f = await failedCount();
    if (r && r.error) toast(t('sync_error') + ': ' + r.error, 5000);
    else if (r && r.offline) toast(t('offline'), 3500);
    else toast(t('sync_ok') + ' · ' + t('pending') + ': ' + p + ' · ' + t('sync_failed_n') + ': ' + f, 5000);
  } catch (e) { toast(t('sync_error') + ': ' + (e.message || ''), 5000); }
  finally { btn.disabled = false; btn.innerHTML = ic('wifi',18) + ' ' + t('sync_now'); }
}
function hsOpenPlan() {
  const s = S.session || {}, role = hsRole();
  if (role === 'superadmin') {
    const sec = HELP.superadmin.find(x => /Billing and plans|بلنگ اور پلانز/.test(x[0] + ' ' + x[1]));
    return openModal(`<h2>${t('hs_plan')}</h2>${hsGuideHtml([sec])}<div class="u-mt-12"><button class="btn secondary block" data-close>${t('close')}</button></div>`);
  }
  const dl = typeof syncDaysLeft === 'function' ? syncDaysLeft() : null;
  const expiry = s.expires_at ? fmtDate(s.expires_at) : '—';
  const limit = (label, value) => value != null && value !== '' ? `<div class="pprow"><span>${label}</span><b>${Number(value) === 0 ? t('hs_unlimited') : esc(value)}</b></div>` : '';
  openModal(`<h2>${t('hs_plan')}</h2><div class="ppsec">
    <div class="pprow"><span>${t('hs_current_plan')}</span><b>${esc(s.plan_name || '—')}</b></div>
    <div class="pprow"><span>${t('hs_expiry')}</span><b>${esc(expiry)}</b></div>
    ${dl !== null ? `<div class="muted u-mt-8">${esc(syncExpiryText())}</div>` : ''}
    ${limit(t('hs_product_limit'), s.max_products)}
    ${limit(t('hs_bill_limit'), s.max_bills)}
    ${limit(t('hs_user_limit'), s.max_users)}
  </div><p class="muted u-mt-12">${t('hs_plan_note')}</p>
  <button class="btn block" type="button" data-hs-upgrade>${ic('chat',18)} ${t('hs_ask_upgrade')}</button>
  <div class="u-mt-12"><button class="btn secondary block" data-close>${t('close')}</button></div>`);
}
async function hsOpenLegal() {
  const accepted = await getSetting(termsKey(), null);
  openModal(`<h2>${t('hs_legal')}</h2>${legalListHtml(accepted)}<div class="u-mt-12"><button class="btn secondary block" data-close>${t('close')}</button></div>`);
}

document.addEventListener('click', async ev => {
  const kindBtn = ev.target.closest('[data-hs-kind]');
  if (kindBtn) { const kind = kindBtn.dataset.hsKind; closeModal(); return hsOpenTickets(kind); }
  const ticketBtn = ev.target.closest('[data-hs-ticket]');
  if (ticketBtn) { closeModal(); return hsOpenTickets(); }
  const contactBtn = ev.target.closest('[data-hs-contact]');
  if (contactBtn) { const type = contactBtn.dataset.hsContact; closeModal(); return hsOpenContactLink(type); }
  const syncBtn = ev.target.closest('[data-hs-sync]');
  if (syncBtn) return hsRunSync(syncBtn);
  const upgrade = ev.target.closest('[data-hs-upgrade]');
  if (upgrade) { closeModal(); return hsOpenTickets('question'); }
  const b = ev.target.closest('[data-hs]');
  if (!b) return;
  const action = b.dataset.hs;
  if (action === 'support') return hsChooseFeedback();
  if (action === 'contact') return hsChooseContact();
  if (action === 'guides') return openHelp(hsRole());
  if (action === 'account') return hsOpenAccountGuide();
  if (action === 'sync') return hsOpenSyncGuide();
  if (action === 'plan') return hsOpenPlan();
  if (action === 'legal') return hsOpenLegal();
  if (action === 'about') return exAbout();
});
