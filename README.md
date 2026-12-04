# Loja Lucof — código editável e hospedagem Cloudflare

Para editar e publicar sem este chat, leia [ATUALIZAR-SITE.md](ATUALIZAR-SITE.md). O Worker e o banco D1 da Cloudflare são independentes do Sites. Em 04/12/2026, `lucof.com.br` passou a atender pela Cloudflare; ainda faltam um teste completo de compra e a revisão do webhook no painel do Mercado Pago.

O catálogo e as páginas ficam em `public/`. O servidor de contas, endereços, pedidos e permissões está em `app/api/[...path]/route.ts`. O banco persistente é Cloudflare D1, declarado em `.openai/hosting.json` e migrado pelos arquivos `drizzle/*.sql`.

## Hospedagem independente na Cloudflare

Em 18/11/2026, o Access Token e a assinatura secreta da aplicação de produção foram salvos como segredos no Worker. O token consultou uma order existente pela API do Mercado Pago (HTTP 200). O endpoint do novo Worker aceitou notificações com HMAC válido (HTTP 200) e rejeitou HMAC alterado (HTTP 403), tanto com `data.id` na URL quanto com o ID no corpo. Isso não substitui um teste de compra completo. O checkout foi habilitado no Worker em 04/12/2026; a URL do webhook no painel do Mercado Pago ainda precisa ser conferida.

O projeto também pode ser publicado diretamente na conta Cloudflare da Lucof, sem o serviço Sites. O Worker é `loja-lucof` e usa o banco D1 `lucof-loja`. Após `npm ci` e autenticação do Wrangler na conta correta, execute `npm run deploy:cloudflare`. O build seleciona a configuração externa por `LUCOF_DEPLOY_TARGET=cloudflare`; o `npm run build` normal mantém a configuração histórica do Sites.

O endereço público é `https://lucof.com.br`; `https://loja-lucof.correo-lucof-708.workers.dev` é a prévia técnica. `LUCOF_CHECKOUT_ENABLED=1`, `LUCOF_PUBLIC_BASE_URL=https://lucof.com.br` e `LUCOF_SHIPPING_CENTS=0` estão configurados no Worker. Os dados do Sites foram reconciliados por contagem antes da troca. Ainda é necessário testar uma compra completa sem efetuar pagamento real, conferir a URL do webhook e vincular novamente o Telegram.

O pagamento usa Checkout Pro com a API de Orders na aplicação Mercado Pago **Lucof Loja Online - Integração 2** (ID `3351367083440212`). O checkout de produção está habilitado com frete grátis (`LUCOF_CHECKOUT_ENABLED=1`, `LUCOF_SHIPPING_CENTS=0`). As credenciais e a assinatura do webhook ficam exclusivamente nas variáveis secretas do Sites; nunca as salve neste repositório. Em 30/10/2026, foram validadas criação de order (HTTP 201), consulta (HTTP 200) e assinatura do webhook (HTTP 200 para assinatura válida e 403 para assinatura alterada). Nenhum pagamento real foi efetuado no teste.

O cadastro exige WhatsApp brasileiro com DDD. Contas antigas podem informá-lo em **Minha conta** antes de concluir a compra. Falhas ao iniciar o checkout, indisponibilidade do pagamento e pagamentos recusados são guardados em `checkout_alerts` e aparecem em **Painel do administrador → Falhas de compra** com cliente, WhatsApp, produtos e total. O envio automático ao WhatsApp da loja requer as variáveis secretas `LUCOF_WHATSAPP_TOKEN`, `LUCOF_WHATSAPP_PHONE_ID`, `LUCOF_ALERT_WHATSAPP`, `LUCOF_WHATSAPP_TEMPLATE`, `LUCOF_WHATSAPP_API_VERSION` e, opcionalmente, `LUCOF_WHATSAPP_TEMPLATE_LANGUAGE` (padrão `pt_BR`). O template aprovado pela Meta deve ter exatamente um parâmetro de texto no corpo, por exemplo: `Falha na compra Lucof: {{1}}. Verifique o painel administrativo.` Um retorno positivo da API indica aceitação para envio, não confirmação de entrega. Sem essa configuração, os alertas continuam registrados no painel.

Os eventos do Telegram ficam em `telegram_notifications`: pedido iniciado (pagamento pendente), pagamento aprovado, recusado ou cancelado, reembolso, falha ao iniciar o checkout e pagamento indisponível. Cada evento por pedido é registrado uma vez. O painel **Telegram** mostra o estado do envio e permite reenviar eventos pendentes ou com falha. Para ligar `@chatCRdev_bot`, o administrador insere o token somente no formulário protegido do painel, abre o link de vinculação no Telegram da conta destinatária e confirma a conexão. O token é criptografado com AES-GCM em `telegram_settings`; a chave `LUCOF_TELEGRAM_ENCRYPTION_KEY` fica apenas como segredo na hospedagem. Um telefone, sozinho, não identifica um chat na Bot API. Não publique o token no repositório ou no chat. O envio só é considerado aceito quando a API do Telegram responde com `ok: true`; isso não comprova leitura da mensagem.

Para edição no VS Code: `npm ci`, `npm run db:generate` quando mudar o esquema, `npm run build` e `npm start` para a prévia local. As migrações D1 locais precisam ser aplicadas antes de testar contas. O build gera `dist/`, que não é fonte editável.

`build_preview.py` é um script histórico da versão estática e não faz parte do build atual.

## Avaliações na página inicial

Seis trechos curtos de avaliações de produtos Lucof/Lucovita foram conferidos em 02/11/2026 em **Central do Vendedor Shopee → Gerenciar Avaliações**, na loja `natu_gyn`, e adicionados à página inicial em `public/assets/catalog-ui.js`. Três avaliações Lucovita incluem fotos enviadas pelos respectivos compradores, verificadas visualmente e salvas em `public/assets/avaliacoes/`. O link público da loja é `https://shopee.com.br/natu_gyn`. A seção é uma seleção editorial estática, não uma sincronização automática nem a nota geral da loja. Os nomes dos compradores e IDs de pedidos não são publicados.

## Black Friday

O banner da página inicial alterna entre três slides; seus controles ficam em `public/assets/lucof-hero.js`. As cores da campanha e os preços riscados ficam em `public/assets/lucof-blackfriday.css`. O desconto foi aplicado aos 28 produtos e às 84 opções de kit pelo script `scripts/apply-black-friday.mjs`. Os valores anteriores foram preservados em `original_total_cents` e `original_price_cents`. Os novos valores estão em `public/catalog-products.json` e `public/catalog.json`; este último é a fonte de preço do carrinho, do pedido e do Mercado Pago. O arredondamento é feito em centavos para o total de cada kit. A campanha não tem encerramento automático configurado.
