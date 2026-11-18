import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const catalogUrl = new URL('../public/catalog-products.json', import.meta.url);
const nutritionUrl = new URL('../public/assets/nutrition/', import.meta.url);
const products = JSON.parse(readFileSync(catalogUrl, 'utf8'));
const files = readdirSync(nutritionUrl).filter(name => name.endsWith('.png'));
const bySlug = new Map(products.map(product => [product.slug, product]));

for (const file of files) {
  const slug = file.slice(0, -4);
  const product = bySlug.get(slug);
  if (!product) throw Error(`Tabela nutricional sem produto: ${file}`);
  const image = `/assets/nutrition/${file}`;
  const gallery = (product.gallery?.length ? product.gallery : [product.image]).filter(path => path !== image);
  const previous = gallery.findIndex(path => /-informacoes\.svg$/i.test(path));
  if (previous >= 0) gallery.splice(previous, 1, image);
  else gallery.push(image);
  product.gallery = gallery;
  product.nutrition_image = image;
}

if (files.length !== 25) throw Error(`Esperadas 25 tabelas nutricionais; encontradas ${files.length}.`);
writeFileSync(catalogUrl, JSON.stringify(products, null, 2) + '\n');
console.log(`${files.length} tabelas nutricionais associadas aos produtos.`);
