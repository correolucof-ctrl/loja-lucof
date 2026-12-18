(() => {
  const root = new URL(document.currentScript.src).pathname.replace(/assets\/lucof-shell\.js$/, '');
  const home = root + 'index.html';
  const cartKey = 'lucof-preview-cart-v1';
  const isAdmin = /\/(admin|primeiro-admin)\//.test(location.pathname);
  const isCartPage = /\/cart\//.test(location.pathname);
  const isProductPage = /\/catalogo\/produto/.test(location.pathname);
  const money = c => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(c || 0) / 100);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const readCart = () => { try { return JSON.parse(localStorage.getItem(cartKey)) || {}; } catch { return {}; } };
  const writeCart = c => { localStorage.setItem(cartKey, JSON.stringify(c)); window.dispatchEvent(new Event('lucof-cart-updated')); };

  // 1. Register PWA Service Worker
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => { navigator.serviceWorker.register(root + 'sw.js').catch(() => {}); });
  }

  // 2. Store secondary nav bar (desktop/tablet)
  const header = document.querySelector('header.site-header, header.top');
  if (header && !isAdmin) {
    header.insertAdjacentHTML('afterend', `<nav class="store-nav" aria-label="Explorar a loja"><div class="store-nav-inner"><a href="${home}#mais-vendidos">Destaques</a><a href="${home}#kits">Kits</a><a href="${home}#categorias">Categorias</a><a href="${root}catalogo/index.html">Todos os produtos</a><a href="${home}#avaliacoes">Avaliações</a></div></nav><div id="lucof-combo-bar" class="lucof-combo-bar" hidden></div>`);
  }

  // 3. PWA Install Banner + Modal
  let deferredInstallPrompt = null;
  const isStandalone = matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const installDismissed = sessionStorage.getItem('lucof-install-dismissed') === '1';

  const installModal = document.createElement('dialog');
  installModal.className = 'lucof-app-dialog';
  installModal.setAttribute('aria-label', 'Instalar aplicativo Lucof');
  installModal.innerHTML = `<div class="lucof-app-dialog-head"><strong>Instalar App Lucof</strong><button type="button" data-close-install aria-label="Fechar">×</button></div><div class="lucof-app-dialog-body" id="lucof-install-body"></div>`;
  document.body.append(installModal);
  installModal.querySelector('[data-close-install]').addEventListener('click', () => installModal.close());
  installModal.addEventListener('click', e => { if (e.target === installModal) installModal.close(); });

  async function triggerInstall() {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      try {
        const { outcome } = await deferredInstallPrompt.userChoice;
        if (outcome === 'accepted') document.querySelector('#lucof-install-bar')?.remove();
      } catch {}
      deferredInstallPrompt = null;
      return;
    }
    const body = installModal.querySelector('#lucof-install-body');
    if (isIOS) {
      body.innerHTML = `<p>Instale a loja Lucof na tela inicial do seu iPhone em 2 passos rápidos:</p><ol><li>Toque no botão <strong>Compartilhar</strong> (ícone de quadrado com seta para cima) na barra do Safari.</li><li>Role para baixo e toque em <strong>Adicionar à Tela de Início</strong>.</li></ol><p class="muted">O app abre em tela cheia com acesso rápido aos seus pedidos e ofertas.</p>`;
    } else {
      body.innerHTML = `<p>Adicione o <strong>App Lucof</strong> à sua tela inicial para abrir em tela cheia com 1 toque:</p><ol><li>Abra o menu do navegador (<strong>⋮</strong> no canto superior).</li><li>Toque em <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong>.</li></ol>`;
    }
    installModal.showModal();
  }

  if (!isAdmin && !isStandalone && !installDismissed && header) {
    const bar = document.createElement('div');
    bar.id = 'lucof-install-bar';
    bar.className = 'lucof-install-bar';
    bar.innerHTML = `<div class="lucof-install-bar-inner"><img src="${root}assets/icon-192.png" alt="" width="34" height="34"><div><strong>App Lucof</strong><span>Instale na tela inicial e compre mais rápido</span></div><button type="button" class="lucof-install-cta" id="lucof-install-btn">Instalar</button><button type="button" class="lucof-install-close" id="lucof-install-close" aria-label="Dispensar">×</button></div>`;
    header.before(bar);
    bar.querySelector('#lucof-install-btn').addEventListener('click', triggerInstall);
    bar.querySelector('#lucof-install-close').addEventListener('click', () => {
      sessionStorage.setItem('lucof-install-dismissed', '1');
      bar.remove();
    });
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstallPrompt = event;
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    document.querySelector('#lucof-install-bar')?.remove();
  });

  // 4. Shared progressive pricing math (mirrors lucof-app.js & backend)
  let catalogCache = null;
  let catalogSlugs = null;
  async function loadCatalog() {
    if (catalogCache) return catalogCache;
    let data = null;
    try {
      const apiRes = await fetch(root + 'api/catalog', { cache: 'no-store' });
      if (apiRes.ok) { const j = await apiRes.json(); data = j.flat; }
    } catch {}
    if (!data) {
      const res = await fetch(root + 'catalog.json', { cache: 'no-store' });
      if (!res.ok) throw Error('Catálogo indisponível');
      data = await res.json();
    }
    catalogCache = data;
    catalogSlugs = new Set(catalogCache.map(x => x.slug));
    const cart = readCart();
    let changed = false;
    for (const slug of Object.keys(cart)) {
      if (!catalogSlugs.has(slug) || !(Number(cart[slug]) > 0)) {
        delete cart[slug];
        changed = true;
      }
    }
    if (changed) writeCart(cart);
    return catalogCache;
  }
  const isLooseEligible = p => Boolean(p && p.pack_units === 1 && !String(p.slug || '').startsWith('kit-'));
  function computePricing(items) {
    let rawSubtotal = 0, origSubtotal = 0;
    const loose = [];
    for (const { p, qty } of items) {
      rawSubtotal += p.price_cents * qty;
      origSubtotal += Math.max(p.original_price_cents || p.price_cents, p.price_cents) * qty;
      if (isLooseEligible(p)) for (let i = 0; i < qty; i++) loose.push(p.price_cents);
    }
    loose.sort((a, b) => a - b);
    const trios = Math.floor(loose.length / 3);
    const rem = loose.length % 3;
    let discount = 0;
    for (let t = 0; t < trios; t++) {
      const s = loose[t * 3] + loose[t * 3 + 1] + loose[t * 3 + 2];
      discount += s - Math.round(s * 0.8);
    }
    if (rem === 2) {
      const st = trios * 3;
      const s = loose[st] + loose[st + 1];
      discount += s - Math.round(s * 0.9);
    }
    const total = rawSubtotal - discount;
    const savings = Math.max(0, origSubtotal - total);
    return { rawSubtotal, origSubtotal, discount, total, savings, looseCount: loose.length, rem };
  }
  function comboMessage(looseCount, rem) {
    if (looseCount === 0) return { text: 'Misture 2 produtos para 10% OFF ou 3 para 20% OFF!', pct: 0, active: false };
    if (looseCount === 1) return { text: '1/3 no combo · Falta 1 produto para 10% OFF (ou 2 para 20% OFF)', pct: 34, active: false };
    if (looseCount === 2) return { text: '10% OFF ativo! Falta só 1 produto para subir para 20% OFF', pct: 68, active: true };
    if (rem === 0) return { text: '20% OFF máximo ativado nos seus produtos avulsos!', pct: 100, active: true };
    if (rem === 1) return { text: '20% OFF garantido! Adicione +1 produto para +10% OFF no extra', pct: 80, active: true };
    return { text: '20% + 10% OFF ativos! Adicione +1 produto para outro trio com 20%', pct: 90, active: true };
  }

  // 5. Mini-Cart Slide-Over Drawer
  let drawerEl = null;
  let drawerBackdrop = null;
  if (!isAdmin) {
    drawerBackdrop = document.createElement('div');
    drawerBackdrop.className = 'lucof-drawer-backdrop';
    drawerBackdrop.hidden = true;
    drawerEl = document.createElement('aside');
    drawerEl.className = 'lucof-cart-drawer';
    drawerEl.setAttribute('aria-label', 'Seu carrinho');
    drawerEl.hidden = true;
    drawerEl.innerHTML = `<div class="lucof-drawer-head"><strong>Seu carrinho</strong><button type="button" data-close-drawer aria-label="Fechar carrinho">×</button></div><div class="lucof-drawer-toast" id="lucof-drawer-toast" hidden></div><div class="lucof-drawer-body" id="lucof-drawer-body"></div><div class="lucof-drawer-foot" id="lucof-drawer-foot"></div>`;
    document.body.append(drawerBackdrop, drawerEl);
    const closeDrawer = () => {
      drawerEl.classList.remove('is-open');
      drawerBackdrop.classList.remove('is-open');
      setTimeout(() => { drawerEl.hidden = true; drawerBackdrop.hidden = true; }, 220);
      document.body.classList.remove('lucof-no-scroll');
    };
    drawerBackdrop.addEventListener('click', closeDrawer);
    drawerEl.querySelector('[data-close-drawer]').addEventListener('click', closeDrawer);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !drawerEl.hidden) closeDrawer(); });

    async function renderDrawer() {
      const body = drawerEl.querySelector('#lucof-drawer-body');
      const foot = drawerEl.querySelector('#lucof-drawer-foot');
      try {
        const cat = await loadCatalog();
        const cart = readCart();
        const items = Object.entries(cart).map(([slug, qty]) => ({ p: cat.find(x => x.slug === slug), qty: Number(qty) || 0 })).filter(x => x.p && x.qty > 0);
        if (!items.length) {
          drawerEl.querySelector('#lucof-drawer-toast').hidden = true;
          body.innerHTML = `<div class="lucof-drawer-empty"><p>Seu carrinho está vazio.</p><p class="muted">Misture 2 produtos para ganhar <strong>10% OFF</strong> ou 3 para <strong>20% OFF</strong>!</p></div>`;
          foot.innerHTML = `<button type="button" class="lucof-drawer-secondary" data-drawer-continue>Explorar produtos</button>`;
          foot.querySelector('[data-drawer-continue]').addEventListener('click', closeDrawer);
          return;
        }
        const pricing = computePricing(items);
        const msg = comboMessage(pricing.looseCount, pricing.rem);
        body.innerHTML = `<div class="lucof-drawer-progress${msg.active ? ' is-active' : ''}"><span>${esc(msg.text)}</span><div class="lucof-progress-track"><div class="lucof-progress-fill" style="width:${msg.pct}%"></div></div></div><div class="lucof-drawer-items">${items.map(({ p, qty }) => `<div class="lucof-drawer-item"><img src="${esc(root + p.image.slice(1))}" alt=""><div class="lucof-drawer-info"><a href="${esc(root + p.url.slice(1))}">${esc(p.title)}</a><div class="lucof-drawer-price-row">${p.original_price_cents > p.price_cents ? `<span class="old-price">${money(p.original_price_cents * qty)}</span>` : ''}<strong>${money(p.price_cents * qty)}</strong></div><div class="lucof-drawer-qty"><button type="button" data-d-dec="${esc(p.slug)}" aria-label="Diminuir">−</button><span>${qty}</span><button type="button" data-d-inc="${esc(p.slug)}" aria-label="Aumentar">+</button><button type="button" class="lucof-drawer-rm" data-d-rm="${esc(p.slug)}">Remover</button></div></div></div>`).join('')}</div>`;
        foot.innerHTML = `<div class="lucof-drawer-totals">${pricing.discount > 0 ? `<p class="is-green"><span>Desconto progressivo</span><strong>−${money(pricing.discount)}</strong></p>` : ''}<p><span>Frete</span><strong>Grátis</strong></p><p class="is-total"><span>Total</span><strong>${money(pricing.total)}</strong></p>${pricing.savings > 0 ? `<div class="lucof-drawer-save">Você economiza <strong>${money(pricing.savings)}</strong></div>` : ''}</div><a class="lucof-drawer-primary" href="${root}cart/index.html">Finalizar pedido →</a><button type="button" class="lucof-drawer-secondary" data-drawer-continue>Continuar comprando</button>`;
        foot.querySelector('[data-drawer-continue]').addEventListener('click', closeDrawer);
        body.querySelectorAll('[data-d-dec]').forEach(b => b.addEventListener('click', () => {
          const c = readCart(), s = b.dataset.dDec;
          if ((Number(c[s]) || 1) <= 1) delete c[s]; else c[s] = Number(c[s]) - 1;
          writeCart(c); renderDrawer();
        }));
        body.querySelectorAll('[data-d-inc]').forEach(b => b.addEventListener('click', () => {
          const c = readCart(), s = b.dataset.dInc;
          c[s] = Math.min(99, (Number(c[s]) || 0) + 1);
          writeCart(c); renderDrawer();
        }));
        body.querySelectorAll('[data-d-rm]').forEach(b => b.addEventListener('click', () => {
          drawerEl.querySelector('#lucof-drawer-toast').hidden = true;
          const c = readCart(); delete c[b.dataset.dRm];
          writeCart(c); renderDrawer();
        }));
      } catch {
        body.innerHTML = '<p class="muted" style="padding:20px">Não foi possível carregar o carrinho.</p>';
      }
    }

    async function openCart(addedTitle) {
      const toast = drawerEl.querySelector('#lucof-drawer-toast');
      if (addedTitle) {
        toast.textContent = `✓ ${addedTitle} adicionado ao carrinho!`;
        toast.hidden = false;
      } else {
        toast.hidden = true;
      }
      drawerBackdrop.hidden = false;
      drawerEl.hidden = false;
      document.body.classList.add('lucof-no-scroll');
      requestAnimationFrame(() => {
        drawerBackdrop.classList.add('is-open');
        drawerEl.classList.add('is-open');
      });
      await renderDrawer();
    }

    window.LucofApp = {
      openCart,
      addToCart(sku, qty = 1, title = '') {
        const c = readCart();
        c[sku] = Math.min(99, (Number(c[sku]) || 0) + Number(qty || 1));
        writeCart(c);
        openCart(title || 'Produto');
      },
      triggerInstall,
    };
  }

  // 6. Update cart badges + Global Combo Progress Bar
  function refreshCartChrome() {
    const cart = readCart();
    let totalItems = 0;
    let looseCount = 0;
    for (const [slug, qty] of Object.entries(cart)) {
      const n = Number(qty) || 0;
      if (n <= 0) continue;
      if (catalogSlugs && !catalogSlugs.has(slug)) continue;
      totalItems += n;
      if (slug.endsWith('--1') && !slug.startsWith('kit-')) looseCount += n;
    }
    document.querySelectorAll('[data-cart-badge]').forEach(el => {
      el.textContent = String(totalItems);
      el.hidden = totalItems === 0;
    });
    const comboBar = document.querySelector('#lucof-combo-bar');
    if (comboBar && !isCartPage) {
      if (looseCount > 0) {
        const info = comboMessage(looseCount, looseCount % 3);
        comboBar.className = `lucof-combo-bar${info.active ? ' is-active' : ''}`;
        comboBar.hidden = false;
        comboBar.innerHTML = `<div class="lucof-combo-bar-inner"><span>${esc(info.text)}</span><button type="button" data-open-cart-drawer>Ver carrinho (${totalItems})</button></div>`;
        comboBar.querySelector('[data-open-cart-drawer]')?.addEventListener('click', () => window.LucofApp?.openCart());
      } else {
        comboBar.hidden = true;
      }
    }
  }
  window.addEventListener('lucof-cart-updated', refreshCartChrome);
  window.addEventListener('storage', e => { if (e.key === cartKey) refreshCartChrome(); });
  if (!isAdmin && Object.keys(readCart()).length > 0) loadCatalog().then(refreshCartChrome).catch(() => {});

  // 7. Mobile App Bottom Tab Bar + Quick Search Sheet (<= 768px)
  if (!isAdmin) {
    if (isProductPage) document.body.classList.add('has-sticky-buy');
    const p = location.pathname;
    const activeHome = p === '/' || p === '/index.html';
    const activeCatalog = p.includes('/catalogo/');
    const activeCart = p.includes('/cart/');
    const activeAccount = p.includes('/conta/') || p.includes('/pedido/');

    const searchSheet = document.createElement('div');
    searchSheet.className = 'lucof-search-sheet';
    searchSheet.hidden = true;
    searchSheet.innerHTML = `<div class="lucof-search-sheet-card"><form action="${root}search/index.html" method="get"><input id="lucof-quick-search" name="q" type="search" placeholder="O que você procura? Ex.: Creatina, Magnésio..." aria-label="Buscar produto" autocomplete="off"><button type="submit">Buscar</button><button type="button" class="lucof-search-close" data-close-search aria-label="Fechar busca">×</button></form></div>`;
    document.body.append(searchSheet);
    const closeSearch = () => { searchSheet.hidden = true; };
    searchSheet.querySelector('[data-close-search]').addEventListener('click', closeSearch);
    searchSheet.addEventListener('click', e => { if (e.target === searchSheet) closeSearch(); });

    const tabBar = document.createElement('nav');
    tabBar.className = 'lucof-bottom-nav';
    tabBar.setAttribute('aria-label', 'Navegação principal');
    tabBar.innerHTML = `
      <a href="${home}" class="${activeHome ? 'is-active' : ''}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1v-9.5Z"/></svg>
        <span>Início</span>
      </a>
      <a href="${root}catalogo/index.html" class="${activeCatalog ? 'is-active' : ''}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M4 7h16M4 12h16M4 17h10"/></svg>
        <span>Produtos</span>
      </a>
      <button type="button" id="lucof-tab-search">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="m20 20-3.5-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        <span>Buscar</span>
      </button>
      <button type="button" id="lucof-tab-cart" class="${activeCart ? 'is-active' : ''}">
        <span class="lucof-tab-icon-wrap">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="20" r="1.5" fill="currentColor"/><circle cx="17" cy="20" r="1.5" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h9.8a1 1 0 0 0 1-.8L21 8H6"/></svg>
          <em class="lucof-tab-badge" data-cart-badge hidden>0</em>
        </span>
        <span>Carrinho</span>
      </button>
      <a href="${root}conta/index.html" class="${activeAccount ? 'is-active' : ''}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5"/></svg>
        <span>Conta</span>
      </a>`;
    document.body.append(tabBar);
    tabBar.querySelector('#lucof-tab-search').addEventListener('click', () => {
      searchSheet.hidden = false;
      searchSheet.querySelector('#lucof-quick-search')?.focus();
    });
    tabBar.querySelector('#lucof-tab-cart').addEventListener('click', () => {
      if (isCartPage) window.scrollTo({ top: 0, behavior: 'smooth' });
      else window.LucofApp?.openCart();
    });
  }

  // 8. WhatsApp Floating Button
  const whatsapp = 'https://wa.me/5511976273100?text=' + encodeURIComponent('Olá! Vim pelo site da Lucof e gostaria de saber mais sobre os produtos.');
  const contactButton = document.createElement('a');
  contactButton.className = 'lucof-whatsapp';
  contactButton.href = whatsapp;
  contactButton.target = '_blank';
  contactButton.rel = 'noopener noreferrer';
  contactButton.setAttribute('aria-label', 'Fale com a LUCOF pelo WhatsApp: (11) 97627-3100');
  contactButton.title = 'Fale com a LUCOF pelo WhatsApp';
  contactButton.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M20.52 3.48A11.9 11.9 0 0 0 12.05 0C5.47 0 .11 5.35.11 11.93c0 2.1.55 4.15 1.6 5.95L0 24l6.27-1.64a11.95 11.95 0 0 0 5.78 1.47h.01C18.63 23.83 24 18.48 24 11.9c0-3.18-1.24-6.17-3.48-8.42ZM12.06 21.8a9.9 9.9 0 0 1-5.05-1.38l-.36-.22-3.72.98.99-3.63-.24-.37a9.87 9.87 0 0 1-1.52-5.25c0-5.47 4.46-9.92 9.94-9.92a9.87 9.87 0 0 1 7.03 2.91 9.85 9.85 0 0 1 2.91 7.02c0 5.47-4.46 9.86-9.98 9.86Zm5.45-7.39c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.61.14-.13.3-.35.44-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.21 5.08 4.5.71.3 1.26.49 1.69.63.71.22 1.36.19 1.88.11.57-.08 1.76-.72 2.01-1.41.25-.7.25-1.3.17-1.42-.07-.12-.27-.2-.57-.35Z"/></svg>`;
  document.body.append(contactButton);

  // 9. Footer (with Install App button + legal links)
  const footer = document.querySelector('footer.footer');
  if (footer) {
    footer.className = 'lucof-footer';
    footer.innerHTML = `<div class="lucof-footer-inner"><div class="lucof-footer-brand"><a href="${home}" aria-label="Lucof, voltar ao início"><img src="${root}assets/lucof-logo-anexo.png" alt="Lucof"></a><p>Suplementos para acompanhar sua rotina, com produtos Lucof e Lucovita.</p><span>Lucof Suplementos · CNPJ 63.160.079/0001-38 · Goiânia - GO</span>${!isStandalone ? '<button type="button" class="lucof-footer-install" id="lucof-footer-install">Instalar App Lucof</button>' : ''}</div><div class="lucof-footer-column"><h2>Explore</h2><a href="${root}catalogo/index.html">Todos os produtos</a><a href="${home}#mais-vendidos">Destaques</a><a href="${home}#kits">Kits</a><a href="${home}#categorias">Categorias</a><a href="${home}#avaliacoes">Avaliações</a></div><div class="lucof-footer-column"><h2>Sua conta e políticas</h2><a href="${root}conta/index.html">Entrar ou cadastrar</a><a href="${root}conta/index.html">Meus pedidos e rastreio</a><a href="${root}cart/index.html">Meu carrinho</a><a href="${root}institucional/trocas-e-devolucoes.html">Trocas e devoluções</a><a href="${root}institucional/privacidade.html">Política de privacidade (LGPD)</a><a href="${root}institucional/termos.html">Termos de uso</a></div><div class="lucof-footer-column"><h2>Contato</h2><a href="${whatsapp}" target="_blank" rel="noopener noreferrer">WhatsApp: (11) 97627-3100</a><a href="mailto:correo.lucof@gmail.com">correo.lucof@gmail.com</a><a href="https://www.instagram.com/lucof.oficial/" target="_blank" rel="noopener noreferrer">Instagram: @lucof.oficial</a><a href="${home}#faq">Dúvidas frequentes</a><p>Frete grátis nos pedidos da loja.</p><p>Pagamento no ambiente seguro do Mercado Pago.</p></div></div><div class="lucof-footer-bottom"><span>© 2026 Lucof Suplementos · CNPJ 63.160.079/0001-38 · Goiânia - GO</span><span>Pix · Cartão · Boleto</span></div>`;
    footer.querySelector('#lucof-footer-install')?.addEventListener('click', triggerInstall);
  }

  refreshCartChrome();
})();
