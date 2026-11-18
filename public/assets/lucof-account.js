(() => {
  const app = document.querySelector('#account-app');
  let current = null, csrf = null, mode = 'login';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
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
  function render() {
    if (!current) return renderAuth();
    document.documentElement.dataset.lucofRole = current.role;
    const label = {cliente:'Cliente',revendedor:'Revendedor Base',revendedor_base:'Revendedor Base',revendedor_premium:'Revendedor Premium',administrador:'Administrador'}[current.role] || 'Cliente';
    let feature = '<p>Acompanhe seus dados de acesso e explore o catálogo da Lucof.</p>';
    if (current.approval_status === 'pendente') feature = `<p class="account-pending">Seu pedido de cadastro como ${current.requested_role === 'administrador' ? 'Administrador' : 'Revendedor'} está aguardando análise. O painel, o endereço e a conclusão de compras ficam disponíveis depois da aprovação.</p>`;
    else if (current.approval_status === 'recusado') feature = '<p class="account-pending">Sua solicitação não foi aprovada. Entre em contato com a loja para solicitar uma revisão.</p>';
    else if (current.role === 'revendedor' || current.role === 'revendedor_base') feature = '<p>Seu acesso de Revendedor Base está ativo.</p>';
    else if (current.role === 'revendedor_premium') feature = '<p>Seu acesso de Revendedor Premium está ativo.</p>';
    else if (current.role === 'administrador') feature = '<p>Gerencie solicitações, categorias, pedidos e pagamentos.</p><p><a class="primary" href="../admin/index.html">Abrir painel do administrador</a></p>';
    app.innerHTML = `<span class="role-badge">${current.approval_status === 'pendente' ? 'Aguardando aprovação' : current.approval_status === 'recusado' ? 'Solicitação recusada' : label}</span><section class="account-panel"><h2>Olá, ${esc(current.name)}</h2><p>E-mail: ${esc(current.email)}</p><form id="whatsapp-form"><label class="auth-field">WhatsApp (DDD + número)<input name="whatsapp" type="tel" inputmode="numeric" autocomplete="tel-national" required maxlength="20" placeholder="11999999999" value="${esc(current.whatsapp || '')}"></label><button class="primary" type="submit">Salvar WhatsApp</button><p id="whatsapp-message" role="status"></p></form>${feature}<div class="account-actions"><a href="../catalogo/index.html">Ver produtos</a><button id="logout">Sair da conta</button></div></section>`;
    app.querySelector('#whatsapp-form').onsubmit = async event => {event.preventDefault();const form=event.currentTarget,button=form.querySelector('button');button.disabled=true;try{const result=await request('/api/me/whatsapp','PATCH',{whatsapp:form.elements.namedItem('whatsapp').value});current.whatsapp=result.whatsapp;form.querySelector('#whatsapp-message').textContent='WhatsApp salvo.';}catch(error){form.querySelector('#whatsapp-message').textContent=error.message;}finally{button.disabled=false;}};
    app.querySelector('#logout').onclick = async () => {try {await request('/api/logout','POST');current=null;csrf=null;render();}catch(e){alert(e.message)}};
  }
  function renderAuth() {
    app.innerHTML = `<div class="auth-card"><div class="auth-tabs"><button id="show-login" class="${mode==='login'?'active':''}" type="button">Entrar</button><button id="show-register" class="${mode==='register'?'active':''}" type="button">Criar conta</button></div><form id="auth-form"><label class="auth-field" id="name-row" ${mode==='login'?'hidden':''}>Nome completo<input name="name" autocomplete="name" minlength="2" maxlength="100" ${mode==='register'?'required':''}></label><label class="auth-field" id="account-type-row" ${mode==='login'?'hidden':''}>Tipo de cadastro<select name="account_type" ${mode==='register'?'required':''}><option value="cliente">Cliente</option><option value="revendedor">Revendedor — sujeito à aprovação</option><option value="administrador">Administrador — sujeito à aprovação</option></select></label><label class="auth-field">E-mail<input name="email" type="email" autocomplete="email" required maxlength="254"></label><label class="auth-field" id="whatsapp-row" ${mode==='login'?'hidden':''}>WhatsApp (DDD + número)<input name="whatsapp" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="11999999999" maxlength="20" ${mode==='register'?'required':''}></label><label class="auth-field">Senha<input name="password" type="password" autocomplete="${mode==='login'?'current-password':'new-password'}" required minlength="${mode==='login'?'1':'12'}" maxlength="128"></label><p class="muted" id="password-hint" ${mode==='login'?'hidden':''}>Use pelo menos 12 caracteres. Seu WhatsApp será usado para contato sobre pedidos. O administrador analisará solicitações de Revendedor e Administrador e definirá a categoria do revendedor.</p><p class="auth-message" id="auth-message" role="alert"></p><button class="primary" type="submit">${mode==='login'?'Entrar':'Cadastrar'}</button></form></div>`;
    app.querySelector('#show-login').onclick = () => {mode='login';renderAuth()};
    app.querySelector('#show-register').onclick = () => {mode='register';renderAuth()};
    app.querySelector('#auth-form').onsubmit = async event => {
      event.preventDefault();const form=event.currentTarget;const button=form.querySelector('button[type=submit]');button.disabled=true;
      try {const data=Object.fromEntries(new FormData(form));const result=await request(mode==='login'?'/api/login':'/api/register','POST',data);current=result.user;csrf=result.csrf;if(current.approval_status === 'aprovado' && new URLSearchParams(location.search).get('next')==='cart'){location.href='../cart/index.html';return}render();}
      catch(e){form.querySelector('#auth-message').textContent=e.message;button.disabled=false;}
    };
  }
  async function loadUsers() {
    const box = app.querySelector('#admin-users');
    try {
      const {users} = await request('/api/admin/users');
      box.innerHTML = `<div class="table-wrap"><table class="users-table"><thead><tr><th>Nome</th><th>E-mail</th><th>Categoria</th><th></th></tr></thead><tbody>${users.map(u=>`<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td><select data-id="${u.id}"><option value="cliente" ${u.role==='cliente'?'selected':''}>Cliente</option><option value="revendedor" ${u.role==='revendedor'?'selected':''}>Revendedor</option><option value="administrador" ${u.role==='administrador'?'selected':''}>Administrador</option></select></td><td><button data-save="${u.id}">Salvar</button></td></tr>`).join('')}</tbody></table></div><p class="auth-message" id="admin-message" role="alert"></p>`;
      box.querySelectorAll('[data-save]').forEach(button => button.onclick = async () => {
        const id=Number(button.dataset.save), role=box.querySelector(`select[data-id="${id}"]`).value;
        button.disabled=true;
        try {await request('/api/admin/users/role','PATCH',{user_id:id,role});box.querySelector('#admin-message').textContent='Categoria atualizada. A sessão anterior desse usuário foi encerrada.';if(id===current.id){await refresh();return}await loadUsers();}
        catch(e){box.querySelector('#admin-message').textContent=e.message;button.disabled=false}
      });
    } catch(e) {box.textContent=e.message}
  }
  refresh();
})();
