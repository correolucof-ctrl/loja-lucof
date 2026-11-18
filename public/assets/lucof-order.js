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
      box.replaceChildren();
      const title = document.createElement('p'); title.textContent = `Pedido ${order.id}`;
      const status = document.createElement('p'); status.textContent = labels[order.status] || 'Aguardando atualização do pedido.';
      status.setAttribute('role', 'status');
      const total = document.createElement('p'); total.textContent = `Valor: ${money(order.total_cents)}`;
      const link = document.createElement('a'); link.href = '../catalogo/index.html'; link.textContent = 'Voltar ao catálogo';
      box.append(title, status, total, link);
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
