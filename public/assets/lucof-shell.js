(() => {
  const root = new URL(document.currentScript.src).pathname.replace(/assets\/lucof-shell\.js$/, '');
  const home = root + 'index.html';
  const header = document.querySelector('header.site-header, header.top');
  if (header) {
    header.insertAdjacentHTML('afterend', `<nav class="store-nav" aria-label="Explorar a loja"><div class="store-nav-inner"><a href="${home}#mais-vendidos">Destaques</a><a href="${home}#kits">Kits</a><a href="${home}#categorias">Categorias</a><a href="${root}catalogo/index.html">Todos os produtos</a><a href="${home}#avaliacoes">Avaliações</a></div></nav>`);
  }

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

  const footer = document.querySelector('footer.footer');
  if (!footer) return;
  footer.className = 'lucof-footer';
  footer.innerHTML = `<div class="lucof-footer-inner"><div class="lucof-footer-brand"><a href="${home}" aria-label="Lucof, voltar ao início"><img src="${root}assets/lucof-logo-anexo.png" alt="Lucof"></a><p>Suplementos para acompanhar sua rotina, com produtos Lucof e Lucovita.</p><span>Lucof Suplementos · CNPJ 63.160.079/0001-38 · Goiânia - GO</span></div><div class="lucof-footer-column"><h2>Explore</h2><a href="${root}catalogo/index.html">Todos os produtos</a><a href="${home}#mais-vendidos">Destaques</a><a href="${home}#kits">Kits</a><a href="${home}#categorias">Categorias</a><a href="${home}#avaliacoes">Avaliações</a></div><div class="lucof-footer-column"><h2>Sua conta e políticas</h2><a href="${root}conta/index.html">Entrar ou cadastrar</a><a href="${root}conta/index.html">Meus pedidos e rastreio</a><a href="${root}cart/index.html">Meu carrinho</a><a href="${root}institucional/trocas-e-devolucoes.html">Trocas e devoluções</a><a href="${root}institucional/privacidade.html">Política de privacidade (LGPD)</a><a href="${root}institucional/termos.html">Termos de uso</a></div><div class="lucof-footer-column"><h2>Contato</h2><a href="${whatsapp}" target="_blank" rel="noopener noreferrer">WhatsApp: (11) 97627-3100</a><a href="mailto:correo.lucof@gmail.com">correo.lucof@gmail.com</a><a href="https://www.instagram.com/lucof.oficial/" target="_blank" rel="noopener noreferrer">Instagram: @lucof.oficial</a><a href="${home}#faq">Dúvidas frequentes</a><p>Frete grátis nos pedidos da loja.</p><p>Pagamento no ambiente seguro do Mercado Pago.</p></div></div><div class="lucof-footer-bottom"><span>© 2026 Lucof Suplementos · CNPJ 63.160.079/0001-38 · Goiânia - GO</span><span>Pix · Cartão · Boleto</span></div>`;
})();
