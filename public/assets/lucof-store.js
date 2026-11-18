/* Local navigation and cart preview for the public Lucof mirror. */
(() => {
  const root = new URL(document.currentScript.src).pathname.replace(/assets\/lucof-store\.js$/, '');
  const cartKey = 'lucof-preview-cart-v1';
  const cartUrl = root + 'cart/index.html';
  const productMatch = location.pathname.match(/\/products\/([^/]+)\/index\.html$/);
  const readCart = () => { try { return JSON.parse(localStorage.getItem(cartKey)) || {}; } catch { return {}; } };
  const notice = message => { const n=document.createElement('div');n.className='lucof-notice';n.textContent=message;document.body.append(n);setTimeout(()=>n.remove(),3500); };
  const add = (slug, qty) => { const cart=readCart();cart[slug]=(cart[slug]||0)+qty;localStorage.setItem(cartKey,JSON.stringify(cart));location.href=cartUrl; };

  window.addEventListener('submit', e => {
    const form=e.target;
    if (form.matches('form.product-form,form[action="/cart/add"]') && productMatch) {
      e.preventDefault();e.stopImmediatePropagation();
      add(productMatch[1],Math.max(1,Math.min(99,parseInt(form.querySelector('[name="quantity"]')?.value||'1',10)||1)));
    }
  },true);
  window.addEventListener('click',e => {
    const target=e.target.closest('button');
    if(!target || !/comprar/i.test(target.textContent||'') || target.closest('form.product-form')) return;
    const card=target.closest('.product-item,.product-card,.product-list__inner,.grid__cell');
    const link=card?.querySelector('a[href*="/products/"]');
    if(link){e.preventDefault();e.stopImmediatePropagation();location.href=link.href;}
  },true);
  document.querySelectorAll('a[href*="alwaysfit.com.br/cart"],a[href="/cart"]').forEach(a=>a.href=cartUrl);
  document.querySelectorAll('a[href*="customer_authentication"],a[href^="/account"]').forEach(a=>a.remove());
  document.querySelectorAll('form[action="/search"]').forEach(f=>{f.action=root+'search/index.html';f.method='get';});
  document.querySelectorAll('form[action="/contact#footer-newsletter"]').forEach(f=>f.remove());
  document.querySelectorAll('bevean-popup').forEach(e=>e.remove());
})();
