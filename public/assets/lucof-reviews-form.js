(() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const MAX_IMAGES = 3;
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
  const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
  const renderReviewMedia = media => {
    if (!Array.isArray(media) || !media.length) return '';
    const video = media.find(item => item.kind === 'video');
    const images = media.filter(item => item.kind === 'image');
    let html = '';
    if (video) {
      html += `<div class="review-media-stage"><video controls playsinline preload="metadata" src="${esc(video.url)}">Seu navegador não suporta vídeo.</video></div>`;
    } else if (images.length === 1) {
      html += `<div class="review-photo-link"><img class="review-photo" src="${esc(images[0].url)}" alt="Foto enviada por cliente" loading="lazy"></div>`;
    }
    if (images.length > (video ? 0 : 1)) {
      html += `<div class="review-photo-strip">${images.map(img => `<a href="${esc(img.url)}" target="_blank" rel="noopener noreferrer"><img src="${esc(img.url)}" alt="Foto enviada por cliente" loading="lazy"></a>`).join('')}</div>`;
    }
    return html;
  };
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
        track.insertAdjacentHTML('beforeend', `<figure class="review-card">${renderReviewMedia(review.media)}<div class="review-card-body"><div class="review-stars" aria-label="${rating} de 5 estrelas">${'★'.repeat(rating)}${'☆'.repeat(5-rating)}</div><blockquote>“${esc(review.comment)}”</blockquote><figcaption><strong>${esc(review.product_title)}</strong><span>${esc(review.name)} · ${date}</span></figcaption></div></figure>`);
      }
      track.dispatchEvent(new Event('lucof-reviews-updated'));
    }
    if (!me.user || me.user.approval_status !== 'aprovado') {
      host.innerHTML = '<p>Entre na sua conta para avaliar um produto.</p><a class="review-login" href="conta/index.html">Entrar ou cadastrar →</a>';
      return true;
    }
    const options = products.map(product => `<option value="${esc(product.slug)}">${esc(product.title)}</option>`).join('');
    host.innerHTML = `<form id="customer-review-form"><label>Produto<select name="product_slug" required><option value="">Selecione um produto</option>${options}</select></label><label>Nota<select name="rating" required><option value="">Selecione a nota</option>${[5,4,3,2,1].map(n => `<option value="${n}">${n} ${n===1?'estrela':'estrelas'}</option>`).join('')}</select></label><label class="review-comment-field">Sua avaliação<textarea name="comment" minlength="15" maxlength="1200" rows="4" required placeholder="Como foi sua experiência com o produto?"></textarea></label><div class="review-media-fields"><label class="review-file-picker"><span>Adicionar fotos <small>(opcional · até 3 imagens, máx. 5 MB cada)</small></span><input type="file" id="review-images-input" name="images" accept="image/jpeg,image/png,image/webp" multiple></label><label class="review-file-picker"><span>Adicionar vídeo <small>(opcional · até 1 vídeo MP4/WebM/MOV, máx. 25 MB)</small></span><input type="file" id="review-video-input" name="video" accept="video/mp4,video/webm,video/quicktime"></label><div id="review-media-preview" class="review-media-preview" hidden></div></div><button type="submit">Enviar avaliação</button><p id="review-feedback" role="status" aria-live="polite"></p></form>`;
    const form = host.querySelector('form');
    const imagesInput = form.querySelector('#review-images-input');
    const videoInput = form.querySelector('#review-video-input');
    const preview = form.querySelector('#review-media-preview');
    const feedback = form.querySelector('#review-feedback');
    let selectedImages = [];
    let selectedVideo = null;
    let previewUrls = [];
    const renderPreview = () => {
      previewUrls.forEach(url => URL.revokeObjectURL(url));
      previewUrls = [];
      if (!selectedImages.length && !selectedVideo) {
        preview.hidden = true;
        preview.innerHTML = '';
        return;
      }
      preview.hidden = false;
      const cards = [];
      selectedImages.forEach((file, index) => {
        const url = URL.createObjectURL(file);
        previewUrls.push(url);
        cards.push(`<div class="review-preview-item"><img src="${url}" alt="${esc(file.name)}"><button type="button" data-remove-image="${index}" aria-label="Remover imagem">×</button></div>`);
      });
      if (selectedVideo) {
        const url = URL.createObjectURL(selectedVideo);
        previewUrls.push(url);
        cards.push(`<div class="review-preview-item is-video"><video src="${url}" muted playsinline></video><span>Vídeo</span><button type="button" data-remove-video="1" aria-label="Remover vídeo">×</button></div>`);
      }
      preview.innerHTML = cards.join('');
      preview.querySelectorAll('[data-remove-image]').forEach(btn => btn.addEventListener('click', () => {
        selectedImages.splice(Number(btn.dataset.removeImage), 1);
        imagesInput.value = '';
        renderPreview();
      }));
      preview.querySelector('[data-remove-video]')?.addEventListener('click', () => {
        selectedVideo = null;
        videoInput.value = '';
        renderPreview();
      });
    };
    imagesInput.addEventListener('change', () => {
      feedback.textContent = '';
      for (const file of Array.from(imagesInput.files || [])) {
        if (selectedImages.length >= MAX_IMAGES) {
          feedback.textContent = `Você pode adicionar no máximo ${MAX_IMAGES} imagens.`;
          break;
        }
        if (file.size > MAX_IMAGE_BYTES) {
          feedback.textContent = `A imagem "${file.name}" ultrapassa 5 MB.`;
          continue;
        }
        selectedImages.push(file);
      }
      imagesInput.value = '';
      renderPreview();
    });
    videoInput.addEventListener('change', () => {
      feedback.textContent = '';
      const file = videoInput.files?.[0];
      if (!file) return;
      if (file.size > MAX_VIDEO_BYTES) {
        feedback.textContent = 'O vídeo deve ter no máximo 25 MB.';
        videoInput.value = '';
        return;
      }
      selectedVideo = file;
      videoInput.value = '';
      renderPreview();
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      feedback.textContent = selectedImages.length || selectedVideo ? 'Enviando avaliação e mídias...' : 'Enviando...';
      try {
        const payload = new FormData();
        payload.set('product_slug', form.elements.product_slug.value);
        payload.set('rating', form.elements.rating.value);
        payload.set('comment', form.elements.comment.value);
        selectedImages.forEach(file => payload.append('images', file));
        if (selectedVideo) payload.append('video', selectedVideo);
        const response = await fetch('/api/reviews', {method:'POST',credentials:'same-origin',headers:{'X-CSRF-Token':me.csrf},body:payload});
        const result = await response.json();
        if (!response.ok) throw Error(result.error || 'Não foi possível enviar sua avaliação.');
        form.reset();
        selectedImages = [];
        selectedVideo = null;
        renderPreview();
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
