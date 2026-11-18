import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const productPath = new URL('../public/catalog-products.json', import.meta.url);
const catalogPath = new URL('../public/catalog.json', import.meta.url);
const products = JSON.parse(readFileSync(productPath, 'utf8'));
const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
const bySku = new Map(catalog.map(item => [item.slug, item]));
const increase = cents => Math.round(cents * 1.2);
let changed = 0;

for (const product of products) {
  for (const tier of product.tiers) {
    const sku = `${product.slug}--${tier.quantity}`;
    const variant = bySku.get(sku);
    assert.ok(variant, `SKU ausente: ${sku}`);
    assert.equal(variant.price_cents, tier.total_cents, sku);
    assert.equal(variant.original_price_cents, tier.original_total_cents, sku);
    if (tier.original_total_cents <= tier.total_cents) continue;
    // Executa uma única vez sobre os preços de referência anteriores à atualização.
    assert.ok(Math.abs(tier.total_cents - Math.round(tier.original_total_cents * 0.9)) <= 1,
      `Preço de referência já alterado ou inesperado: ${sku}`);
    tier.original_total_cents = increase(tier.original_total_cents);
    tier.original_unit_price_cents = increase(tier.original_unit_price_cents);
    variant.original_price_cents = tier.original_total_cents;
    variant.original_unit_price_cents = tier.original_unit_price_cents;
    changed++;
  }
}

assert.equal(changed, 84, 'Quantidade inesperada de opções com preço riscado');
writeFileSync(productPath, JSON.stringify(products, null, 2) + '\n');
writeFileSync(catalogPath, JSON.stringify(catalog, null, 2) + '\n');
console.log(`${changed} preços de referência atualizados; preços de venda preservados.`);
