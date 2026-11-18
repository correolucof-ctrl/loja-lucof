import fs from 'node:fs';

const path = new URL('../public/catalog-products.json', import.meta.url);
const products = JSON.parse(fs.readFileSync(path, 'utf8'));
const groups = {
  'Performance': ['thermo-power', 'creatina-300g', 'creatina-150g', 'creatina-hpcl-capsulas', 'bcaa-411'],
  'Energia e foco': ['coenzima-q10-50mg', 'coenzima-q10-100mg', 'complexo-b', 'feno-grego-taurina', 'guarana', 'vitamina-b12'],
  'Articulações e ossos': ['vitamina-d3', 'artritol', 'calcio-mdk', 'colageno-tipo-2', 'curcuma', 'colageno-tipo-2-curcuma'],
  'Beleza': ['biotina-cromo-selenio', 'cabelo-unha-pele'],
  'Sono e equilíbrio': ['l-treonat-magnesio', 'melatonina-triptofano', 'taurato-magnesio'],
  'Vitaminas e minerais': ['5-magnesios', 'zinco', 'cloreto-magnesio-pa', 'magnesio-malato-zinco', 'magnesio-malato'],
  'Saúde cardiovascular': ['omega-3'],
};
const categoryBySlug = new Map(Object.entries(groups).flatMap(([category, slugs]) => slugs.map(slug => [slug, category])));
if (categoryBySlug.size !== products.length || products.some(product => !categoryBySlug.has(product.slug))) {
  throw new Error('A classificação deve cobrir cada produto publicado exatamente uma vez.');
}
for (const product of products) {
  product.brand = 'Lucof';
  product.category = categoryBySlug.get(product.slug);
}
fs.writeFileSync(path, JSON.stringify(products, null, 2) + '\n');
console.log(`${products.length} produtos classificados em ${Object.keys(groups).length} segmentos.`);
