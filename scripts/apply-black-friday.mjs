import { readFileSync, writeFileSync } from 'node:fs';

const productsPath = new URL('../public/catalog-products.json', import.meta.url);
const variantsPath = new URL('../public/catalog.json', import.meta.url);
const products = JSON.parse(readFileSync(productsPath, 'utf8'));
const variants = JSON.parse(readFileSync(variantsPath, 'utf8'));
const bySku = new Map(variants.map(item => [item.slug, item]));
const discounted = cents => Math.floor((cents * 9 + 5) / 10);

for (const product of products) {
  for (const tier of product.tiers) {
    const sku = `${product.slug}--${tier.quantity}`;
    const variant = bySku.get(sku);
    if (!variant || variant.price_cents !== tier.total_cents) {
      throw new Error(`Preço de catálogo divergente: ${sku}`);
    }
    if (tier.original_total_cents || variant.original_price_cents) {
      throw new Error(`Promoção já aplicada: ${sku}`);
    }
    tier.original_total_cents = tier.total_cents;
    tier.original_unit_price_cents = tier.unit_price_cents;
    tier.total_cents = discounted(tier.total_cents);
    tier.unit_price_cents = Math.round(tier.total_cents / tier.quantity);
    variant.original_price_cents = variant.price_cents;
    variant.original_unit_price_cents = variant.unit_price_cents;
    variant.price_cents = tier.total_cents;
    variant.unit_price_cents = tier.unit_price_cents;
  }
}

writeFileSync(productsPath, JSON.stringify(products, null, 2) + '\n');
writeFileSync(variantsPath, JSON.stringify(variants, null, 2) + '\n');
console.log(`Promoção aplicada a ${products.length} produtos e ${variants.length} opções de kit.`);
