import {readFileSync, writeFileSync} from 'node:fs';

// Factual storefront copy checked against the Lucof/Lucovita 2026 catalog.
// Avoid disease, treatment, and outcome promises, even where the PDF uses them.
const copy = {
  '5-magnesios': ['Cinco formas de magnésio em uma só fórmula: malato, taurato, cloreto, óxido e bisglicinato. A apresentação em cápsulas facilita a inclusão do mineral na rotina.', ['Cinco fontes de magnésio na mesma composição', '100 mg de magnésio por porção de 2 cápsulas', '60 cápsulas e 30 porções por embalagem']],
  'vitamina-d3': ['Vitamina D3 com 2.000 UI por cápsula, em base oleosa com TCM e óleo de girassol. Uma opção de porção única para a rotina diária.', ['2.000 UI de vitamina D3 por cápsula', 'Fórmula com TCM e óleo de girassol', '60 cápsulas e 60 porções por embalagem']],
  'zinco': ['Zinco Lucovita na forma bisglicinato, apresentado em cápsulas para uso diário. O catálogo informa 29,59 mg de zinco por porção.', ['Zinco na forma bisglicinato', '29,59 mg de zinco por cápsula', '60 cápsulas e 60 porções por embalagem']],
  'artritol': ['Artritol combina condroitina, MSM, colágeno tipo II e vitaminas D e K. A ficha nutricional do catálogo apresenta os componentes por porção de duas cápsulas.', ['Condroitina, MSM e colágeno tipo II na fórmula', 'Vitaminas D e K na composição', '60 cápsulas e 30 porções por embalagem']],
  'biotina-cromo-selenio': ['Biotina, cromo e selênio reunidos em uma fórmula de micronutrientes. O catálogo apresenta a composição por porção de duas cápsulas.', ['Biotina, cromo e selênio em uma só fórmula', '30 mcg de biotina e 60 mcg de selênio por porção', '60 cápsulas e 30 porções por embalagem']],
  'calcio-mdk': ['Cálcio MDK reúne cálcio, magnésio e vitaminas D e K. A porção indicada no catálogo é de quatro cápsulas.', ['Cálcio e magnésio na mesma fórmula', 'Vitaminas D e K complementam a composição', '60 cápsulas e 15 porções por embalagem']],
  'cloreto-magnesio-pa': ['Cloreto de Magnésio P.A. Lucovita em cápsulas. A ficha nutricional informa 75 mg de magnésio por porção de duas cápsulas.', ['Cloreto de magnésio como fonte do mineral', '75 mg de magnésio por porção', '60 cápsulas e 30 porções por embalagem']],
  'coenzima-q10-50mg': ['Coenzima Q10 Lucovita na apresentação de 50 mg, em cápsulas. O catálogo indica uma porção de duas cápsulas para o uso diário.', ['Coenzima Q10 como ingrediente principal', '50 mg de Coenzima Q10 por porção na tabela nutricional', '60 cápsulas e 30 porções por embalagem']],
  'coenzima-q10-100mg': ['Coenzima Q10 Lucovita na apresentação identificada como 100 mg. Consulte o rótulo da embalagem para confirmar a quantidade por porção antes de usar.', ['Coenzima Q10 como ingrediente principal', 'Apresentação em cápsulas', 'Porção indicada de 2 cápsulas']],
  'colageno-tipo-2': ['Colágeno tipo II não desnaturado combinado com vitaminas C e D3. A ficha do produto detalha os ingredientes por porção de duas cápsulas.', ['40 mg de colágeno tipo II por porção', '45 mg de vitamina C e 10 mcg de vitamina D por porção', '60 cápsulas e 30 porções por embalagem']],
  'complexo-b': ['Complexo B Lucovita reúne vitaminas B1, B2, B3, B5, B6 e B12, além de biotina e ácido fólico. Uma cápsula corresponde à porção informada no catálogo.', ['Oito nutrientes da família B na composição', 'Uma cápsula por porção', '60 cápsulas e 60 porções por embalagem']],
  'curcuma': ['Cúrcuma Lucovita em cápsulas, com curcumina como componente destacado na ficha nutricional. O catálogo informa uma cápsula por porção.', ['130 mg de curcumina por cápsula', 'Uma cápsula por porção', '60 cápsulas e 60 porções por embalagem']],
  'feno-grego-taurina': ['Extrato de sementes de feno grego combinado com taurina. O catálogo detalha a composição por porção de duas cápsulas.', ['400 mg de taurina por porção', '300 mg de saponinas por porção', '60 cápsulas e 30 porções por embalagem']],
  'guarana': ['Guaraná Lucovita em cápsulas, com cafeína proveniente do extrato de Paullinia cupana. A porção informada no catálogo é de quatro cápsulas.', ['103 mg de cafeína por porção', 'Cafeína proveniente do guaraná', '60 cápsulas e 15 porções por embalagem']],
  'l-treonat-magnesio': ['Fórmula Lucovita com magnésio e L-treonina, apresentada em cápsulas. A composição nutricional é informada por porção de duas cápsulas.', ['120 mg de magnésio por porção', '200 mg de L-treonina por porção', '60 cápsulas e 30 porções por embalagem']],
  'magnesio-malato-zinco': ['Magnésio na forma malato combinado com zinco em uma fórmula de dois minerais. O catálogo apresenta os teores por porção de duas cápsulas.', ['63 mg de magnésio por porção', '7 mg de zinco por porção', '60 cápsulas e 30 porções por embalagem']],
  'magnesio-malato': ['Magnésio Malato Lucovita em cápsulas. A ficha nutricional informa 100 mg de magnésio por porção de duas cápsulas.', ['Magnésio na forma malato', '100 mg de magnésio por porção', '60 cápsulas e 30 porções por embalagem']],
  'melatonina-triptofano': ['Melatonina e triptofano reunidos com vitaminas B3 e B6 e magnésio. A composição do catálogo é apresentada por porção de uma cápsula.', ['0,21 mg de melatonina e 100 mg de triptofano por porção', 'Vitaminas B3 e B6 e magnésio na fórmula', '60 cápsulas e 60 porções por embalagem']],
  'omega-3': ['Ômega 3 Lucovita em cápsulas de óleo de peixe, com EPA e DHA detalhados na ficha do produto. A porção indicada corresponde a três cápsulas.', ['1.053 mg de ômega 3 por porção', '540 mg de EPA e 360 mg de DHA por porção', '60 cápsulas e 20 porções por embalagem']],
  'taurato-magnesio': ['Taurato de Magnésio Lucovita combina magnésio e taurina em cápsulas. O catálogo apresenta 105 mg de magnésio por porção de três cápsulas.', ['Magnésio combinado com taurina', '105 mg de magnésio por porção', '60 cápsulas e 20 porções por embalagem']],
  'vitamina-b12': ['Vitamina B12 Lucovita em cápsulas, com cianocobalamina. A tabela nutricional informa 9,94 mcg de vitamina B12 por porção.', ['Vitamina B12 na forma cianocobalamina', '9,94 mcg de vitamina B12 por porção', 'Uso indicado de uma cápsula ao dia']],
  'colageno-tipo-2-curcuma': ['Colágeno tipo II não desnaturado combinado com cúrcuma em cápsulas. O catálogo apresenta os teores por porção de duas cápsulas.', ['40 mg de colágeno tipo II por porção', '80 mg de curcumina por porção', '60 cápsulas e 30 porções por embalagem']],
  'cabelo-unha-pele': ['Cabelo, Unha e Pele Lucof reúne vitaminas B6 e B7 (biotina), zinco, selênio e cromo. A combinação foi apresentada no catálogo em cápsulas para integrar uma rotina de suplementação de micronutrientes.', ['Vitaminas B6 e B7 (biotina) na composição', 'Zinco, selênio e cromo na mesma fórmula', '60 cápsulas; uso indicado de 2 cápsulas ao dia']],
  'thermo-power': ['Thermo Power Lucof é uma fórmula da linha Performance com cafeína. A ficha nutricional informa 400 mg por porção de duas cápsulas.', ['400 mg de cafeína por porção', 'Porção de 2 cápsulas, conforme o catálogo', '60 cápsulas e 30 porções por embalagem']],
  'creatina-300g': ['Creatina monohidratada Lucof em pó, sem sabor e sem aditivos, no pote de 300 g. Pode ser misturada em água ou suco conforme o preparo indicado no catálogo.', ['Creatina monohidratada sem sabor', 'Embalagem de 300 g', 'Porção indicada de 3 g ao dia']],
  'creatina-150g': ['Creatina monohidratada Lucof em pó, sem sabor, na embalagem compacta de 150 g. Pode ser misturada em água ou suco conforme o preparo indicado no catálogo.', ['Creatina monohidratada sem sabor', 'Embalagem de 150 g', 'Porção indicada de 3 g ao dia']],
  'creatina-hpcl-capsulas': ['Creatina HPCL Lucof em cápsulas, apresentada no catálogo como monohidratada e micronizada. A embalagem de 120 cápsulas oferece uma alternativa sem preparo de bebida.', ['Creatina monohidratada e micronizada', 'Apresentação prática em cápsulas', '120 cápsulas; uso indicado de 4 cápsulas ao dia']],
  'bcaa-411': ['BCAA 4:1:1 Lucof combina leucina, valina e isoleucina com vitamina B6. A proporção 4:1:1 destaca a leucina na composição.', ['Leucina, valina e isoleucina na fórmula', 'Vitamina B6 na composição', '120 cápsulas; uso indicado de 4 cápsulas ao dia']],
  'nac': ['NAC (N-acetil L-cisteína) Lucovita em cápsulas. O catálogo informa 600 mg de L-cisteína por porção de uma cápsula.', ['600 mg de L-cisteína por porção', 'Uma cápsula por porção', '60 cápsulas e 60 porções por embalagem']]
};

const path = new URL('../public/catalog-products.json', import.meta.url);
const products = JSON.parse(readFileSync(path, 'utf8'));
if (products.length !== Object.keys(copy).length || products.some(product => !copy[product.slug])) throw Error('Lista de produtos divergente do conteúdo revisado.');
for (const product of products) {
  const [description, highlights] = copy[product.slug];
  product.description = description;
  product.benefits = highlights.filter((item, index) => index < 2 || !/(cápsulas|embalagem|porção|uso indicado)/i.test(item));
  product.card_media = (product.pdf_page >= 6 && product.pdf_page <= 28) || product.slug === 'creatina-150g' ? 'compact' : 'standard';
}
writeFileSync(path, JSON.stringify(products, null, 2) + '\n');
console.log(`${products.length} descrições e destaques revisados.`);
