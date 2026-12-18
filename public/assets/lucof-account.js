(() => {
  const app = document.querySelector('#account-app');
  let current = null, csrf = null, mode = 'login';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = c => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(c || 0) / 100);
  const dateFmt = ts => new Date(Number(ts) * 1000).toLocaleDateString('pt-BR');
  const statusLabels = {
    aguardando_configuracao: 'Aguardando pagamento',
    aguardando_pagamento: 'Aguardando pagamento',
    pago: 'Pagamento aprovado',
    em_separacao: 'Em separação',
    saiu_para_entrega: 'Saiu para entrega (Lucof)',
    enviado: 'Enviado',
    entregue: 'Entregue',
    recusado: 'Pagamento recusado',
    cancelado: 'Cancelado',
    reembolsado: 'Reembolsado',
    contestacao: 'Em análise',
    erro_pagamento: 'Falha no pagamento',
  };
  function bindViaCep(form) {
    const cepInput = form?.querySelector('input[name="cep"]');
    if (!cepInput) return;
    let lastCep = '';
    cepInput.addEventListener('input', async () => {
      const digits = cepInput.value.replace(/\D/g, '');
      if (digits.length !== 8 || digits === lastCep) return;
      lastCep = digits;
      try {
        const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
        if (!res.ok) return;
        const data = await res.json();
        if (data.erro) return;
        if (data.logradouro && form.elements.street) form.elements.street.value = data.logradouro;
        if (data.bairro && form.elements.neighborhood) form.elements.neighborhood.value = data.bairro;
        if (data.localidade && form.elements.city) form.elements.city.value = data.localidade;
        if (data.uf && form.elements.state) form.elements.state.value = data.uf;
        form.elements.number?.focus();
      } catch {}
    });
  }
  async function request(path, method='GET', body) {
    const response = await fetch(path, {method, credentials:'same-origin', cache:'no-store',
      headers:{'Content-Type':'application/json',...(csrf?{'X-CSRF-Token':csrf}:{})},
      ...(body?{body:JSON.stringify(body)}:{})});
    const result = await response.json();
    if (!response.ok) throw Error(result.error || 'Não foi possível concluir a operação.');
    return result;
  }
  async function refresh() {
    try { const result = await request('/api/me'); current = result.user; csrf = result.csrf; render(); }
    catch { app.textContent = 'Não foi possível carregar sua conta. Verifique a conexão e tente novamente.'; }
  }
  async function loadMyOrders() {
    const host = app.querySelector('#my-orders');
    const countEl = app.querySelector('#orders-count-badge');
    if (!host) return;
    try {
      const { orders } = await request('/api/orders');
      if (countEl) countEl.textContent = `${orders?.length || 0} ${orders?.length === 1 ? 'pedido' : 'pedidos'}`;
      if (!orders?.length) {
        host.innerHTML = '<div class="empty-panel-state">Você ainda não realizou pedidos na loja.<br><a href="../catalogo/index.html" class="inline-link">Explorar produtos Lucof →</a></div>';
        return;
      }
      host.innerHTML = `<div class="my-orders-list">${orders.map(order => {
        const ful = order.fulfillment;
        const tracking = ful?.tracking_number
          ? `<div class="order-tracking"><span><strong>Rastreio:</strong> ${esc(ful.carrier ? `${ful.carrier} · ` : '')}<code>${esc(ful.tracking_number)}</code></span><button type="button" class="copy-tracking" data-copy="${esc(ful.tracking_number)}">Copiar</button></div>`
          : order.status === 'saiu_para_entrega'
            ? '<p class="order-tracking-pending">🛵 Seu pedido saiu para entrega pela equipe própria da Lucof!</p>'
            : order.status === 'em_separacao'
              ? '<p class="order-tracking-pending">📦 Pedido confirmado — estamos separando seus produtos.</p>'
              : order.status === 'pago'
                ? '<p class="order-tracking-pending">Pedido confirmado — preparando envio.</p>'
                : '';
        return `<article class="my-order-card"><div class="my-order-head"><div><strong>Pedido #${esc(order.id.slice(0, 10))}</strong><small>${dateFmt(order.created_at)}</small></div><span class="order-pill is-${esc(order.status)}">${esc(statusLabels[order.status] || order.status)}</span></div><ul class="my-order-items">${(order.items || []).map(item => `<li>${Number(item.quantity)}× ${esc(item.title)} — ${money(item.unit_price_cents * item.quantity)}</li>`).join('')}</ul><div class="my-order-foot"><strong>Total: ${money(order.total_cents)}</strong><a href="../pedido/index.html?id=${encodeURIComponent(order.id)}">Ver detalhes →</a></div>${tracking}</article>`;
      }).join('')}</div>`;
      host.querySelectorAll('[data-copy]').forEach(btn => btn.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(btn.dataset.copy); btn.textContent = 'Copiado!'; setTimeout(() => { btn.textContent = 'Copiar'; }, 2000); } catch {}
      }));
    } catch {
      host.innerHTML = '<p class="muted">Não foi possível carregar seus pedidos agora.</p>';
    }
  }
  async function loadMyAddresses() {
    const host = app.querySelector('#my-addresses');
    const countEl = app.querySelector('#addresses-count-badge');
    if (!host) return;
    if (current.approval_status !== 'aprovado') {
      host.innerHTML = '<p class="muted">O cadastro de endereços será liberado após a aprovação da conta.</p>';
      return;
    }
    try {
      const { addresses } = await request('/api/addresses');
      const count = addresses?.length || 0;
      if (countEl) countEl.textContent = `${count} ${count === 1 ? 'salvo' : 'salvos'}`;
      const listHtml = count
        ? `<div class="my-addresses-list">${addresses.map(a => `<article class="my-address-card"><div><strong>${esc(a.recipient)}</strong><p>${esc(a.street)}, ${esc(a.number)}${a.complement ? `, ${esc(a.complement)}` : ''}</p><p>${esc(a.neighborhood)} — ${esc(a.city)}/${esc(a.state)} · CEP ${esc(a.cep)}</p></div><button type="button" class="remove-address" data-del-address="${Number(a.id)}">Remover</button></article>`).join('')}</div>`
        : '<div class="empty-panel-state">Nenhum endereço cadastrado ainda. Cadastre abaixo para agilizar suas compras!</div>';
      host.innerHTML = `${listHtml}<details class="address-box"${count === 0 ? ' open' : ''}><summary>+ Cadastrar novo endereço</summary><form id="account-address-form" class="account-address-grid"><label class="auth-field">Destinatário<input name="recipient" required maxlength="100" autocomplete="name" value="${esc(current.name)}"></label><label class="auth-field">CEP <span class="cep-hint">(preenche automático)</span><input name="cep" required inputmode="numeric" pattern="[0-9]{5}-?[0-9]{3}" placeholder="74000000" autocomplete="postal-code"></label><label class="auth-field">Rua<input name="street" required maxlength="100" autocomplete="address-line1"></label><label class="auth-field">Número<input name="number" required maxlength="20"></label><label class="auth-field">Complemento<input name="complement" maxlength="100" placeholder="Apto, bloco, quadra..." autocomplete="address-line2"></label><label class="auth-field">Bairro<input name="neighborhood" required maxlength="100"></label><label class="auth-field">Cidade<input name="city" required maxlength="100" autocomplete="address-level2"></label><label class="auth-field">UF<input name="state" required maxlength="2" minlength="2" placeholder="GO" autocomplete="address-level1"></label><button class="primary" type="submit">Salvar endereço</button><p id="account-address-message" role="status"></p></form></details>`;
      bindViaCep(host.querySelector('#account-address-form'));
      host.querySelectorAll('[data-del-address]').forEach(btn => btn.addEventListener('click', async () => {
        if (!confirm('Remover este endereço cadastrado?')) return;
        btn.disabled = true;
        try { await request(`/api/addresses/${Number(btn.dataset.delAddress)}`, 'DELETE'); await loadMyAddresses(); }
        catch (err) { alert(err.message); btn.disabled = false; }
      }));
      host.querySelector('#account-address-form')?.addEventListener('submit', async event => {
        event.preventDefault();
        const form = event.currentTarget, btn = form.querySelector('button'), msg = form.querySelector('#account-address-message');
        btn.disabled = true; msg.textContent = 'Salvando...';
        try {
          await request('/api/addresses', 'POST', Object.fromEntries(new FormData(form)));
          await loadMyAddresses();
        } catch (err) {
          msg.textContent = err.message;
          btn.disabled = false;
        }
      });
    } catch {
      host.innerHTML = '<p class="muted">Não foi possível carregar seus endereços agora.</p>';
    }
  }
  function render() {
    if (!current) return renderAuth();
    document.documentElement.dataset.lucofRole = current.role;
    const label = {cliente:'Cliente',revendedor:'Revendedor Base',revendedor_base:'Revendedor Base',revendedor_premium:'Revendedor Premium',administrador:'Administrador'}[current.role] || 'Cliente';
    const initials = String(current.name || 'L').trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() || '').join('');
    let notice = '';
    if (current.approval_status === 'pendente') notice = `<div class="account-pending">Seu pedido de cadastro como ${current.requested_role === 'administrador' ? 'Administrador' : 'Revendedor'} está aguardando análise. O endereço e a conclusão de compras ficam disponíveis após a aprovação.</div>`;
    else if (current.approval_status === 'recusado') notice = '<div class="account-pending">Sua solicitação não foi aprovada. Entre em contato com a loja pelo WhatsApp para solicitar uma revisão.</div>';
    const adminBtn = current.role === 'administrador' && current.approval_status === 'aprovado'
      ? '<a class="btn-admin" href="../admin/index.html">Painel do administrador →</a>'
      : '';
    app.innerHTML = `
      <section class="account-hero">
        <div class="account-hero-id">
          <div class="account-avatar" aria-hidden="true">${esc(initials)}</div>
          <div>
            <span class="role-badge">${current.approval_status === 'pendente' ? 'Aguardando aprovação' : current.approval_status === 'recusado' ? 'Solicitação recusada' : label}</span>
            <h2>Olá, ${esc(current.name)}</h2>
            <p>${esc(current.email)}</p>
          </div>
        </div>
        <div class="account-actions">
          ${adminBtn}
          <a href="../catalogo/index.html">Ver produtos</a>
          <a href="../cart/index.html">Meu carrinho</a>
          <button type="button" class="btn-logout" id="logout">Sair</button>
        </div>
      </section>
      ${notice}
      <div class="account-grid">
        <div class="account-col">
          <section class="account-panel">
            <div class="account-panel-head"><h3>Meus pedidos</h3><span id="orders-count-badge"></span></div>
            <div id="my-orders"><p class="muted">Carregando seus pedidos...</p></div>
          </section>
          <section class="account-panel">
            <div class="account-panel-head"><h3>Meus endereços</h3><span id="addresses-count-badge"></span></div>
            <div id="my-addresses"><p class="muted">Carregando seus endereços...</p></div>
          </section>
        </div>
        <div class="account-col">
          <section class="account-panel">
            <div class="account-panel-head"><h3>Contato e segurança</h3><span>Sua conta</span></div>
            <form id="whatsapp-form">
              <label class="auth-field">WhatsApp (DDD + número)<input name="whatsapp" type="tel" inputmode="numeric" autocomplete="tel-national" required maxlength="20" placeholder="62999999999" value="${esc(current.whatsapp || '')}"></label>
              <button class="primary" type="submit">Salvar WhatsApp</button>
              <p id="whatsapp-message" role="status"></p>
            </form>
            <details class="password-box">
              <summary>Alterar minha senha</summary>
              <form id="password-form">
                <label class="auth-field">Senha atual<input name="current_password" type="password" autocomplete="current-password" required maxlength="128"></label>
                <label class="auth-field">Nova senha (mínimo 8 caracteres)<input name="new_password" type="password" autocomplete="new-password" required minlength="8" maxlength="128"></label>
                <button class="primary" type="submit">Atualizar senha</button>
                <p id="password-message" role="status"></p>
              </form>
            </details>
          </section>
        </div>
      </div>`;
    app.querySelector('#whatsapp-form').onsubmit = async event => {event.preventDefault();const form=event.currentTarget,button=form.querySelector('button');button.disabled=true;try{const result=await request('/api/me/whatsapp','PATCH',{whatsapp:form.elements.namedItem('whatsapp').value});current.whatsapp=result.whatsapp;form.querySelector('#whatsapp-message').textContent='WhatsApp salvo com sucesso.';}catch(error){form.querySelector('#whatsapp-message').textContent=error.message;}finally{button.disabled=false;}};
    app.querySelector('#password-form').onsubmit = async event => {event.preventDefault();const form=event.currentTarget,button=form.querySelector('button'),msg=form.querySelector('#password-message');button.disabled=true;msg.textContent='Atualizando...';try{const result=await request('/api/me/password','PATCH',Object.fromEntries(new FormData(form)));form.reset();msg.textContent=result.message||'Senha atualizada.';}catch(error){msg.textContent=error.message;}finally{button.disabled=false;}};
    app.querySelector('#logout').onclick = async () => {try {await request('/api/logout','POST');current=null;csrf=null;render();}catch(e){alert(e.message)}};
    loadMyOrders();
    loadMyAddresses();
  }
  function renderAuth() {
    const forgotUrl = 'https://wa.me/5511976273100?text=' + encodeURIComponent('Olá! Esqueci minha senha na loja Lucof e preciso redefinir o acesso da minha conta.');
    app.innerHTML = `<div class="auth-card"><div class="auth-tabs"><button id="show-login" class="${mode==='login'?'active':''}" type="button">Entrar</button><button id="show-register" class="${mode==='register'?'active':''}" type="button">Criar conta</button></div><form id="auth-form"><label class="auth-field" id="name-row" ${mode==='login'?'hidden':''}>Nome completo<input name="name" autocomplete="name" minlength="2" maxlength="100" ${mode==='register'?'required':''}></label><label class="auth-field" id="account-type-row" ${mode==='login'?'hidden':''}>Tipo de cadastro<select name="account_type" ${mode==='register'?'required':''}><option value="cliente">Cliente</option><option value="revendedor">Revendedor — sujeito à aprovação</option></select></label><label class="auth-field">E-mail<input name="email" type="email" autocomplete="email" required maxlength="254"></label><label class="auth-field" id="whatsapp-row" ${mode==='login'?'hidden':''}>WhatsApp (DDD + número)<input name="whatsapp" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="62999999999" maxlength="20" ${mode==='register'?'required':''}></label><label class="auth-field">Senha<input name="password" type="password" autocomplete="${mode==='login'?'current-password':'new-password'}" required minlength="${mode==='login'?'1':'8'}" maxlength="128"></label><p class="muted" id="password-hint" ${mode==='login'?'hidden':''}>Use pelo menos 8 caracteres. Seu WhatsApp será usado para contato sobre pedidos.</p><p class="auth-message" id="auth-message" role="alert"></p><button class="primary" type="submit">${mode==='login'?'Entrar':'Cadastrar'}</button>${mode==='login'?`<details class="forgot-box"><summary>Esqueci minha senha</summary><p>Solicite uma nova senha temporária pelo nosso WhatsApp oficial informando o e-mail cadastrado:</p><a class="forgot-wa" href="${forgotUrl}" target="_blank" rel="noopener noreferrer">Recuperar senha pelo WhatsApp →</a></details>`:''}</form></div>`;
    app.querySelector('#show-login').onclick = () => {mode='login';renderAuth()};
    app.querySelector('#show-register').onclick = () => {mode='register';renderAuth()};
    app.querySelector('#auth-form').onsubmit = async event => {
      event.preventDefault();const form=event.currentTarget;const button=form.querySelector('button[type=submit]');button.disabled=true;
      try {const data=Object.fromEntries(new FormData(form));const result=await request(mode==='login'?'/api/login':'/api/register','POST',data);current=result.user;csrf=result.csrf;if(current.approval_status === 'aprovado' && new URLSearchParams(location.search).get('next')==='cart'){location.href='../cart/index.html';return}render();}
      catch(e){form.querySelector('#auth-message').textContent=e.message;button.disabled=false;}
    };
  }
  refresh();
})();
