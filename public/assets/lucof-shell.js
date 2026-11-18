(() => {
  const root = new URL(document.currentScript.src).pathname.replace(/assets\/lucof-shell\.js$/, '');
  const home = root + 'index.html';
  const header = document.querySelector('header.site-header, header.top');
  if (header) {
    header.insertAdjacentHTML('afterend', `<nav class="store-nav" aria-label="Explorar a loja"><div class="store-nav-inner"><a href="${home}#mais-vendidos">Destaques</a><a href="${home}#kits">Kits</a><a href="${home}#categorias">Categorias</a><a href="${root}catalogo/index.html">Todos os produtos</a><a href="${home}#avaliacoes">Avaliações</a></div></nav>`);
  }

  const footer = document.querySelector('footer.footer');
  if (!footer) return;
  footer.className = 'lucof-footer';
  footer.innerHTML = `<div class="lucof-footer-inner"><div class="lucof-footer-brand"><a href="${home}" aria-label="Lucof, voltar ao início"><img src="${root}assets/lucof-logo-anexo.png" alt="Lucof"></a><p>Suplementos para acompanhar sua rotina, com produtos Lucof e Lucovita.</p><span>Encontre o que combina com você.</span></div><div class="lucof-footer-column"><h2>Explore</h2><a href="${root}catalogo/index.html">Todos os produtos</a><a href="${home}#mais-vendidos">Destaques</a><a href="${home}#kits">Kits</a><a href="${home}#categorias">Categorias</a><a href="${home}#avaliacoes">Avaliações</a></div><div class="lucof-footer-column"><h2>Sua conta</h2><a href="${root}conta/index.html">Entrar ou cadastrar</a><a href="${root}conta/index.html">Minha conta e pedidos</a><a href="${root}cart/index.html">Meu carrinho</a></div><div class="lucof-footer-column"><h2>Informações</h2><a href="${home}#faq">Como comprar</a><a href="${home}#faq">Pagamentos e entrega</a><p>Frete grátis nos pedidos da loja.</p><p>Pagamento no ambiente seguro do Mercado Pago.</p></div></div><div class="lucof-footer-bottom"><span>© 2026 Lucof. Todos os direitos reservados.</span><span>Pix · Cartão · Boleto</span></div>`;
})();
