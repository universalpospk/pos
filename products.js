// Products screen: list, add/edit form, selling units (carton = 12 pcs) and size/colour variants.
// Moved out of app.js (step 2 of the restructuring) — NO behaviour change. Loaded BEFORE app.js.
// Uses (defined elsewhere): S, $, esc, t, money, num, openModal, closeModal, toast, canEditProducts, saveProduct, listProducts, getStock, uuid …
// The click/submit wiring for these screens is still in app.js "Event wiring" (moves in a later step).

// ───────── Products ─────────
async function renderProducts(append = false) {
  const v = $('view-products');
  if (!append) {
    v.innerHTML = `
      <input id="prod-search" class="u-w-full" type="search" placeholder="${t('search_ph')}" value="${esc(S.productQuery)}">
      ${canEditProducts()
        ? `<div class="row u-mt-8"><button class="btn grow" id="btn-addprod">+ ${t('add_product')}</button>${typeof catalogStart === 'function' ? `<button class="btn secondary grow" id="btn-catalog">${t('cat_from')}</button>` : ''}</div>`
        : `<div class="muted u-m-6n0">${t('read_only')}</div>`}
      <button class="btn secondary block u-mt-8" id="btn-stock-history">${ic('history',18)} ${t('stock_history')}</button>
      <div id="prod-list" class="u-mt-8"></div><div id="prod-more"></div>`;
  }
  const list = await listProducts(S.session.shop_id, S.productQuery, S.productPage, 30);
  const stocks = await getStocks(S.session.shop_id, list.map(p => p.id));
  const html = list.map(p => `
    <div class="card" ${canEditProducts() ? `data-edit="${p.id}"` : ''}>
      <div class="row"><div class="grow"><b>${esc(p.name)}</b>${p.name_ur ? ` <span class="muted">${esc(p.name_ur)}</span>` : ''}
        <div class="muted">${p.barcode && planHasBarcode() ? esc(p.barcode) + ' · ' : ''}${t('stock')}: ${stocks[p.id]} ${esc(p.unit || '')}${(p.units || []).map(u => ` · 1 ${esc(u.name)} = ${u.factor} ${esc(p.unit || '')}`).join('')}</div></div>
        ${hasShopPermission('products.view', true) ? `<div class="price">${money(p.sale_price)}</div>` : ''}</div>
      ${p.min_stock && stocks[p.id] <= p.min_stock ? `<div class="warn">${t('stock')}: ${stocks[p.id]} ≤ ${p.min_stock}</div>` : ''}
      ${!p.sale_price ? `<div class="warn">${t('cat_no_price')}</div>` : ''}
      ${typeof canAdjustStock === 'function' && canAdjustStock() ? `<button class="btn secondary sm u-mt-6" type="button" data-stock-adjust="${p.id}">${t('stock_adjust')}</button>` : ''}
    </div>`).join('');
  const target = $('prod-list');
  if (!append) target.innerHTML = html || `<div class="muted u-ta-center u-p-20">${t('no_products')}</div>`;
  else target.insertAdjacentHTML('beforeend', html);
  $('prod-more').innerHTML = list.length === 30 ? `<button class="btn secondary block" id="btn-moreprod">${t('more')}</button>` : '';
}

async function openStockAdjustForm(id) {
  if (typeof canAdjustStock !== 'function' || !canAdjustStock()) return toast(t('owner_mgr_only'), 3000);
  const p = await db.products.get(id); if (!p || p.deleted_at) return;
  const stock = await getStock(S.session.shop_id, id);
  openModal(`<h2>${t('stock_adjust')}: ${esc(p.name)}</h2><div class="muted">${t('stock')}: ${stock} ${esc(p.unit || '')}</div><form id="stock-adjust-form"><label>${t('stock_adjust')}</label><input name="qty" type="number" inputmode="decimal" step="any" required><label>${t('adjust_note')}</label><input name="note"><div class="row u-mt-14"><button class="btn grow" type="submit">${t('save')}</button><button class="btn secondary" type="button" data-close>${t('cancel')}</button></div></form>`);
  $('stock-adjust-form').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target).entries()); const qty = num(f.qty); if (!qty) return toast(t('bad_amount'), 3000); try { const mv = await newRecord({ product_id: id, qty_change: round3(qty), reason: 'adjustment', ref_type: 'product', ref_id: id, note: String(f.note || '').trim() || null }); await db.stock_movements.add(mv); await enqueue('stock_movements', mv); closeModal(); toast(t('saved')); renderProducts(); refreshStatus(); } catch (ex) { toast(ex.message || t('err_generic'), 4000); } };
}

async function openProductForm(id) {
  const p = id ? await db.products.get(id) : {};
  const stock = id ? await getStock(S.session.shop_id, id) : 0;
  // Size/colour variants only make sense for clothing-type shops (or when the shop type isn't chosen yet).
  const bt = typeof catalogGetType === 'function' ? await catalogGetType(S.session.shop_id) : null, showVariants = !bt || bt === 'garments';
  openModal(`<h2>${id ? t('edit_product') : t('add_product')}</h2>
    <form id="prod-form">
      <label>${t('name')}</label><input name="name" required value="${esc(p.name)}">
      <label>${t('name_ur')}</label><input name="name_ur" value="${esc(p.name_ur)}">
      ${planHasBarcode() ? `<label>${t('barcode')}</label><input name="barcode" inputmode="numeric" dir="ltr" value="${esc(p.barcode)}">` : ''}
      <div class="row"><div class="grow"><label>${t('cost')}</label><input name="cost_price" type="number" inputmode="decimal" step="any" min="0" value="${p.cost_price ?? ''}"></div>
        <div class="grow"><label>${t('sale_price')}</label><input name="sale_price" type="number" inputmode="decimal" step="any" min="0" required value="${p.sale_price ?? ''}"></div></div>
      <div class="row"><div class="grow"><label>${t('unit')}</label><input name="unit" value="${esc(p.unit || 'pcs')}"></div>
        <div class="grow"><label>${t('min_stock')}</label><input name="min_stock" type="number" inputmode="decimal" step="any" min="0" value="${p.min_stock ?? ''}"></div></div>
      <label>${t('units_extra')}</label><div class="muted">${t('units_hint')}</div>
      ${[0, 1, 2].map(k => { const u = (p.units || [])[k] || {}; return `<div class="row u-mt-4">
        <input name="u_name_${k}" placeholder="${t('unit_name_ph')}" value="${esc(u.name || '')}" class="grow">
        <input name="u_factor_${k}" type="number" inputmode="decimal" step="any" min="0" placeholder="${t('unit_factor_ph')}" value="${u.factor ?? ''}" class="u-w-80">
        <input name="u_price_${k}" type="number" inputmode="decimal" step="any" min="0" placeholder="${t('sale_price')}" value="${u.price ?? ''}" class="u-w-90"></div>`; }).join('')}
      ${id || !showVariants ? '' : `<label>${t('variants_title')}</label><div class="muted">${t('variants_hint')}</div>
        <div class="row u-mt-4"><input name="v_sizes" class="grow" placeholder="${t('variants_sizes_ph')}">
          <input name="v_colors" class="grow" placeholder="${t('variants_colors_ph')}"></div>`}
      ${id ? `<div class="muted u-mt-8">${t('stock')}: ${stock}</div>
              ${typeof canAdjustStock === 'function' && canAdjustStock() ? `<label>${t('stock_adjust')}</label><input name="adjust" type="number" inputmode="decimal" step="any"><label>${t('adjust_note')}</label><input name="adjust_note">` : ''}`
           : (typeof canAdjustStock === 'function' && canAdjustStock() ? `<label>${t('opening_stock')}</label><input name="opening" type="number" inputmode="decimal" step="any" min="0">` : '')}
      <div class="row u-mt-14">
        <button class="btn grow" type="submit">${t('save')}</button>
        <button class="btn secondary" type="button" data-close>${t('cancel')}</button>
        ${id ? `<button class="btn danger" type="button" id="btn-delprod">${t('delete')}</button>` : ''}
      </div>
    </form>`);
  $('prod-form').onsubmit = async ev => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target).entries());
    try {
      const base = { name: f.name, name_ur: f.name_ur, barcode: planHasBarcode() ? f.barcode : (p.barcode || ''),
        cost_price: f.cost_price, sale_price: f.sale_price, unit: f.unit, min_stock: f.min_stock,
        units: [0, 1, 2].map(k => ({ name: f['u_name_' + k], factor: f['u_factor_' + k], price: f['u_price_' + k] })) };
      const combos = id ? [] : variantCombos(f.v_sizes, f.v_colors);
      if (combos.length > 40) throw new Error(t('variants_too_many'));
      if (combos.length) {
        // one normal product per size/colour (own stock, own barcode, own price) — all share variant_group
        if (!String(f.name || '').trim()) throw new Error('Name required');
        const group = uuid();
        for (const label of combos)
          await saveProduct({ ...base, name: `${f.name.trim()} - ${label}`, name_ur: f.name_ur ? `${f.name_ur.trim()} - ${label}` : '',
            barcode: '', variant_group: group, variant_label: label }, { openingStock: f.opening });
      } else {
        await saveProduct({ ...(id ? { id } : {}), ...base }, { openingStock: typeof canAdjustStock === 'function' && canAdjustStock() ? f.opening : 0, adjust: typeof canAdjustStock === 'function' && canAdjustStock() ? f.adjust : 0, adjustNote: f.adjust_note });
      }
      closeModal(); toast(t('saved')); S.productPage = 0; renderProducts(); refreshStatus();
    } catch (ex) { toast(ex.message || t('err_generic'), 4000); }
  };
  if (id) $('btn-delprod').onclick = async () => {
    if (!await askConfirm(t('confirm_delete'))) return;
    await softDeleteProduct(id); closeModal(); renderProducts(); refreshStatus();
  };
}

// ───────── Stock movement history (read-only, shop-scoped) ─────────
async function renderStockHistory() {
  const v = $('view-stock-history'), shopId = S.session.shop_id;
  if (!canViewProducts()) { v.innerHTML = `<div class="muted u-ta-center u-p-24">${t('owner_mgr_only')}</div>`; return; }
  const limit = S.stockHistLimit || 200;
  v.innerHTML = `<div class="row u-mb-10"><button class="btn secondary" id="btn-stock-history-back">← ${t('back')}</button><b class="grow">${t('stock_history')}</b></div>
    <div class="card">
      <input id="stock-history-search" type="search" class="u-w-full" placeholder="${t('stock_history_search')}" value="${esc(S.stockHistQuery || '')}">
      <div class="row u-mt-8"><div class="grow"><label>${t('date_from')}</label><input id="stock-history-from" type="date" value="${esc(S.stockHistFrom || '')}"></div><div class="grow"><label>${t('date_to')}</label><input id="stock-history-to" type="date" value="${esc(S.stockHistTo || '')}"></div></div>
    </div><div id="stock-history-list" class="u-mt-8"><div class="muted u-ta-center u-p-12">${t('loading')}</div></div><div id="stock-history-more"></div>`;
  try {
    // Load the full shop ledger so search reaches older entries and balances include
    // movements outside the selected date range.
    const all = await db.stock_movements.where('[shop_id+created_at]')
      .between([shopId, Dexie.minKey], [shopId, Dexie.maxKey]).reverse().toArray();
    const ids = [...new Set(all.map(m => m.product_id).filter(Boolean))];
    const products = await db.products.bulkGet(ids);
    const names = Object.fromEntries(products.filter(Boolean).map(p => [p.id, LANG === 'ur' && p.name_ur ? p.name_ur : p.name]));
    const current = await getStocks(shopId, ids), newer = {};
    const q = String(S.stockHistQuery || '').trim().toLocaleLowerCase();
    const fromDate = S.stockHistFrom ? new Date(S.stockHistFrom + 'T00:00:00').getTime() : -Infinity;
    const toDate = S.stockHistTo ? new Date(S.stockHistTo + 'T23:59:59.999').getTime() : Infinity;
    const filtered = [];
    for (const m of all) {
      const id = m.product_id;
      const after = (current[id] || 0) - (newer[id] || 0);
      newer[id] = (newer[id] || 0) + (Number(m.qty_change) || 0);
      const stamp = new Date(m.created_at).getTime();
      const reason = ({opening:t('stock_reason_opening'),purchase:t('stock_reason_purchase'),sale:t('stock_reason_sale'),sale_return:t('stock_reason_return'),sale_void:t('stock_reason_cancel'),adjustment:t('stock_reason_adjust')})[m.reason] || m.reason || '—';
      const row = {...m, product_label:names[id] || t('deleted_product'), balance_after:round3(after), reason_label:reason};
      if (stamp >= fromDate && stamp <= toDate &&
          (!q || [row.product_label,row.note,row.reason_label,row.reason].some(x => String(x || '').toLocaleLowerCase().includes(q)))) filtered.push(row);
    }
    const page = filtered.slice(0, limit);
    $('stock-history-list').innerHTML = page.length ? page.map(m => {
      const qty = Number(m.qty_change) || 0, positive = qty >= 0;
      return `<div class="card u-mb-8">
        <div class="row"><b class="grow">${esc(m.product_label)}</b><span class="muted">${fmtDate(m.created_at)}</span></div>
        <div class="row u-mt-6"><b class="${positive ? 'good' : 'owe'}">${positive ? '+' : ''}${money(qty)}</b><span class="muted">${t('stock_after')}: <b>${money(m.balance_after)}</b></span></div>
        <div class="muted u-mt-4">${esc(m.reason_label)}${m.note ? ' · ' + esc(m.note) : ''}</div>
      </div>`;
    }).join('') : `<div class="muted u-ta-center u-p-20">${t('stock_history_empty')}</div>`;
    $('stock-history-more').innerHTML = filtered.length > limit ? `<button class="btn secondary block u-mt-8" id="btn-stock-history-more">${t('load_more')}</button>` : '';
  } catch (e) {
    $('stock-history-list').innerHTML = `<div class="warn">${esc(e.message || t('err_generic'))}</div>`;
  }
}

// ───────── Units: translations (the bill's unit selector is in app.js) ─────────

// ───────── Variants (Stage 4): size × colour -> one product each ─────────
function variantCombos(sizes, colors) {
  const split = s => [...new Set(String(s || '').split(/[,،\n]/).map(x => x.trim()).filter(Boolean))];
  const S_ = split(sizes), C_ = split(colors);
  if (!S_.length && !C_.length) return [];
  if (!S_.length) return C_;
  if (!C_.length) return S_;
  return S_.flatMap(s => C_.map(c => `${s} / ${c}`));
}

// ───────── Events for this screen (dispatched by events.js) ─────────
onUI('click', 30, ev => {
  const el = ev.target;
  if (el.closest('#btn-stock-history')) { S.stockHistLimit = 200; switchTab('stock-history'); return true; }
  if (el.closest('#btn-stock-history-back')) { switchTab('products'); return true; }
  if (el.closest('#btn-stock-history-more')) { S.stockHistLimit = (S.stockHistLimit || 200) + 200; renderStockHistory(); return true; }
  if (el.closest('#btn-addprod2')) { openProductForm(null); return true; }
  if (el.closest('#btn-addprod')) { openProductForm(null); return true; }
  const adj = el.closest('[data-stock-adjust]'); if (adj) { openStockAdjustForm(adj.dataset.stockAdjust); return true; }
  const ed = el.closest('[data-edit]'); if (ed) { openProductForm(ed.dataset.edit); return true; }
  if (el.closest('#btn-moreprod')) { S.productPage++; renderProducts(true); return true; }
});

onUI('change', 30, ev => {
  const el = ev.target;
  if (el.id === 'stock-history-search') { S.stockHistQuery = el.value; renderStockHistory(); return true; }
  if (el.id === 'stock-history-from') { S.stockHistFrom = el.value; renderStockHistory(); return true; }
  if (el.id === 'stock-history-to') { S.stockHistTo = el.value; renderStockHistory(); return true; }
});

onUI('input', 30, ev => {
  const el = ev.target;
  if (el.id === 'prod-search') { clearTimeout(searchTimer); searchTimer = setTimeout(() => { S.productQuery = el.value; S.productPage = 0; renderProducts(); }, 200); return true; }
});
