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

Confira a loja publicada em `https://loja-lucof.correo-lucof-708.workers.dev`. Depois que o domínio for transferido, confira também `https://lucof.com.br` e `https://lucof.com.br/api/payment-status`.

## Estado da migração em 04/12/2026

O domínio `lucof.com.br` ainda atende pelo Sites. O Worker independente está publicado e seu banco recebeu as sete contas, três endereços, seis pedidos, sete itens de pedido e dez eventos de notificação existentes no Sites. Sessões de login não foram copiadas: os usuários precisarão entrar novamente após a troca. O bot do Telegram precisa ser vinculado de novo porque a chave secreta de criptografia do Sites não é exportável.

O checkout no Worker permanece desativado enquanto o domínio e o webhook do Mercado Pago apontarem para o Sites. Não ative vendas no Worker antes de ajustar o domínio público, o webhook e validar o fluxo de pedido. Mantenha os registros MX, SPF, DMARC, DKIM e verificações do e-mail ao migrar o DNS da Locaweb para a Cloudflare.

Como proteção adicional, o Worker consulta no Mercado Pago a cada 15 minutos até 20 pedidos pendentes dos últimos 14 dias. Essa rotina não substitui a configuração do webhook de produção, que deve apontar para `https://lucof.com.br/api/webhooks/mercadopago`.

Os segredos do Mercado Pago já estão guardados no Worker da Cloudflare; não os copie para arquivos ou commits. Os dados de produção ficam no D1 da Cloudflare, separado do banco do Sites.
