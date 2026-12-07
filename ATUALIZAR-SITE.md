# Atualizar a loja Lucof fora do ChatGPT

O código da loja fica no repositório GitHub `correolucof-ctrl/loja-lucof`. A hospedagem independente é o Worker `loja-lucof` da conta Cloudflare `correo.lucof@gmail.com`, com banco D1 `lucof-loja`. Não é preciso abrir este chat para editar ou publicar código.

## Arquivos editáveis

- Página inicial: `public/index.html` e estilos/scripts em `public/assets/`.
- Produtos e preços: `public/catalog-products.json`, `public/catalog.json` e `public/kits.json`. O script `scripts/sync-kits.mjs` recompõe os kits durante o build; confira também `public/kit-definitions.json`.
- Cadastro, pedidos, administração e Mercado Pago: `app/api/[...path]/route.ts`.
- Migrações do banco: `drizzle/`.

Edite a fonte do repositório no VS Code e salve as alterações no GitHub. A pasta `dist/` é gerada no build e não deve ser editada. Não coloque senhas, tokens ou dados de clientes no GitHub.

## Publicar na Cloudflare

Com o repositório aberto no VS Code, instale as dependências com `npm ci` e publique com `npm run deploy:cloudflare`. A primeira publicação em um computador requer entrar na conta Cloudflare correta pelo fluxo oficial do Wrangler. O script compila os arquivos, sincroniza os kits e publica o Worker `loja-lucof`; não depende do Sites. Para compilar sem publicar, use `npm run build:cloudflare`.

Confira a loja publicada em `https://lucof.com.br` e a disponibilidade do checkout em `https://lucof.com.br/api/payment-status`. O endereço temporário `https://loja-lucof.correo-lucof-708.workers.dev` continua disponível.

## Estado da migração em 04/12/2026

O domínio `lucof.com.br` foi delegado à Cloudflare em 04/12/2026 e a zona ficou ativa. O Worker independente está publicado e seu banco recebeu as sete contas, três endereços, seis pedidos, sete itens de pedido e dez eventos de notificação existentes no Sites. Os totais foram conferidos novamente antes da troca. Sessões de login não foram copiadas: os usuários precisam entrar novamente. O bot do Telegram precisa ser vinculado de novo porque a chave secreta de criptografia do Sites não é exportável.

Em 07/12/2026, o CNAME antigo de `www.lucof.com.br` foi substituído por um domínio personalizado de produção do Worker `loja-lucof`. `lucof.com.br` e `www.lucof.com.br` entregaram a mesma versão da página inicial, catálogo, conta e carrinho em testes HTTP; `/api/payment-status` respondeu `available:true` nos dois endereços. As contagens de usuários, endereços e pedidos do Sites continuavam iguais às do D1 nessa data.

O checkout no Worker está habilitado com `LUCOF_PUBLIC_BASE_URL=https://lucof.com.br`, frete grátis e segredos de produção armazenados na Cloudflare. O endpoint `/api/payment-status` respondeu `available:true` no domínio público. Uma compra completa com retorno do Mercado Pago ainda não foi executada após a migração. O painel de integrações do Mercado Pago retornou erro ao tentar conferir a URL do webhook; revise a configuração de produção assim que o painel voltar. Os registros MX, SPF, DMARC, DKIM e verificação do e-mail foram preservados na zona Cloudflare.

Como proteção adicional, o Worker consulta no Mercado Pago a cada 15 minutos até 20 pedidos pendentes dos últimos 14 dias. O histórico da Cloudflare mostrou execuções com status `Success` em 07/12/2026. Essa rotina não substitui a configuração do webhook de produção, que deve apontar para `https://lucof.com.br/api/webhooks/mercadopago`.

Os segredos do Mercado Pago já estão guardados no Worker da Cloudflare; não os copie para arquivos ou commits. Os dados de produção ficam no D1 da Cloudflare, separado do banco do Sites.
