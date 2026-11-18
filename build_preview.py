"""Build a private, visual-only Sites preview from the editable Lucof project."""
from pathlib import Path
import json
import shutil

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT.parent / 'loja-completa-20261029'
DIST = ROOT / 'dist'
PRODUCTS = json.loads((SOURCE / 'catalog-products.json').read_text(encoding='utf-8'))


def copy(relative: str) -> None:
    origin = SOURCE / relative
    target = DIST / relative
    if not origin.is_file():
        raise FileNotFoundError(origin)
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(origin, target)


DIST.mkdir(exist_ok=True)
for relative in ('catalog.json', 'catalog-products.json', 'assets/catalog-ui.css',
                 'assets/lucof-app.css', 'assets/lucof-auth.css',
                 'assets/lucof-palette.css', 'assets/lucof-logo-anexo.png'):
    copy(relative)

images = set()
for product in PRODUCTS:
    images.add(product['image'].lstrip('/'))
    images.update(path.lstrip('/') for path in product['gallery']
                  if not path.endswith('-angulo.svg'))
for image in images:
    copy(image)

for relative in ('index.html', 'catalogo/index.html',
                 'catalogo/produto.html', 'search/index.html'):
    source = (SOURCE / relative).read_text(encoding='utf-8')
    depth = '../' if '/' in relative else ''
    source = source.replace('</head>', f'<link rel="stylesheet" href="{depth}assets/preview.css"></head>')
    source = source.replace('<body', '<body', 1).replace(
        '</header>', '</header><div class="preview-banner" role="status">Prévia do catálogo · compras e cadastro ainda indisponíveis neste endereço.</div>', 1)
    source = source.replace(f'<a href="{depth}cart/index.html">Carrinho</a>', '')
    source = source.replace(f'<a href="{depth}cart/index.html">Carrinho (<span id="count">0</span>)</a>',
                            f'<a href="{depth}catalogo/index.html">Produtos</a><span id="count" hidden>0</span>')
    source = source.replace(f'<script src="{depth}assets/lucof-auth.js" defer></script>', '')
    target = DIST / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(source, encoding='utf-8')

catalog_js = (SOURCE / 'assets/catalog-ui.js').read_text(encoding='utf-8')
catalog_js = catalog_js.replace('<button class="btn" id="add-cart">Adicionar ao carrinho</button>',
                                '<p class="notice">Esta é uma prévia visual. Compras e cadastro continuam no projeto local.</p>')
catalog_js = catalog_js.replace('<p class="muted">Para concluir uma compra, entre na sua conta. O pagamento via Mercado Pago será liberado após a configuração comercial.</p>', '')
catalog_js = catalog_js.replace("document.querySelector('#add-cart').addEventListener", "document.querySelector('#add-cart')?.addEventListener")
if "document.querySelector('#add-cart')?.addEventListener" not in catalog_js:
    raise RuntimeError('O bloqueio de compras na prévia não foi aplicado.')
(DIST / 'assets/catalog-ui.js').write_text(catalog_js, encoding='utf-8')
copy('assets/lucof-app.js')
(DIST / 'assets/preview.css').write_text(
    '.preview-banner{background:#fff3d8;color:#5d3900;text-align:center;padding:10px 18px;'
    'font:600 14px/1.4 Arial,Helvetica,sans-serif;border-bottom:1px solid #eec980}'
    '@media(max-width:600px){.preview-banner{font-size:12px}}\n', encoding='utf-8')
print(f'Prévia montada: {len(PRODUCTS)} produtos, {len(images)} imagens, {len(list(DIST.rglob("*")))} entradas.')
