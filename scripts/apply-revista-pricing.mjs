import { readFileSync, writeFileSync } from 'node:fs';

// Preços de distribuidor (em centavos) extraídos da revista Lucof / Lucovita (https://revista-lucof.vercel.app/).
// Regras:
// - Valor riscado (sem promoção): 4,5x (+350% a mais)
// - Valor 1 unidade: 3,5x (350% do valor da revista)
// - Valor 2 unidades: 10% OFF sobre 2x o valor de 1 unidade
// - Valor 3 unidades: 20% OFF sobre 3x o valor de 1 unidade
const DISTRIBUTOR_CENTS = {
  '5-magnesios': 1490,
  'vitamina-d3': 990,
  'zinco': 1040,
  'artritol': 1820,
  'biotina-cromo-selenio': 1650,
  'calcio-mdk': 1490,
  'cloreto-magnesio-pa': 1030,
  'coenzima-q10-50mg': 2310,
  'coenzima-q10-100mg': 3180,
  'colageno-tipo-2': 1760,
  'complexo-b': 980,
  'curcuma': 1880,
  'feno-grego-taurina': 1600,
  'guarana': 1400,
  'l-treonat-magnesio': 1480,
  'magnesio-malato-zinco': 1512,
  'magnesio-malato': 1420,
  'melatonina-triptofano': 1660,
  'omega-3': 1830,
  'taurato-magnesio': 1320,
  'vitamina-b12': 1050,
  'colageno-tipo-2-curcuma': 1880,
  'cabelo-unha-pele': 1780,
  'thermo-power': 2372,
  'creatina-300g': 2900,
  'creatina-150g': 1890,
  'creatina-hpcl-capsulas': 3484,
  'bcaa-411': 3200,
  'nac': 1475,
};

const read = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const write = (rel, value) => writeFileSync(new URL(rel, import.meta.url), JSON.stringify(value, null, 2) + '\n');

const products = read('../public/catalog-products.json');
const catalog = read('../public/catalog.json');

const tiersBySku = new Map();

for (const product of products) {
  const dist = DISTRIBUTOR_CENTS[product.slug];
  if (!dist) throw new Error(`Preço de distribuidor ausente para ${product.slug}`);

  const originalUnit = Math.round(dist * 4.5);
  const sell1 = Math.round(dist * 3.5);
  const sell2 = Math.round(sell1 * 2 * 0.9);
  const sell3 = Math.round(sell1 * 3 * 0.8);

  product.tiers = [
    {
      quantity: 1,
      unit_price_cents: sell1,
      total_cents: sell1,
      original_total_cents: originalUnit,
      original_unit_price_cents: originalUnit,
    },
    {
      quantity: 2,
      unit_price_cents: Math.round(sell2 / 2),
      total_cents: sell2,
      original_total_cents: originalUnit * 2,
      original_unit_price_cents: originalUnit,
    },
    {
      quantity: 3,
      unit_price_cents: Math.round(sell3 / 3),
      total_cents: sell3,
      original_total_cents: originalUnit * 3,
      original_unit_price_cents: originalUnit,
    },
  ];

  for (const tier of product.tiers) {
    tiersBySku.set(`${product.slug}--${tier.quantity}`, tier);
  }
}

let updatedCatalogItems = 0;
for (const item of catalog) {
  const tier = tiersBySku.get(item.slug);
  if (!tier) continue;
  item.price_cents = tier.total_cents;
  item.unit_price_cents = tier.unit_price_cents;
  item.original_price_cents = tier.original_total_cents;
  item.original_unit_price_cents = tier.original_unit_price_cents;
  updatedCatalogItems++;
}

write('../public/catalog-products.json', products);
write('../public/catalog.json', catalog);
console.log(`Atualizados ${products.length} produtos e ${updatedCatalogItems} SKUs no catalog.json.`);
