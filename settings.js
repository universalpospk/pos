const DRIVE_RESTORE_SOURCE_SHOP_ID = '083a2578-aa4b-4841-a67d-9998347db655';
const DRIVE_RESTORE_TEST_SHOP_ID = 'fff68c42-53b2-4b23-9c2e-a06801d7493f';
function driveSourceShopId() {
  // Match the exact internal TEST shop ID; session display-name fields vary by login path.
  return S.session?.shop_id === DRIVE_RESTORE_TEST_SHOP_ID
    ? DRIVE_RESTORE_SOURCE_SHOP_ID
    : S.session?.shop_id;
}
async function driveBackupCall(action) {
  const shopId = driveSourceShopId();
  if (!S.session || !shopId || !S.sb) throw new Error('Please sign in as the shop owner.');
  const { data, error } = await S.sb.auth.getSession();
  if (error || !data.session?.access_token) throw new Error('Login session expired. Please sign in again.');
  const response = await fetch(POS_CONFIG.SUPABASE_URL + '/functions/v1/drive-backup', { method:'POST', headers:{'Content-Type':'application/json','apikey':POS_CONFIG.SUPABASE_KEY,'Authorization':'Bearer '+data.session.access_token}, body:JSON.stringify({action,shop_id:shopId}) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.error) throw new Error(result.error || ('Drive request failed: '+response.status));
  return result;
}

async function driveRestoreCall(action, extra={}) {
  if (!S.session || !S.session.shop_id || !S.sb) throw new Error('Please sign in as the source shop owner.');
  const { data, error } = await S.sb.auth.getSession();
  if (error || !data.session?.access_token) throw new Error('Login session expired. Please sign in again.');
  const response = await fetch(POS_CONFIG.SUPABASE_URL + '/functions/v1/drive-restore', {
    method:'POST',
    headers:{'Content-Type':'application/json','apikey':POS_CONFIG.SUPABASE_KEY,'Authorization':'Bearer '+data.session.access_token},
    body:JSON.stringify({action,source_shop_id:driveSourceShopId(),...extra})
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.error) throw new Error(result.error || ('Restore request failed: '+response.status));
  return result;
}
function showDriveRestorePreview(r) {
  const rows=Object.entries(r.counts||{}).map(([name,count])=>`<tr><td style="padding:5px 3px;border-bottom:1px solid var(--line)"><code>${esc(name)}</code></td><td style="padding:5px 3px;text-align:end">${count}</td></tr>`).join('');
  openModal(`<h2 class="u-mt-0">Restore backup to TEST shop</h2>
    <div class="good u-mb-10"><b>بیک اَپ دستیاب ہے۔ اصل دکان تبدیل نہیں ہوگی۔</b></div>
    <div class="muted">Source: <b>${esc(r.source_shop||'')}</b></div>
    <div class="muted">Target: <b>${esc(r.target_shop||'')}</b></div>
    <div class="muted">Backup: <bdi dir="ltr">${esc(r.backup_file||'')}</bdi></div>
    <div class="muted">Date: ${r.backup_created_at?new Date(r.backup_created_at).toLocaleString():'—'}</div>
    <div class="muted u-mt-8">بحال کیے جانے والے کاروباری ریکارڈز: ${r.total_rows||0}</div>
    <div style="max-height:220px;overflow:auto"><table style="width:100%;font-size:13px;border-collapse:collapse"><tbody>${rows}</tbody></table></div>
    <div class="warn u-mt-10">صرف خالی TEST دکان میں بحالی ہوگی۔ اصل دکان، ممبرشپ، ادائیگیوں اور اکاؤنٹ ہسٹری کو نہیں چھیڑا جائے گا۔</div>
    <button class="btn block u-mt-12" id="btn-drive-restore-confirm">Confirm Restore to TEST</button>
    <button class="btn secondary block u-mt-8" data-close>Cancel</button>`);
}
function showDriveRestoreResult(r) {
  const rows=Object.entries(r.counts||{}).map(([name,count])=>`<tr><td style="padding:5px 3px;border-bottom:1px solid var(--line)"><code>${esc(name)}</code></td><td style="padding:5px 3px;text-align:end">${count}</td></tr>`).join('');
  openModal(`<h2 class="u-mt-0">Restore result</h2>
    <div class="good"><b>TEST دکان میں بحالی کامیاب ہوگئی</b></div>
    <div class="muted u-mt-8">Target: ${esc(r.target_shop||'')}</div>
    <div class="muted">Backup: <bdi dir="ltr">${esc(r.backup_file||'')}</bdi></div>
    <div class="muted">کل بحال ریکارڈز: ${r.total_rows||0}</div>
    <div style="max-height:260px;overflow:auto"><table style="width:100%;font-size:13px;border-collapse:collapse"><tbody>${rows}</tbody></table></div>
    <div class="good u-mt-10">ڈیٹابیس سے دوبارہ گنتی کرکے تصدیق بھی ہوگئی۔</div>
    <button class="btn secondary block u-mt-12" data-close>بند کریں</button>`);
}
async function driveBackupStatus() {
  const el=document.getElementById('drive-backup-status'); if(!el || !isOwner() || window.POS_DEMO) return;
  el.textContent='Google Drive status loading…';
  try { const r=await driveBackupCall('status'); if(!el.isConnected)return; if(!r.connected) el.textContent='Not connected — Google Drive منسلک نہیں'; else { const x=r.connection||{}; el.textContent='Connected: '+(x.google_email||'')+(x.last_backup_at?' · Last backup: '+new Date(x.last_backup_at).toLocaleString():' · ابھی تک بیک اَپ نہیں ہوا')+(x.last_backup_status==='error'?' · Error: '+(x.last_backup_error||''):''); } }
  catch(e) { if(el.isConnected) el.textContent='Status unavailable: '+(e.message||'Error'); }
}

function showDriveBackupVerification(r) {
  const rows=Object.entries(r.checks||{}).map(([name,x])=>`<tr><td style="padding:6px 4px;border-bottom:1px solid var(--line)"><code>${esc(name)}</code></td><td style="padding:6px 4px;text-align:center;border-bottom:1px solid var(--line)">${x.saved}</td><td style="padding:6px 4px;text-align:center;border-bottom:1px solid var(--line)">${x.actual}</td><td style="padding:6px 4px;text-align:center;border-bottom:1px solid var(--line);font-weight:700;color:${x.ok?'var(--green)':'var(--danger)'}">${x.ok?'✓':'✕'}</td></tr>`).join('');
  openModal(`<h2 class="u-mt-0">Google Drive Backup Verification</h2>
    <div class="${r.ok?'good':'warn'} u-mb-10"><b>${r.ok?'بیک اَپ کی بنیادی جانچ کامیاب':'بیک اَپ میں ریکارڈز کی تعداد کا فرق ملا'}</b></div>
    <div class="muted">فائل: <bdi dir="ltr">${esc(r.file_name||'—')}</bdi></div>
    <div class="muted">تاریخ: ${r.created_at?new Date(r.created_at).toLocaleString():'—'} · ٹیبلز: ${r.table_count||0}</div>
    <div class="muted u-mt-8">نیچے محفوظ ریکارڈز اور موجودہ ریکارڈز کی تعداد کا موازنہ ہے۔</div>
    <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;margin-top:10px;font-size:13px"><thead><tr><th style="text-align:start">Table</th><th>Backup</th><th>Current</th><th>Result</th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="muted u-mt-10">نوٹ: یہ جانچ فائل، دکان کی شناخت اور ریکارڈز کی تعداد چیک کرتی ہے؛ ہر ریکارڈ کے اصل مواد اور باہمی تعلقات کی مکمل تصدیق نہیں کرتی۔</div>
    <button class="btn secondary block u-mt-12" data-close>بند کریں</button>`);
}

// Universal POS — Settings screen: the rows, the sheets they open, and every settings handler.
// (Config helpers loadCfg/saveCfg/applyTheme stay in app.js because boot needs them.)
// The install button, About sheet and notification block (formerly extras.js) are at the end of this file.

async function renderSettings() {
  const c = S.cfg, own = isOwner(), dis = own ? '' : 'disabled', live = !window.POS_DEMO;
  const rdis = (window.POS_DEMO || canManageShopSettings()) ? '' : 'disabled';   // shared shop/receipt settings require settings.manage
  // remember which sections are open so a re-render (after saving something) doesn't collapse them
  S.setOpen = S.setOpen || new Set();
  const cur = document.querySelectorAll('#view-settings details[data-sec]');
  if (cur.length) { S.setOpen = new Set([...cur].filter(d => d.open).map(d => d.dataset.sec)); }
  const sec = (id, icon, title, body) => `<details class="sset" data-sec="${id}" ${S.setOpen.has(id) ? 'open' : ''}><summary>${ic(icon, 20)} <span class="grow">${title}</span></summary><div class="sbody">${body}</div></details>`;
  const nConf = live ? await db.conflicts.filter(x => !x.resolved_at).count() : 0, nFail = live ? await db.sync_queue.where('status').anyOf('failed', 'blocked').count() : 0, nPend = live ? await pendingCount() : 0;

  const account = (live ? `<label>${t('change_pw')}</label>${pwField('set-oldpw', t('cur_password'))}${pwField('set-newpw', t('new_password'), 'margin-top:8px')}<button class="btn block u-m-8n0" id="btn-pw">${t('save')}</button>` : '')
    + (own && live ? `<label>${t('my_phone')}</label><input id="set-newphone" inputmode="tel" dir="ltr" placeholder="03xx xxxxxxx">${pwField('set-phonepw', t('cur_password'), 'margin-top:8px')}<button class="btn block u-m-8n0" id="btn-phone">${t('save')}</button>` : '')
    + (own && live ? `<label>${t('shop_name')}</label><input id="set-shopname" value="${esc(S.session.shop_name)}" maxlength="80"><button class="btn block u-m-8n0" id="btn-shopname">${t('save')}</button>` : '');

  const look = `<label>${t('language')}</label>
      <select id="set-lang"><option value="ur" ${c.lang === 'ur' ? 'selected' : ''}>اردو</option><option value="en" ${c.lang === 'en' ? 'selected' : ''}>English</option></select>
      <label>${t('theme')}</label>
      <div class="thpick">${Object.keys(THEMES).map(k => `<button type="button" class="thopt ${(THEMES[c.theme] ? c.theme : 'green') === k ? 'on' : ''}" data-theme-pick="${k}" aria-pressed="${(THEMES[c.theme] ? c.theme : 'green') === k}"><i class="thsw" style="background:linear-gradient(135deg,${THEMES[k][0]} 55%,${THEMES[k][1]} 55%)"></i><span>${themeName(k)}</span></button>`).join('')}</div>`;

  const billing = (canManageShopSettings() ? '' : `<div class="muted">${t('owner_only')}</div>`) + `
      <label>${t('tax_rate')}</label><input id="set-tax" type="number" inputmode="decimal" step="any" min="0" value="${c.tax_rate}" ${canManageShopSettings() ? '' : 'disabled'}>
      <label><input type="checkbox" id="set-cdisc" class="u-w-auto u-minh-0" ${c.cashier_discount ? 'checked' : ''} ${canManageShopSettings() ? '' : 'disabled'}> ${t('cashier_discount')}</label>
      <label><input type="checkbox" id="set-oversell" class="u-w-auto u-minh-0" ${c.allow_oversell ? 'checked' : ''} ${canManageShopSettings() ? '' : 'disabled'}> ${t('set_oversell')}</label>
      <label><input type="checkbox" id="set-cprice" class="u-w-auto u-minh-0" ${c.cashier_price ? 'checked' : ''} ${canManageShopSettings() ? '' : 'disabled'}> ${t('cashier_price')}</label>`;

  // Business type: a shop setting (shared by all phones). Owner/manager change it; others only see it.
  const bizCur = typeof BUSINESS_TYPES !== 'undefined' ? BUSINESS_TYPES.find(x => x.id === c.business_type) : null;
  const bizSub = bizCur ? esc(catLabel(bizCur)) : t('biz_not_set');
  const bizBody = typeof BUSINESS_TYPES === 'undefined' ? '' : `<div class="muted u-mb-10">${t('biz_hint')}</div>
      <div class="biz-type-picker" style="position:relative">
        <button type="button" id="set-biz-trigger" class="btn secondary block u-w-full" aria-expanded="false" ${rdis}>${esc(bizSub)} ▾</button>
        <div id="set-biz-menu" hidden style="position:absolute;z-index:30;top:100%;left:0;right:0;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:8px;box-shadow:0 8px 24px #0002">
          <input id="set-biz-search" type="search" class="u-w-full" placeholder="${LANG === 'ur' ? 'یہاں بزنس ٹائپ تلاش کریں…' : 'Search business type…'}" autocomplete="off" ${rdis}>
          <div id="set-biz-options" style="max-height: min(55vh, 360px);overflow-y:auto;margin-top:6px">
            ${BUSINESS_TYPES.map(b => `<button type="button" class="btn secondary block u-w-full u-mt-6" data-biz-option="${b.id}" style="text-align:start">${esc(catLabel(b))}</button>`).join('')}
          </div>
        </div>
      </div>`
    + (rdis ? `<div class="muted u-mt-8">${t('owner_only')}</div>` : '');

  const rstyle = c.receipt_style || 'premium';
  const receipt = `<label>${t('rs_title')}</label>
      <div class="rspick">${['premium', 'classic', 'modern'].map(k => `<button type="button" class="rsopt ${rstyle === k ? 'on' : ''}" data-rstyle="${k}" ${rdis}><i class="rsprev rs-${k}"><b></b><b></b><b></b><u></u></i><span>${t('rs_' + k)}</span></button>`).join('')}</div>
      <label class="pcbox"><input type="checkbox" id="set-pcolor" ${c.print_color ? 'checked' : ''}> ${t('pc_label')}</label><div class="muted">${t('pc_hint')}</div>
      <label>${t('receipt_header')}</label><input id="set-rh" value="${esc(c.receipt_header)}" ${rdis}>
      <label>${t('receipt_footer')}</label><input id="set-rf" value="${esc(c.receipt_footer)}" ${rdis}>
      <label>${t('set_phone')}</label><input id="set-sp" inputmode="tel" dir="ltr" value="${esc(c.shop_phone)}" ${rdis}>
      <label>${t('set_addr')}</label><input id="set-sa" value="${esc(c.shop_address)}" ${rdis}>
      <label>${t('set_ntn')}</label><input id="set-sn" dir="ltr" value="${esc(c.shop_tax_no)}" ${rdis}>
      <label>${t('paper_width')}</label>
      <select id="set-paper"><option value="58" ${c.paper == 58 ? 'selected' : ''}>58 mm Roll / Roll Max</option><option value="80" ${c.paper == 80 ? 'selected' : ''}>80 mm Roll / Roll Max</option><option value="110" ${c.paper == 110 ? 'selected' : ''}>110 mm Roll</option><option value="a4" ${c.paper === 'a4' ? 'selected' : ''}>A4</option></select>
      <label class="u-mt-10">${t('rc_pw')}</label>
      <select id="set-pw">${[[0, t('rc_pw_auto')], [48, '48 mm'], [52, '52 mm'], [72, '72 mm'], [104, '104 mm']].map(([v, l]) => `<option value="${v}" ${(+c.print_w || 0) === v ? 'selected' : ''}>${l}</option>`).join('')}</select><div class="muted">${t('rc_pw_hint')}</div>
      ${planHasQr()
        ? `<label class="u-mt-10"><input type="checkbox" id="set-rqr" class="u-w-auto u-minh-0" ${c.receipt_qr !== false ? 'checked' : ''}> ${t('rc_qr_show')}</label>`
        : `<div class="muted u-mt-10">${ic('shield', 16)} ${t('rc_qr_locked')}</div>`}`;

  const data = (live ? `<div class="muted" id="sync-state"></div>
      <div class="muted">${t('pending')}: ${nPend} · ${t('sync_failed_n')}: ${nFail} · ${t('sync_conflicts')}: ${nConf}</div>
      ${syncDaysLeft() !== null ? `<div class="${syncDaysLeft() <= 7 ? 'warn' : 'muted'}">${syncExpiryText()}</div>` : ''}
      <button class="btn block u-mt-8" id="btn-sync-now">${t('sync_now')}</button>
      ${nConf ? `<button class="btn secondary block u-mt-8" id="btn-conflicts">${t('cf_review')}</button>` : ''}
      ${nFail ? `<button class="btn secondary block u-mt-8" id="btn-sync-retry">${t('sync_retry')}</button>` : ''}
      <button class="btn secondary block u-mt-8" id="btn-import">${ic('download', 18)} ${t('import_data')}</button><input type="file" id="import-file" accept=".json,application/json" hidden>` : '')
    + `<button class="btn secondary block u-mt-8" id="btn-export">${ic('download', 18)} ${t('export_data')}</button>`;
  const canRestoreToTest = S.session?.shop_id === DRIVE_RESTORE_TEST_SHOP_ID;
  const driveBackup = (live && own) ? `<div class="u-mt-12" style="border:1px solid var(--line);border-radius:12px;padding:12px"><b>Google Drive Backup</b><div class="muted u-mt-6" id="drive-backup-status">Google Drive status loading…</div><button class="btn block u-mt-8" id="btn-drive-connect">Connect / Refresh Google Drive</button><button class="btn secondary block u-mt-8" id="btn-drive-verify">Verify Backup</button>${canRestoreToTest ? `<button class="btn secondary block u-mt-8" id="btn-drive-restore">Restore to TEST shop</button><div class="muted u-mt-6">یہ اختیار صرف اندرونی ٹیسٹنگ اکاؤنٹ کے لیے ہے۔</div>` : ''}<div class="muted u-mt-6">روزانہ خودکار بیک اَپ؛ آخری 30 دن محفوظ رکھے جائیں گے۔</div></div>` : '';

  const warnDot = (live && (nFail || nConf || (syncDaysLeft() !== null && syncDaysLeft() <= 7))) ? ' <span class="bal owe">!</span>' : '';
  // Settings = a profile card + grouped list rows. A row opens its own sheet (same fields and ids as before, so every handler still works).
  S.setBodies = {};
  const row = (id, icon, title, sub, body) => { S.setBodies[id] = { title: title.replace(/<[^>]*>/g, ''), body };
    return `<button class="srow" type="button" data-setrow="${id}"><span class="sri">${ic(icon, 20)}</span><span class="srt"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span><span class="chev">${ic('chev', 18)}</span></button>`; };
  const act = (id, icon, title, sub) => `<button class="srow" type="button" id="${id}"><span class="sri">${ic(icon, 20)}</span><span class="srt"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span><span class="chev">${ic('chev', 18)}</span></button>`;
  const grp = (title, rows) => rows.filter(Boolean).length ? `<div class="sgrp"><div class="sgt">${title}</div><div class="slist">${rows.filter(Boolean).join('')}</div></div>` : '';
  const sess = S.session, dl = syncDaysLeft(), planTxt = live && !sess.admin && sess.plan_name ? esc(sess.plan_name) + (sess.trial && dl !== null && dl >= 0 ? ' · ' + t('sg_days_left').replace('{n}', dl) : '') : '';
  const planBody = live && !sess.admin ? `<div class="balbox"><span>${t('sg_plan')}</span><b>${esc(sess.plan_name || '—')}</b></div>
      ${dl !== null ? `<div class="${dl <= 7 ? 'warn' : 'muted'}" class="u-m-8n0">${syncExpiryText()}</div>` : ''}
      ${sess.max_products > 0 ? `<div class="muted">${t('tab_products')}: ${sess.max_products}</div>` : ''}${sess.max_bills > 0 ? `<div class="muted">${t('tab_sales')}: ${sess.max_bills}</div>` : ''}
      <div class="muted u-m-10n0">${t('sg_upgrade_note')}</div>
      <button class="btn block" type="button" data-setact="contact">${ic('chat', 18)} ${t('ct_btn')}</button>` : '';
  const installRow = (typeof exInstallBtn === 'function' && exInstallBtn()) ? `<button class="installcard" type="button" id="btn-install"><span class="sri">${ic('download', 22)}</span><span class="srt"><b>${t('in_btn')}</b><small>${t('sg_install_sub')}</small></span></button>` : '';
  $('view-settings').innerHTML = `
    <div class="pcard" id="pcard-open" role="button" tabindex="0" aria-label="${t('pp_view')}">
      <div><label class="avatar u-w-68 u-h-68 u-cur-pointer" id="set-avatar" for="avatar-file"  title="${t('pf_change')}" aria-label="${t('pf_change')}">${avatarHtml(32, 'user')}</label><input type="file" id="avatar-file" accept="image/*" hidden></div>
      <div class="grow">
        <div class="pname">${esc(sess.user_name || sess.shop_name)}</div>
        <div class="pshop">${esc(sess.shop_name)}</div>
        <div class="pchips"><span class="pchip">${t(sess.role)}</span>${planTxt ? `<span class="pchip plan">${planTxt}</span>` : ''}<span class="pchip ph" dir="ltr">${esc(displayLogin(sess.email))}</span></div>
        <div class="u-mt-6"><label class="plink" for="avatar-file">${t('pf_change')}</label> <button class="plink" type="button" id="btn-avatar-del" ${S.avatar ? '' : 'hidden'}>${t('pf_remove')}</button></div>
      </div>
      <span class="pgo">${ic('chev', 20)}</span>
    </div>
    ${installRow}
    ${(window.POS_DEMO || sess.admin) ? `<div class="sgrp"><div class="slist"><button class="srow" type="button" id="btn-sa-open"><span class="sri">${ic('shield', 20)}</span><span class="srt"><b>${t('sa_open')}</b></span><span class="chev">${ic('chev', 18)}</span></button></div></div>` : ''}
    ${grp(t('sg_shop'), [bizBody ? row('biz', 'box', t('set_sec_biz'), bizSub, bizBody) : '', row('billing', 'receipt', t('set_sec_billing'), `${t('tax')} ${num(c.tax_rate)}%`, billing), row('receipt', 'print', t('set_sec_receipt'), `<bdi dir="ltr">${c.paper === 'a4' ? 'A4' : c.paper + ' mm'}</bdi>`, receipt)])}
    ${grp(t('sg_app'), [row('look', 'settings', t('set_sec_look'), `${c.lang === 'ur' ? 'اردو' : 'English'} · ${themeName(c.theme)}`, look), row('notif', 'bell', t('ex_notif_sec'), '', await exNotifBodyHtml())])}
    ${grp(t('sg_data'), [row('data', 'download', t('set_sec_data') + warnDot, live ? `${t('pending')}: ${nPend}` : '', data + driveBackup), account ? row('account', 'user', t('set_sec_account'), '', account) : ''])}
    ${planBody ? grp(t('sg_sub'), [row('plan', 'wallet', t('sg_plan'), planTxt, planBody)]) : ''}
    ${grp(t('sg_help'), [row('legal', 'shield', t('lg_sec'), `v${LEGAL_CFG.version}`, legalListHtml(await getSetting(termsKey(), null)))])}
    <button class="btn secondary block logoutbtn" id="btn-logout">${ic('logout', 18)} ${t('logout')}</button>
    <div class="appver">${t('app_name')} · v${APP_INFO.version}</div>`;
  if (S.setSheet && !$('modal').hidden && S.setBodies[S.setSheet]) openSettingSheet(S.setSheet);   // a re-render (language, save...) refreshes the open sheet
  if (typeof syncUi === 'function') syncUi();
  if (live && own) driveBackupStatus();
  if (typeof ctPaint === 'function') ctPaint();
}

// ───────── Settings: row -> sheet ─────────
function openSettingSheet(id) {
  const b = S.setBodies && S.setBodies[id]; if (!b) return;
  S.setSheet = id;
  openModal(`<h2 class="u-mt-0">${esc(b.title)}</h2><div class="sbody">${b.body}</div><div class="u-mt-12"><button class="btn secondary block" data-close>${t('close')}</button></div>`);
  if (typeof syncUi === 'function') syncUi();
  if (id === 'data' && isOwner()) driveBackupStatus();
}
document.addEventListener('click', ev => {
  const r = ev.target.closest('[data-setrow]'); if (r) return openSettingSheet(r.dataset.setrow);
  if (ev.target.closest('[data-setact="contact"]')) { closeModal(); if (typeof ctOpen === 'function') ctOpen(); }
});

// Searchable business-type dropdown: the search field is inside the opened list, at the very top.
document.addEventListener('click', async ev => {
  const trigger = ev.target.closest('#set-biz-trigger');
  if (trigger) {
    const menu = document.getElementById('set-biz-menu');
    if (!menu) return;
    menu.hidden = !menu.hidden;
    trigger.setAttribute('aria-expanded', String(!menu.hidden));
    if (!menu.hidden) {
      const q = document.getElementById('set-biz-search');
      const opts = document.querySelectorAll('[data-biz-option]');
      opts.forEach(x => x.hidden = false);
      // Keep the picker inside the visible screen area when the Android keyboard opens.
      const placeMenu = () => {
        if (menu.hidden || !trigger.isConnected) return;
        const vv = window.visualViewport;
        const vh = vv ? vv.height : window.innerHeight;
        const topOffset = vv ? vv.offsetTop : 0;
        // Always pin the picker to the top of the *visible* mobile screen,
        // not beside the trigger. This keeps search and results visible above the keyboard.
        const top = topOffset + 6;
        const menuHeight = Math.max(110, vh - 12);
        menu.style.position = 'fixed';
        menu.style.zIndex = '9999';
        menu.style.left = '8px';
        menu.style.right = '8px';
        menu.style.width = 'auto';
        menu.style.top = top + 'px';
        menu.style.bottom = 'auto';
        menu.style.maxHeight = menuHeight + 'px';
        menu.style.overflow = 'hidden';
        menu.style.boxSizing = 'border-box';
        const list = document.getElementById('set-biz-options');
        if (list) {
          const searchHeight = q ? q.getBoundingClientRect().height : 48;
          list.style.maxHeight = Math.max(55, menuHeight - searchHeight - 30) + 'px';
          list.style.overflowY = 'auto';
          list.style.webkitOverflowScrolling = 'touch';
        }
      };
      placeMenu();
      if (q) { q.value = ''; q.focus({ preventScroll: true }); }
      requestAnimationFrame(placeMenu);
      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', placeMenu);
        window.visualViewport.addEventListener('scroll', placeMenu);
      }
      window.addEventListener('resize', placeMenu);
      menu._placeBizMenu = placeMenu;
    } else {
      if (window.visualViewport && menu._placeBizMenu) {
        window.visualViewport.removeEventListener('resize', menu._placeBizMenu);
        window.visualViewport.removeEventListener('scroll', menu._placeBizMenu);
      }
      if (menu._placeBizMenu) window.removeEventListener('resize', menu._placeBizMenu);
      menu._placeBizMenu = null;
      menu.style.position = 'absolute'; menu.style.left = '0'; menu.style.right = '0';
      menu.style.width = ''; menu.style.top = '100%'; menu.style.bottom = '';
      menu.style.maxHeight = ''; menu.style.overflow = '';
      const list = document.getElementById('set-biz-options'); if (list) list.style.maxHeight = 'min(55vh, 360px)';
    }
    return;
  }
  const option = ev.target.closest('[data-biz-option]');
  if (!option) {
    if (!ev.target.closest('#set-biz-menu')) { const menu = document.getElementById('set-biz-menu'); const triggerBtn = document.getElementById('set-biz-trigger'); if (menu) menu.hidden = true; if (triggerBtn) triggerBtn.setAttribute('aria-expanded', 'false'); }
    return;
  }
  if (option.disabled || !canManageShopSettings() || typeof catalogSetType !== 'function') return;
  const shop = S.session.shop_id;
  await catalogSetType(shop, option.dataset.bizOption);
  await setSetting('catalog_prompted_' + shop, true);
  toast(t('biz_saved'), 2000); renderSettings(); if (S.tab === 'products') renderProducts();
});
document.addEventListener('input', ev => {
  if (ev.target.id !== 'set-biz-search') return;
  const q = ev.target.value.trim().toLocaleLowerCase();
  document.querySelectorAll('[data-biz-option]').forEach(btn => { btn.hidden = !btn.textContent.toLocaleLowerCase().includes(q); });
});

// Bill style (premium / classic / modern): shared by every phone of the shop (owner / manager choose it)
document.addEventListener('click', async ev => {
  const b = ev.target.closest('[data-rstyle]'); if (!b || b.disabled) return;
  if (!canManageShopSettings()) return toast(t('owner_only'), 3000);
  await saveCfg('receipt_style', b.dataset.rstyle); if (typeof shopCfgChanged === 'function') shopCfgChanged(); renderSettings();
});

// Theme picker (swatches)
document.addEventListener('click', async ev => {
  const b = ev.target.closest('[data-theme-pick]'); if (!b) return;
  await saveCfg('theme', b.dataset.themePick); applyTheme(); renderSettings();
});

onUI('click', 70, async ev => {
  const el = ev.target;
  if (el.closest('#btn-verify')) { openVerify(); return true; }
  if (el.closest('#btn-avatar-del')) { avatarSet(''); return true; }
  if (el.closest('#btn-pw')) {
    const oldp = $('set-oldpw').value, newp = $('set-newpw').value;
    if (!oldp) { toast(t('cur_password'), 3000); return true; }
    const pwe = pwProblem(newp); if (pwe) { toast(t(pwe), 4500); return true; }
    if (!(await pingServer())) { toast(t('login_need_online'), 3500); return true; }
    try {
      const sb = getSb();
      const { error: e1 } = await sb.auth.signInWithPassword({ email: S.session.email, password: oldp });
      if (e1) throw new Error(t('login_failed'));
      const { error: e2 } = await sb.auth.updateUser({ password: newp });
      if (e2) throw new Error(e2.message);
      $('set-oldpw').value = ''; $('set-newpw').value = ''; toast(t('saved'));
    } catch (e) { toast(e.message || t('err_generic'), 4500); }
    return true;
  }
  if (el.closest('#btn-phone')) {
    let email; try { email = loginIdToEmail($('set-newphone').value); } catch (e) { toast(e.message, 3500); return true; }
    const pw = $('set-phonepw').value; if (!pw) { toast(t('cur_password'), 3000); return true; }
    if (!(await pingServer())) { toast(t('login_need_online'), 3500); return true; }
    if (!await askConfirm(t('phone_confirm') + '\n' + displayLogin(email))) { return true; }
    try {
      const { data, error } = await getSb().functions.invoke('admin-users', { body: { action: 'my_phone', phone: $('set-newphone').value, password: pw } });
      if (error || (data && data.error)) throw new Error((data && data.error) || error.message);
      S.session.email = data.email; await setSetting('session', S.session);
      toast(t('saved')); renderSettings();
    } catch (e) { toast(/bad_password/.test(e.message) ? t('login_failed') : t('err_generic') + ': ' + e.message, 4500); }
    return true;
  }
  if (el.closest('#btn-shopname')) {
    const name = $('set-shopname').value.trim();
    if (name.length < 2) { toast(t('err_generic')); return true; }
    if (!(await pingServer())) { toast(t('login_need_online'), 3500); return true; }
    try {
      const { error } = await getSb().rpc('rename_my_shop', { p_shop: S.session.shop_id, p_name: name });
      if (error) throw error;
      S.session.shop_name = name; await setSetting('session', S.session);
      $('hdr-shop').textContent = name; toast(t('saved'));
    } catch (e) { toast(t('err_generic') + ': ' + (e.message || ''), 4000); }
    return true;
  }
  if (el.closest('#btn-drive-connect')) {
    if (!isOwner()) { toast(t('owner_only'), 3000); return true; }
    const b=el.closest('#btn-drive-connect'); b.disabled=true; b.textContent='Connecting…';
    try { const r=await driveBackupCall('connect'); if(!r.url) throw new Error('Google authorization link was not returned.'); window.location.href=r.url; }
    catch(e) { toast(e.message||'Google Drive connection failed',5000); b.disabled=false; b.textContent='Connect / Refresh Google Drive'; }
    return true;
  }
  if (el.closest('#btn-drive-verify')) {
    if (!isOwner()) { toast(t('owner_only'), 3000); return true; }
    const b=el.closest('#btn-drive-verify'); b.disabled=true; b.textContent='Checking backup…';
    try { const r=await driveBackupCall('verify'); showDriveBackupVerification(r); }
    catch(e) { toast(e.message||'Backup verification failed',5000); }
    finally { if(b.isConnected){b.disabled=false;b.textContent='Verify Backup';} }
    return true;
  }
  if (el.closest('#btn-drive-restore')) {
    if (!isOwner() || S.session?.shop_id !== DRIVE_RESTORE_TEST_SHOP_ID) { toast(t('owner_only'), 3000); return true; }
    const b=el.closest('#btn-drive-restore'); b.disabled=true; b.textContent='Checking backup…';
    try { const r=await driveRestoreCall('preview'); showDriveRestorePreview(r); }
    catch(e) { toast(e.message||'Restore preview failed',6000); }
    finally { if(b.isConnected){b.disabled=false;b.textContent='Restore to TEST shop';} }
    return true;
  }
  if (el.closest('#btn-drive-restore-confirm')) {
    if (!isOwner() || S.session?.shop_id !== DRIVE_RESTORE_TEST_SHOP_ID) { toast(t('owner_only'), 3000); closeModal(); return true; }
    const b=el.closest('#btn-drive-restore-confirm'); b.disabled=true; b.textContent='Restoring…';
    try {
      const r=await driveRestoreCall('restore',{confirm:'RESTORE TEST SHOP'});
      showDriveRestoreResult(r);
    } catch(e) {
      toast(e.message||'Restore failed',7000);
      b.disabled=false; b.textContent='Confirm Restore to TEST';
    }
    return true;
  }
  if (el.closest('#btn-sync-now')) { toast(t('sync_running')); const r = await syncRun(); syncUi(); if (r && r.offline) toast(t('offline')); renderSettings(); return true; }
  if (el.closest('#btn-conflicts')) { syncShowConflicts(); return true; }
  if (el.closest('#btn-close-modal')) { closeModal(); renderSettings(); return true; }
  { const b = el.closest('[data-cf-ok],[data-cf-local]'); if (b) { syncResolveChoice(b.dataset.cfOk || b.dataset.cfLocal, !!b.dataset.cfLocal); return true; } }
  if (el.closest('#btn-import')) { $('import-file').click(); return true; }
  if (el.closest('#btn-sync-retry')) { await syncRetryFailed(); renderSettings(); return true; }
  if (el.closest('#btn-export')) {
    try {
      const blob = await exportAllData();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `pos-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) { toast(t('err_generic')); }
    return true;
  }
});

onUI('change', 70, async ev => {
  const id = ev.target.id;
  if (id === 'set-lang') { await saveCfg('lang', ev.target.value); setLang(ev.target.value); applyStaticText(); renderBillShell(); switchTab('settings'); return true; }
  if (id === 'import-file') {
    const f = ev.target.files[0]; if (!f) return;
    try { const n = await syncImportFile(f); toast(t('import_done').replace('{n}', n), 4000); renderSettings(); }
    catch (e) { toast(e.message || t('import_bad'), 4500); }
    ev.target.value = ''; return true; }
  if (id === 'set-theme') { await saveCfg('theme', ev.target.value); applyTheme(); return true; }
  if (canManageShopSettings() && id === 'set-tax') { await saveCfg('tax_rate', Math.max(0, num(ev.target.value))); return true; }
  if (canManageShopSettings() && id === 'set-cdisc') { await saveCfg('cashier_discount', ev.target.checked); return true; }
  if (canManageShopSettings() && id === 'set-oversell') { await saveCfg('allow_oversell', ev.target.checked); return true; }
  if (canManageShopSettings() && id === 'set-cprice') { await saveCfg('cashier_price', ev.target.checked); return true; }
  if (id === 'set-rh') { if (!canManageShopSettings()) return toast(t('owner_only'), 3000); await saveCfg('receipt_header', ev.target.value); shopCfgChanged(); return true; }
  if (id === 'set-rf') { if (!canManageShopSettings()) return toast(t('owner_only'), 3000); await saveCfg('receipt_footer', ev.target.value); shopCfgChanged(); return true; }
  if (id === 'set-sp') { if (!canManageShopSettings()) return toast(t('owner_only'), 3000); await saveCfg('shop_phone', ev.target.value.trim()); shopCfgChanged(); return true; }
  if (id === 'set-sa') { if (!canManageShopSettings()) return toast(t('owner_only'), 3000); await saveCfg('shop_address', ev.target.value.trim()); shopCfgChanged(); return true; }
  if (id === 'set-sn') { if (!canManageShopSettings()) return toast(t('owner_only'), 3000); await saveCfg('shop_tax_no', ev.target.value.trim()); shopCfgChanged(); return true; }
  if (id === 'avatar-file') {
    const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
    try { await avatarSet(await avatarResize(f)); } catch (e) { toast(t('pf_bad'), 3500); } return true; }
  if (id === 'set-pcolor' || id === 'rc-color') { await saveCfg('print_color', ev.target.checked); const o = $(id === 'rc-color' ? 'set-pcolor' : 'rc-color'); if (o) o.checked = ev.target.checked; return true; }
  if (id === 'set-rqr') { await saveCfg('receipt_qr', ev.target.checked); return true; }
  if (id === 'set-pw') { await saveCfg('print_w', +ev.target.value || 0); return true; }
  if (id === 'set-paper') { await saveCfg('paper', ev.target.value === 'a4' ? 'a4' : +ev.target.value); return true; }
});


// ═════════ App rows of the Settings screen: install button, About, notification block (moved here from extras.js) ═════════
const APP_INFO = { version: '1.9.0', build: 'Stage 9' };
const loginVersionEl = document.getElementById('login-app-version');
if (loginVersionEl) loginVersionEl.textContent = `Universal POS · v${APP_INFO.version}`;
const INSTALL = { prompt: null };
const exStandalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
const exIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent || '');

// ───────── Install button ─────────
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); INSTALL.prompt = e; if (S.session && S.tab === 'settings') renderSettings(); });
window.addEventListener('appinstalled', () => { INSTALL.prompt = null; toast(t('in_done')); if (S.session && S.tab === 'settings') renderSettings(); });
async function exInstall() {
  if (INSTALL.prompt) { INSTALL.prompt.prompt(); try { await INSTALL.prompt.userChoice; } catch (e) {} INSTALL.prompt = null; return; }
  openModal(`<h2>${t('in_btn')}</h2><p>${exIOS() ? t('in_ios') : t('in_other')}</p><button class="btn secondary block" data-close>${t('close')}</button>`);
}
const exInstallBtn = () => (window.POS_DEMO && location.protocol === 'file:') || exStandalone() ? '' : `<button class="btn secondary block u-mb-10" id="btn-install">${ic('download', 18)} ${t('in_btn')}</button>`;

// ───────── About ─────────
async function exAbout() {
  const s = S.session, ph = await ctApi.phone(), wa = waNumber(ph), pend = (await pendingCount()) + (await failedCount());
  const row = (l, v) => `<div class="kv"><span>${l}</span><b class="u-user-select-text">${v}</b></div>`;
  const exp = s.expires_at ? new Date(s.expires_at).toLocaleDateString(LANG === 'ur' ? 'ur-PK' : 'en-GB', { dateStyle: 'medium' }) : '—';
  openModal(`<h2>${t('ab_title')}</h2>
    <div class="u-ta-center u-m-6n0n10"><img src="icon-192.png" alt="" width="72" height="72" class="u-br-18"><div><b>${t('app_name')}</b></div></div>
    <div class="card totals">
      ${row(t('ab_version'), APP_INFO.version)}
      ${row(t('shop'), esc(s.shop_name || '—'))}
      ${row(t('role'), `${esc(s.user_name || '')} · ${t(s.role)}`)}
      ${window.POS_DEMO ? row(t('ab_plan'), t('ab_demo')) : `${row(t('ab_plan'), esc(s.plan_name || '—'))}${row(t('ab_expiry'), esc(exp))}`}
      ${row(t('ab_status'), `${S.online ? t('online') : t('offline')} · ${t('ab_pending')}: ${pend}`)}
      ${row(t('ab_mode'), exStandalone() ? t('yes') : t('ab_browser'))}
      ${row(t('ab_device'), `<span dir="ltr">${esc(String(S.deviceId || '').slice(0, 8))}</span>`)}
    </div>
    ${ph ? `<div class="sa-sec">${t('ab_support')}</div><div class="row u-mb-10"><a class="btn secondary grow lnk" href="tel:${esc(ph)}" dir="ltr">${ic('phone', 18)} ${esc(ph)}</a>${wa ? `<a class="btn secondary lnk" target="_blank" rel="noopener" href="https://wa.me/${wa}">${ic('chat', 18)}</a>` : ''}</div>` : ''}
    <button class="btn secondary block" data-close>${t('close')}</button>`);
}

// ───────── Sync conflicts: review screen (opened from Settings > Sync & data; the resolving itself is syncResolveChoice() in sync.js) ─────────
const conflictLabel = r => r ? (r.name || r.invoice_no || r.product_name || (r.id || '').slice(0, 8)) : '—';
async function syncShowConflicts() {
  const list = await db.conflicts.filter(c => !c.resolved_at).toArray();
  openModal(`<h3>${t('sync_conflicts')}</h3>` + (list.length ? list.map(c => `
    <div class="card u-mb-8"><b>${esc(c.table_name)}</b> · ${esc(conflictLabel(c.server || c.local))}
      <div class="muted">${t('cf_local')}: ${esc(fmtDate(c.local && c.local.updated_at))} · ${t('cf_server')}: ${esc(fmtDate(c.server && c.server.updated_at))}</div>
      <div class="u-d-flex u-gap-8 u-mt-8">
        <button class="btn secondary grow" data-cf-ok="${c.id}">${t('cf_keep_server')}</button>
        <button class="btn grow" data-cf-local="${c.id}">${t('cf_keep_local')}</button>
      </div></div>`).join('') : `<div class="muted">${t('cf_none')}</div>`) +
    `<button class="btn secondary block" id="btn-close-modal">${t('cancel')}</button>`);
}
// ───────── Settings: notification block ─────────
async function exNotifBodyHtml() {
  const off = await getSetting('ex_alerts_off', false);
  return `${typeof pushCardHtml === 'function' ? await pushCardHtml() : ''}
    <label class="u-mt-12"><input type="checkbox" id="set-exalerts" class="u-w-auto u-minh-0" ${off ? '' : 'checked'}> ${t('ex_alerts')}</label>
    <div class="muted">${t('ex_alerts_note')}</div>`;
}

document.addEventListener('click', ev => {
  const el = ev.target;
  if (el.closest('#btn-install')) return exInstall();
  if (el.closest('#btn-about')) return exAbout();
});
document.addEventListener('change', async ev => { if (ev.target.id === 'set-exalerts') { await setSetting('ex_alerts_off', !ev.target.checked); if (ev.target.checked) exCheck(); } });
