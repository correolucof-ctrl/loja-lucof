(() => {
  const box = document.querySelector('#order');
  const params = new URLSearchParams(location.search);
  const id = params.get('id') || '';
  const paymentId = params.get('payment_id') || params.get('collection_id') || '';
  const money = cents => new Intl.NumberFormat('pt-BR', {style:'currency',currency:'BRL'}).format(cents / 100);
  const labels = {
    aguardando_configuracao: 'Pedido registrado. O pagamento ainda não está disponível.',
    aguardando_pagamento: 'Pedido registrado. Aguardando confirmação do Mercado Pago.',
    pago: 'Pagamento confirmado pelo Mercado Pago.',
    recusado: 'Pagamento recusado.',
    cancelado: 'Pagamento cancelado.',
    reembolsado: 'Pagamento reembolsado.',
    contestacao: 'Pagamento em contestação.',
    erro_pagamento: 'O pedido foi registrado, mas não foi possível abrir o pagamento.',
  };
  if (!/^[a-f0-9]{32}$/.test(id)) { box.textContent = 'Pedido inválido.'; return; }
  let attempts = 0;
  async function refresh() {
    try {
      const query = /^\d{1,30}$/.test(paymentId) ? `?payment_id=${encodeURIComponent(paymentId)}` : '';
      const response = await fetch(`/api/orders/${id}${query}`, { credentials:'same-origin', cache:'no-store' });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'Não foi possível consultar o pedido.');
      const order = result.order;
      if (order.status === 'pago') {
        try { localStorage.removeItem('lucof-preview-cart-v1'); } catch {}
      }
      box.replaceChildren();
      const title = document.createElement('p'); title.innerHTML = `<strong>Pedido #${order.id.slice(0, 10)}</strong>`;
      const status = document.createElement('p'); status.textContent = labels[order.status] || 'Aguardando atualização do pedido.';
      status.setAttribute('role', 'status');
      const total = document.createElement('p'); total.textContent = `Valor total: ${money(order.total_cents)} (Frete grátis)`;
      box.append(title, status, total);
      if (Array.isArray(order.items) && order.items.length) {
        const list = document.createElement('ul');
        list.className = 'order-items';
        for (const item of order.items) {
          const li = document.createElement('li');
          li.textContent = `${item.quantity} × ${item.title} — ${money(item.unit_price_cents * item.quantity)}`;
          list.append(li);
        }
        box.append(list);
      }
      if (order.fulfillment?.tracking_number) {
        const track = document.createElement('p');
        track.innerHTML = `<strong>Rastreio:</strong> ${order.fulfillment.carrier ? `${order.fulfillment.carrier} · ` : ''}${order.fulfillment.tracking_number}`;
        box.append(track);
      }
      const actions = document.createElement('p');
      const accountLink = document.createElement('a'); accountLink.href = '../conta/index.html'; accountLink.textContent = 'Ver meus pedidos';
      const sep = document.createTextNode(' · ');
      const link = document.createElement('a'); link.href = '../catalogo/index.html'; link.textContent = 'Voltar ao catálogo';
      actions.append(accountLink, sep, link);
      box.append(actions);
      if (['recusado', 'cancelado', 'erro_pagamento'].includes(order.status)) {
        const retry = document.createElement('p');
        const cart = document.createElement('a'); cart.href = '../cart/index.html'; cart.textContent = 'Voltar ao carrinho para tentar novamente';
        retry.append(cart); box.append(retry);
      }
      if (order.status === 'aguardando_pagamento' && ++attempts <= 24) setTimeout(refresh, 5000);
    } catch (error) { box.textContent = error.message || 'Não foi possível consultar o pedido.'; }
  }
  refresh();
})();
