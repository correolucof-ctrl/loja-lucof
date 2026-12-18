(() => {
  const root = new URL(document.currentScript.src).pathname.replace(/assets\/catalog-ui\.js$/, '');
  const money = cents => new Intl.NumberFormat('pt-BR', {style:'currency',currency:'BRL'}).format(cents / 100);
  const savingsLabel = (original, current) => original > current
    ? `<span class="savings-badge">Economize ${money(original - current)}</span>`
    : '';
  const safe = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const link = p => `${root}catalogo/produto.html?slug=${encodeURIComponent(p.slug)}`;
  const cardGallery = p => [...new Set((p.gallery?.length ? p.gallery : [p.image]).filter(src => !/-angulo\.svg$/i.test(src)))];
  const setupCardMedia = (host, entries) => {
    host.stopCardMedia?.();
    const cleanups = [];
    [...host.querySelectorAll('.product-card,.kit-card')].forEach((card, index) => {
      const gallery = cardGallery(entries[index]);
      const front = card.querySelector('.photo-front');
      const alternate = card.querySelector('.photo-angle');
      let current = 0;
      let active = false;
      let timer;
      const start = () => {
        clearInterval(timer);
        if (gallery.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        timer = setInterval(() => {
          if (document.visibilityState === 'hidden') return;
          current = (current + 1) % gallery.length;
          front.src = gallery[current];
        }, 5000);
      };
      const enter = () => {
        if (active || !alternate) return;
        active = true;
        clearInterval(timer);
        const choices = gallery.filter((_, i) => i !== current);
        alternate.src = choices[Math.floor(Math.random() * choices.length)];
      };
      const leave = () => {
        if (card.matches(':hover') || card.contains(document.activeElement)) return;
        active = false;
        current = 0;
        front.src = gallery[0];
        start();
      };
      card.addEventListener('mouseenter', enter);
      card.addEventListener('mouseleave', leave);
      card.addEventListener('focusin', enter);
      card.addEventListener('focusout', leave);
      card.addEventListener('click', event => {
        if (event.target.closest('a,button,input,select,textarea') || window.getSelection()?.toString()) return;
        location.href = card.dataset.cardLink;
      });
      card.addEventListener('keydown', event => {
        if (event.target !== card || !['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        location.href = card.dataset.cardLink;
      });
      start();
      cleanups.push(() => clearInterval(timer));
    });
    host.stopCardMedia = () => cleanups.forEach(cleanup => cleanup());
  };
  const card = (p, featured = false) => {
    const alternate = cardGallery(p)[1];
    const showAlternate = Boolean(alternate);
    const background = /^linear-gradient\(90deg,#[0-9a-f]{6},#[0-9a-f]{6}\)$/i.test(p.angle_background) ? p.angle_background : '#f8f7f5';
    const isKit = p.category === 'Kits';
    return `<article class="product-card${featured ? ' featured-product-card' : ''}${isKit ? ' kit-product-card' : ''}${showAlternate ? ' has-alternate' : ''}${p.card_media === 'compact' ? ' compact-packshot' : ''}" data-card-link="${link(p)}" tabindex="0" role="link" aria-label="Abrir ${safe(p.title)}"><a href="${link(p)}" class="product-image" style="background:${background}"><img class="photo-front" src="${safe(p.image)}" alt="${safe(p.title)}" loading="lazy">${showAlternate ? `<img class="photo-angle" src="${safe(alternate)}" alt="" aria-hidden="true" loading="lazy">` : ''}</a><div class="product-copy"><small>${featured ? 'Produto Lucof' : safe(p.category)}</small><a href="${link(p)}"><h3>${safe(p.title)}</h3></a>${featured ? `<p class="featured-product-description">${safe(p.description || p.category)}</p>` : ''}<div class="price">${p.tiers[0].original_total_cents > p.tiers[0].total_cents ? `<span class="old-price">${money(p.tiers[0].original_total_cents)}</span>` : ''}<strong class="black-current-price">${money(p.tiers[0].total_cents)}</strong>${savingsLabel(p.tiers[0].original_total_cents, p.tiers[0].total_cents)}</div><a class="btn" href="${link(p)}">${featured ? 'Ver produto e escolher quantidade <span aria-hidden="true">→</span>' : `Ver ${isKit ? 'kit' : 'produto'}`}</a></div></article>`;
  };
  const loadLiveCatalog = () => fetch(root + 'api/catalog', {cache:'no-store'})
    .then(r => { if (!r.ok) throw Error('fallback'); return r.json(); })
    .then(data => [data.products || [], data.kits || []])
    .catch(() => Promise.all(['catalog-products.json', 'kits.json'].map(file => fetch(root + file, {cache:'no-store'}).then(response => {
      if (!response.ok) throw Error('Catálogo indisponível.');
      return response.json();
    }))));
  loadLiveCatalog().then(([regularProducts, kits]) => {
    const products = [...regularProducts, ...kits];
    const view = document.body.dataset.view;
    if (view === 'home') {
      const bySlug = new Map(products.map(p => [p.slug, p]));
      const lookupTier = spec => {
        const [slug, qtyStr] = String(spec || '').split(':');
        const prod = bySlug.get(slug);
        return prod?.tiers?.find(t => t.quantity === Number(qtyStr || 1));
      };
      document.querySelectorAll('[data-live-tier]').forEach(el => {
        const t = lookupTier(el.dataset.liveTier);
        if (t) el.textContent = money(t.total_cents);
      });
      document.querySelectorAll('[data-live-orig]').forEach(el => {
        const t = lookupTier(el.dataset.liveOrig);
        if (t) el.textContent = money(t.original_total_cents);
      });
      document.querySelectorAll('[data-live-save]').forEach(el => {
        const t = lookupTier(el.dataset.liveSave);
        if (t && t.original_total_cents > t.total_cents) el.textContent = `Economize ${money(t.original_total_cents - t.total_cents)}`;
      });
      const featuredSlugs = ['creatina-300g', '5-magnesios', 'melatonina-triptofano', 'omega-3', 'cabelo-unha-pele', 'thermo-power', 'colageno-tipo-2', 'vitamina-d3'];
      const featured = featuredSlugs.map(slug => products.find(p => p.slug === slug)).filter(Boolean);
      document.querySelector('#featured').innerHTML = featured.map(p => card(p, true)).join('');
      setupCardMedia(document.querySelector('#featured'), featured);
      const categoryOrder = ['Performance', 'Energia e foco', 'Articulações e ossos', 'Beleza', 'Sono e equilíbrio', 'Vitaminas e minerais', 'Saúde cardiovascular'];
      const categoryIcons = ['✦', '☀', '◈', '♡', '☾', '✳', '♥'];
      document.querySelector('#category-grid').innerHTML = categoryOrder.map((category, index) => {
        const count = products.filter(p => p.category === category).length;
        const categoryUrl = `${root}catalogo/index.html?categoria=${encodeURIComponent(category)}`;
        return `<a class="category-tile" href="${categoryUrl}"><span class="category-icon" aria-hidden="true">${categoryIcons[index]}</span><span><strong>${safe(category)}</strong><small>${count} ${count === 1 ? 'produto' : 'produtos'}</small></span><span class="category-arrow" aria-hidden="true">↗</span></a>`;
      }).join('');
      const setupSlider = (trackId, previousId, nextId) => {
        const track = document.querySelector(trackId), previous = document.querySelector(previousId), next = document.querySelector(nextId);
        const update = () => { previous.disabled = track.scrollLeft < 4; next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4; };
        const move = direction => track.scrollBy({left: direction * Math.max(220, track.clientWidth * .8), behavior: 'smooth'});
        previous.addEventListener('click', () => move(-1)); next.addEventListener('click', () => move(1));
        track.addEventListener('scroll', update, {passive:true}); window.addEventListener('resize', update);
        track.addEventListener('keydown', event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {event.preventDefault();move(event.key === 'ArrowRight' ? 1 : -1);} });
        requestAnimationFrame(update);
      };
      setupSlider('#category-grid', '#categories-prev', '#categories-next');
      setupSlider('#featured', '#featured-prev', '#featured-next');
      Promise.resolve(kits).then(kits => {
        const kitGrid = document.querySelector('#kit-grid');
        kitGrid.innerHTML = kits.map(kit => {
          const contents = kit.items.map(item => `<li>${item.quantity} × ${safe(item.title)}</li>`).join('');
          return `<article class="kit-card${kit.gallery?.[1] ? ' has-alternate' : ''}" data-card-link="${link(kit)}" tabindex="0" role="link" aria-label="Abrir ${safe(kit.title)}"><a class="kit-card-image" href="${link(kit)}"><img class="photo-front" src="${safe(kit.image)}" alt="${safe(kit.title)}" loading="lazy">${kit.gallery?.[1] ? `<img class="photo-angle" src="${safe(kit.gallery[1])}" alt="" aria-hidden="true" loading="lazy">` : ''}</a><div class="kit-card-content"><span class="kit-count">Kit Lucof · 20% OFF</span><h3>${safe(kit.title)}</h3><ul class="kit-contents">${contents}</ul><div class="kit-price"><span class="old-price">${money(kit.original_price_cents)}</span><strong>${money(kit.price_cents)}</strong>${savingsLabel(kit.original_price_cents, kit.price_cents)}</div><a class="btn" href="${link(kit)}">Ver kit e escolher quantidade <span aria-hidden="true">→</span></a></div></article>`;
        }).join('');
        setupCardMedia(kitGrid, kits);
        setupSlider('#kit-grid', '#kits-prev', '#kits-next');
      }).catch(() => {document.querySelector('#kit-grid').innerHTML = '<p class="muted">Não foi possível carregar os kits.</p>';});
      const reviewStyles = document.createElement('link');
      reviewStyles.rel = 'stylesheet';
      reviewStyles.href = root + 'assets/lucof-reviews-20261102.css?v=20261209';
      document.head.append(reviewStyles);
      const reviews = [
        {quote:'Energia:top potente\nMinerais:perfeito bom', product:'5 Magnésios Lucovita', date:'18/03/2026', image:'lucovita-5-magnesios-2026-03-18.jpg'},
        {quote:'Parecido com anúncio:Sim\nCusto-benefício:Parece bom', product:'Magnésio Malato + Zinco Lucovita', date:'17/10/2026', image:'lucovita-magnesio-malato-zinco-2026-10-17.jpg'},
        {quote:'Chegou, tudo nós conformes 🤝', product:'Melatonina + Triptofano Lucovita', date:'31/10/2026', image:'lucovita-melatonina-triptofano-2026-10-31.jpg'},
        {quote:'Excelente creatina da LUCOF', product:'Creatina Lucof', date:'18/09/2026'},
        {quote:'é do mesmo jeito do anúncio chegou rápido gostei', product:'Creatina Lucof 300 g', date:'10/06/2025'},
        {quote:'Bom e barato top de linha', product:'Magnésio Malato + Zinco Lucovita', date:'16/10/2026'}
      ];
      const reviewCard = review => `<figure class="review-card">${review.image ? `<div class="review-photo-link"><img class="review-photo" src="${root}assets/avaliacoes/${review.image}" alt="Foto enviada por cliente" loading="lazy"></div>` : ''}<div class="review-card-body"><div class="review-stars" aria-label="5 de 5 estrelas">★★★★★</div><blockquote>“${safe(review.quote).replace(/\n/g, '<br>')}”</blockquote><figcaption><strong>${safe(review.product)}</strong><span>Avaliação de cliente · ${review.date}</span></figcaption></div></figure>`;
      const videoReviews = [
        {file:'melatonina-triptofano-01', product:'Melatonina + Triptofano Lucovita', rating:4, date:'23/09/2026', quote:'Custo-benefício: ótimo\nParecido com anúncio: idêntico\n\nMe ajuda muito com meu sono❤️'},
        {file:'melatonina-triptofano-02', product:'Melatonina + Triptofano Lucovita', rating:5, date:'02/10/2026', quote:'Custo-benefício: muito bom\nParecido com anúncio: idêntico\n\nMinha melatonina chegou bem embalada e valeu muito o custo benefício. Podem comprar sem medo!'},
        {file:'melatonina-triptofano-03', product:'Melatonina + Triptofano Lucovita', rating:5, date:'13/10/2026'},
        {file:'melatonina-triptofano-04', product:'Melatonina + Triptofano Lucovita', rating:5, date:'12/10/2026', quote:'Custo-benefício: bom\nParecido com anúncio: sim\n\nChegou bem rápido e bem embalado'}
      ];
      const videoReviewCard = review => {
        const stars = review.rating ? `<div class="review-stars" aria-label="${review.rating} de 5 estrelas">${'★'.repeat(review.rating)}${'☆'.repeat(5 - review.rating)}</div>` : '';
        const quote = review.quote ? `<blockquote>“${safe(review.quote).replace(/\n/g, '<br>')}”</blockquote>` : '';
        const meta = review.date ? `Avaliação com vídeo · ${review.date}` : 'Vídeo enviado por cliente';
        return `<figure class="review-video-card"><video controls playsinline preload="none" poster="${root}assets/avaliacoes/posters/${review.file}.jpg" aria-label="Vídeo de cliente sobre ${safe(review.product)}"><source src="${root}assets/avaliacoes/videos/${review.file}.mp4" type="video/mp4">Seu navegador não suporta vídeo.</video><div class="review-card-body">${stars}${quote}<figcaption><strong>${safe(review.product)}</strong><span>${meta}</span></figcaption></div></figure>`;
      };
      document.querySelector('main').insertAdjacentHTML('beforeend', `<section id="avaliacoes" class="reviews-section" aria-labelledby="reviews-title"><div class="wrap"><div class="reviews-heading"><div><span class="eyebrow">Experiências reais</span><h2 id="reviews-title">Avaliações de clientes em nossos canais de vendas</h2><p>Vídeos, fotos e comentários compartilhados por clientes.</p></div></div><div class="reviews-stage"><div class="reviews-carousel" id="reviews-carousel" role="region" aria-roledescription="carrossel" aria-label="Avaliações de clientes" tabindex="0">${videoReviews.map(videoReviewCard).join('')}${reviews.map(reviewCard).join('')}</div><div class="reviews-buttons" role="group" aria-label="Navegar avaliações"><button type="button" id="reviews-prev" aria-label="Ver avaliações anteriores">←</button><button type="button" id="reviews-next" aria-label="Ver mais avaliações">→</button></div></div><div class="reviews-controls"><span class="reviews-count" id="reviews-count" role="status" aria-live="polite"></span></div><p class="reviews-source">Opiniões individuais; resultados de uso podem variar.</p><div class="review-submission"><div><span class="eyebrow">Sua experiência</span><h3>Avalie um produto Lucof</h3><p>Conte o que achou. Sua avaliação será publicada após análise da equipe.</p></div><div id="review-form-host"><p>Carregando formulário...</p></div></div></div></section>`);
      const reviewTrack = document.querySelector('#reviews-carousel');
      let reviewCards = [...reviewTrack.children];
      const previousReviews = document.querySelector('#reviews-prev');
      const nextReviews = document.querySelector('#reviews-next');
      const reviewCount = document.querySelector('#reviews-count');
      const updateReviewControls = () => {
        const first = reviewCards.findIndex(card => card.offsetLeft + card.offsetWidth / 2 >= reviewTrack.scrollLeft);
        const visible = Math.max(1, Math.round(reviewTrack.clientWidth / reviewCards[0].getBoundingClientRect().width));
        const start = Math.max(0, first);
        reviewCount.textContent = `${start + 1}–${Math.min(reviewCards.length, start + visible)} de ${reviewCards.length} avaliações`;
        previousReviews.disabled = reviewTrack.scrollLeft < 4;
        nextReviews.disabled = reviewTrack.scrollLeft + reviewTrack.clientWidth >= reviewTrack.scrollWidth - 4;
      };
      const moveReviews = direction => {
        reviewTrack.querySelectorAll('video').forEach(video => video.pause());
        reviewTrack.scrollBy({left: direction * reviewTrack.clientWidth, behavior: 'smooth'});
      };
      previousReviews.addEventListener('click', () => moveReviews(-1));
      nextReviews.addEventListener('click', () => moveReviews(1));
      reviewTrack.addEventListener('keydown', event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          moveReviews(event.key === 'ArrowRight' ? 1 : -1);
        }
      });
      reviewTrack.addEventListener('scroll', updateReviewControls, {passive: true});
      reviewTrack.addEventListener('lucof-reviews-updated', () => { reviewCards = [...reviewTrack.children]; updateReviewControls(); });
      window.addEventListener('resize', updateReviewControls);
      updateReviewControls();
    } else if (view === 'catalog') {
      let active = new URLSearchParams(location.search).get('categoria') || 'Todos';
      const grid = document.querySelector('#products');
      const toolbar = document.querySelector('.toolbar');
      const segmentOrder = ['Kits', 'Performance', 'Energia e foco', 'Articulações e ossos', 'Beleza', 'Sono e equilíbrio', 'Vitaminas e minerais', 'Saúde cardiovascular'];
      const segments = [...new Set(products.map(p => p.category))].sort((a, b) => segmentOrder.indexOf(a) - segmentOrder.indexOf(b));
      if (active !== 'Todos' && !segments.includes(active)) active = 'Todos';
      toolbar.innerHTML = ['Todos', ...segments].map(category => `<button type="button" class="filter" data-category="${safe(category)}" aria-pressed="false">${safe(category)}</button>`).join('');
      const search = document.querySelector('#catalog-search');
      const render = () => {
        const query = search.value.trim().toLocaleLowerCase('pt-BR');
        const shown = products.filter(p => (active === 'Todos' || p.category === active) && (!query || `${p.title} ${p.category} ${p.items?.map(item => item.title).join(' ') || ''}`.toLocaleLowerCase('pt-BR').includes(query)));
        grid.stopCardMedia?.();
        grid.innerHTML = shown.map(p => card(p)).join('');
        setupCardMedia(grid, shown);
        document.querySelector('#product-count').textContent = `${shown.length} ${shown.length === 1 ? 'item' : 'itens'}`;
        search.placeholder = active === 'Kits' ? 'Pesquisar kits por nome ou produto' : 'Pesquisar produtos e kits';
        toolbar.querySelectorAll('.filter').forEach(b => {
          const selected = b.dataset.category === active;
          b.classList.toggle('active', selected);
          b.setAttribute('aria-pressed', String(selected));
        });
      };
      toolbar.querySelectorAll('.filter').forEach(b => b.addEventListener('click', () => { active = b.dataset.category; render(); }));
      search.addEventListener('input', render);
      render();
    } else if (view === 'product') {
      const slug = new URLSearchParams(location.search).get('slug');
      const p = products.find(item => item.slug === slug);
      const host = document.querySelector('#product-detail');
      if (!p) { host.innerHTML = '<h1>Produto não encontrado</h1><a href="index.html">Voltar ao catálogo</a>'; return; }
      document.title = `${p.title} | Lucof`;
      host.classList.toggle('no-discount', p.tiers.every(tier => tier.original_total_cents <= tier.total_cents));
      const s = p.specifications || {};
      const rows = [
        ['Marca da loja', p.brand],
        ['Linha no rótulo', s.line],
        ['Conteúdo da embalagem', s.package_content],
        ['Porção indicada no catálogo', s.portion],
        ['Porções por embalagem', s.servings_per_package],
        ['Recomendação de uso', s.suggested_use],
      ].filter(([,value]) => value !== null && value !== undefined && value !== '');
      const benefits = Array.isArray(p.benefits) ? p.benefits : [];
      const isKit = p.category === 'Kits';
      const allImages = p.gallery?.length ? p.gallery : [p.image];
      const allLabels = ['Foto frontal', 'Foto em outro ângulo', 'Kit com 2 unidades', 'Kit com 3 unidades', 'Conheça o produto'];
      const kitLabels = ['Imagem principal do kit', 'Outra apresentação do kit', 'Conheça o kit'];
      const visibleImages = allImages.map((src, index) => ({src, label: isKit ? (kitLabels[index] || `Imagem ${index + 1} do kit`) : src === p.nutrition_image ? 'Tabela nutricional' : allLabels[index]}))
        .filter(({src}, index) => index !== 1 || !/-angulo\.svg$/i.test(src));
      const images = visibleImages.map(({src}) => src);
      const galleryLabels = visibleImages.map(({label}) => label);
      const twoIndex = isKit ? -1 : images.indexOf(allImages[2]);
      const threeIndex = isKit ? -1 : images.indexOf(allImages[3]);
      const kitContents = isKit ? `<div class="kit-detail-contents"><h2>Produtos incluídos em cada kit</h2><ul>${p.items.map(item => `<li><a href="${root}catalogo/produto.html?slug=${encodeURIComponent(item.slug)}">${item.quantity} × ${safe(item.title)}</a></li>`).join('')}</ul></div>` : '';
      const tierBadge = (qty) => {
        if (isKit) return qty === 1 ? '20% OFF' : qty === 2 ? '30% OFF' : '40% OFF';
        return qty === 2 ? '10% OFF' : qty === 3 ? '20% OFF' : '';
      };
      host.innerHTML = `<div class="detail-media"><div class="detail-gallery"><div class="detail-image" id="gallery-stage"><img id="gallery-main" src="${safe(images[0])}" alt="${safe(p.title)}"><span class="zoom-hint">Passe o mouse para ampliar</span></div><div class="detail-zoom" id="gallery-zoom" hidden aria-hidden="true"></div><div class="gallery-thumbs" role="group" aria-label="Imagens do produto">${images.map((src,i) => `<button type="button" class="gallery-thumb" data-gallery-index="${i}" aria-label="${galleryLabels[i] || 'Imagem do produto'}" aria-pressed="${i===0}"><img src="${safe(src)}" alt="" loading="lazy"></button>`).join('')}</div><button type="button" class="gallery-open" id="gallery-open">Abrir imagem ampliada</button></div><section class="specifications" aria-labelledby="spec-title"><h2 id="spec-title">${isKit ? 'Informações do kit' : 'Especificações do produto'}</h2><dl>${rows.map(([label,value]) => `<div class="spec-row"><dt>${safe(label)}</dt><dd>${safe(value)}</dd></div>`).join('')}</dl>${isKit ? '' : '<p class="spec-source">Informações do catálogo Lucovita/Lucof 2026. Confira o rótulo antes do uso.</p>'}</section></div><div class="purchase-panel"><div class="eyebrow">${safe(p.category)}</div><h1>${safe(p.title)}</h1><p class="product-description">${safe(p.description)}</p>${kitContents}${isKit ? '' : `<div class="product-benefits"><h2>Benefícios e diferenciais</h2><ul>${benefits.map(item => `<li>${safe(item)}</li>`).join('')}</ul></div>`}<span class="black-price-label">Desconto progressivo</span><div class="tiers" role="radiogroup" aria-label="${isKit ? 'Escolha a quantidade de kits' : 'Escolha a quantidade'}">${p.tiers.map((tier,i) => { const off = tierBadge(tier.quantity); return `<label class="tier"><input type="radio" name="tier" value="${tier.quantity}" ${i===0?'checked':''}><span><strong>${tier.quantity} ${isKit ? tier.quantity===1?'kit':'kits' : tier.quantity===1?'unidade':'unidades'}${off ? ` <em class="tier-off-pill">${off}</em>` : ''}</strong><small class="tier-unit-price"><span class="old-price">${money(tier.original_unit_price_cents)}</span>${tier.quantity > 1 ? '≈ ' : ''}${money(tier.unit_price_cents)} por ${isKit ? 'kit' : 'unidade'}</small></span><strong class="tier-price"><span class="old-price">${money(tier.original_total_cents)}</span>${money(tier.total_cents)}${savingsLabel(tier.original_total_cents, tier.total_cents)}</strong></label>`; }).join('')}</div><button class="btn" id="add-cart">Adicionar ao carrinho</button><div class="notice" id="reseller-note" hidden>Seu acesso de revendedor está ativo. Os preços exclusivos serão informados posteriormente.</div><p class="muted">Para concluir a compra, entre na sua conta e informe o endereço de entrega. O pagamento é feito no ambiente seguro do Mercado Pago.</p></div><dialog class="gallery-dialog" id="gallery-dialog" aria-label="Imagem ampliada do produto"><button type="button" id="gallery-close" aria-label="Fechar imagem ampliada">×</button><img id="gallery-dialog-image" src="${safe(images[0])}" alt="${safe(p.title)}"></dialog>`;
      const description = host.querySelector('.product-description');
      description.insertAdjacentHTML('beforebegin', `<span class="product-info-kicker">${isKit ? 'O que vem neste kit' : 'Conheça o produto'}</span>`);
      if (!isKit) {
        const quickFacts = [
          ['Apresentação', s.package_content],
          ['Porção', s.portion],
          ['Modo de uso', s.suggested_use]
        ].filter(([,value]) => value);
        description.insertAdjacentHTML('afterend', `<div class="product-quick-facts">${quickFacts.map(([label,value]) => `<div><span>${safe(label)}</span><strong>${safe(value)}</strong></div>`).join('')}</div>`);
        host.querySelector('.product-benefits h2').textContent = 'Destaques da fórmula';
      }
      const priceLabel = host.querySelector('.black-price-label');
      priceLabel.outerHTML = isKit
        ? `<div class="black-offer-banner"><span>COMBO ESPECIAL</span><strong>Kits com até 40% OFF</strong><small>1 kit: 20% OFF · 2 kits: 30% OFF · 3 kits: 40% OFF</small></div>`
        : `<div class="black-offer-banner"><span>DESCONTO PROGRESSIVO</span><strong>Leve mais e economize até 20% OFF</strong><small>2 unidades: 10% OFF · 3 unidades: 20% OFF — vale também misturando produtos no carrinho</small></div>`;
      const stage = document.querySelector('#gallery-stage');
      if (/^linear-gradient\(90deg,#[0-9a-f]{6},#[0-9a-f]{6}\)$/i.test(p.angle_background)) stage.style.background = p.angle_background;
      const mainImage = document.querySelector('#gallery-main');
      const zoom = document.querySelector('#gallery-zoom');
      const dialog = document.querySelector('#gallery-dialog');
      let selected = 0;
      function selectImage(index) {
        if (!images[index]) return;
        selected = index;
        mainImage.src = images[index];
        document.querySelector('#gallery-dialog-image').src = images[index];
        zoom.style.backgroundImage = `url("${images[index]}")`;
        document.querySelectorAll('.gallery-thumb').forEach((thumb,i) => thumb.setAttribute('aria-pressed', String(i === index)));
      }
      document.querySelectorAll('.gallery-thumb').forEach(thumb => {
        const index = Number(thumb.dataset.galleryIndex);
        thumb.addEventListener('mouseenter', () => selectImage(index));
        thumb.addEventListener('focus', () => selectImage(index));
        thumb.addEventListener('click', () => selectImage(index));
      });
      selectImage(0);
      document.querySelectorAll('input[name="tier"]').forEach(radio => radio.addEventListener('change', () => {
        const quantity = Number(radio.value);
        selectImage(quantity === 2 && twoIndex >= 0 ? twoIndex : quantity === 3 && threeIndex >= 0 ? threeIndex : 0);
      }));
      const requestedKit = Number(new URLSearchParams(location.search).get('kit'));
      if (requestedKit === 2 || requestedKit === 3) {
        const kitRadio = document.querySelector(`input[name="tier"][value="${requestedKit}"]`);
        if (kitRadio) { kitRadio.checked = true; kitRadio.dispatchEvent(new Event('change', {bubbles:true})); }
      }
      stage.addEventListener('pointermove', event => {
        if (event.pointerType !== 'mouse' || !matchMedia('(hover: hover)').matches) return;
        const rect = stage.getBoundingClientRect();
        zoom.hidden = false;
        zoom.style.backgroundPosition = `${Math.max(0,Math.min(100,(event.clientX-rect.left)/rect.width*100))}% ${Math.max(0,Math.min(100,(event.clientY-rect.top)/rect.height*100))}%`;
      });
      stage.addEventListener('pointerleave', () => {zoom.hidden = true});
      document.querySelector('#gallery-open').addEventListener('click', () => dialog.showModal());
      document.querySelector('#gallery-close').addEventListener('click', () => dialog.close());
      dialog.addEventListener('click', event => {if (event.target === dialog) dialog.close()});
      document.querySelector('#add-cart').addEventListener('click', () => {
        const quantity = Number(document.querySelector('input[name="tier"]:checked').value);
        const sku = `${p.slug}--${quantity}`;
        if (window.LucofApp?.addToCart) {
          window.LucofApp.addToCart(sku, 1, p.title);
          return;
        }
        const key = 'lucof-preview-cart-v1';
        let cart = {};
        try { cart = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
        cart[sku] = (Number(cart[sku]) || 0) + 1;
        localStorage.setItem(key, JSON.stringify(cart));
        location.href = root + 'cart/index.html';
      });
      document.body.classList.add('has-sticky-buy');
      document.querySelector('#sticky-buy-bar')?.remove();
      const stickyBar = document.createElement('div');
      stickyBar.id = 'sticky-buy-bar';
      stickyBar.className = 'sticky-buy-bar';
      stickyBar.innerHTML = `<div class="sticky-buy-info"><small id="sticky-buy-label"></small><strong id="sticky-buy-price"></strong></div><button type="button" class="sticky-buy-btn" id="sticky-buy-cta">Adicionar ao carrinho</button>`;
      document.body.append(stickyBar);
      const syncStickyBuy = () => {
        const qty = Number(document.querySelector('input[name="tier"]:checked')?.value || 1);
        const activeTier = p.tiers.find(t => t.quantity === qty) || p.tiers[0];
        const off = tierBadge(activeTier.quantity);
        const unitLabel = isKit ? (activeTier.quantity === 1 ? 'kit' : 'kits') : 'unid';
        stickyBar.querySelector('#sticky-buy-label').textContent = `${activeTier.quantity} ${unitLabel}${off ? ` · ${off}` : ''}`;
        stickyBar.querySelector('#sticky-buy-price').textContent = money(activeTier.total_cents);
      };
      document.querySelectorAll('input[name="tier"]').forEach(radio => radio.addEventListener('change', syncStickyBuy));
      stickyBar.querySelector('#sticky-buy-cta').addEventListener('click', () => document.querySelector('#add-cart').click());
      syncStickyBuy();

      const prioritySlugs = ['creatina-300g', '5-magnesios', 'melatonina-triptofano', 'omega-3', 'cabelo-unha-pele', 'vitamina-d3', 'colageno-tipo-2', 'thermo-power'];
      const sameCategory = regularProducts.filter(item => item.slug !== p.slug && item.category === p.category);
      const bestsellers = prioritySlugs.map(s => regularProducts.find(item => item.slug === s && item.slug !== p.slug)).filter(Boolean);
      const relatedList = [...new Map([...sameCategory, ...bestsellers, ...regularProducts.filter(item => item.slug !== p.slug)].map(item => [item.slug, item])).values()].slice(0, 4);
      if (relatedList.length) {
        document.querySelector('#related-products')?.remove();
        host.insertAdjacentHTML('afterend', `<section id="related-products" class="related-section" aria-labelledby="related-title"><div class="related-head"><div><span class="eyebrow">Desconto progressivo</span><h2 id="related-title">Combine e ganhe até 20% OFF</h2><p>Adicione 2 unidades (iguais ou diferentes) para ganhar 10% OFF ou 3 unidades para 20% OFF no pedido.</p></div><a class="related-all" href="${root}catalogo/index.html">Ver catálogo completo →</a></div><div class="related-grid">${relatedList.map(item => {
          const t1 = item.tiers[0];
          const hasOld = t1.original_total_cents > t1.total_cents;
          return `<article class="related-card"><a class="related-photo" href="${link(item)}"><img src="${safe(item.image)}" alt="${safe(item.title)}" loading="lazy"></a><div class="related-body"><small>${safe(item.category)}</small><a href="${link(item)}"><h3>${safe(item.title)}</h3></a><div class="related-price">${hasOld ? `<span class="old-price">${money(t1.original_total_cents)}</span>` : ''}<strong>${money(t1.total_cents)}</strong>${savingsLabel(t1.original_total_cents, t1.total_cents)}</div><button type="button" class="quick-add-btn" data-quick-sku="${safe(item.slug)}--1" data-quick-title="${safe(item.title)}">+ Adicionar (1 unid)</button></div></article>`;
        }).join('')}</div></section>`);
        document.querySelectorAll('#related-products .quick-add-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            const sku = btn.dataset.quickSku;
            const title = btn.dataset.quickTitle;
            if (window.LucofApp?.addToCart) {
              window.LucofApp.addToCart(sku, 1, title);
              return;
            }
            const key = 'lucof-preview-cart-v1';
            let cart = {};
            try { cart = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
            cart[sku] = (Number(cart[sku]) || 0) + 1;
            localStorage.setItem(key, JSON.stringify(cart));
            location.href = root + 'cart/index.html';
          });
        });
      }
      fetch(root + 'api/me', {credentials:'same-origin',cache:'no-store'}).then(r => r.json()).then(({user}) => {
        if (user?.role === 'revendedor') document.querySelector('#reseller-note').hidden = false;
      }).catch(() => {});
    }
  }).catch(error => {
    const host = document.querySelector('#featured,#products,#product-detail');
    if (host) host.textContent = error.message;
  });
})();
