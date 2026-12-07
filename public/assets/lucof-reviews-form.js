(() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const ready = async () => {
    const host = document.querySelector('#review-form-host');
    const track = document.querySelector('#reviews-carousel');
    if (!host || !track) return false;
    const [meResponse, productsResponse, kitsResponse, reviewsResponse] = await Promise.all([
      fetch('/api/me', {credentials:'same-origin',cache:'no-store'}),
      fetch('/catalog-products.json', {cache:'force-cache'}),
      fetch('/kits.json', {cache:'force-cache'}),
      fetch('/api/reviews', {cache:'no-store'})
    ]);
    const me = await meResponse.json();
    const products = [...await productsResponse.json(),...await kitsResponse.json()];
    if (reviewsResponse.ok) {
      const data = await reviewsResponse.json();
      for (const review of data.reviews || []) {
        const rating = Math.max(1, Math.min(5, Number(review.rating) || 1));
        const date = new Date(Number(review.created_at) * 1000).toLocaleDateString('pt-BR');
        track.insertAdjacentHTML('beforeend', `<figure class="review-card"><div class="review-card-body"><div class="review-stars" aria-label="${rating} de 5 estrelas">${'★'.repeat(rating)}${'☆'.repeat(5-rating)}</div><blockquote>“${esc(review.comment)}”</blockquote><figcaption><strong>${esc(review.product_title)}</strong><span>${esc(review.name)} · ${date}</span></figcaption></div></figure>`);
      }
      track.dispatchEvent(new Event('lucof-reviews-updated'));
    }
    if (!me.user || me.user.approval_status !== 'aprovado') {
      host.innerHTML = '<p>Entre na sua conta para avaliar um produto.</p><a class="review-login" href="conta/index.html">Entrar ou cadastrar →</a>';
      return true;
    }
    const options = products.map(product => `<option value="${esc(product.slug)}">${esc(product.title)}</option>`).join('');
    host.innerHTML = `<form id="customer-review-form"><label>Produto<select name="product_slug" required><option value="">Selecione um produto</option>${options}</select></label><label>Nota<select name="rating" required><option value="">Selecione a nota</option>${[5,4,3,2,1].map(n => `<option value="${n}">${n} ${n===1?'estrela':'estrelas'}</option>`).join('')}</select></label><label class="review-comment-field">Sua avaliação<textarea name="comment" minlength="15" maxlength="1200" rows="4" required placeholder="Como foi sua experiência com o produto?"></textarea></label><button type="submit">Enviar avaliação</button><p id="review-feedback" role="status" aria-live="polite"></p></form>`;
    const form = host.querySelector('form');
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const button = form.querySelector('button'), feedback = form.querySelector('#review-feedback');
      button.disabled = true;
      feedback.textContent = 'Enviando...';
      try {
        const response = await fetch('/api/reviews', {method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':me.csrf},body:JSON.stringify(Object.fromEntries(new FormData(form)))});
        const result = await response.json();
        if (!response.ok) throw Error(result.error || 'Não foi possível enviar sua avaliação.');
        form.reset();
        feedback.textContent = result.message;
      } catch (error) { feedback.textContent = error.message; }
      finally { button.disabled = false; }
    });
    return true;
  };
  const observer = new MutationObserver(async () => {
    if (!document.querySelector('#review-form-host')) return;
    observer.disconnect();
    try { await ready(); }
    catch { document.querySelector('#review-form-host').textContent = 'Não foi possível abrir o formulário agora.'; }
  });
  observer.observe(document.documentElement, {childList:true,subtree:true});
})();
