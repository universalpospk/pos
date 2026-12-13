// Universal POS — Help & Support hub. Reuses the existing ticket, guide, legal and About systems.
function renderHelpSupport() {
  const cards = [
    ['contact','chat','hs_contact'], ['tickets','inbox','hs_tickets'],
    ['guides','help','hs_guides'], ['whatsapp','message-circle','hs_whatsapp'],
    ['call','phone','hs_call'], ['problem','alert-circle','hs_problem'],
    ['suggest','lightbulb','hs_suggest'], ['account','user','hs_account'],
    ['sync','refresh-cw','hs_sync'], ['plan','wallet','hs_plan'],
    ['legal','shield','hs_legal'], ['about','info','hs_about']
  ];
  $('view-help-support').innerHTML = `
    <div class="u-mb-12"><h2 class="u-m-0">${t('hs_title')}</h2><div class="muted u-mt-4">${t('hs_sub')}</div></div>
    <div class="mods hs-grid">${cards.map(([id, icon, label]) => `
      <button class="mod" type="button" data-hs="${id}">
        <span class="mi">${ic(icon, 28)}</span>${t(label)}
      </button>`).join('')}</div>`;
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
      if (sub) sub.placeholder = kind === 'suggestion' ? t('hs_suggest') : t('hs_problem');
    }
  }
}

async function hsOpenContactLink(type) {
  const phone = await ctApi.phone();
  const wa = waNumber(phone);
  if (!phone) return toast(t('hs_no_phone'), 4000);
  if (type === 'call') location.href = 'tel:' + phone;
  else if (wa) window.open('https://wa.me/' + wa, '_blank', 'noopener');
  else toast(t('hs_no_phone'), 4000);
}

async function hsOpenLegal() {
  const accepted = await getSetting(termsKey(), null);
  openModal(`<h2>${t('hs_legal')}</h2>${legalListHtml(accepted)}<div class="u-mt-12"><button class="btn secondary block" data-close>${t('close')}</button></div>`);
}

document.addEventListener('click', async ev => {
  const b = ev.target.closest('[data-hs]');
  if (!b) return;
  const action = b.dataset.hs;
  if (action === 'contact' || action === 'tickets') return hsOpenTickets();
  if (action === 'problem') return hsOpenTickets('problem');
  if (action === 'suggest') return hsOpenTickets('suggestion');
  if (action === 'guides' || action === 'account' || action === 'sync' || action === 'plan') {
    const role = S.session.admin && !['owner','manager','cashier'].includes(S.session.role) ? 'superadmin' : S.session.role;
    return openHelp(role);
  }
  if (action === 'call' || action === 'whatsapp') return hsOpenContactLink(action);
  if (action === 'legal') return hsOpenLegal();
  if (action === 'about') return exAbout();
});
