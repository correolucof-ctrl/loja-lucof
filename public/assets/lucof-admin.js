(() => {
  const box = document.querySelector('#admin-content');
  const tabs = [...document.querySelectorAll('[data-tab]')];
  let csrf = '';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const money = cents => new Intl.NumberFormat('pt-BR', {style:'currency',currency:'BRL'}).format(cents / 100);
  const date = seconds => new Date(seconds * 1000).toLocaleString('pt-BR');
  const labels = {cliente:'Cliente',revendedor:'Revendedor Base',revendedor_base:'Revendedor Base',revendedor_premium:'Revendedor Premium',administrador:'Administrador'};
  const types = {revendedor:'Revendedor',administrador:'Administrador'};
  async function api(path, method='GET', payload) {
    const response = await fetch(path, {method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json',...(csrf?{'X-CSRF-Token':csrf}:{})},...(payload?{body:JSON.stringify(payload)}:{})});
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'Não foi possível concluir a solicitação.');
    return data;
  }
  function selectTab(tab) {
    tabs.forEach(button => {const active=button.dataset.tab===tab;button.classList.toggle('active',active);button.setAttribute('aria-selected',String(active));});
  }
  async function refreshCount() {
    const {users} = await api('/api/admin/summary');
    const count = Number(users.pending || 0), badge = document.querySelector('#pending-count');
    badge.hidden = !count; badge.textContent = String(count);
  }
  function section(title,subtitle) {return `<div class="admin-section-head"><div><h2>${title}</h2><p>${subtitle}</p></div></div>`;}
  async function overview() {
    const {users,orders} = await api('/api/admin/summary');
    box.innerHTML = section('Visão geral','Acompanhe o que precisa da sua atenção.') + `<div class="admin-metrics"><article><span>Solicitações pendentes</span><strong>${Number(users.pending||0)}</strong><button data-open="requests">Analisar cadastros →</button></article><article><span>Revendedores Base</span><strong>${Number(users.base||0)}</strong><button data-open="users">Ver usuários →</button></article><article><span>Revendedores Premium</span><strong>${Number(users.premium||0)}</strong><button data-open="users">Ver usuários →</button></article><article><span>Pedidos registrados</span><strong>${Number(orders||0)}</strong><button data-open="orders">Ver pedidos →</button></article></div><div class="admin-tip"><strong>Como funciona a aprovação</strong><p>O cadastro de Cliente é liberado diretamente. Solicitações de Revendedor e Administrador entram em análise. Ao aprovar um revendedor, escolha Base ou Premium.</p></div>`;
    box.querySelectorAll('[data-open]').forEach(button => button.onclick=()=>load(button.dataset.open));
  }
  async function requests() {
    const {requests:items} = await api('/api/admin/requests');
    box.innerHTML = section('Solicitações de acesso',`${items.length} aguardando análise`) + (items.length ? `<div class="admin-request-list">${items.map(item => `<article class="admin-request" data-request="${item.id}"><div><span class="admin-pill">${esc(types[item.requested_role]||item.requested_role)}</span><h3>${esc(item.name)}</h3><p>${esc(item.email)} · Solicitado em ${date(item.created_at)}</p></div><div class="admin-request-actions">${item.requested_role==='revendedor'?`<label>Categoria ao aprovar<select data-role="${item.id}" aria-label="Categoria para ${esc(item.name)}"><option value="revendedor_base">Revendedor Base</option><option value="revendedor_premium">Revendedor Premium</option></select></label>`:'<span>Categoria: Administrador</span>'}<button class="admin-approve" data-review="aprovar" data-id="${item.id}">Aprovar</button><button class="admin-reject" data-review="recusar" data-id="${item.id}">Recusar</button></div></article>`).join('')}</div>` : '<div class="admin-empty">Nenhuma solicitação pendente.</div>') + '<p class="admin-feedback" id="admin-feedback" role="status"></p>';
    box.querySelectorAll('[data-review]').forEach(button => button.onclick=async()=>{
      const id=Number(button.dataset.id), decision=button.dataset.review, card=button.closest('.admin-request');
      const role=card.querySelector('[data-role]')?.value || 'administrador';
      card.querySelectorAll('button').forEach(b=>b.disabled=true);
      try {await api('/api/admin/users/review','PATCH',{user_id:id,decision,role});await refreshCount();await requests();box.querySelector('#admin-feedback').textContent=decision==='aprovar'?'Acesso aprovado. O usuário poderá entrar novamente para usar a categoria.':'Solicitação recusada.';}
      catch(error) {box.querySelector('#admin-feedback').textContent=error.message;card.querySelectorAll('button').forEach(b=>b.disabled=false);}
    });
  }
  async function users() {
    const {users:items,current_user_id:currentId} = await api('/api/admin/users');
    const status = {aprovado:'Ativo',pendente:'Aguardando aprovação',recusado:'Recusado',removido:'Removido'};
    const rows = items.map(item => {
      const active = item.approval_status === 'aprovado';
      const role = active ? `<select data-role="${item.id}" aria-label="Categoria de ${esc(item.name)}">${Object.entries(labels).filter(([key])=>key!=='revendedor').map(([key,label])=>`<option value="${key}" ${item.role===key||item.role==='revendedor'&&key==='revendedor_base'?'selected':''}>${label}</option>`).join('')}</select>` : item.approval_status==='pendente' ? esc(types[item.requested_role]||'Solicitação') : esc(labels[item.role]||item.role);
      const actions = active ? `<button data-save="${item.id}">Salvar categoria</button><button data-reset-pw="${item.id}" ${item.id===currentId?'disabled title="Use Alterar minha senha na sua conta"':''}>Nova senha</button><button class="admin-remove" data-remove="${item.id}" ${item.id===currentId?'disabled title="Você não pode remover sua própria conta"':''}>Remover usuário</button>` : item.approval_status==='removido' ? `<button class="admin-restore" data-restore="${item.id}">Restaurar</button>` : item.approval_status==='pendente' ? '<button data-open="requests">Analisar</button>' : item.approval_status==='recusado' ? `<button class="admin-remove" data-remove="${item.id}">Remover usuário</button>` : '—';
      return `<tr><td><strong>${esc(item.name)}</strong><small>${esc(item.email)}</small></td><td><span class="admin-status ${esc(item.approval_status)}">${status[item.approval_status]||esc(item.approval_status)}</span></td><td>${role}</td><td class="admin-user-actions">${actions}</td></tr>`;
    }).join('');
    box.innerHTML = section('Usuários e categorias',`${items.filter(item=>item.approval_status!=='removido').length} cadastros · ${items.filter(item=>item.approval_status==='removido').length} removidos`) + `<div class="table-wrap"><table class="users-table admin-users-table"><thead><tr><th>Usuário</th><th>Situação</th><th>Categoria</th><th>Ação</th></tr></thead><tbody>${rows}</tbody></table></div><p class="admin-feedback" id="admin-feedback" role="status"></p>`;
    box.querySelectorAll('[data-open]').forEach(button=>button.onclick=()=>load('requests'));
    box.querySelectorAll('[data-save]').forEach(button=>button.onclick=async()=>{
      button.disabled=true;const id=Number(button.dataset.save),role=box.querySelector(`select[data-role="${id}"]`).value;
      try {await api('/api/admin/users/role','PATCH',{user_id:id,role});box.querySelector('#admin-feedback').textContent='Categoria atualizada. A sessão anterior do usuário foi encerrada.';button.disabled=false;}
      catch(error) {box.querySelector('#admin-feedback').textContent=error.message;button.disabled=false;}
    });
    box.querySelectorAll('[data-reset-pw]').forEach(button=>button.onclick=async()=>{
      const id=Number(button.dataset.resetPw),item=items.find(user=>user.id===id);
      if(!confirm(`Gerar uma nova senha temporária para ${item.name} (${item.email})? A sessão atual do usuário será encerrada.`))return;
      button.disabled=true;
      try {
        const result=await api('/api/admin/users/reset-password','POST',{user_id:id});
        box.querySelector('#admin-feedback').textContent=`Nova senha temporária para ${result.email}: ${result.temporary_password} (copie e envie com segurança ao cliente; peça para trocar em Minha conta).`;
      }catch(error){box.querySelector('#admin-feedback').textContent=error.message;}
      finally{button.disabled=false;}
    });
    box.querySelectorAll('[data-remove]').forEach(button=>button.onclick=async()=>{
      const id=Number(button.dataset.remove),item=items.find(user=>user.id===id);
      const detail=item.approval_status==='recusado'?'O cadastro permanecerá sem acesso se for restaurado.':'A conta ficará bloqueada e as sessões serão encerradas.';
      if(!confirm(`Remover ${item.name}? ${detail} Os pedidos continuarão registrados. Você poderá restaurar a conta depois.`))return;
      button.disabled=true;
      try {await api('/api/admin/users/remove','PATCH',{user_id:id});await users();box.querySelector('#admin-feedback').textContent='Usuário removido. O cadastro pode ser restaurado.';}
      catch(error){box.querySelector('#admin-feedback').textContent=error.message;button.disabled=false;}
    });
    box.querySelectorAll('[data-restore]').forEach(button=>button.onclick=async()=>{
      button.disabled=true;
      try {const result=await api('/api/admin/users/restore','PATCH',{user_id:Number(button.dataset.restore)});await users();box.querySelector('#admin-feedback').textContent=result.approval_status==='recusado'?'Cadastro restaurado como recusado, sem acesso.':'Usuário restaurado e ativo novamente.';}
      catch(error){box.querySelector('#admin-feedback').textContent=error.message;button.disabled=false;}
    });
  }
  async function reviews() {
    const {reviews:items} = await api('/api/admin/reviews');
    const pending = items.filter(item => item.status === 'pendente').length;
    const renderMedia = media => Array.isArray(media) && media.length
      ? `<div class="admin-review-media">${media.map(m => m.kind === 'video' ? `<video controls playsinline preload="metadata" src="${esc(m.url)}"></video>` : `<a href="${esc(m.url)}" target="_blank" rel="noopener noreferrer"><img src="${esc(m.url)}" alt="Foto enviada por cliente" loading="lazy"></a>`).join('')}</div>`
      : '';
    box.innerHTML = section('Avaliações de clientes', `${pending} aguardando análise · ${items.length} no total`) + (items.length ? `<div class="admin-grid">${items.map(item => `<article class="admin-card"><div class="admin-order-head"><h3>${esc(item.product_title)}</h3><span class="admin-status ${esc(item.status)}">${esc(item.status)}</span></div><p><strong>${esc(item.name)}</strong> · ${esc(item.email)} · ${date(item.created_at)}</p><p class="admin-review-stars" aria-label="${Number(item.rating)} de 5 estrelas">${'★'.repeat(Math.max(1,Math.min(5,Number(item.rating))))}</p><p class="admin-review-text">${esc(item.comment)}</p>${renderMedia(item.media)}${item.status==='pendente'?`<div class="admin-review-actions"><button type="button" data-review-id="${item.id}" data-decision="aprovado">Aprovar</button><button type="button" class="admin-remove" data-review-id="${item.id}" data-decision="recusado">Recusar</button></div>`:''}</article>`).join('')}</div>` : '<div class="admin-empty">Nenhuma avaliação enviada pelo site ainda.</div>') + '<p class="admin-feedback" id="admin-feedback" role="status"></p>';
    box.querySelectorAll('[data-review-id]').forEach(button => button.onclick = async () => {
      button.disabled = true;
      try { await api('/api/admin/reviews','PATCH',{id:Number(button.dataset.reviewId),decision:button.dataset.decision}); await reviews(); box.querySelector('#admin-feedback').textContent = 'Avaliação atualizada.'; }
      catch (error) { box.querySelector('#admin-feedback').textContent = error.message; button.disabled = false; }
    });
  }
  async function orders() {
    const {orders:items} = await api('/api/admin/orders');
    box.innerHTML = section('Pedidos feitos',`${items.length} pedidos recentes`) + (items.length ? `<div class="admin-grid">${items.map(item=>`<article class="admin-card"><div class="admin-order-head"><h3>Pedido ${esc(item.id.slice(0,10))}</h3><span class="admin-status">${esc(item.status.replaceAll('_',' '))}</span></div><p><strong>${esc(item.customer_name)}</strong> · ${esc(item.customer_email)}</p><p>${date(item.created_at)} · Total <strong>${money(item.total_cents)}</strong> · Frete grátis</p><p>Pagamento: ${esc(item.payment_method||'Aguardando configuração')}</p><details><summary>Itens e entrega</summary><ul class="order-items">${item.items.map(product=>`<li>${esc(product.quantity)} × ${esc(product.title)} — ${money(product.unit_price_cents*product.quantity)}</li>`).join('')}</ul><p>Entrega: ${esc(item.address.recipient)}, ${esc(item.address.street)}, ${esc(item.address.number)}${item.address.complement?', '+esc(item.address.complement):''} — ${esc(item.address.neighborhood)}, ${esc(item.address.city)}/${esc(item.address.state)}, CEP ${esc(item.address.cep)}</p></details></article>`).join('')}</div>`:'<div class="admin-empty">Nenhum pedido foi registrado ainda.</div>');
  }
  async function fulfillment() {
    const {orders:items}=await api('/api/admin/fulfillment');
    box.innerHTML=section('Notas e expedição',`${items.length} pedidos com pagamento confirmado`)+`<div class="admin-tip"><strong>Fluxo fiscal e envio da Lucof</strong><p>Confira o pedido pago, emita a NF-e pelo MarketUP com o CNPJ 63.160.079/0001-38 e compre a etiqueta no Melhor Envio. Depois registre aqui a chave da nota e o rastreio. Esta tela não emite documentos nem compra fretes automaticamente. A compra da etiqueta tem custo para a loja.</p><p><a href="https://marketup.com" target="_blank" rel="noopener noreferrer">Abrir MarketUP ↗</a> · <a href="https://melhorenvio.com.br" target="_blank" rel="noopener noreferrer">Abrir Melhor Envio ↗</a></p></div>`+(items.length?`<div class="admin-grid">${items.map(item=>{const phone=String(item.customer_whatsapp||'').replace(/\D/g,'');return `<article class="admin-card"><div class="admin-order-head"><h3>Pedido ${esc(item.id.slice(0,10))}</h3><span class="admin-status">${item.invoice_key?'NF-e registrada':'NF-e pendente'}</span></div><p><strong>${esc(item.customer_name)}</strong> · ${esc(item.customer_email)}${phone?` · <a href="https://wa.me/${phone}" target="_blank" rel="noopener noreferrer">WhatsApp ${esc(phone)}</a>`:''}</p><p>${date(item.created_at)} · Pago: <strong>${money(item.total_cents)}</strong> · Frete ao cliente: ${money(item.shipping_cents)}</p><details><summary>Itens e endereço de entrega</summary><ul class="order-items">${item.items.map(product=>`<li>${esc(product.quantity)} × ${esc(product.title)} — ${money(product.unit_price_cents*product.quantity)}</li>`).join('')}</ul><p>${esc(item.address.recipient)} · ${esc(item.address.street)}, ${esc(item.address.number)}${item.address.complement?', '+esc(item.address.complement):''} · ${esc(item.address.neighborhood)} · ${esc(item.address.city)}/${esc(item.address.state)} · CEP ${esc(item.address.cep)}</p></details><form class="admin-fulfillment-form" data-order-id="${esc(item.id)}"><label>CPF/CNPJ do destinatário<input name="tax_number" inputmode="numeric" maxlength="18" value="${esc(item.address.tax_number||'')}" required placeholder="Somente números"></label><label>Número da NF-e<input name="invoice_number" inputmode="numeric" maxlength="9" value="${esc(item.invoice_number||'')}" placeholder="Após emissão no MarketUP"></label><label>Chave de acesso da NF-e<input name="invoice_key" inputmode="numeric" maxlength="44" value="${esc(item.invoice_key||'')}" placeholder="44 dígitos"></label><label>Transportadora<input name="carrier" maxlength="80" value="${esc(item.carrier||'')}" placeholder="Ex.: Correios"></label><label>Código de rastreio<input name="tracking_number" maxlength="80" value="${esc(item.tracking_number||'')}" placeholder="Após comprar a etiqueta"></label><button type="submit">Salvar dados da expedição</button><p class="admin-feedback" role="status"></p></form></article>`}).join('')}</div>`:'<div class="admin-empty">Ainda não há pedidos pagos. Pedidos com Pix pendente não entram na expedição.</div>');
    box.querySelectorAll('.admin-fulfillment-form').forEach(form=>form.onsubmit=async event=>{event.preventDefault();const button=form.querySelector('button'),feedback=form.querySelector('.admin-feedback');button.disabled=true;feedback.textContent='Salvando...';try{const data=Object.fromEntries(new FormData(form));await api('/api/admin/fulfillment','PATCH',{order_id:form.dataset.orderId,...data});feedback.textContent='Dados da expedição salvos.';}catch(error){feedback.textContent=error.message;}finally{button.disabled=false;}});
  }
  async function alerts() {
    const {alerts:items,whatsapp_configured:configured}=await api('/api/admin/checkout-alerts');
    box.innerHTML=section('Falhas de compra',`${items.length} tentativas recentes`) + `<div class="admin-tip"><strong>Envio ao WhatsApp da loja: ${configured?'configurado':'aguardando configuração'}</strong><p>As tentativas ficam registradas aqui mesmo quando o envio ao WhatsApp não estiver disponível.</p></div>` + (items.length?`<div class="admin-grid">${items.map(item=>{const d=item.details||{},phone=String(d.customer_whatsapp||'').replace(/\D/g,'');return `<article class="admin-card"><div class="admin-order-head"><h3>${esc(item.reason)}</h3><span class="admin-status">${esc(item.delivery_status==='accepted'?'Aceito pelo WhatsApp':item.delivery_status==='failed'?'Envio falhou':'Pendente de envio')}</span></div><p><strong>${esc(d.customer_name)}</strong> · ${esc(d.customer_email)} · ${phone?`<a href="https://wa.me/${phone}" target="_blank" rel="noopener noreferrer">${esc(phone)}</a>`:'WhatsApp não informado'}</p><p>${date(item.created_at)} · Total <strong>${money(Number(d.total_cents||0))}</strong> · Pedido ${esc(item.order_id?.slice(0,12)||'não criado')}</p><ul class="order-items">${(d.items||[]).map(p=>`<li>${esc(p.quantity)} × ${esc(p.title)}</li>`).join('')}</ul></article>`}).join('')}</div>`:'<div class="admin-empty">Nenhuma falha registrada ainda.</div>');
  }
  async function telegram() {
    const {configured,setup_ready:setupReady,bot_username:botUsername,notifications:items}=await api('/api/admin/telegram-notifications');
    const pending=items.filter(item=>item.delivery_status==='pending'||item.delivery_status==='failed').length;
    const events={pedido_iniciado:'Pedido iniciado · pagamento pendente',pagamento_aprovado:'Pagamento aprovado',pagamento_recusado:'Pagamento recusado',pedido_cancelado:'Pedido cancelado',pagamento_reembolsado:'Pagamento reembolsado',falha_checkout:'Falha ao iniciar pagamento',pagamento_indisponivel:'Pagamento indisponível'};
    const setup=!configured?`<div class="admin-tip telegram-setup"><strong>Conectar @chatCRdev_bot</strong><p>Insira o token do bot diretamente aqui. Ele será protegido no servidor e nunca será mostrado novamente. Depois, abra o link de vinculação no Telegram da conta que receberá os avisos e toque em Iniciar.</p>${setupReady?'<form id="telegram-setup-form"><label>Token do bot<input type="password" name="bot_token" autocomplete="off" required placeholder="Token fornecido pelo BotFather"></label><button type="submit">Gerar link de vinculação</button></form><div id="telegram-link"></div><button type="button" id="telegram-confirm" hidden>Já iniciei o bot · Confirmar conexão</button>':'<p>A proteção do bot está sendo preparada na hospedagem.</p>'}</div>`:'';
    box.innerHTML=section('Alertas no Telegram',`${items.length} eventos recentes`) + `<div class="admin-tip"><strong>Bot do Telegram: ${configured?'conectado':botUsername?'aguardando vinculação':'aguardando conexão'}</strong><p>${configured?'Os avisos são enviados ao chat configurado quando o pedido muda de situação.':'Os eventos ficam registrados aqui até a conexão estar ativa.'}</p>${configured?'<button type="button" id="test-telegram">Enviar mensagem de teste</button>':''}${configured&&pending?'<button type="button" id="retry-telegram">Reenviar pendentes ('+pending+')</button>':''}</div>` + setup + (items.length?`<div class="admin-grid">${items.map(item=>{const d=item.details||{},phone=String(d.customer_whatsapp||'').replace(/\D/g,'');return `<article class="admin-card"><div class="admin-order-head"><h3>${esc(events[item.event]||item.event)}</h3><span class="admin-status">${esc(item.delivery_status==='accepted'?'Aceito pelo Telegram':item.delivery_status==='failed'?'Envio falhou':'Aguardando envio')}</span></div><p><strong>${esc(d.customer_name)}</strong> · ${phone?`<a href="https://wa.me/${phone}" target="_blank" rel="noopener noreferrer">${esc(phone)}</a>`:'WhatsApp não informado'}</p><p>${date(item.created_at)} · Pedido ${esc(item.order_id?.slice(0,12)||'')} · Total <strong>${money(Number(d.total_cents||0))}</strong></p><ul class="order-items">${(d.items||[]).map(p=>`<li>${esc(p.quantity)} × ${esc(p.title)}</li>`).join('')}</ul></article>`}).join('')}</div>`:'<div class="admin-empty">Ainda não há eventos de compra registrados para o Telegram.</div>') + '<p class="admin-feedback" id="admin-feedback" role="status"></p>';
    const testButton=box.querySelector('#test-telegram');
    if(testButton) testButton.onclick=async()=>{testButton.disabled=true;try{await api('/api/admin/telegram/test','POST',{});box.querySelector('#admin-feedback').textContent='Mensagem de teste enviada. Confira o @chatCRdev_bot.';}catch(error){box.querySelector('#admin-feedback').textContent=error.message;}finally{testButton.disabled=false;}};
    const setupForm=box.querySelector('#telegram-setup-form');
    if(setupForm) setupForm.onsubmit=async event=>{event.preventDefault();const button=setupForm.querySelector('button'),input=setupForm.elements.namedItem('bot_token');button.disabled=true;try{const result=await api('/api/admin/telegram/setup','POST',{bot_token:input.value});input.value='';box.querySelector('#telegram-link').innerHTML=`<p><a href="${esc(result.start_url)}" target="_blank" rel="noopener noreferrer">Abrir @${esc(result.bot_username)} no Telegram →</a></p><p>O link expira em 20 minutos.</p>`;box.querySelector('#telegram-confirm').hidden=false;box.querySelector('#admin-feedback').textContent='Abra o link na conta que receberá os alertas e toque em Iniciar.';}catch(error){box.querySelector('#admin-feedback').textContent=error.message;}finally{button.disabled=false;}};
    const confirmButton=box.querySelector('#telegram-confirm');
    if(confirmButton) confirmButton.onclick=async()=>{confirmButton.disabled=true;try{await api('/api/admin/telegram/confirm','POST',{});await telegram();box.querySelector('#admin-feedback').textContent='Conexão confirmada. Confira a mensagem de teste no Telegram.';}catch(error){box.querySelector('#admin-feedback').textContent=error.message;confirmButton.disabled=false;}};
    const retry=box.querySelector('#retry-telegram');
    if(retry) retry.onclick=async()=>{retry.disabled=true;try{const result=await api('/api/admin/telegram/retry','POST',{});await telegram();box.querySelector('#admin-feedback').textContent=`${result.processed} evento(s) processado(s).`;}catch(error){box.querySelector('#admin-feedback').textContent=error.message;retry.disabled=false;}};
  }
  async function payment() {
    const status=await api('/api/admin/payment-status');
    const checks={token:'Access Token do Mercado Pago',webhook_secret:'Assinatura do Webhook',public_url:'Domínio HTTPS',shipping:'Frete grátis',catalog:'Catálogo aprovado',enabled:'Checkout habilitado'};
    box.innerHTML=section('Mercado Pago','Acompanhe o que falta para liberar pagamentos reais.')+`<div class="admin-card"><ul class="admin-payment-list">${Object.entries(checks).map(([key,label])=>`<li><span>${label}</span><strong class="${status[key]?'ready':'pending'}">${status[key]?'Configurado':'Pendente'}</strong></li>`).join('')}</ul><p>Cartão, Pix e boleto serão apresentados no Checkout Pro conforme a conta Mercado Pago. Tokens e chaves ficam protegidos no servidor.</p></div>`;
  }
  async function load(tab) {
    selectTab(tab);box.textContent='Carregando...';
    try {await ({overview,requests,users,reviews,orders,fulfillment,alerts,telegram,payment}[tab]||overview)();}
    catch(error) {box.innerHTML=`<div class="admin-empty" role="alert">${esc(error.message)}</div>`;}
  }
  tabs.forEach(button=>button.onclick=()=>load(button.dataset.tab));
  api('/api/me').then(data=>{if(data.user?.role!=='administrador'||data.user.approval_status!=='aprovado'){location.href='../conta/index.html';return}csrf=data.csrf;refreshCount().then(()=>load('overview')).catch(error=>box.textContent=error.message)}).catch(error=>box.textContent=error.message);
})();
