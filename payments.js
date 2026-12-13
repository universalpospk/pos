// Universal POS — unified cash-in / cash-out register.
// This screen is a read-only aggregation of existing bill payments and ledger payments.
// Creating a payment calls the existing customer/supplier ledger writers exactly once.
const PAY_PAGE = 40;

function canViewPayments() {
  const customerAccess = typeof planAllows !== 'function' || planAllows('customers');
  const supplierAccess = typeof planAllows !== 'function' || planAllows('purchases');
  return !!(S.session && ((customerAccess && typeof canViewCustomers === 'function' && canViewCustomers()) ||
    (supplierAccess && typeof canPurchase === 'function' && canPurchase())));
}
function canCreateCustomerReceipt() {
  return !!((typeof planAllows !== 'function' || planAllows('customers')) && typeof canManageCustomers === 'function' && canManageCustomers());
}
function canCreateSupplierPayment() {
  return !!((typeof planAllows !== 'function' || planAllows('purchases')) && typeof canManageSuppliers === 'function' && canManageSuppliers());
}
function paymentDirection(p) {
  if (p.source === 'sale') return 'in';
  if (p.source === 'purchase') return 'out';
  if (p.party_type === 'customer' && p.kind === 'receipt') return 'in';
  if (p.party_type === 'supplier' && p.kind === 'payment') return 'out';
  return 'adjustment';
}
function paymentMethodLabel(method) {
  const keys = { cash: 'pm_cash', jazzcash: 'pm_jazz', easypaisa: 'pm_easy', card: 'pm_card', bank: 'pm_bank', mixed: 'pm_mixed', split: 'pm_mixed' };
  return keys[method] ? t(keys[method]) : (method || '—');
}
async function collectPaymentRows() {
  const shop = S.session.shop_id;
  const [manual, sales, purchases] = await Promise.all([
    db.payments.where('[shop_id+created_at]').between([shop, ''], [shop, '￿']).toArray(),
    db.sales.where('[shop_id+created_at]').between([shop, ''], [shop, '￿']).toArray(),
    db.purchases.where('[shop_id+created_at]').between([shop, ''], [shop, '￿']).toArray()
  ]);
  const rows = manual.filter(p => !p.deleted_at).map(p => ({ ...p, source: 'ledger' }));
  for (const s of sales) {
    const amount = round2(Math.max(0, Number(s.paid) || 0));
    if (s.status === 'void' || s.deleted_at || amount <= 0) continue;
    rows.push({ id: 'sale:' + s.id, shop_id: shop, created_at: s.created_at, party_type: 'customer',
      party_id: s.customer_id || null, kind: 'receipt', amount, method: s.payment_method || '',
      note: s.invoice_no || '', source: 'sale', status: s.status });
  }
  for (const p of purchases) {
    const amount = round2(Math.max(0, Number(p.paid) || 0));
    if (p.status === 'void' || p.deleted_at || amount <= 0) continue;
    rows.push({ id: 'purchase:' + p.id, shop_id: shop, created_at: p.created_at, party_type: 'supplier',
      party_id: p.supplier_id || null, kind: 'payment', amount, method: p.payment_method || '',
      note: p.ref_no || '', source: 'purchase', status: p.status });
  }
  return rows.filter(p => !p.voided).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}
async function renderPayments(append = false) {
  const v = $('view-payments');
  if (!canViewPayments()) return toast(t('owner_mgr_only'), 3000);
  const rows = await collectPaymentRows();
  const incoming = rows.filter(p => paymentDirection(p) === 'in').reduce((n, p) => n + Number(p.amount || 0), 0);
  const outgoing = rows.filter(p => paymentDirection(p) === 'out').reduce((n, p) => n + Number(p.amount || 0), 0);
  const filter = S.payFilter || 'all', query = (S.payQuery || '').trim().toLowerCase();
  const filtered = rows.filter(p => {
    const dir = paymentDirection(p);
    if (filter !== 'all' && dir !== filter) return false;
    return true;
  });
  const idsC = [...new Set(filtered.filter(p => p.party_type === 'customer' && p.party_id).map(p => p.party_id))];
  const idsS = [...new Set(filtered.filter(p => p.party_type === 'supplier' && p.party_id).map(p => p.party_id))];
  const [cs, ss] = await Promise.all([db.customers.bulkGet(idsC), db.suppliers.bulkGet(idsS)]);
  const names = {};
  cs.forEach(c => { if (c) names[c.id] = c.name; });
  ss.forEach(s => { if (s) names[s.id] = s.name; });
  const visible = filtered.filter(p => {
    if (!query) return true;
    const name = p.party_id ? (names[p.party_id] || '') : (p.party_type === 'customer' ? t('payment_walkin') : t('payment_cash_purchase'));
    return (name + ' ' + (p.note || '') + ' ' + (p.method || '')).toLowerCase().includes(query);
  });
  const page = S.payPage || 0, shown = visible.slice(0, (page + 1) * PAY_PAGE);
  const restoreSearch = document.activeElement && document.activeElement.id === 'pay-search';
  const searchPos = restoreSearch ? document.activeElement.selectionStart : null;
  v.innerHTML = `
    <div class="row u-mb-10">
      <h2 class="grow u-m-0">${t('payments_title')}</h2>
      ${(canCreateCustomerReceipt() || canCreateSupplierPayment()) ? `<button class="btn" id="btn-new-payment" type="button">${ic('plus', 18)} ${t('payment_new')}</button>` : ''}
    </div>
    <div class="row u-mb-10">
      <div class="udcard grow"><div class="udic">${ic('arrow-down-left', 22)}</div><div class="grow"><div class="muted">${t('payment_in_total')}</div><div class="big">${money(incoming)}</div></div></div>
      <div class="udcard pay grow"><div class="udic">${ic('arrow-up-right', 22)}</div><div class="grow"><div class="muted">${t('payment_out_total')}</div><div class="big">${money(outgoing)}</div></div></div>
    </div>
    <div class="seg u-mb-10">
      <button type="button" data-payfilter="all" class="${filter === 'all' ? 'on' : ''}">${t('payment_all')}</button>
      <button type="button" data-payfilter="in" class="${filter === 'in' ? 'on' : ''}">${t('payment_in')}</button>
      <button type="button" data-payfilter="out" class="${filter === 'out' ? 'on' : ''}">${t('payment_out')}</button>
      <button type="button" data-payfilter="adjustment" class="${filter === 'adjustment' ? 'on' : ''}">${t('payment_adjustments')}</button>
    </div>
    <input id="pay-search" class="u-mb-10" type="search" placeholder="${t('payment_search')}" value="${esc(S.payQuery || '')}" autocomplete="off">
    <div id="payment-list">
      ${shown.length ? shown.map(p => {
        const dir = paymentDirection(p), isIn = dir === 'in', isOut = dir === 'out';
        const party = p.party_id ? (names[p.party_id] || '—') : (p.party_type === 'customer' ? t('payment_walkin') : t('payment_cash_purchase'));
        const label = isIn ? t('payment_in') : isOut ? t('payment_out') : t('payment_adjustments');
        const source = p.source === 'sale' ? t('payment_bill') : p.source === 'purchase' ? t('payment_purchase') : '';
        return `<div class="card lrow">
          <span class="lic">${ic(isIn ? 'arrow-down-left' : isOut ? 'arrow-up-right' : 'wallet', 18)}</span>
          <div class="grow"><b>${esc(party)}</b><div class="muted">${esc(fmtDate(p.created_at))} · ${label}${source ? ' · ' + source : ''}</div>
            <div class="muted">${esc(p.note || '')}${p.method ? ' · ' + esc(paymentMethodLabel(p.method)) : ''}</div></div>
          <div class="lamt"><b class="${isIn ? 'bal adv' : isOut ? 'owe-t' : ''}">${isIn ? '+' : isOut ? '−' : ''}${money(p.amount)}</b></div>
        </div>`;
      }).join('') : `<div class="muted u-ta-center u-p-24">${t('payment_no_records')}</div>`}
    </div>
    ${visible.length > shown.length ? `<button class="btn secondary block u-mt-10" id="btn-more-payments">${t('more')}</button>` : ''}`;
  if (restoreSearch) { const input = $('pay-search'); if (input) { input.focus(); try { input.setSelectionRange(searchPos, searchPos); } catch (e) {} } }
}
async function openNewPaymentForm() {
  const canIn = canCreateCustomerReceipt(), canOut = canCreateSupplierPayment();
  if (!canIn && !canOut) return toast(t('owner_mgr_only'), 3000);
  const types = [canIn ? `<option value="customer">${t('payment_customer')}</option>` : '',
    canOut ? `<option value="supplier">${t('payment_supplier')}</option>` : ''].join('');
  openModal(`<h2>${t('payment_new')}</h2>
    <form id="new-payment-form">
      <label>${t('payment_party_type')}</label><select id="pay-party-type" name="party_type">${types}</select>
      <label>${t('payment_select_party')}</label><select id="pay-party-id" name="party_id" required></select>
      <label>${t('amount')}</label><input name="amount" type="number" inputmode="decimal" min="0.01" step="any" required>
      <label>${t('payment_method')}</label><select name="method">
        <option value="cash">${t('pm_cash')}</option><option value="jazzcash">${t('pm_jazz')}</option>
        <option value="easypaisa">${t('pm_easy')}</option><option value="bank">${t('pm_bank')}</option><option value="card">${t('pm_card')}</option>
      </select>
      <label>${t('payment_note')}</label><input name="note" maxlength="240">
      <div class="row u-mt-14"><button class="btn grow" type="submit">${t('save')}</button><button class="btn secondary" type="button" data-close>${t('cancel')}</button></div>
    </form>`);
  await refreshPaymentPartyOptions();
  $('new-payment-form').onsubmit = async ev => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target).entries()), amount = num(f.amount);
    if (!(amount > 0)) return toast(t('bad_amount'));
    try {
      if (f.party_type === 'customer') {
        if (!canIn) throw new Error(t('owner_mgr_only'));
        await addCustomerPayment(f.party_id, amount, 'receipt', f.note, f.method);
      } else {
        if (!canOut) throw new Error(t('owner_mgr_only'));
        await addSupplierPayment(f.party_id, amount, 'payment', f.note, f.method);
      }
      closeModal(); S.payPage = 0; toast(t('saved')); renderPayments(); refreshStatus();
    } catch (e) { toast(e.message || t('err_generic'), 4000); }
  };
}
async function refreshPaymentPartyOptions() {
  const type = $('pay-party-type') ? $('pay-party-type').value : 'customer', shop = S.session.shop_id;
  const list = type === 'customer'
    ? await db.customers.where('[shop_id+name]').between([shop, ''], [shop, '￿']).filter(c => !c.deleted_at).toArray()
    : await db.suppliers.where('[shop_id+name]').between([shop, ''], [shop, '￿']).filter(s => !s.deleted_at).toArray();
  const sel = $('pay-party-id'); if (!sel) return;
  sel.innerHTML = list.map(p => `<option value="${esc(p.id)}">${esc(p.name)}${p.phone ? ' · ' + esc(p.phone) : ''}</option>`).join('');
  if (!list.length) sel.innerHTML = `<option value="">${t('payment_no_records')}</option>`;
  sel.disabled = !list.length;
}
onUI('click', 55, ev => {
  const el = ev.target;
  if (el.closest('#btn-new-payment')) { openNewPaymentForm(); return true; }
  const f = el.closest('[data-payfilter]'); if (f) { S.payFilter = f.dataset.payfilter; S.payPage = 0; renderPayments(); return true; }
  if (el.closest('#btn-more-payments')) { S.payPage = (S.payPage || 0) + 1; renderPayments(); return true; }
});
onUI('change', 55, ev => {
  if (ev.target.id === 'pay-party-type') { refreshPaymentPartyOptions(); return true; }
});
onUI('input', 55, ev => {
  if (ev.target.id === 'pay-search') { S.payQuery = ev.target.value; S.payPage = 0; clearTimeout(renderPayments._timer); renderPayments._timer = setTimeout(() => renderPayments(), 180); return true; }
});
