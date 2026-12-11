import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../public/', import.meta.url);
const readJson = (name) => JSON.parse(readFileSync(new URL(name, root), 'utf8'));
const prods = readJson('catalog-products.json');
const kits = readJson('kits.json');
const today = new Date().toISOString().slice(0, 10);

const urls = [
  { loc: 'https://lucof.com.br/', priority: '1.0' },
  { loc: 'https://lucof.com.br/catalogo/index.html', priority: '0.9' },
  { loc: 'https://lucof.com.br/institucional/trocas-e-devolucoes.html', priority: '0.4' },
  { loc: 'https://lucof.com.br/institucional/privacidade.html', priority: '0.4' },
  { loc: 'https://lucof.com.br/institucional/termos.html', priority: '0.4' },
  ...prods.map((p) => ({ loc: `https://lucof.com.br/catalogo/produto.html?slug=${encodeURIComponent(p.slug)}`, priority: '0.8' })),
  ...kits.map((k) => ({ loc: `https://lucof.com.br/catalogo/produto.html?slug=${encodeURIComponent(k.slug)}`, priority: '0.8' })),
];

const lines = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...urls.map((u) => `  <url><loc>${u.loc}</loc><lastmod>${today}</lastmod><priority>${u.priority}</priority></url>`),
  '</urlset>',
  '',
];

writeFileSync(new URL('sitemap.xml', root), lines.join('\n'), 'utf8');
console.log(`Generated sitemap.xml with ${urls.length} URLs.`);
