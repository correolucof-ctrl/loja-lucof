import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const products = JSON.parse(readFileSync(new URL('../public/catalog-products.json', import.meta.url), 'utf8'));
const variants = JSON.parse(readFileSync(new URL('../public/catalog.json', import.meta.url), 'utf8'));
const kits = JSON.parse(readFileSync(new URL('../public/kits.json', import.meta.url), 'utf8'));
const bySku = new Map(variants.map(item => [item.slug, item]));
const discounted = cents => Math.floor((cents * 9 + 5) / 10);

assert.equal(products.length, 29);
assert.equal(variants.length, 131);
assert.equal(bySku.size, variants.length);
for (const product of products) {
  assert.equal(product.tiers.length, 3, product.slug);
  for (const tier of product.tiers) {
    const sku = `${product.slug}--${tier.quantity}`;
    const variant = bySku.get(sku);
    assert.ok(variant?.approved_for_sale, sku);
    if (product.slug !== 'nac') assert.ok(Math.abs(tier.total_cents - Math.round(tier.original_total_cents * 0.75)) <= 1, sku);
    assert.equal(variant.price_cents, tier.total_cents, sku);
    assert.equal(variant.original_price_cents, tier.original_total_cents, sku);
    assert.equal(variant.unit_price_cents, tier.unit_price_cents, sku);
    if (product.slug !== 'nac') assert.ok(variant.price_cents < variant.original_price_cents, sku);
  }
}
assert.equal(kits.length, 11);
for (const kit of kits) {
  const basePrice = kit.items.reduce((sum, item) => sum + bySku.get(`${item.slug}--1`).price_cents * item.quantity, 0);
  assert.equal(kit.price_cents, discounted(basePrice), kit.slug);
  assert.equal(kit.original_price_cents, Math.round(basePrice * 1.2), kit.slug);
  assert.equal(bySku.get(kit.slug)?.price_cents, kit.price_cents, kit.slug);
  assert.equal(kit.tiers.length, 3, kit.slug);
  for (const tier of kit.tiers) {
    const sku = `${kit.slug}--${tier.quantity}`;
    const variant = bySku.get(sku);
    const tenths = tier.quantity === 1 ? 9 : tier.quantity === 2 ? 8 : 7;
    assert.ok(variant?.approved_for_sale, sku);
    assert.equal(tier.original_total_cents, Math.round(basePrice * tier.quantity * 1.2), sku);
    assert.equal(tier.total_cents, Math.floor((basePrice * tier.quantity * tenths + 5) / 10), sku);
    assert.equal(variant.price_cents, tier.total_cents, sku);
    assert.equal(variant.items.reduce((sum, item) => sum + item.quantity, 0), kit.items.reduce((sum, item) => sum + item.quantity, 0) * tier.quantity, sku);
  }
}
console.log('29 produtos, 87 variantes, 11 kits e 33 opções de kit: valores conferidos.');
