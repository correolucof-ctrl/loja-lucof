(() => {
const root='../', key='lucof-preview-cart-v1';
const money=c=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(c/100);
const savingsLabel=(original,current)=>original>current?`<span class="savings-badge">Economize ${money(original-current)}</span>`:'';
const isLooseEligible=p=>Boolean(p&&p.pack_units===1&&!String(p.slug||'').startsWith('kit-'));
function calculateCartPricing(items){
  let rawSubtotalCents=0, originalSubtotalCents=0;
  const loosePrices=[];
  for(const {p,qty} of items){
    rawSubtotalCents+=p.price_cents*qty;
    const orig=Math.max(p.original_price_cents||p.price_cents,p.price_cents);
    originalSubtotalCents+=orig*qty;
    if(isLooseEligible(p)){for(let i=0;i<qty;i++)loosePrices.push(p.price_cents);}
  }
  loosePrices.sort((a,b)=>a-b);
  const looseCount=loosePrices.length;
  const trioCount=Math.floor(looseCount/3);
  const remainder=looseCount%3;
  const pairCount=remainder===2?1:0;
  let progressiveDiscountCents=0;
  for(let t=0;t<trioCount;t++){
    const sum=loosePrices[t*3]+loosePrices[t*3+1]+loosePrices[t*3+2];
    progressiveDiscountCents+=sum-Math.round(sum*0.8);
  }
  if(pairCount===1){
    const start=trioCount*3;
    const sum=loosePrices[start]+loosePrices[start+1];
    progressiveDiscountCents+=sum-Math.round(sum*0.9);
  }
  const totalCents=rawSubtotalCents-progressiveDiscountCents;
  const totalSavingsCents=Math.max(0,originalSubtotalCents-totalCents);
  return {rawSubtotalCents,originalSubtotalCents,progressiveDiscountCents,totalCents,totalSavingsCents,looseCount,trioCount,pairCount,remainder};
}
function promoBannerHtml(pricing){
  const {looseCount,remainder}=pricing;
  let title='', text='', active=false;
  if(looseCount===0){
    title='Desconto exclusivo nos seus kits';
    text='Seus kits já estão com desconto aplicado. Você também pode adicionar produtos avulsos e ganhar 10% OFF em 2 ou 20% OFF em 3 unidades (pode misturar!).';
    active=true;
  }else if(looseCount===1){
    title='Ganhe até 20% OFF misturando produtos';
    text='Falta 1 item para ganhar 10% OFF ou 2 itens para ganhar 20% OFF no pedido.';
  }else if(looseCount===2){
    title='Você ganhou 10% OFF!';
    text='Adicione mais 1 item (igual ou diferente) e suba seu desconto para 20% OFF.';
    active=true;
  }else if(remainder===0){
    title='Você ganhou 20% OFF no pedido!';
    text='Desconto máximo de 20% aplicado nos seus produtos avulsos.';
    active=true;
  }else if(remainder===1){
    title='Você já garantiu 20% OFF!';
    text='Adicione mais 1 item para ganhar +10% OFF (ou 2 itens para +20% OFF) nos itens adicionais.';
    active=true;
  }else{
    title='Você já garantiu 20% OFF + 10% OFF!';
    text='Adicione mais 1 item para completar mais um trio com 20% OFF.';
    active=true;
  }
  const showAddLink=looseCount===0||remainder!==0;
  return `<div class="cart-promo-banner${active?' is-active':''}" role="status"><div><strong>${title}</strong><p>${text}</p></div>${showAddLink?'<a class="cart-promo-link" href="../catalogo/index.html">Adicionar produtos →</a>':''}</div>`;
}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const getCart=()=>{try{return JSON.parse(localStorage.getItem(key))||{}}catch{return {}}};
const saveCart=c=>{localStorage.setItem(key,JSON.stringify(c));window.dispatchEvent(new Event('lucof-cart-updated'));render()};
let catalog=[];
let addresses=[], session=null, lastOrder='', paymentAvailable=false;
const list=document.querySelector('#content');
const isCart=location.pathname.includes('/cart/');
async function loadAccount(){if(!isCart)return;try{const [account,payment]=await Promise.all([fetch('/api/me',{credentials:'same-origin',cache:'no-store'}).then(r=>r.json()),fetch('/api/payment-status',{cache:'no-store'}).then(r=>r.json())]);session=account;paymentAvailable=payment.available===true;if(session.user){const r=await fetch('/api/addresses',{credentials:'same-origin',cache:'no-store'});if(r.ok)addresses=(await r.json()).addresses}}catch{}render()}
function render(){
  const cart=getCart();document.querySelector('#count').textContent=Object.entries(cart).reduce((a,[slug,qty])=>a+(catalog.some(p=>p.slug===slug)?Number(qty)||0:0),0);
  if(location.pathname.includes('/search/')){
    const q=new URLSearchParams(location.search).get('q')||'';
    document.querySelector('#query').value=q;
    document.querySelector('#title').textContent=q?`Busca por “${q}”`:'Buscar produtos';
    const terms=q.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    const singleProducts=catalog.filter(p=>p.pack_units===1&&!p.slug.startsWith('kit-'));
    const results=q?singleProducts.filter(p=>p.title.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes(terms)):singleProducts;
    list.innerHTML=results.length?`<p class="muted">${results.length} produtos encontrados</p><div class="grid">${results.map(p=>`<article class="card"><a href="${esc(root+p.url.slice(1))}"><span class="search-photo"><img class="photo-front" src="${esc(root+p.image.slice(1))}" alt="${esc(p.title)}"></span><h2>${esc(p.title)}</h2></a><p class="price"><span class="old-price">${money(p.original_price_cents)}</span><strong class="black-current-price">${money(p.price_cents)}</strong>${savingsLabel(p.original_price_cents,p.price_cents)}</p><a class="primary" href="${esc(root+p.url.slice(1))}">Ver produto</a></article>`).join('')}</div>`:'<div class="empty">Nenhum produto encontrado.</div>';
    list.querySelectorAll('.card .search-photo').forEach((photo,index)=>{
      if(results[index].original_price_cents <= results[index].price_cents) {photo.closest('.card').querySelector('.old-price')?.remove();photo.closest('.card').querySelector('.savings-badge')?.remove();}
      const alternate=results[index].alternate_image;
      if(!alternate)return;
      if(/^linear-gradient\(90deg,#[0-9a-f]{6},#[0-9a-f]{6}\)$/i.test(results[index].angle_background))photo.style.background=results[index].angle_background;
      const image=document.createElement('img');
      image.className='photo-angle';image.src=root+alternate.slice(1);
      image.alt='';image.setAttribute('aria-hidden','true');image.loading='lazy';
      photo.append(image);
    });
    return;
  }
  const items=Object.entries(cart).map(([slug,qty])=>({p:catalog.find(p=>p.slug===slug),qty})).filter(x=>x.p);
  if(!items.length){list.innerHTML='<div class="empty"><h2>Seu carrinho está vazio</h2><a href="../catalogo/index.html">Explorar produtos</a></div>';return}
  const pricing=calculateCartPricing(items);
  const hasAddresses=addresses.length>0;
  list.innerHTML=promoBannerHtml(pricing)+items.map(({p,qty})=>`<div class="cart-line"><a href="${esc(root+p.url.slice(1))}"><img src="${esc(root+p.image.slice(1))}" alt=""></a><a href="${esc(root+p.url.slice(1))}">${esc(p.title)}</a><label>Qtd. <input type="number" min="1" max="99" value="${qty}" data-qty="${esc(p.slug)}"></label><strong class="price"><span class="old-price">${money(p.original_price_cents*qty)}</span>${money(p.price_cents*qty)}${savingsLabel(p.original_price_cents*qty,p.price_cents*qty)}</strong><button class="remove" data-remove="${esc(p.slug)}">Remover</button></div>`).join('')+`<div class="summary"><span class="black-price-label">Resumo do pedido</span>${pricing.originalSubtotalCents>pricing.totalCents?`<p class="summary-original"><span>Valor sem promoção</span><span class="old-price">${money(pricing.originalSubtotalCents)}</span></p>`:''}<p><span>Subtotal</span><strong>${money(pricing.rawSubtotalCents)}</strong></p>${pricing.progressiveDiscountCents>0?`<p class="summary-discount"><span>Desconto progressivo</span><strong>−${money(pricing.progressiveDiscountCents)}</strong></p>`:''}<p><span>Frete</span><strong>Grátis</strong></p><p class="summary-total"><span>Total</span><strong>${money(pricing.totalCents)}</strong></p>${pricing.totalSavingsCents>0?`<div class="summary-savings">Você economiza <strong>${money(pricing.totalSavingsCents)}</strong></div>`:''}</div><section class="checkout-box"><h2>Endereço de entrega</h2>${!session?.user?'<p><a class="primary" href="../conta/index.html?next=cart">Entre na sua conta para confirmar o pedido</a></p>':session.user.approval_status!=='aprovado'?'<p>Seu cadastro aguarda análise do administrador. A conclusão de pedidos será liberada após a aprovação.</p>':`${hasAddresses?`<label>Endereços cadastrados<select id="address-select">${addresses.map((a,idx)=>`<option value="${a.id}" ${idx===0?'selected':''}>${esc(a.street)}, ${esc(a.number)} — ${esc(a.city)}/${esc(a.state)} (CEP ${esc(a.cep)})</option>`).join('')}</select></label>`:'<p class="checkout-empty-addr">Você ainda não tem um endereço salvo. Cadastre abaixo para finalizar sua compra:</p><select id="address-select" hidden><option value=""></option></select>'}<details${hasAddresses?'':' open'}><summary>${hasAddresses?'+ Cadastrar outro endereço':'Cadastrar endereço de entrega'}</summary><form id="address-form" class="address-grid"><label>Destinatário<input name="recipient" required maxlength="100" autocomplete="name" value="${esc(session.user.name||'')}"></label><label>CEP <small>(preenche automático)</small><input name="cep" required inputmode="numeric" pattern="[0-9]{5}-?[0-9]{3}" placeholder="74000000" autocomplete="postal-code"></label><label>Rua<input name="street" required maxlength="100" autocomplete="address-line1"></label><label>Número<input name="number" required maxlength="20"></label><label>Complemento<input name="complement" maxlength="100" placeholder="Apto, bloco, quadra..." autocomplete="address-line2"></label><label>Bairro<input name="neighborhood" required maxlength="100"></label><label>Cidade<input name="city" required maxlength="100" autocomplete="address-level2"></label><label>UF<input name="state" required maxlength="2" minlength="2" placeholder="GO" autocomplete="address-level1"></label><button class="primary" type="submit">Salvar endereço e usar neste pedido</button></form></details><p>Pagamento: cartão, Pix (QR Code ou copia e cola) e boleto na página segura do Mercado Pago, conforme as opções disponíveis na sua conta.</p>${paymentAvailable?'<button class="primary" id="checkout">Confirmar pedido</button>':'<p role="status">Pagamentos temporariamente indisponíveis. Você pode explorar os produtos e voltar em breve.</p>'}`}<p id="checkout-message" role="status"></p></section>`;
  list.querySelectorAll('.cart-line').forEach((line,index)=>{const product=items[index].p;if(product.original_price_cents <= product.price_cents)line.querySelector('.old-price')?.remove();if(product.items?.length)line.querySelector('a:nth-of-type(2)').textContent += ` · ${product.items.map(item=>`${item.quantity}× ${item.title}`).join(' + ')}`;});
  const addressSelect=list.querySelector('#address-select');
  if(addressSelect){
    const localCities=new Set(['goiania','aparecida de goiania','senador canedo','trindade','goianira','hidrolandia']);
    const normCity=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
    const deliveryNote=document.createElement('p');
    deliveryNote.className='cart-delivery-note';
    deliveryNote.style.cssText='margin:8px 0 0;padding:10px 12px;border-radius:10px;background:#e7f7ee;color:#13723a;font-size:13px;font-weight:700';
    const syncDeliveryNote=()=>{
      const a=addresses.find(x=>String(x.id)===String(addressSelect.value));
      if(!a){deliveryNote.hidden=true;return;}
      const isLocal=(normCity(a.state)==='go'||normCity(a.state)==='goias')&&localCities.has(normCity(a.city));
      deliveryNote.hidden=false;
      deliveryNote.textContent=isLocal
        ?'🛵 Entrega própria Lucof na Região Metropolitana de Goiânia · Frete Grátis'
        :'📦 Envio nacional com código de rastreio · Frete Grátis';
    };
    addressSelect.addEventListener('change',syncDeliveryNote);
    const fiscalField=document.createElement('label');
    fiscalField.innerHTML='CPF ou CNPJ para a nota fiscal<input id="tax-number" name="tax_number" required inputmode="numeric" autocomplete="off" maxlength="18" placeholder="Somente números">';
    const anchor=addressSelect.parentElement.tagName==='LABEL'?addressSelect.parentElement:addressSelect;
    anchor.after(deliveryNote,fiscalField);
    syncDeliveryNote();
  }
  const cartAddrForm=list.querySelector('#address-form');
  const cartCep=cartAddrForm?.querySelector('input[name="cep"]');
  if(cartCep){
    let lastCep='';
    cartCep.addEventListener('input',async()=>{
      const digits=cartCep.value.replace(/\D/g,'');
      if(digits.length!==8||digits===lastCep)return;
      lastCep=digits;
      try{
        const res=await fetch(`https://viacep.com.br/ws/${digits}/json/`);
        if(!res.ok)return;
        const data=await res.json();
        if(data.erro)return;
        if(data.logradouro&&cartAddrForm.elements.street)cartAddrForm.elements.street.value=data.logradouro;
        if(data.bairro&&cartAddrForm.elements.neighborhood)cartAddrForm.elements.neighborhood.value=data.bairro;
        if(data.localidade&&cartAddrForm.elements.city)cartAddrForm.elements.city.value=data.localidade;
        if(data.uf&&cartAddrForm.elements.state)cartAddrForm.elements.state.value=data.uf;
        cartAddrForm.elements.number?.focus();
      }catch{}
    });
  }
  if(session?.user?.approval_status==='aprovado' && !session.user.whatsapp){
    const action=list.querySelector('#checkout');
    const notice=document.createElement('p');notice.innerHTML='<a href="../conta/index.html?next=cart">Cadastre seu WhatsApp em Minha conta para finalizar a compra.</a>';
    if(action)action.replaceWith(notice);else list.querySelector('.checkout-box')?.append(notice);
  }else if(session?.user?.approval_status==='aprovado' && !paymentAvailable){
    const action=document.createElement('button');action.className='primary';action.id='checkout';action.type='button';action.textContent='Tentar finalizar pedido';
    list.querySelector('.checkout-box')?.append(action);
  }
  list.querySelectorAll('[data-qty]').forEach(el=>el.addEventListener('change',()=>{const c=getCart();c[el.dataset.qty]=Math.max(1,Math.min(99,Number(el.value)||1));saveCart(c)}));
  list.querySelectorAll('[data-remove]').forEach(el=>el.addEventListener('click',()=>{const c=getCart();delete c[el.dataset.remove];saveCart(c)}));
  list.querySelector('#address-form')?.addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget, button=form.querySelector('button');button.disabled=true;try{const response=await fetch('/api/addresses',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify(Object.fromEntries(new FormData(form)))});const result=await response.json();if(!response.ok)throw Error(result.error);addresses.unshift({id:result.id,...result.address});render();list.querySelector('#address-select').value=String(result.id)}catch(error){list.querySelector('#checkout-message').textContent=error.message;button.disabled=false}});
  list.querySelector('#checkout')?.addEventListener('click',async()=>{
    const button=list.querySelector('#checkout');button.disabled=true;button.textContent='Conectando...';
    try{
      const address_id=Number(list.querySelector('#address-select').value);
      if(!address_id)throw Error('Selecione ou cadastre um endereço.');
      const tax_number=list.querySelector('#tax-number')?.value.trim()||'';
      if(!tax_number)throw Error('Informe o CPF ou CNPJ para a nota fiscal.');
      const response=await fetch('/api/checkout',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({cart,address_id,tax_number})});
      const result=await response.json();
      if(response.status===401){location.href='../conta/index.html?next=cart';return;}
      if(!response.ok) throw Error(result.error||'Pagamento indisponível.');
      lastOrder=result.order_id;
      if(result.checkout_url?.startsWith('https://www.mercadopago.com')){location.href=result.checkout_url;return}
      list.querySelector('#checkout-message').innerHTML=`Pedido registrado: <a href="../pedido/index.html?id=${encodeURIComponent(lastOrder)}">${esc(lastOrder)}</a>. ${esc(result.message||'Aguardando configuração de pagamento.')}`;
      button.textContent='Pedido registrado';
    }catch(error){list.querySelector('#checkout-message').textContent=error.message||'Pagamento indisponível.';button.disabled=false;button.textContent='Confirmar pedido';}
  });
}
fetch(root+'api/catalog',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('fallback');return r.json()}).then(d=>d.flat).catch(()=>fetch(root+'catalog.json',{cache:'no-store'}).then(r=>r.json())).then(data=>{catalog=data;render();loadAccount()}).catch(()=>{list.textContent='Não foi possível carregar o catálogo.'});
})();
