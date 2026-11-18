/* Account entry point, shared by the mirrored storefront pages. */
(() => {
  const script = document.currentScript;
  const root = new URL(script.src).pathname.replace(/assets\/lucof-auth\.js$/, '');
  const accountUrl = root + 'conta/index.html';
  fetch(root + 'api/me', {credentials:'same-origin', cache:'no-store'})
    .then(r => r.ok ? r.json() : Promise.reject())
    .then(({user}) => {
      document.documentElement.dataset.lucofRole = user?.role || 'visitante';
      const header = document.querySelector('header');
      if (!header || header.querySelector('.lucof-account-link')) return;
      const link = document.createElement('a');
      link.className = 'lucof-account-link';
      link.href = accountUrl;
      const roleLabel = {cliente:'Cliente',revendedor:'Revendedor Base',revendedor_base:'Revendedor Base',revendedor_premium:'Revendedor Premium',administrador:'Administrador'}[user?.role] || 'Cliente';
      link.textContent = user ? `Olá, ${user.name.split(' ')[0]} · ${user.approval_status === 'pendente' ? 'Aguardando aprovação' : roleLabel}` : 'Entrar / Cadastrar';
      const actions = header.querySelector('.header__action-list,.top-inner,.header__inner,.header-inner') || header;
      actions.append(link);
      if (user && location.pathname === root + 'index.html') {
        const hero = document.querySelector('.lucof-hero');
        if (hero) {
          const panel = document.createElement('section');
          panel.className = 'lucof-role-panel';
          const message = document.createElement('span');
          message.textContent = {
            cliente: `Olá, ${user.name.split(' ')[0]}! Explore sua seleção Lucof.`,
            revendedor: `Olá, ${user.name.split(' ')[0]}! Seu acesso de revendedor está ativo.`,
            revendedor_base: `Olá, ${user.name.split(' ')[0]}! Seu acesso de Revendedor Base está ativo.`,
            revendedor_premium: `Olá, ${user.name.split(' ')[0]}! Seu acesso de Revendedor Premium está ativo.`,
            administrador: `Olá, ${user.name.split(' ')[0]}! Gerencie os usuários da loja.`
          }[user.role];
          if (user.approval_status === 'pendente') message.textContent = 'Seu cadastro aguarda aprovação do administrador.';
          const action = document.createElement('a');
          action.href = accountUrl;
          action.textContent = user.role === 'administrador' ? 'Gerenciar usuários' : 'Minha área';
          panel.append(message, action);
          hero.after(panel);
        }
      }
    })
    .catch(() => {});
})();
