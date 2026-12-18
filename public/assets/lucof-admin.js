(() => {
  const box = document.querySelector('#admin-content');
  const tabs = [...document.querySelectorAll('[data-tab]')];
  const sidebar = document.querySelector('#adm-sidebar');
  const backdrop = document.querySelector('#adm-backdrop');
  const pageTitleEl = document.querySelector('#adm-page-title');
  const userNameEl = document.querySelector('#adm-user-name');
  const pmDialog = document.querySelector('#product-modal');
  const pmForm = document.querySelector('#product-form');

  let csrf = '';
  let currentTab = 'overview';
  let allProductsCache = [];
  let ordersCache = [];

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = c => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(c || 0) / 100);
  const dateFmt = s => new Date(Number(s || 0) * 1000).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const parseBrlToCents = val => {
    const cleaned = String(val || '').replace(/[^\d.,]/g, '').replace(/\.(?=\d{3}(?:[.,]|$))/g, '').replace(',', '.');
    const num = Number(cleaned);
    return Number.isFinite(num) && num > 0 ? Math.round(num * 100) : 0;
  };
  const centsToInput = c => (Number(c || 0) / 100).toFixed(2).replace('.', ',');

  const roleLabels = { cliente: 'Cliente', revendedor: 'Revendedor Base', revendedor_base: 'Revendedor Base', revendedor_premium: 'Revendedor Premium', administrador: 'Administrador' };
  const reqTypes = { revendedor: 'Revendedor', administrador: 'Administrador' };
  const statusLabels = {
    aguardando_pagamento: 'Aguardando pagamento',
    pago: 'Pago',
    em_separacao: 'Em separação',
    saiu_para_entrega: 'Saiu para entrega',
    enviado: 'Enviado',
    entregue: 'Entregue',
    cancelado: 'Cancelado',
    erro_pagamento: 'Erro no pagamento',
  };
  const LOCAL_CITIES = new Set(['goiania', 'aparecida de goiania', 'senador canedo', 'trindade', 'goianira', 'hidrolandia']);
  const normText = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const isLocalDelivery = addr => {
    if (!addr) return false;
    const uf = normText(addr.state);
    const city = normText(addr.city);
    return (uf === 'go' || uf === 'goias') && LOCAL_CITIES.has(city);
  };
  const formatAddressLine = addr => `${addr.street || ''}, ${addr.number || ''}${addr.complement ? ' (' + addr.complement + ')' : ''} - ${addr.neighborhood || ''}, ${addr.city || ''}/${addr.state || ''} - CEP ${addr.cep || ''}`;
  const buildDriverWhatsAppUrl = o => {
    const a = o.address || {};
    const addrText = formatAddressLine(a);
    const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addrText)}`;
    const phone = String(o.customer_whatsapp || '').replace(/\D/g, '');
    const itemsText = (o.items || []).map(i => `• ${i.quantity}x ${i.title}`).join('\n');
    const msg = `🛵 *ENTREGA PRÓPRIA LUCOF*\nPedido: #${o.id.slice(0, 10)}\nCliente: ${a.recipient || o.customer_name}\nWhatsApp: ${phone || 'não informado'}\n\n📍 *Endereço:*\n${addrText}\n\n🗺 *Google Maps:*\n${mapsUrl}\n\n📦 *Itens:*\n${itemsText}`;
    return `https://wa.me/?text=${encodeURIComponent(msg)}`;
  };
  function printOrderDocument(o, mode) {
    const a = o.address || {};
    const phone = String(o.customer_whatsapp || '').replace(/\D/g, '');
    const isLocal = mode === 'local';
    const itemsRows = (o.items || []).map(it => `<tr><td>${esc(it.title)}</td><td style="text-align:center">${Number(it.quantity)}</td><td style="text-align:right">${money(it.unit_price_cents * it.quantity)}</td></tr>`).join('');
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${isLocal ? 'Romaneio de Entrega Própria' : 'Etiqueta e Declaração de Conteúdo'} #${esc(o.id.slice(0, 10))}</title><style>
      *{box-sizing:border-box}body{font-family:Inter,Arial,sans-serif;color:#1d1914;margin:20px;font-size:13px}
      .sheet{max-width:740px;margin:0 auto;border:2px solid #221c15;border-radius:10px;padding:20px}
      .head{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #221c15;padding-bottom:12px;margin-bottom:14px}
      .head h1{margin:0;font-size:18px}.badge{background:${isLocal ? '#fff3dc' : '#eaf2ff'};color:${isLocal ? '#8a5200' : '#175cd3'};padding:5px 10px;border-radius:999px;font-weight:800;font-size:11px;text-transform:uppercase}
      .box{border:1px solid #d7cfc2;border-radius:8px;padding:12px;margin-bottom:12px;background:#faf8f4}
      .box h2{margin:0 0 6px;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#6b6257}
      .dest{font-size:15px;line-height:1.5}
      table{width:100%;border-collapse:collapse;margin:10px 0 14px}th,td{border:1px solid #d7cfc2;padding:7px 9px;text-align:left}th{background:#f3efe7;font-size:11px;text-transform:uppercase}
      .sign{margin-top:20px;padding-top:14px;border-top:1px dashed #8e8375;display:grid;grid-template-columns:1fr 1fr;gap:18px}
      .line{border-bottom:1px solid #221c15;height:26px;margin-bottom:4px}
      .noprint{margin:16px auto;max-width:740px;text-align:right}
      .noprint button{padding:10px 18px;background:#ee9200;color:#1d1914;border:0;border-radius:8px;font-weight:800;cursor:pointer;font-size:14px}
      @media print{.noprint{display:none}body{margin:0}.sheet{border:1px solid #000}}
    </style></head><body>
      <div class="noprint"><button onclick="window.print()">🖨 Imprimir agora</button></div>
      <div class="sheet">
        <div class="head">
          <div><h1>LUCOF SUPLEMENTOS</h1><small>CNPJ 63.160.079/0001-38 · Goiânia - GO</small></div>
          <div style="text-align:right"><span class="badge">${isLocal ? '🛵 Entrega Própria · Região Metropolitana' : '📦 Envio Nacional · Declaração de Conteúdo'}</span><div style="margin-top:6px"><strong>Pedido #${esc(o.id.slice(0, 10))}</strong> · ${dateFmt(o.created_at)}</div></div>
        </div>
        <div class="box">
          <h2>Destinatário</h2>
          <div class="dest">
            <strong>${esc(a.recipient || o.customer_name)}</strong>${a.tax_number ? ` · CPF/CNPJ: ${esc(a.tax_number)}` : ''}<br>
            ${esc(a.street || '')}, ${esc(a.number || '')}${a.complement ? ' — ' + esc(a.complement) : ''}<br>
            ${esc(a.neighborhood || '')} · <strong>${esc(a.city || '')}/${esc(a.state || '')}</strong> · CEP: <strong>${esc(a.cep || '')}</strong><br>
            WhatsApp: <strong>${esc(phone || 'não informado')}</strong> · E-mail: ${esc(o.customer_email || '')}
          </div>
        </div>
        <table><thead><tr><th>Produto</th><th style="width:70px;text-align:center">Qtd</th><th style="width:110px;text-align:right">Valor</th></tr></thead><tbody>${itemsRows}<tr><td colspan="2" style="text-align:right"><strong>Total pago (Frete grátis)</strong></td><td style="text-align:right"><strong>${money(o.total_cents)}</strong></td></tr></tbody></table>
        ${isLocal
          ? `<div class="sign"><div><div class="line"></div><small>Nome completo de quem recebeu</small></div><div><div class="line"></div><small>Documento (RG/CPF) e Data/Hora</small></div><div style="grid-column:1/-1"><div class="line"></div><small>Assinatura do recebedor (Entrega própria Lucof)</small></div></div>`
          : `<p style="font-size:11px;color:#554c40;line-height:1.45"><strong>Declaração:</strong> Declaro que não me enquadro no conceito de contribuinte previsto no art. 4º da Lei Complementar nº 87/1996 ou que a mercadoria segue acompanhada de documento fiscal conforme legislação vigente, responsabilizando-me pelo conteúdo descrito acima. ${o.invoice_number ? `NF-e nº ${esc(o.invoice_number)}.` : ''}</p><div class="sign"><div><div class="line"></div><small>Goiânia - GO, ____/____/______</small></div><div><div class="line"></div><small>Assinatura do Remetente (Lucof Suplementos)</small></div></div>`}
      </div>
    </body></html>`;
    const w = window.open('', '_blank', 'width=840,height=740');
    if (!w) { alert('Libere pop-ups para imprimir a etiqueta/romaneio.'); return; }
    w.document.open(); w.document.write(html); w.document.close();
  }
  async function copyQuick(text, btn) {
    try {
      await navigator.clipboard.writeText(text);
      const old = btn.textContent;
      btn.textContent = '✓ Copiado!';
      setTimeout(() => { btn.textContent = old; }, 1800);
    } catch {}
  }
  const tabTitles = {
    overview: 'Dashboard',
    orders: 'Pedidos',
    products: 'Produtos e Kits',
    fulfillment: 'Expedição e NF-e',
    users: 'Clientes e Usuários',
    requests: 'Solicitações de acesso',
    reviews: 'Avaliações',
    melhorenvio: 'Melhor Envio',
    payment: 'Mercado Pago',
    telegram: 'Alertas Telegram',
    alerts: 'Falhas de compra',
  };

  // Mobile sidebar toggle
  const openMenu = () => { sidebar.classList.add('open'); backdrop.hidden = false; };
  const closeMenu = () => { sidebar.classList.remove('open'); backdrop.hidden = true; };
  document.querySelector('#adm-menu-btn').onclick = openMenu;
  document.querySelector('#adm-close-nav').onclick = closeMenu;
  backdrop.onclick = closeMenu;

  async function api(path, method = 'GET', payload) {
    const opts = { method, credentials: 'same-origin', cache: 'no-store', headers: csrf ? { 'X-CSRF-Token': csrf } : {} };
    if (payload instanceof FormData) {
      opts.body = payload;
    } else if (payload !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(payload);
    }
    const response = await fetch(path, opts);
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'Não foi possível concluir a solicitação.');
    return data;
  }

  function selectTab(tab) {
    currentTab = tab;
    pageTitleEl.textContent = tabTitles[tab] || 'Painel';
    tabs.forEach(b => {
      const active = b.dataset.tab === tab;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });
    closeMenu();
  }

  async function refreshBadges() {
    try {
      const sum = await api('/api/admin/summary');
      const setB = (id, n) => { const el = document.querySelector(id); if (!el) return; el.hidden = !n; el.textContent = String(n); };
      setB('#pending-count', Number(sum.users?.pending || 0));
      setB('#badge-orders', Number(sum.orders_paid || 0) + Number(sum.orders_pending || 0));
      setB('#badge-products', Number(sum.active_products || 0) + Number(sum.active_kits || 0));
      setB('#badge-reviews', Number(sum.pending_reviews || 0));
      return sum;
    } catch { return null; }
  }

  // ==================== PRODUCT MODAL (CREATE / EDIT) ====================
  function updateTierPreview() {
    const priceCents = parseBrlToCents(pmForm.price_brl.value);
    const isKit = pmForm.category.value === 'Kits';
    const preview = document.querySelector('#pm-tier-preview');
    if (priceCents < 100) {
      preview.innerHTML = '<div><span>1 unid</span><strong>—</strong></div><div><span>2 unid</span><strong>—</strong></div><div><span>3 unid</span><strong>—</strong></div>';
      return;
    }
    if (isKit) {
      const t1 = priceCents, t2 = Math.round(priceCents * 2 * 0.875), t3 = Math.round(priceCents * 3 * 0.75);
      preview.innerHTML = `<div><span>1 kit (20% OFF)</span><strong>${money(t1)}</strong></div><div><span>2 kits (30% OFF)</span><strong>${money(t2)}</strong></div><div><span>3 kits (40% OFF)</span><strong>${money(t3)}</strong></div>`;
    } else {
      const t1 = priceCents, t2 = Math.round(priceCents * 2 * 0.9), t3 = Math.round(priceCents * 3 * 0.8);
      preview.innerHTML = `<div><span>1 unid</span><strong>${money(t1)}</strong></div><div><span>2 unid (−10%)</span><strong>${money(t2)}</strong></div><div><span>3 unid (−20%)</span><strong>${money(t3)}</strong></div>`;
    }
  }

  function openProductModal(product = null) {
    pmForm.reset();
    document.querySelector('#pm-feedback').textContent = '';
    document.querySelector('#pm-upload-status').textContent = 'JPG, PNG ou WebP (otimizado automaticamente).';
    if (product) {
      document.querySelector('#pm-title').textContent = 'Editar produto';
      document.querySelector('#pm-edit-slug').value = product.slug;
      pmForm.title.value = product.title || '';
      pmForm.category.value = product.category || 'Vitaminas e minerais';
      pmForm.brand.value = product.brand || (product.specifications?.line === 'Lucovita' ? 'Lucovita' : 'Lucof');
      const p1 = product.tiers?.[0]?.total_cents ?? product.price_cents ?? 0;
      const o1 = product.tiers?.[0]?.original_total_cents ?? product.original_price_cents ?? 0;
      pmForm.price_brl.value = p1 ? centsToInput(p1) : '';
      pmForm.original_price_brl.value = o1 > p1 ? centsToInput(o1) : '';
      pmForm.image.value = product.image || '/assets/lucof-logo-anexo.png';
      pmForm.description.value = product.description || '';
      pmForm.benefits.value = Array.isArray(product.benefits) ? product.benefits.join('\n') : '';
      pmForm.package_content.value = product.specifications?.package_content || '';
      pmForm.portion.value = product.specifications?.portion || '';
      pmForm.suggested_use.value = product.specifications?.suggested_use || '';
      pmForm.active.checked = product._meta?.active !== false;
    } else {
      document.querySelector('#pm-title').textContent = 'Novo produto';
      document.querySelector('#pm-edit-slug').value = '';
      pmForm.image.value = '/assets/lucof-logo-anexo.png';
      pmForm.active.checked = true;
    }
    const imgUrl = pmForm.image.value;
    document.querySelector('#pm-img-preview').src = imgUrl.startsWith('http') ? imgUrl : '..' + (imgUrl.startsWith('/') ? imgUrl : '/' + imgUrl);
    updateTierPreview();
    pmDialog.showModal();
  }

  pmForm.price_brl.addEventListener('input', updateTierPreview);
  pmForm.category.addEventListener('change', updateTierPreview);
  pmForm.image.addEventListener('input', () => {
    const v = pmForm.image.value.trim();
    if (v) document.querySelector('#pm-img-preview').src = v.startsWith('http') ? v : '..' + (v.startsWith('/') ? v : '/' + v);
  });
  document.querySelectorAll('[data-close-pm]').forEach(b => b.onclick = () => pmDialog.close());
  pmDialog.addEventListener('click', e => { if (e.target === pmDialog) pmDialog.close(); });
  document.querySelector('#adm-quick-new-product').onclick = () => openProductModal(null);

  // Client-side image resize + upload to /api/admin/media
  async function compressImage(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        const max = 900;
        let w = img.width, h = img.height;
        if (w > max || h > max) {
          if (w > h) { h = Math.round(h * max / w); w = max; }
          else { w = Math.round(w * max / h); h = max; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        canvas.toBlob(blob => {
          if (!blob) return reject(Error('Falha ao processar imagem.'));
          resolve(new File([blob], 'produto.webp', { type: 'image/webp' }));
        }, 'image/webp', 0.85);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(Error('Imagem inválida.')); };
      img.src = url;
    });
  }

  document.querySelector('#pm-file').addEventListener('change', async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    const status = document.querySelector('#pm-upload-status');
    status.textContent = 'Otimizando e enviando imagem...';
    try {
      let uploadFile = file;
      if (file.size > 250 * 1024) {
        try { uploadFile = await compressImage(file); } catch {}
      }
      const fd = new FormData();
      fd.append('image', uploadFile);
      const res = await api('/api/admin/media', 'POST', fd);
      pmForm.image.value = res.url;
      document.querySelector('#pm-img-preview').src = res.url;
      status.textContent = '✓ Foto enviada e pronta para salvar!';
    } catch (err) {
      status.textContent = 'Erro: ' + err.message;
    } finally {
      event.target.value = '';
    }
  });

  pmForm.addEventListener('submit', async event => {
    event.preventDefault();
    const btn = document.querySelector('#pm-submit');
    const fb = document.querySelector('#pm-feedback');
    fb.className = 'adm-feedback';
    const priceCents = parseBrlToCents(pmForm.price_brl.value);
    const origCents = parseBrlToCents(pmForm.original_price_brl.value);
    if (priceCents < 100) { fb.className = 'adm-feedback err'; fb.textContent = 'Informe um preço válido (mínimo R$ 1,00).'; return; }
    const payload = {
      title: pmForm.title.value.trim(),
      category: pmForm.category.value,
      brand: pmForm.brand.value,
      unit_price_cents: priceCents,
      ...(origCents >= priceCents ? { original_unit_price_cents: origCents } : {}),
      image: pmForm.image.value.trim() || '/assets/lucof-logo-anexo.png',
      description: pmForm.description.value.trim(),
      benefits: pmForm.benefits.value.split('\n').map(s => s.trim()).filter(Boolean),
      specifications: {
        line: pmForm.brand.value,
        package_content: pmForm.package_content.value.trim(),
        portion: pmForm.portion.value.trim(),
        suggested_use: pmForm.suggested_use.value.trim(),
      },
      active: pmForm.active.checked,
    };
    const editSlug = document.querySelector('#pm-edit-slug').value;
    btn.disabled = true;
    fb.textContent = 'Salvando produto...';
    try {
      if (editSlug) await api(`/api/admin/products/${encodeURIComponent(editSlug)}`, 'PATCH', payload);
      else await api('/api/admin/products', 'POST', payload);
      pmDialog.close();
      await refreshBadges();
      if (currentTab === 'products') await productsView();
      else await load('products');
    } catch (err) {
      fb.className = 'adm-feedback err';
      fb.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });

  // ==================== 1. DASHBOARD ====================
  async function overview() {
    const sum = await refreshBadges() || await api('/api/admin/summary');
    const recent = sum.recent_orders || [];
    box.innerHTML = `
      <div class="adm-sec-head">
        <div><h2>Visão geral da loja</h2><p>Acompanhe vendas, pedidos e catálogo em tempo real.</p></div>
      </div>
      <div class="adm-kpis">
        <article class="adm-kpi green"><span>Faturamento (pagos)</span><strong>${money(sum.revenue_cents || 0)}</strong><button data-open="orders">Ver pedidos →</button></article>
        <article class="adm-kpi"><span>Pedidos pagos</span><strong>${Number(sum.orders_paid || 0)}</strong><button data-open="fulfillment">Ir para expedição →</button></article>
        <article class="adm-kpi gold"><span>Aguardando pagamento</span><strong>${Number(sum.orders_pending || 0)}</strong><button data-open="orders">Conferir pendentes →</button></article>
        <article class="adm-kpi"><span>Produtos e Kits ativos</span><strong>${Number(sum.active_products || 0)} + ${Number(sum.active_kits || 0)}</strong><button data-open="products">Gerenciar catálogo →</button></article>
        <article class="adm-kpi"><span>Clientes cadastrados</span><strong>${Number(sum.users?.total || 0)}</strong><button data-open="users">Ver usuários →</button></article>
        <article class="adm-kpi"><span>Avaliações pendentes</span><strong>${Number(sum.pending_reviews || 0)}</strong><button data-open="reviews">Moderar avaliações →</button></article>
      </div>
      <div class="adm-quick-actions">
        <button type="button" class="adm-btn primary" id="dash-new-prod">+ Adicionar produto</button>
        <button type="button" class="adm-btn dark" data-open="orders">Ver todos os pedidos</button>
        <button type="button" class="adm-btn ghost" data-open="fulfillment">Expedição e NF-e</button>
        <button type="button" class="adm-btn ghost" data-open="reviews">Avaliações</button>
      </div>
      <div class="adm-card">
        <div class="adm-sec-head" style="margin-bottom:12px">
          <div><h3 style="margin:0;font-size:17px">Últimos pedidos</h3></div>
          <button type="button" class="adm-btn ghost sm" data-open="orders">Ver todos →</button>
        </div>
        ${recent.length ? `<div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>Pedido</th><th>Cliente</th><th>Data</th><th>Total</th><th>Status</th></tr></thead><tbody>${recent.map(o => `<tr><td><strong>#${esc(o.id.slice(0, 8))}</strong></td><td><strong>${esc(o.customer_name)}</strong><small>${esc(o.customer_email)}</small></td><td>${dateFmt(o.created_at)}</td><td><strong>${money(o.total_cents)}</strong></td><td><span class="adm-status ${esc(o.status)}">${esc(statusLabels[o.status] || o.status)}</span></td></tr>`).join('')}</tbody></table></div>` : '<p class="adm-empty" style="margin:0">Nenhum pedido registrado ainda.</p>'}
      </div>`;
    box.querySelector('#dash-new-prod').onclick = () => openProductModal(null);
    box.querySelectorAll('[data-open]').forEach(b => b.onclick = () => load(b.dataset.open));
  }

  // ==================== 2. ORDERS ====================
  async function ordersView() {
    const { orders: items } = await api('/api/admin/orders');
    ordersCache = items;
    let statusFilter = 'todos';
    let query = '';

    const renderOrders = () => {
      const q = query.trim().toLowerCase();
      const filtered = ordersCache.filter(o => {
        if (statusFilter === 'pagos' && !['pago', 'em_separacao', 'saiu_para_entrega', 'enviado', 'entregue'].includes(o.status)) return false;
        if (statusFilter === 'pendentes' && o.status !== 'aguardando_pagamento') return false;
        if (statusFilter === 'enviados' && !['saiu_para_entrega', 'enviado', 'entregue'].includes(o.status)) return false;
        if (statusFilter === 'cancelados' && !['cancelado', 'erro_pagamento'].includes(o.status)) return false;
        if (q && !`${o.id} ${o.customer_name} ${o.customer_email}`.toLowerCase().includes(q)) return false;
        return true;
      });
      const listEl = box.querySelector('#adm-orders-list');
      if (!filtered.length) {
        listEl.innerHTML = '<div class="adm-empty">Nenhum pedido encontrado neste filtro.</div>';
        return;
      }
      listEl.innerHTML = `<div class="adm-stack">${filtered.map(o => {
        const phone = String(o.customer_whatsapp || '').replace(/\D/g, '');
        const addr = o.address || {};
        const local = isLocalDelivery(addr);
        return `<article class="adm-order-card" data-oid="${esc(o.id)}">
          <div class="adm-order-head">
            <h3>Pedido #${esc(o.id.slice(0, 10))}</h3>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <span class="adm-ship-pill ${local ? 'is-local' : 'is-carrier'}">${local ? '🛵 Entrega própria (Região)' : '📦 Transportadora / Melhor Envio'}</span>
              ${phone ? `<a class="adm-wa-link" href="https://wa.me/${phone}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
              <span class="adm-status ${esc(o.status)}">${esc(statusLabels[o.status] || o.status)}</span>
            </div>
          </div>
          <div class="adm-order-meta">
            <span>Cliente: <strong>${esc(o.customer_name)}</strong> (${esc(o.customer_email)})</span>
            <span>Data: <strong>${dateFmt(o.created_at)}</strong></span>
            <span>Total: <strong>${money(o.total_cents)}</strong> (Frete grátis)</span>
            <span>Pagamento: <strong>${esc(o.payment_method || 'Mercado Pago')}</strong></span>
          </div>
          <ul class="adm-order-items">${(o.items || []).map(it => `<li>${esc(it.quantity)} × ${esc(it.title)} — <strong>${money(it.unit_price_cents * it.quantity)}</strong></li>`).join('')}</ul>
          <div class="adm-order-addr">
            <strong>Entrega:</strong> ${esc(addr.recipient || '')} · ${esc(addr.street || '')}, ${esc(addr.number || '')}${addr.complement ? ', ' + esc(addr.complement) : ''} — ${esc(addr.neighborhood || '')}, ${esc(addr.city || '')}/${esc(addr.state || '')} · CEP ${esc(addr.cep || '')}${addr.tax_number ? ` · CPF/CNPJ: ${esc(addr.tax_number)}` : ''}
          </div>
          <div class="adm-quick-tools">
            <button type="button" class="adm-btn ghost sm" data-oprint="${esc(o.id)}" data-mode="${local ? 'local' : 'carrier'}">🖨 ${local ? 'Imprimir romaneio local' : 'Imprimir etiqueta / declaração'}</button>
            <a class="adm-btn ghost sm" href="${buildDriverWhatsAppUrl(o)}" target="_blank" rel="noopener">🛵 Rota no WhatsApp</a>
            ${addr.tax_number ? `<button type="button" class="adm-btn ghost sm" data-ocopy="${esc(addr.tax_number)}">📋 Copiar CPF/CNPJ</button>` : ''}
            <button type="button" class="adm-btn ghost sm" data-ocopy="${esc(formatAddressLine(addr))}">📋 Copiar endereço</button>
          </div>
          <div class="adm-order-controls">
            <select data-ostatus="${esc(o.id)}" aria-label="Status do pedido">
              ${['aguardando_pagamento', 'pago', 'em_separacao', 'saiu_para_entrega', 'enviado', 'entregue', 'cancelado'].map(st => `<option value="${st}" ${o.status === st ? 'selected' : ''}>${statusLabels[st]}</option>`).join('')}
            </select>
            <input data-ocarrier="${esc(o.id)}" value="${esc(o.carrier || (local ? 'Entrega própria Lucof' : ''))}" placeholder="Transportadora / Entregador">
            <input data-otrack="${esc(o.id)}" value="${esc(o.tracking_number || '')}" placeholder="${local ? 'Obs. entrega (opcional)' : 'Código de rastreio'}">
            <button type="button" class="adm-btn primary sm" data-osave="${esc(o.id)}">Atualizar</button>
            <button type="button" class="adm-btn danger sm" data-odel="${esc(o.id)}">Excluir</button>
          </div>
        </article>`;
      }).join('')}</div>`;

      listEl.querySelectorAll('[data-oprint]').forEach(btn => btn.onclick = () => {
        const target = ordersCache.find(x => x.id === btn.dataset.oprint);
        if (target) printOrderDocument(target, btn.dataset.mode);
      });
      listEl.querySelectorAll('[data-ocopy]').forEach(btn => btn.onclick = () => copyQuick(btn.dataset.ocopy, btn));

      listEl.querySelectorAll('[data-osave]').forEach(btn => btn.onclick = async () => {
        const id = btn.dataset.osave;
        const status = listEl.querySelector(`[data-ostatus="${id}"]`).value;
        const carrier = listEl.querySelector(`[data-ocarrier="${id}"]`).value.trim();
        const tracking_number = listEl.querySelector(`[data-otrack="${id}"]`).value.trim();
        btn.disabled = true;
        try {
          await api('/api/admin/orders/status', 'PATCH', { order_id: id, status, carrier, tracking_number });
          const target = ordersCache.find(x => x.id === id);
          if (target) { target.status = status; target.carrier = carrier; target.tracking_number = tracking_number; }
          await refreshBadges();
          renderOrders();
          box.querySelector('#adm-orders-fb').textContent = `Pedido #${id.slice(0, 8)} atualizado com sucesso.`;
        } catch (err) {
          box.querySelector('#adm-orders-fb').textContent = err.message;
          btn.disabled = false;
        }
      });

      listEl.querySelectorAll('[data-odel]').forEach(btn => btn.onclick = async () => {
        const id = btn.dataset.odel;
        if (!confirm(`Excluir permanentemente o pedido #${id.slice(0, 8)}? Use isso apenas para pedidos de teste ou cancelados.`)) return;
        btn.disabled = true;
        try {
          await api(`/api/admin/orders/${encodeURIComponent(id)}`, 'DELETE');
          ordersCache = ordersCache.filter(x => x.id !== id);
          await refreshBadges();
          renderOrders();
          box.querySelector('#adm-orders-fb').textContent = `Pedido #${id.slice(0, 8)} excluído.`;
        } catch (err) {
          box.querySelector('#adm-orders-fb').textContent = err.message;
          btn.disabled = false;
        }
      });
    };

    box.innerHTML = `
      <div class="adm-sec-head">
        <div><h2>Pedidos da loja</h2><p>${items.length} pedido(s) registrado(s) — acompanhe status, rastreio e contato com clientes.</p></div>
      </div>
      <div class="adm-toolbar">
        <input type="search" class="adm-search" id="adm-order-search" placeholder="Buscar por código, nome ou e-mail do cliente...">
        <div class="adm-pills" id="adm-order-pills">
          <button type="button" class="adm-pill active" data-of="todos">Todos (${items.length})</button>
          <button type="button" class="adm-pill" data-of="pagos">Pagos (${items.filter(o => ['pago', 'em_separacao', 'enviado', 'entregue'].includes(o.status)).length})</button>
          <button type="button" class="adm-pill" data-of="pendentes">Pendentes (${items.filter(o => o.status === 'aguardando_pagamento').length})</button>
          <button type="button" class="adm-pill" data-of="enviados">Enviados</button>
          <button type="button" class="adm-pill" data-of="cancelados">Cancelados</button>
        </div>
      </div>
      <p class="adm-feedback" id="adm-orders-fb" role="status"></p>
      <div id="adm-orders-list"></div>`;

    box.querySelector('#adm-order-search').addEventListener('input', e => { query = e.target.value; renderOrders(); });
    box.querySelectorAll('[data-of]').forEach(p => p.onclick = () => {
      statusFilter = p.dataset.of;
      box.querySelectorAll('[data-of]').forEach(x => x.classList.toggle('active', x === p));
      renderOrders();
    });
    renderOrders();
  }

  // ==================== 3. PRODUCTS & KITS (FULL CRUD) ====================
  async function productsView() {
    const data = await api('/api/admin/products');
    allProductsCache = [...(data.products || []), ...(data.kits || [])];
    let filter = 'ativos';
    let query = '';

    const renderProducts = () => {
      const q = query.trim().toLowerCase();
      const filtered = allProductsCache.filter(p => {
        const deleted = p._meta?.deleted === true;
        const active = p._meta?.active !== false && !deleted;
        if (filter === 'ativos' && !active) return false;
        if (filter === 'produtos' && (!active || p.category === 'Kits')) return false;
        if (filter === 'kits' && (!active || p.category !== 'Kits')) return false;
        if (filter === 'inativos' && active) return false;
        if (q && !`${p.title} ${p.category} ${p.slug}`.toLowerCase().includes(q)) return false;
        return true;
      });
      const grid = box.querySelector('#adm-prod-grid');
      if (!filtered.length) {
        grid.innerHTML = '<div class="adm-empty">Nenhum produto encontrado neste filtro.</div>';
        return;
      }
      grid.innerHTML = `<div class="adm-prod-grid">${filtered.map(p => {
        const deleted = p._meta?.deleted === true;
        const active = p._meta?.active !== false && !deleted;
        const t1 = p.tiers?.[0]?.total_cents ?? p.price_cents ?? 0;
        const o1 = p.tiers?.[0]?.original_total_cents ?? p.original_price_cents ?? 0;
        const t2 = p.tiers?.[1]?.total_cents ?? 0;
        const t3 = p.tiers?.[2]?.total_cents ?? 0;
        const imgSrc = p.image?.startsWith('http') ? p.image : '..' + (p.image?.startsWith('/') ? p.image : '/' + (p.image || 'assets/lucof-logo-anexo.png'));
        const badgeHtml = deleted
          ? '<span class="adm-status excluido">Excluído</span>'
          : active ? '<span class="adm-status ativo">Ativo</span>' : '<span class="adm-status pausado">Pausado</span>';
        return `<article class="adm-prod-card${!active ? ' is-paused' : ''}">
          <div class="adm-prod-top">
            <div class="adm-prod-thumb"><img src="${esc(imgSrc)}" alt="" loading="lazy"></div>
            <div class="adm-prod-meta">
              <div class="adm-prod-badges">${badgeHtml}${!p._meta?.is_base ? '<span class="adm-status enviado">Novo</span>' : p._meta?.is_edited ? '<span class="adm-status">Editado</span>' : ''}</div>
              <h3>${esc(p.title)}</h3>
              <div class="adm-prod-cat">${esc(p.category)} · ${esc(p.brand || 'Lucof')}</div>
              <div class="adm-prod-prices">
                <strong>${money(t1)}</strong>
                ${o1 > t1 ? `<s>${money(o1)}</s>` : ''}
              </div>
            </div>
          </div>
          <div class="adm-prod-tiers">
            <span>2× ${t2 ? money(t2) : '—'}</span>
            <span>3× ${t3 ? money(t3) : '—'}</span>
            <a href="../catalogo/produto.html?slug=${encodeURIComponent(p.slug)}" target="_blank" rel="noopener" style="color:#9a5b00;font-weight:800">Ver ↗</a>
          </div>
          <div class="adm-prod-actions">
            ${deleted ? `<button type="button" class="adm-btn success sm" data-prestore="${esc(p.slug)}">Restaurar</button>` : `
              <button type="button" class="adm-btn dark sm" data-pedit="${esc(p.slug)}">Editar</button>
              <button type="button" class="adm-btn ghost sm" data-ptoggle="${esc(p.slug)}" data-active="${active ? '1' : '0'}">${active ? 'Pausar' : 'Ativar'}</button>
              <button type="button" class="adm-btn danger sm" data-pdel="${esc(p.slug)}">Excluir</button>
            `}
          </div>
        </article>`;
      }).join('')}</div>`;

      grid.querySelectorAll('[data-pedit]').forEach(b => b.onclick = () => {
        const prod = allProductsCache.find(x => x.slug === b.dataset.pedit);
        if (prod) openProductModal(prod);
      });
      grid.querySelectorAll('[data-ptoggle]').forEach(b => b.onclick = async () => {
        const slug = b.dataset.ptoggle;
        const nextActive = b.dataset.active !== '1';
        b.disabled = true;
        try {
          await api(`/api/admin/products/${encodeURIComponent(slug)}`, 'PATCH', { active: nextActive });
          await refreshBadges();
          await productsView();
        } catch (err) { box.querySelector('#adm-prod-fb').textContent = err.message; b.disabled = false; }
      });
      grid.querySelectorAll('[data-pdel]').forEach(b => b.onclick = async () => {
        const slug = b.dataset.pdel;
        const prod = allProductsCache.find(x => x.slug === slug);
        if (!confirm(`Excluir "${prod?.title || slug}" da loja? Ele deixará de aparecer no site imediatamente.`)) return;
        b.disabled = true;
        try {
          await api(`/api/admin/products/${encodeURIComponent(slug)}`, 'DELETE');
          await refreshBadges();
          await productsView();
        } catch (err) { box.querySelector('#adm-prod-fb').textContent = err.message; b.disabled = false; }
      });
      grid.querySelectorAll('[data-prestore]').forEach(b => b.onclick = async () => {
        const slug = b.dataset.prestore;
        b.disabled = true;
        try {
          await api(`/api/admin/products/${encodeURIComponent(slug)}/restore`, 'POST', {});
          await refreshBadges();
          await productsView();
        } catch (err) { box.querySelector('#adm-prod-fb').textContent = err.message; b.disabled = false; }
      });
    };

    const activeCount = allProductsCache.filter(p => p._meta?.active !== false && !p._meta?.deleted).length;
    const inactiveCount = allProductsCache.length - activeCount;

    box.innerHTML = `
      <div class="adm-sec-head">
        <div><h2>Produtos e Kits</h2><p>${activeCount} ativos na loja · alterações refletem na hora no site e no checkout.</p></div>
        <button type="button" class="adm-btn primary" id="adm-add-prod-btn">+ Novo produto</button>
      </div>
      <div class="adm-toolbar">
        <input type="search" class="adm-search" id="adm-prod-search" placeholder="Buscar produto por nome ou categoria...">
        <div class="adm-pills">
          <button type="button" class="adm-pill active" data-pf="ativos">Ativos (${activeCount})</button>
          <button type="button" class="adm-pill" data-pf="produtos">Avulsos</button>
          <button type="button" class="adm-pill" data-pf="kits">Kits</button>
          <button type="button" class="adm-pill" data-pf="inativos">Pausados/Excluídos (${inactiveCount})</button>
        </div>
      </div>
      <p class="adm-feedback" id="adm-prod-fb" role="status"></p>
      <div id="adm-prod-grid"></div>`;

    box.querySelector('#adm-add-prod-btn').onclick = () => openProductModal(null);
    box.querySelector('#adm-prod-search').addEventListener('input', e => { query = e.target.value; renderProducts(); });
    box.querySelectorAll('[data-pf]').forEach(p => p.onclick = () => {
      filter = p.dataset.pf;
      box.querySelectorAll('[data-pf]').forEach(x => x.classList.toggle('active', x === p));
      renderProducts();
    });
    renderProducts();
  }

  // ==================== 4. FULFILLMENT ====================
  async function fulfillment() {
    const { orders: items, melhor_envio_configured: meReady } = await api('/api/admin/fulfillment');
    box.innerHTML = `
      <div class="adm-sec-head"><div><h2>Expedição e NF-e</h2><p>${items.length} pedido(s) pagos prontos para separação, entrega local ou envio nacional</p></div></div>
      <div class="adm-tip">
        <strong>Fluxo de entrega da Lucof (Região Metropolitana + Nacional)</strong>
        • <strong>🛵 Entrega própria Lucof:</strong> Goiânia, Aparecida de Goiânia, Senador Canedo, Trindade, Goianira e Hidrolândia — imprima o romaneio e envie a rota ao entregador pelo WhatsApp.<br>
        • <strong>📦 Envio nacional:</strong> emita a NF-e no <a href="https://marketup.com" target="_blank" rel="noopener">MarketUP ↗</a> (CNPJ 63.160.079/0001-38) e cote/gere a etiqueta direto abaixo via <strong>Melhor Envio</strong>.
      </div>
      ${items.length ? `<div class="adm-stack">${items.map(o => {
        const phone = String(o.customer_whatsapp || '').replace(/\D/g, '');
        const local = isLocalDelivery(o.address);
        const me = o.me_shipment;
        const meBlock = meReady ? `<div class="adm-me-box" data-me-box="${esc(o.id)}">
          <div class="adm-me-head">
            <strong>📬 Melhor Envio — Cotação e Etiqueta Automática</strong>
            ${me ? `<span class="adm-status ${me.status === 'generated' ? 'pago' : 'pendente'}">${me.status === 'generated' ? 'Etiqueta gerada' : 'No carrinho Melhor Envio'}</span>` : ''}
          </div>
          ${me?.status === 'generated'
            ? `<div class="adm-me-actions">
                <span>Serviço: <strong>${esc(me.service_name || '')}</strong>${me.tracking ? ` · Rastreio: <code>${esc(me.tracking)}</code>` : ''}</span>
                <button type="button" class="adm-btn primary sm" data-me-print="${esc(o.id)}">🖨 Abrir PDF da etiqueta</button>
              </div>`
            : `<div class="adm-me-dims">
                <label>Peso (kg)<input type="number" step="0.1" min="0.1" max="30" value="0.3" data-me-w></label>
                <label>Larg (cm)<input type="number" min="11" max="100" value="16" data-me-wd></label>
                <label>Alt (cm)<input type="number" min="2" max="100" value="11" data-me-h></label>
                <label>Comp (cm)<input type="number" min="16" max="100" value="16" data-me-l></label>
                <button type="button" class="adm-btn dark sm" data-me-quote="${esc(o.id)}">Cotar frete</button>
              </div>
              <div class="adm-me-quotes" data-me-quotes="${esc(o.id)}"></div>
              <div class="adm-me-actions">
                ${me?.status === 'cart' ? `<button type="button" class="adm-btn primary sm" data-me-buy="${esc(o.id)}" data-me-price="${Number(me.price_cents || 0)}" data-me-svc="${esc(me.service_name || '')}">2. Pagar com saldo (${money(me.price_cents || 0)}) e gerar PDF</button>` : ''}
              </div>`}
          <p class="adm-feedback" data-me-fb="${esc(o.id)}" role="status"></p>
        </div>`
          : (!local ? `<div class="adm-me-box"><div class="adm-me-head"><strong>📬 Gerar etiqueta automática pelo Melhor Envio</strong><button type="button" class="adm-btn primary sm" data-open="melhorenvio">Conectar Melhor Envio →</button></div><p style="margin:0;font-size:12px;color:#39507a">Conecte seu token pessoal na aba Melhor Envio para cotar fretes e gerar etiquetas em PDF com 1 clique.</p></div>` : '');
        return `<article class="adm-order-card">
          <div class="adm-order-head">
            <h3>Pedido #${esc(o.id.slice(0, 10))}</h3>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
              <span class="adm-ship-pill ${local ? 'is-local' : 'is-carrier'}">${local ? '🛵 Entrega própria (Região)' : '📦 Melhor Envio / Transportadora'}</span>
              <span class="adm-status ${o.invoice_key ? 'pago' : 'pendente'}">${o.invoice_key ? 'NF-e registrada' : 'NF-e pendente'}</span>
            </div>
          </div>
          <div class="adm-order-meta">
            <span><strong>${esc(o.customer_name)}</strong> (${esc(o.customer_email)})</span>
            ${phone ? `<a class="adm-wa-link" href="https://wa.me/${phone}" target="_blank" rel="noopener">WhatsApp ${esc(phone)}</a>` : ''}
            <span>Pago: <strong>${money(o.total_cents)}</strong></span>
          </div>
          <ul class="adm-order-items">${(o.items || []).map(p => `<li>${esc(p.quantity)} × ${esc(p.title)} — ${money(p.unit_price_cents * p.quantity)}</li>`).join('')}</ul>
          <div class="adm-order-addr">${esc(o.address.recipient)} · ${esc(o.address.street)}, ${esc(o.address.number)}${o.address.complement ? ', ' + esc(o.address.complement) : ''} · ${esc(o.address.neighborhood)} · ${esc(o.address.city)}/${esc(o.address.state)} · CEP ${esc(o.address.cep)}</div>
          <div class="adm-quick-tools">
            <button type="button" class="adm-btn dark sm" data-fprint="${esc(o.id)}" data-mode="local">🖨 Romaneio entrega local</button>
            <button type="button" class="adm-btn ghost sm" data-fprint="${esc(o.id)}" data-mode="carrier">🖨 Declaração / Etiqueta</button>
            <a class="adm-btn ghost sm" href="${buildDriverWhatsAppUrl(o)}" target="_blank" rel="noopener">🛵 Enviar rota no WhatsApp</a>
            ${o.address.tax_number ? `<button type="button" class="adm-btn ghost sm" data-fcopy="${esc(o.address.tax_number)}">📋 Copiar CPF/CNPJ</button>` : ''}
            <button type="button" class="adm-btn ghost sm" data-fcopy="${esc(formatAddressLine(o.address))}">📋 Copiar endereço</button>
          </div>
          ${meBlock}
          <form class="adm-form-stack" data-fid="${esc(o.id)}">
            <label>Tipo de envio
              <select name="delivery_mode" data-fmode="${esc(o.id)}">
                <option value="local" ${local || o.carrier === 'Entrega própria Lucof' ? 'selected' : ''}>Entrega própria Lucof (Região)</option>
                <option value="carrier" ${!local && o.carrier !== 'Entrega própria Lucof' ? 'selected' : ''}>Melhor Envio / Transportadora</option>
              </select>
            </label>
            <label>CPF/CNPJ do destinatário<input name="tax_number" inputmode="numeric" maxlength="18" value="${esc(o.address.tax_number || '')}" required></label>
            <label>Número da NF-e<input name="invoice_number" inputmode="numeric" maxlength="9" value="${esc(o.invoice_number || '')}" placeholder="Ex.: 1234"></label>
            <label>Chave de acesso NF-e (44 dígitos)<input name="invoice_key" inputmode="numeric" maxlength="44" value="${esc(o.invoice_key || '')}"></label>
            <label>Transportadora / Entregador<input name="carrier" maxlength="80" value="${esc(o.carrier || (local ? 'Entrega própria Lucof' : ''))}" placeholder="Ex.: Correios ou Entrega própria"></label>
            <label>Código de rastreio (opcional na entrega própria)<input name="tracking_number" maxlength="80" value="${esc(o.tracking_number || '')}" placeholder="${local ? 'Opcional' : 'Ex.: AA123456789BR'}"></label>
            <div style="display:flex;align-items:flex-end"><button type="submit" class="adm-btn primary" style="width:100%">Salvar expedição</button></div>
            <p class="adm-feedback" style="grid-column:1/-1;margin:0" role="status"></p>
          </form>
        </article>`;
      }).join('')}</div>` : '<div class="adm-empty">Ainda não há pedidos pagos aguardando expedição.</div>'}`;
    box.querySelectorAll('[data-open]').forEach(b => b.onclick = () => load(b.dataset.open));
    box.querySelectorAll('[data-fprint]').forEach(btn => btn.onclick = () => {
      const target = items.find(x => x.id === btn.dataset.fprint);
      if (target) printOrderDocument(target, btn.dataset.mode);
    });
    box.querySelectorAll('[data-fcopy]').forEach(btn => btn.onclick = () => copyQuick(btn.dataset.fcopy, btn));
    box.querySelectorAll('[data-fmode]').forEach(sel => sel.onchange = () => {
      const form = sel.closest('form');
      if (sel.value === 'local' && form.carrier) form.carrier.value = 'Entrega própria Lucof';
      else if (sel.value === 'carrier' && form.carrier?.value === 'Entrega própria Lucof') form.carrier.value = '';
    });
    box.querySelectorAll('[data-me-quote]').forEach(btn => btn.onclick = async () => {
      const oid = btn.dataset.meQuote;
      const card = box.querySelector(`[data-me-box="${oid}"]`);
      const qHost = card.querySelector(`[data-me-quotes="${oid}"]`);
      const fb = card.querySelector(`[data-me-fb="${oid}"]`);
      const dims = {
        weight_kg: Number(card.querySelector('[data-me-w]').value || 0.3),
        width_cm: Number(card.querySelector('[data-me-wd]').value || 16),
        height_cm: Number(card.querySelector('[data-me-h]').value || 11),
        length_cm: Number(card.querySelector('[data-me-l]').value || 16),
      };
      btn.disabled = true; fb.className = 'adm-feedback'; fb.textContent = 'Consultando transportadoras no Melhor Envio...';
      try {
        const { quotes } = await api('/api/admin/melhor-envio/quote', 'POST', { order_id: oid, ...dims });
        if (!quotes.length) { qHost.innerHTML = ''; fb.textContent = 'Nenhuma transportadora disponível para este CEP/dimensões.'; return; }
        fb.textContent = `${quotes.length} opção(ões) encontrada(s). Escolha uma e envie para o carrinho do Melhor Envio:`;
        qHost.innerHTML = quotes.map((q, i) => `<label class="adm-me-quote"><span><input type="radio" name="meq-${esc(oid)}" value="${q.service_id}" data-qname="${esc(q.name)}" data-qprice="${q.price_cents}" ${i === 0 ? 'checked' : ''}><span>${esc(q.name)} · <strong>${q.delivery_days} dias úteis</strong></span></span><strong>${money(q.price_cents)}</strong></label>`).join('') + `<button type="button" class="adm-btn dark sm" data-me-add="${esc(oid)}" style="margin-top:6px;width:max-content">1. Enviar para o carrinho do Melhor Envio</button>`;
        qHost.querySelector(`[data-me-add="${oid}"]`).onclick = async addBtn => {
          const sel = qHost.querySelector(`input[name="meq-${oid}"]:checked`);
          if (!sel) return;
          addBtn.target.disabled = true; fb.textContent = 'Enviando pedido ao Melhor Envio...';
          try {
            await api('/api/admin/melhor-envio/cart', 'POST', { order_id: oid, service_id: Number(sel.value), service_name: sel.dataset.qname, price_cents: Number(sel.dataset.qprice), ...dims });
            await fulfillment();
          } catch (err) { fb.className = 'adm-feedback err'; fb.textContent = err.message; addBtn.target.disabled = false; }
        };
      } catch (err) { fb.className = 'adm-feedback err'; fb.textContent = err.message; }
      finally { btn.disabled = false; }
    });
    box.querySelectorAll('[data-me-buy]').forEach(btn => btn.onclick = async () => {
      const oid = btn.dataset.meBuy;
      const price = Number(btn.dataset.mePrice || 0);
      const svc = btn.dataset.meSvc || 'Melhor Envio';
      if (!confirm(`Confirmar compra da etiqueta (${svc}) por ${money(price)} usando o saldo da sua carteira Melhor Envio?`)) return;
      const fb = box.querySelector(`[data-me-fb="${oid}"]`);
      btn.disabled = true; fb.className = 'adm-feedback'; fb.textContent = 'Pagando e gerando PDF da etiqueta...';
      try {
        const res = await api('/api/admin/melhor-envio/checkout', 'POST', { order_id: oid });
        if (res.print_url) window.open(res.print_url, '_blank', 'noopener');
        await fulfillment();
      } catch (err) { fb.className = 'adm-feedback err'; fb.textContent = err.message; btn.disabled = false; }
    });
    box.querySelectorAll('[data-me-print]').forEach(btn => btn.onclick = async () => {
      const oid = btn.dataset.mePrint;
      const fb = box.querySelector(`[data-me-fb="${oid}"]`);
      btn.disabled = true;
      try {
        const res = await api('/api/admin/melhor-envio/print', 'POST', { order_id: oid });
        window.open(res.url, '_blank', 'noopener');
      } catch (err) { fb.className = 'adm-feedback err'; fb.textContent = err.message; }
      finally { btn.disabled = false; }
    });
    box.querySelectorAll('[data-fid]').forEach(form => form.onsubmit = async e => {
      e.preventDefault();
      const btn = form.querySelector('button'), fb = form.querySelector('.adm-feedback');
      btn.disabled = true; fb.textContent = 'Salvando...';
      try {
        const fd = Object.fromEntries(new FormData(form));
        delete fd.delivery_mode;
        await api('/api/admin/fulfillment', 'PATCH', { order_id: form.dataset.fid, ...fd });
        fb.className = 'adm-feedback'; fb.textContent = 'Dados da expedição salvos!';
      } catch (err) { fb.className = 'adm-feedback err'; fb.textContent = err.message; }
      finally { btn.disabled = false; }
    });
  }

  // ==================== 5. USERS ====================
  async function users() {
    const { users: items, current_user_id: currentId } = await api('/api/admin/users');
    const stMap = { aprovado: 'Ativo', pendente: 'Pendente', recusado: 'Recusado', removido: 'Removido' };
    box.innerHTML = `
      <div class="adm-sec-head"><div><h2>Clientes e Usuários</h2><p>${items.filter(i => i.approval_status !== 'removido').length} ativos · ${items.filter(i => i.approval_status === 'removido').length} removidos</p></div></div>
      <div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>Usuário</th><th>Situação</th><th>Categoria</th><th>Ações</th></tr></thead><tbody>
        ${items.map(u => {
          const active = u.approval_status === 'aprovado';
          const roleCell = active
            ? `<select data-urole="${u.id}">${Object.entries(roleLabels).filter(([k]) => k !== 'revendedor').map(([k, l]) => `<option value="${k}" ${u.role === k || (u.role === 'revendedor' && k === 'revendedor_base') ? 'selected' : ''}>${l}</option>`).join('')}</select>`
            : esc(roleLabels[u.role] || u.role);
          const actions = active
            ? `<div style="display:flex;gap:6px;flex-wrap:wrap"><button class="adm-btn dark sm" data-usave="${u.id}">Salvar</button><button class="adm-btn ghost sm" data-ureset="${u.id}" ${u.id === currentId ? 'disabled' : ''}>Nova senha</button><button class="adm-btn danger sm" data-uremove="${u.id}" ${u.id === currentId ? 'disabled' : ''}>Remover</button></div>`
            : u.approval_status === 'removido' ? `<button class="adm-btn success sm" data-urestore="${u.id}">Restaurar</button>`
            : u.approval_status === 'pendente' ? `<button class="adm-btn primary sm" data-open="requests">Analisar</button>` : '—';
          return `<tr><td><strong>${esc(u.name)}</strong><small>${esc(u.email)}</small></td><td><span class="adm-status ${esc(u.approval_status)}">${stMap[u.approval_status] || esc(u.approval_status)}</span></td><td>${roleCell}</td><td>${actions}</td></tr>`;
        }).join('')}
      </tbody></table></div>
      <p class="adm-feedback" id="adm-users-fb" role="status"></p>`;
    const fb = box.querySelector('#adm-users-fb');
    box.querySelectorAll('[data-open]').forEach(b => b.onclick = () => load(b.dataset.open));
    box.querySelectorAll('[data-usave]').forEach(b => b.onclick = async () => {
      b.disabled = true;
      try { await api('/api/admin/users/role', 'PATCH', { user_id: Number(b.dataset.usave), role: box.querySelector(`[data-urole="${b.dataset.usave}"]`).value }); fb.textContent = 'Categoria atualizada!'; }
      catch (err) { fb.className = 'adm-feedback err'; fb.textContent = err.message; }
      finally { b.disabled = false; }
    });
    box.querySelectorAll('[data-ureset]').forEach(b => b.onclick = async () => {
      const id = Number(b.dataset.ureset), u = items.find(x => x.id === id);
      if (!confirm(`Gerar nova senha temporária para ${u.name} (${u.email})?`)) return;
      b.disabled = true;
      try { const r = await api('/api/admin/users/reset-password', 'POST', { user_id: id }); fb.textContent = `Nova senha temporária para ${r.email}: ${r.temporary_password}`; }
      catch (err) { fb.className = 'adm-feedback err'; fb.textContent = err.message; }
      finally { b.disabled = false; }
    });
    box.querySelectorAll('[data-uremove]').forEach(b => b.onclick = async () => {
      const id = Number(b.dataset.uremove), u = items.find(x => x.id === id);
      if (!confirm(`Remover ${u.name}?`)) return;
      b.disabled = true;
      try { await api('/api/admin/users/remove', 'PATCH', { user_id: id }); await users(); }
      catch (err) { fb.className = 'adm-feedback err'; fb.textContent = err.message; b.disabled = false; }
    });
    box.querySelectorAll('[data-urestore]').forEach(b => b.onclick = async () => {
      b.disabled = true;
      try { await api('/api/admin/users/restore', 'PATCH', { user_id: Number(b.dataset.urestore) }); await users(); }
      catch (err) { fb.className = 'adm-feedback err'; fb.textContent = err.message; b.disabled = false; }
    });
  }

  // ==================== 6. REQUESTS ====================
  async function requests() {
    const { requests: items } = await api('/api/admin/requests');
    box.innerHTML = `<div class="adm-sec-head"><div><h2>Solicitações de acesso</h2><p>${items.length} aguardando análise</p></div></div>` +
      (items.length ? `<div class="adm-stack">${items.map(r => `<article class="adm-card" data-req="${r.id}"><div class="adm-order-head"><h3>${esc(r.name)}</h3><span class="adm-status pendente">${esc(reqTypes[r.requested_role] || r.requested_role)}</span></div><p style="margin:0 0 12px;color:#6b6257;font-size:13px">${esc(r.email)} · ${dateFmt(r.created_at)}</p><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${r.requested_role === 'revendedor' ? `<select data-rrole="${r.id}"><option value="revendedor_base">Revendedor Base</option><option value="revendedor_premium">Revendedor Premium</option></select>` : ''}<button class="adm-btn success sm" data-rdec="aprovar" data-rid="${r.id}">Aprovar</button><button class="adm-btn danger sm" data-rdec="recusar" data-rid="${r.id}">Recusar</button></div></article>`).join('')}</div>` : '<div class="adm-empty">Nenhuma solicitação pendente.</div>') + '<p class="adm-feedback" id="adm-req-fb" role="status"></p>';
    box.querySelectorAll('[data-rdec]').forEach(b => b.onclick = async () => {
      const id = Number(b.dataset.rid), decision = b.dataset.rdec;
      const role = box.querySelector(`[data-rrole="${id}"]`)?.value || 'administrador';
      b.disabled = true;
      try { await api('/api/admin/users/review', 'PATCH', { user_id: id, decision, role }); await refreshBadges(); await requests(); }
      catch (err) { box.querySelector('#adm-req-fb').textContent = err.message; b.disabled = false; }
    });
  }

  // ==================== 7. REVIEWS ====================
  async function reviews() {
    const { reviews: items } = await api('/api/admin/reviews');
    const pending = items.filter(i => i.status === 'pendente').length;
    box.innerHTML = `<div class="adm-sec-head"><div><h2>Avaliações de clientes</h2><p>${pending} aguardando análise · ${items.length} no total</p></div></div>` +
      (items.length ? `<div class="adm-grid">${items.map(r => `<article class="adm-card"><div class="adm-order-head"><h3>${esc(r.product_title)}</h3><span class="adm-status ${esc(r.status)}">${esc(r.status)}</span></div><p style="margin:0 0 4px;font-size:13px;color:#6b6257"><strong>${esc(r.name)}</strong> · ${esc(r.email)} · ${dateFmt(r.created_at)}</p><div class="adm-stars">${'★'.repeat(Math.max(1, Math.min(5, Number(r.rating))))}</div><p style="font-size:14px;line-height:1.5">${esc(r.comment)}</p>${Array.isArray(r.media) && r.media.length ? `<div class="adm-review-media">${r.media.map(m => m.kind === 'video' ? `<video controls playsinline src="${esc(m.url)}"></video>` : `<a href="${esc(m.url)}" target="_blank" rel="noopener"><img src="${esc(m.url)}" alt=""></a>`).join('')}</div>` : ''}${r.status === 'pendente' ? `<div style="display:flex;gap:8px;margin-top:10px"><button class="adm-btn success sm" data-rev="${r.id}" data-dec="aprovado">Aprovar</button><button class="adm-btn danger sm" data-rev="${r.id}" data-dec="recusado">Recusar</button></div>` : ''}</article>`).join('')}</div>` : '<div class="adm-empty">Nenhuma avaliação enviada pelo site ainda.</div>') + '<p class="adm-feedback" id="adm-rev-fb" role="status"></p>';
    box.querySelectorAll('[data-rev]').forEach(b => b.onclick = async () => {
      b.disabled = true;
      try { await api('/api/admin/reviews', 'PATCH', { id: Number(b.dataset.rev), decision: b.dataset.dec }); await refreshBadges(); await reviews(); }
      catch (err) { box.querySelector('#adm-rev-fb').textContent = err.message; b.disabled = false; }
    });
  }

  // ==================== 8. MELHOR ENVIO / PAYMENT / TELEGRAM / ALERTS ====================
  async function melhorenvio() {
    const data = await api('/api/admin/melhor-envio/settings');
    const s = data.sender || {};
    box.innerHTML = `
      <div class="adm-sec-head">
        <div><h2>Integração Melhor Envio</h2><p>Conecte sua conta do Melhor Envio para cotar fretes e gerar etiquetas em PDF direto na aba Expedição.</p></div>
        <span class="adm-status ${data.configured ? 'pago' : 'pendente'}">${data.configured ? 'Conectado' : 'Aguardando token'}</span>
      </div>
      <div class="adm-tip">
        <strong>Como pegar seu Token pessoal do Melhor Envio (leva 30 segundos)</strong>
        1. Acesse <a href="https://melhorenvio.com.br/portal/integracoes/permissoes-de-acesso" target="_blank" rel="noopener">Melhor Envio → Permissões de Acesso ↗</a> na conta que você deseja usar.<br>
        2. Clique em <strong>Gerar novo token</strong>, dê o nome <code>Loja Lucof</code>, marque as permissões de <em>Carrinho, Compras, Envio, Impressão e Cotação</em> e cole o token abaixo. Ele fica criptografado no servidor e nunca é exibido novamente.
        ${data.configured ? `<div style="margin-top:8px">Conta conectada: <strong>${esc(data.account_label || 'Conectada')}</strong>${typeof data.balance === 'number' ? ` · Saldo disponível: <strong>${money(Math.round(data.balance * 100))}</strong>` : ''}</div>` : ''}
      </div>
      <div class="adm-card">
        <form id="me-settings-form" class="adm-form-grid">
          <label class="span-2">Token pessoal do Melhor Envio ${data.configured ? '(deixe em branco para manter o atual)' : '*'}
            <input type="password" name="token" autocomplete="off" placeholder="${data.configured ? '•••••••••••••••• (já salvo e criptografado)' : 'Cole aqui o Token gerado no Melhor Envio'}">
          </label>
          <label>Nome do remetente *<input name="name" required value="${esc(s.name || 'Lucof Suplementos')}"></label>
          <label>CNPJ ou CPF do remetente *<input name="document" required inputmode="numeric" value="${esc(s.document || '63160079000138')}"></label>
          <label>WhatsApp / Telefone *<input name="phone" required inputmode="numeric" value="${esc(s.phone || '62981904367')}"></label>
          <label>E-mail do remetente *<input name="email" type="email" required value="${esc(s.email || '')}"></label>
          <label>CEP de origem (preenche automático) *<input name="cep" id="me-cep" required inputmode="numeric" maxlength="9" value="${esc(s.cep || '')}" placeholder="74000000"></label>
          <label>Rua / Avenida *<input name="street" required value="${esc(s.street || '')}"></label>
          <label>Número *<input name="number" required value="${esc(s.number || '')}"></label>
          <label>Complemento<input name="complement" value="${esc(s.complement || '')}"></label>
          <label>Bairro *<input name="neighborhood" required value="${esc(s.neighborhood || '')}"></label>
          <label>Cidade *<input name="city" required value="${esc(s.city || 'Goiânia')}"></label>
          <label>UF *<input name="state" required maxlength="2" value="${esc(s.state || 'GO')}"></label>
          <label class="adm-check span-2">
            <input type="checkbox" name="sandbox" ${data.sandbox ? 'checked' : ''}>
            <span>Usar ambiente Sandbox (apenas para testes sem cobrança)</span>
          </label>
          <div class="span-2" style="display:flex;gap:10px;align-items:center">
            <button type="submit" class="adm-btn primary">Salvar e validar conexão</button>
            <button type="button" class="adm-btn ghost" data-open="fulfillment">Ir para Expedição →</button>
          </div>
          <p class="adm-feedback span-2" id="me-settings-fb" role="status"></p>
        </form>
      </div>`;
    box.querySelectorAll('[data-open]').forEach(b => b.onclick = () => load(b.dataset.open));
    const form = box.querySelector('#me-settings-form');
    const cepInput = form.querySelector('#me-cep');
    let lastCep = '';
    cepInput.addEventListener('input', async () => {
      const d = cepInput.value.replace(/\D/g, '');
      if (d.length !== 8 || d === lastCep) return;
      lastCep = d;
      try {
        const r = await fetch(`https://viacep.com.br/ws/${d}/json/`);
        const j = await r.json();
        if (j.erro) return;
        if (j.logradouro) form.street.value = j.logradouro;
        if (j.bairro) form.neighborhood.value = j.bairro;
        if (j.localidade) form.city.value = j.localidade;
        if (j.uf) form.state.value = j.uf;
      } catch {}
    });
    form.onsubmit = async e => {
      e.preventDefault();
      const btn = form.querySelector('button[type="submit"]'), fb = form.querySelector('#me-settings-fb');
      btn.disabled = true; fb.className = 'adm-feedback'; fb.textContent = 'Validando token e salvando...';
      try {
        const res = await api('/api/admin/melhor-envio/settings', 'POST', {
          token: form.token.value.trim(),
          sandbox: form.sandbox.checked,
          sender: {
            name: form.name.value.trim(),
            document: form.document.value.trim(),
            phone: form.phone.value.trim(),
            email: form.email.value.trim(),
            cep: form.cep.value.trim(),
            street: form.street.value.trim(),
            number: form.number.value.trim(),
            complement: form.complement.value.trim(),
            neighborhood: form.neighborhood.value.trim(),
            city: form.city.value.trim(),
            state: form.state.value.trim(),
          },
        });
        fb.textContent = res.configured ? `✓ Conectado com sucesso! Conta: ${res.account_label || 'OK'}` : 'Endereço remetente salvo!';
        setTimeout(() => melhorenvio(), 900);
      } catch (err) {
        fb.className = 'adm-feedback err'; fb.textContent = err.message;
        btn.disabled = false;
      }
    };
  }

  async function payment() {
    const s = await api('/api/admin/payment-status');
    const checks = { token: 'Access Token do Mercado Pago', webhook_secret: 'Assinatura do Webhook', public_url: 'Domínio HTTPS', shipping: 'Frete grátis', catalog: 'Catálogo aprovado', enabled: 'Checkout habilitado' };
    box.innerHTML = `<div class="adm-sec-head"><div><h2>Mercado Pago</h2><p>Status da integração de pagamentos reais da loja.</p></div></div><div class="adm-card"><ul class="adm-pay-list">${Object.entries(checks).map(([k, l]) => `<li><span>${l}</span><span class="adm-status ${s[k] ? 'pago' : 'pendente'}">${s[k] ? 'Configurado' : 'Pendente'}</span></li>`).join('')}</ul></div>`;
  }

  async function telegram() {
    const { configured, setup_ready: setupReady, bot_username: botUsername, notifications: items } = await api('/api/admin/telegram-notifications');
    const pending = items.filter(i => i.delivery_status === 'pending' || i.delivery_status === 'failed').length;
    box.innerHTML = `<div class="adm-sec-head"><div><h2>Alertas no Telegram</h2><p>Notificações em tempo real de vendas, cadastros e avaliações.</p></div></div>
      <div class="adm-tip"><strong>Bot: ${configured ? 'Conectado (@' + esc(botUsername || 'chatCRdev_bot') + ')' : 'Aguardando conexão'}</strong>
      <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">${configured ? '<button type="button" class="adm-btn dark sm" id="tg-test">Enviar teste</button>' : ''}${configured && pending ? `<button type="button" class="adm-btn primary sm" id="tg-retry">Reenviar pendentes (${pending})</button>` : ''}</div></div>
      ${!configured && setupReady ? '<div class="adm-card" style="margin-bottom:16px"><form id="tg-setup" class="adm-form-stack"><label>Token do bot (@chatCRdev_bot)<input type="password" name="bot_token" required placeholder="Token do BotFather"></label><div style="display:flex;align-items:flex-end"><button type="submit" class="adm-btn primary">Gerar link de vinculação</button></div></form><div id="tg-link"></div><button type="button" class="adm-btn success sm" id="tg-confirm" hidden style="margin-top:8px">Confirmar conexão</button></div>' : ''}
      <p class="adm-feedback" id="tg-fb" role="status"></p>
      ${items.length ? `<div class="adm-grid">${items.map(i => `<article class="adm-card"><div class="adm-order-head"><h3>${esc(i.event.replaceAll('_', ' '))}</h3><span class="adm-status ${i.delivery_status === 'accepted' ? 'pago' : 'pendente'}">${esc(i.delivery_status)}</span></div><p style="font-size:13px;color:#6b6257;margin:0">${dateFmt(i.created_at)} · ${esc(i.details?.customer_name || '')}</p></article>`).join('')}</div>` : '<div class="adm-empty">Nenhum evento registrado ainda.</div>'}`;
    const fb = box.querySelector('#tg-fb');
    const tb = box.querySelector('#tg-test');
    if (tb) tb.onclick = async () => { tb.disabled = true; try { await api('/api/admin/telegram/test', 'POST', {}); fb.textContent = 'Mensagem de teste enviada!'; } catch (e) { fb.textContent = e.message; } finally { tb.disabled = false; } };
    const rb = box.querySelector('#tg-retry');
    if (rb) rb.onclick = async () => { rb.disabled = true; try { const r = await api('/api/admin/telegram/retry', 'POST', {}); fb.textContent = `${r.processed} reenviado(s).`; await telegram(); } catch (e) { fb.textContent = e.message; rb.disabled = false; } };
    const sf = box.querySelector('#tg-setup');
    if (sf) sf.onsubmit = async e => { e.preventDefault(); try { const r = await api('/api/admin/telegram/setup', 'POST', { bot_token: sf.bot_token.value }); box.querySelector('#tg-link').innerHTML = `<p><a href="${esc(r.start_url)}" target="_blank" rel="noopener">Abrir @${esc(r.bot_username)} →</a></p>`; box.querySelector('#tg-confirm').hidden = false; } catch (err) { fb.textContent = err.message; } };
    const cb = box.querySelector('#tg-confirm');
    if (cb) cb.onclick = async () => { try { await api('/api/admin/telegram/confirm', 'POST', {}); await telegram(); } catch (err) { fb.textContent = err.message; } };
  }

  async function alerts() {
    const { alerts: items } = await api('/api/admin/checkout-alerts');
    box.innerHTML = `<div class="adm-sec-head"><div><h2>Falhas de compra</h2><p>${items.length} registro(s) recente(s)</p></div></div>` +
      (items.length ? `<div class="adm-grid">${items.map(a => `<article class="adm-card"><div class="adm-order-head"><h3>${esc(a.reason)}</h3><span class="adm-status erro_pagamento">${esc(a.delivery_status)}</span></div><p style="font-size:13px;color:#6b6257">${esc(a.details?.customer_name || '')} · ${dateFmt(a.created_at)} · ${money(a.details?.total_cents || 0)}</p></article>`).join('')}</div>` : '<div class="adm-empty">Nenhuma falha de compra registrada.</div>');
  }

  // ==================== ROUTER & INIT ====================
  async function load(tab) {
    selectTab(tab);
    box.innerHTML = '<div class="adm-loading">Carregando...</div>';
    try {
      await ({ overview, orders: ordersView, products: productsView, fulfillment, users, requests, reviews, melhorenvio, payment, telegram, alerts }[tab] || overview)();
    } catch (error) {
      box.innerHTML = `<div class="adm-empty" role="alert">${esc(error.message)}</div>`;
    }
  }
  tabs.forEach(b => b.onclick = () => load(b.dataset.tab));

  api('/api/me').then(data => {
    if (data.user?.role !== 'administrador' || data.user.approval_status !== 'aprovado') {
      location.href = '../conta/index.html';
      return;
    }
    csrf = data.csrf;
    userNameEl.textContent = `${data.user.name} · Administrador`;
    load('overview');
  }).catch(err => {
    box.innerHTML = `<div class="adm-empty" role="alert">${esc(err.message)}</div>`;
  });
})();
