# Resumo do Projeto — Loja Oficial Lucof (`lucof.com.br`)

Documento de continuidade para trabalhar neste repositório em qualquer computador. **Nenhuma senha, token ou chave secreta está salva neste arquivo.**

---

## 1. Infraestrutura e Deploy
- **Repositório GitHub:** `correolucof-ctrl/loja-lucof` (privado, branch `main`)
- **Hospedagem:** Cloudflare Workers (`loja-lucof`) na conta `correo.lucof@gmail.com`
- **Deploy automático:** cada `git push` na branch `main` dispara o **Cloudflare Workers Builds** (`npm run deploy:cloudflare`) e publica em `https://lucof.com.br` e `https://www.lucof.com.br`.
- **Banco de dados:** Cloudflare D1 `lucof-loja` (binding `DB`).
- **Segredos ativos na Cloudflare (criptografados):**
  - `MERCADO_PAGO_ACCESS_TOKEN`
  - `MERCADO_PAGO_WEBHOOK_SECRET`
  - `LUCOF_TELEGRAM_ENCRYPTION_KEY`
- **Variáveis de ambiente ativas:** `LUCOF_CHECKOUT_ENABLED=1`, `LUCOF_PUBLIC_BASE_URL=https://lucof.com.br`, `LUCOF_SHIPPING_CENTS=0` (frete grátis em toda a loja).
- **Cron Trigger:** executa a cada 15 minutos conciliando pedidos pendentes no Mercado Pago.

---

## 2. Regras de Negócio Fechadas e Publicadas

### A. Precificação dos 29 Produtos (Revista de Distribuidor)
- Script reprodutível: `scripts/apply-revista-pricing.mjs` (fonte: seção LUCOF/Lucovita da revista `revista-lucof.vercel.app`, 29 produtos).
- **Valor riscado (sem promoção):** `valor_revista × 4,5` (+350% a mais), exato em centavos.
- **1 unidade:** `valor_revista × 3,5` (350% do valor da revista), exato em centavos.
- **2 unidades (card fechado):** `10% OFF` sobre `2 × preço_1_unid`.
- **3 unidades (card fechado):** `20% OFF` sobre `3 × preço_1_unid`.
- **Valor economizado (`Economize R$ X`):** diferença entre o valor riscado (`4,5×`) e o valor final.

### B. 11 Kits Prontos (`public/kit-definitions.json` + `scripts/sync-kits.mjs`)
- Valor riscado = soma dos 3 frascos em `4,5×`.
- **1 kit:** `20% OFF` sobre a soma dos 3 frascos em `3,5×`.
- **2 kits:** `30% OFF` (`20% + 10%`).
- **3 kits:** `40% OFF` (`20% + 20%`).
- Kits prontos (`kit-*`) **não entram** na contagem de unidades avulsas do desconto progressivo.

### C. Desconto Progressivo Mix-and-Match (Frontend + Servidor + Mercado Pago)
Implementado de forma idêntica em `public/assets/lucof-app.js` e `app/api/[...path]/route.ts`:
- **Cards de 2/3 unidades (`--2`, `--3`) e kits prontos (`kit-*`):** entram fechados com seu desconto próprio e **não se misturam** com avulsos.
- **Unidades avulsas (`--1`, iguais ou misturadas):**
  - Ordenadas internamente do **menor valor para o maior valor** (sem expor essa regra interna ao cliente).
  - Formam **trios de 3 unidades com 20% OFF** (pegando os menores valores primeiro).
  - Se sobrarem **2 unidades**, formam **1 dupla com 10% OFF**.
  - Se sobrar **1 unidade** (sempre a mais cara), fica sem desconto (`0%`).
  - No servidor (`POST /api/checkout`), o desconto é distribuído nos itens enviados à API de Orders do Mercado Pago com soma exata até o último centavo.

### D. Visual, Banners e Responsividade
- **Banner principal (`.hero-carousel-dynamic`):** 5 slides dinâmicos em HTML/CSS sincronizados automaticamente com `catalog-products.json` e `kits.json`, altura padronizada (`450px` desktop / `630px` tablet / `660px` celular), todos os frascos do mesmo tamanho e alinhados na mesma base, Slide 3 com 3 frascos em fundo transparente.
- **Segundo banner (`.line-carousel`):** 4 slides editoriais unificados (altura padronizada `380px` desktop / `510px` tablet / `480px` celular), frascos do mesmo tamanho.
- **Swipe por toque:** `public/assets/lucof-hero.js` suporta deslizar com os dedos em ambos os banners em celulares e tablets; carrosséis de Kits, Categorias, Destaques e Avaliações têm rolagem nativa por toque.
- **Cards de Kits e Destaques:** 4 por tela (desktop amplo), 3 (notebook), 2 (tablet) e **1 card (`84%`) + ponta do próximo visível** abaixo de `600px`.

### E. Avaliações (100% Lucof / Lucovita) + Upload de Mídia pronto para R2
- Avaliações da marca NatuGyn foram removidas; permanecem apenas avaliações reais **Lucof / Lucovita** (4 vídeos de *Melatonina + Triptofano Lucovita* com textos, estrelas e datas reais da Shopee + 6 avaliações Lucof/Lucovita).
- Formulário **Avalie um produto Lucof** (`public/assets/lucof-reviews-form.js`), API (`app/api/[...path]/route.ts`), migração (`drizzle/0011_review_media.sql`) e **Admin → Avaliações** (`public/assets/lucof-admin.js`) já suportam **até 3 fotos (5 MB cada)** e **1 vídeo (25 MB)**.
- **Para ativar fotos e vídeos depois de cadastrar o cartão no Cloudflare R2 (sem mexer no código):**
  1. Criar o bucket R2 `lucof-review-media` na Cloudflare;
  2. Em **Workers & Pages → `loja-lucof` → Settings → Bindings**, adicionar um binding **R2 bucket** com nome **`REVIEW_MEDIA`** apontando para `lucof-review-media`.

### F. Conta do Cliente, Segurança, Legal e SEO
- **Minha conta (`public/conta/index.html`):** *Meus pedidos* com status + código de rastreio e botão Copiar (`GET /api/orders`), *Meus endereços* (`GET/POST/DELETE /api/addresses`), *Alterar minha senha* (`PATCH /api/me/password`), *Esqueci minha senha* via WhatsApp + botão *Nova senha* no **Admin → Usuários** (`POST /api/admin/users/reset-password`).
- Cadastro simplificado: senha mínima de **8 caracteres**; opção pública *Administrador* removida (apenas *Cliente* e *Revendedor*).
- Carrinho limpo automaticamente ao confirmar pagamento aprovado em `/pedido/`.
- **Rodapé e páginas legais:** `Lucof Suplementos · CNPJ 63.160.079/0001-38 · Goiânia - GO`, WhatsApp `(11) 97627-3100`, e páginas em `public/institucional/` (`trocas-e-devolucoes.html`, `privacidade.html`, `termos.html`).
- **SEO & Compartilhamento:** favicon, Open Graph / Twitter Card, `public/robots.txt` e `public/sitemap.xml` (45 URLs).

### G. Banco D1 & Telegram Conectado
- Banco D1 `lucof-loja` foi zerado e recriado com 2 contas ativas:
  - **Admin:** `kayo.ribeiro.90@gmail.com` (`Caio César Ribeiro`, `administrador`)
  - **Cliente:** `caio.ribeiro.90@outlook.com` (`Caio César Santos`, `cliente`)
  - *(Recomendado trocar a senha inicial de ambas em **Minha conta → Alterar minha senha**.)*
- **Telegram (`@chatCRdev_bot`):** pareado e testado (`{"sent":true}`), enviando alertas para **novos cadastros**, **novas avaliações**, **pedidos iniciados**, **pagamentos aprovados/recusados/cancelados/reembolsados** e **falhas de checkout**.
- Teste ponta a ponta já validado até a tela do Mercado Pago (`POST /api/checkout` HTTP 201 com desconto progressivo de 10% em 2 itens misturados, pedido de teste `f5f4f52e4b1b44e9ac5adf17f8302a8d` aguardando pagamento).

---

## 3. Únicos Passos Pendentes para Abrir Vendas
1. **Mercado Pago (Webhook de Produção + 1 compra real de teste):**
   - Abrir `https://www.mercadopago.com.br/developers/panel/app/3351367083440212` (requer validação 2FA do titular no final `0055`), conferir que o Webhook de produção aponta para `https://lucof.com.br/api/webhooks/mercadopago` (evento `Orders`) com o mesmo segredo salvo na Cloudflare.
   - Fazer 1 compra real de teste via Pix → conferir status `Pago` automático → conferir em **Admin → Expedição** e alerta no Telegram → estornar o teste (e apagar o pedido de teste anterior `f5f4f52e4b1b44e9ac5adf17f8302a8d` no D1, se desejar).
2. **Novo e-mail da Lucof:**
   - Definir se será e-mail profissional (`contato@lucof.com.br` via Cloudflare Email Routing / Zoho Mail) ou novo Gmail e atualizar em `public/assets/lucof-shell.js` e `public/institucional/*.html`.
3. **Opcional futuro:** ativar o bucket Cloudflare R2 `lucof-review-media` (`REVIEW_MEDIA`) para liberar fotos/vídeos nas avaliações.
