import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const write = (path, value) => writeFileSync(new URL(path, import.meta.url), JSON.stringify(value, null, 2) + '\n');
const products = read('../public/catalog-products.json');
const definitions = read('../public/kit-definitions.json');
const catalog = read('../public/catalog.json').filter(item => item.slug !== 'nac--1' && item.slug !== 'nac--2' && item.slug !== 'nac--3' && !item.slug.startsWith('kit-'));
const byProduct = new Map(products.map(product => [product.slug, product]));
const byVariant = new Map(catalog.map(item => [item.slug, item]));
const nac = byProduct.get('nac');
if (!nac || !nac.tiers?.[0]?.total_cents) throw Error('NAC deve estar cadastrado no catálogo.');

for (const tier of nac.tiers) {
  catalog.push({
    slug: `nac--${tier.quantity}`,
    title: `${nac.title} - ${tier.quantity} ${tier.quantity === 1 ? 'unidade' : 'unidades'}`,
    price_cents: tier.total_cents,
    unit_price_cents: tier.unit_price_cents,
    pack_units: tier.quantity,
    url: '/catalogo/produto.html?slug=nac',
    image: nac.image,
    approved_for_sale: true,
    original_price_cents: tier.original_total_cents,
    original_unit_price_cents: tier.original_unit_price_cents
  });
}
byVariant.set('nac--1', catalog.find(item => item.slug === 'nac--1'));

const kits = definitions.map(definition => {
  if (!definition.slug.startsWith('kit-') || !definition.items.length) throw Error(`Kit inválido: ${definition.slug}`);
  const components = definition.items.map(item => {
    const product = byProduct.get(item.slug);
    const variant = byVariant.get(`${item.slug}--1`);
    if (!product || !variant?.approved_for_sale || !Number.isInteger(item.quantity) || item.quantity < 1) throw Error(`Produto indisponível no kit ${definition.slug}: ${item.slug}`);
    return {
      slug: item.slug,
      title: product.title,
      quantity: item.quantity,
      image: product.image,
      price_cents: variant.price_cents,
      original_price_cents: variant.original_price_cents ?? variant.price_cents
    };
  });
  const base_price_cents = components.reduce((sum, item) => sum + item.price_cents * item.quantity, 0);
  const original_price_cents = components.reduce((sum, item) => sum + item.original_price_cents * item.quantity, 0);
  const tiers = [1, 2, 3].map(quantity => {
    const base_total_cents = base_price_cents * quantity;
    const original_total_cents = original_price_cents * quantity;
    const discountTenths = quantity === 1 ? 8 : quantity === 2 ? 7 : 6;
    const total_cents = Math.round((base_total_cents * discountTenths) / 10);
    return {
      quantity,
      total_cents,
      original_total_cents,
      unit_price_cents: Math.round(total_cents / quantity),
      original_unit_price_cents: original_price_cents
    };
  });
  const price_cents = tiers[0].total_cents;
  const cover = `/assets/kits/${definition.slug}${definition.slug === 'kit-melatonina-cabelo-creatina' ? '.webp' : '.png'}`;
  const second = `/assets/kits/${definition.slug}-02${definition.slug === 'kit-3-cabelo-unha-pele' ? '.jpeg' : '.png'}`;
  const third = `/assets/kits/${definition.slug}-03${definition.slug === 'kit-5-magnesios-calcio-d3' ? '.webp' : '.png'}`;
  const gallery = [cover, second, third];
  if (gallery.some(path => !existsSync(new URL(`../public${path}`, import.meta.url)))) throw Error(`Imagem ausente no kit ${definition.slug}`);
  return {
    slug: definition.slug, title: definition.title, price_cents, original_price_cents,
    pack_units: 0, category: 'Kits', brand: 'Lucof',
    description: `Kit Lucof com ${components.map(item => `${item.quantity} × ${item.title}`).join(', ')}. Confira as informações de cada produto antes de usar.`,
    benefits: components.map(item => `${item.quantity} × ${item.title}`),
    specifications: {line: 'Lucof', package_content: components.map(item => `${item.quantity} × ${item.title}`).join(' · ')},
    gallery,
    tiers, url: `/catalogo/produto.html?slug=${definition.slug}`, image: cover,
    approved_for_sale: true, items: components
  };
});

for (const kit of kits) {
  // Keep the old cart key valid for people who added a kit before this update.
  catalog.push({slug:kit.slug, title:kit.title, price_cents:kit.price_cents,
    original_price_cents:kit.original_price_cents, pack_units:0, url:kit.url,
    image:kit.image, approved_for_sale:true, items:kit.items});
  for (const tier of kit.tiers) {
    catalog.push({slug:`${kit.slug}--${tier.quantity}`,
      title:`${kit.title} - ${tier.quantity} ${tier.quantity === 1 ? 'kit' : 'kits'}`,
      price_cents:tier.total_cents, original_price_cents:tier.original_total_cents,
      unit_price_cents:tier.unit_price_cents, original_unit_price_cents:tier.original_unit_price_cents,
      pack_units:tier.quantity, url:kit.url, image:kit.image, approved_for_sale:true,
      items:kit.items.map(item => ({...item, quantity:item.quantity * tier.quantity}))});
  }
}
if (new Set(catalog.map(item => item.slug)).size !== catalog.length) throw Error('SKU duplicado.');
write('../public/kits.json', kits);
write('../public/catalog.json', catalog);
console.log(`${kits.length} kits com 3 opções de compra e ${nac.tiers.length} opções de NAC sincronizados.`);
