# PersonalizArte — Auditoria e plano de migração para e-commerce

Data: 26/11/2026 · Escopo: repositório `personaliz-arte-marketplace` (Lovable / TanStack Start / Supabase)

---

## 1. Auditoria do sistema atual

### 1.1 Tecnologias

| Camada | Tecnologia | Observação |
| --- | --- | --- |
| Framework | TanStack Start 1.168 + TanStack Router 1.170 (SSR, file-based routing) | Gerenciado pelo template do Lovable; build com Vite 8 + Nitro (alvo Cloudflare Workers) |
| UI | React 19, Tailwind CSS v4 (tokens oklch em `src/styles.css`), shadcn/ui (Radix), lucide-react, sonner | ~45 componentes em `src/components/ui` |
| Dados no cliente | TanStack Query 5 (loaders com `ensureQueryData`) | |
| Backend | Server functions do TanStack Start (`createServerFn`) + rotas de servidor (`/api/...`) | CSRF ativo para server functions (`src/start.ts`) |
| Banco/Auth/Storage | Supabase (Lovable Cloud): Postgres com RLS, Auth (e-mail/senha, Google, Lovable OAuth), Storage privado | Tipos em `src/integrations/supabase/types.ts` |
| Validação | Zod 3 | |
| Testes | Vitest + Testing Library (jsdom) | 4 arquivos de teste |
| Migrações | SQL em `drizzle/migrations` (0000–0003) | `AGENTS.md` pede que o schema seja alterado pelo Lovable |

### 1.2 Arquitetura encontrada

```
Navegador ──► Rotas (/ /catalogo /sobre /contato) ──► Storefront (um componente de ~20 KB)
                │                                        ├─ carrinho em useState + localStorage
                │                                        └─ modal de personalização
                ├─► /checkout ──► createStoreOrder ──► GestECH (CRM externo, 127.0.0.1:3001)
                │                 payStoreOrder   ──► "pagamento simulado"
                ├─► /admin ──► CRUD de produtos (Supabase + RLS has_role)
                └─► /personalizacao/$id ──► link privado (UUID) com foto marcada + áudio

listProducts (GET público) ──► GestECH /products  (3 s timeout)
                           ──► UPDATE em products com service role  ← escrita a cada leitura
                           ──► Supabase products
                           ──► GestECH /stock     (3 s timeout)
```

### 1.3 Funcionalidades existentes

- Vitrine: home, catálogo com busca sem acento, filtro por categoria e ordenação, sobre, contato, SEO por rota.
- Personalização: marcação clicável na foto (coordenadas normalizadas), texto livre, gravação/anexo de áudio (WebM/OGG/MP4/MP3/WAV, 10 MB) com validação de assinatura binária, link privado de compartilhamento.
- Carrinho em `localStorage`, mensagem de pedido formatada para WhatsApp.
- Checkout demonstrativo: dados do cliente com validação de CPF, pedido criado no GestECH, pagamento PIX/cartão **simulado**.
- Admin: login (e-mail/senha, Google, Lovable), papel `admin` verificado no banco, cadastro/edição/exclusão de produto com foto privada, promoção automática do e-mail da loja a admin após confirmação.
- Integração GestECH: rota `/api/personalizarte/sync` com segredo compartilhado; notificação de produto salvo/excluído.

### 1.4 Componentes reaproveitáveis

| Item | Reuso |
| --- | --- |
| Design system (`styles.css`, `Button` com variantes `store`, `whatsapp`, `category`) | Mantido e estendido |
| `MarkedPhoto`, gravação de áudio, `validateMedia`, `checkMediaSignature` | Mantidos; ampliados com imagens de referência |
| `isValidCpf`, `addressSchema`, `customerSchema` | Mantidos e endurecidos (CPF obrigatório, UF/CEP normalizados) |
| `catalog.ts` (tipos, `money`, `filterProducts`, `orderMessage`, `whatsappUrl`) | Mantido; ganhou slug, estoque e ordenação |
| Auth Supabase + `has_role` + RLS | Base do admin e da nova área do cliente |
| Bucket privado + links assinados | Padrão replicado para referências e fotos de pedido |
| Rota de sincronização GestECH | Mantida (opcional) |
| shadcn/ui (tabela, diálogo, select, gráfico…) | Disponível para o novo painel administrativo |

### 1.5 Problemas encontrados

| # | Gravidade | Problema | Tratamento |
| --- | --- | --- | --- |
| 1 | Crítica | Pagamento era simulado e o pedido dependia de um CRM em `127.0.0.1:3001`; em produção o checkout não funciona | Pedidos, pagamentos e estoque nativos no Supabase + Mercado Pago real |
| 2 | Crítica | Estoque vinha do GestECH com padrão `0` quando offline → em produção todos os produtos aparecem "Sem estoque" | Estoque no Postgres com reserva atômica |
| 3 | Alta | `listProducts` (GET público) fazia `UPDATE` em produtos com a service role a cada visita e até 3 chamadas de rede com timeout de 3 s | Leitura pura do Supabase, sem efeitos colaterais |
| 4 | Alta | Não havia reserva de estoque: dois clientes podiam comprar a última unidade | `place_order` trava as linhas (`FOR UPDATE`) e reserva; expiração devolve |
| 5 | Alta | `upsert(..., onConflict: 'sku')` da sincronização falha porque o índice de SKU era parcial | Restrição `UNIQUE (sku)` completa na migração 0004 |
| 6 | Média | Carrinho duplicado em dois componentes (vitrine e checkout) sem sincronização entre abas | `cart-store` único com `useSyncExternalStore` |
| 7 | Média | Sem página de produto (modal sem URL) → sem SEO por produto e sem link compartilhável | Rota `/produto/$slug` com SSR e metatags |
| 8 | Média | Sem área do cliente, cupons, frete, categorias gerenciáveis ou histórico de pedidos | Implementados nas fases 1–4 |
| 9 | Baixa | `drizzle/migrations/meta/_journal.json` lista só 0000–0001 (0002–0003 aplicadas fora do journal) | Novas migrações versionadas em `database/migrations/` |
| 10 | Baixa | Textos de erro 404/500 em inglês | Traduzidos |

---

## 2. Arquitetura alvo

```
Navegador
 ├─ Vitrine SSR: / · /catalogo · /produto/$slug · /carrinho
 ├─ Checkout: /checkout ──► quoteCheckout (cotação) ──► createOrder ──► /pedido/$id?token=
 ├─ Pagamento: PIX (QR Code + copia e cola) · Cartão (Card Payment Brick, token no navegador)
 ├─ Cliente: /conta (login, pedidos da conta + pedidos deste navegador)
 └─ Admin: /admin (Fase 5)

Server functions (TanStack Start)                 Rotas de servidor
 ├─ catalog.functions  (listProducts, getProduct)  ├─ POST /api/webhooks/mercadopago  (x-signature + re-consulta)
 ├─ orders.functions   (quote, create, pix, card,  ├─ POST /api/cron/expire-orders     (LOVABLE_CRON_SECRET)
 │                      cancel, getOrder, myOrders)└─ POST /api/personalizarte/sync   (GestECH, opcional)
 └─ *.server.ts carregados via import() dinâmico

Postgres (Supabase) — fonte única da verdade
 ├─ Tabelas: products, categories, stock_movements, customers, customer_addresses,
 │           orders, order_items, payments, order_events, coupons, coupon_redemptions,
 │           store_settings, personalizations
 └─ Funções atômicas: quote_order, place_order, release_order, expire_pending_orders,
                      mark_order_paid, restock_order, evaluate_coupon,
                      admin_adjust_stock, admin_update_order_status
```

### Ciclo de vida do pedido

```
pending_payment ──(pagamento aprovado)──► paid ──► in_production ──► shipped ──► delivered
      │                                    │            │               │            │
      ├─(prazo vence)──► expired ─(PIX pago depois)─► paid (reserva refeita ou alerta de falta)
      └─(cliente/loja cancela)──► cancelled                └──────────► cancelled / refunded (devolve estoque)
```

### Estoque

- `products.stock` = saldo disponível para venda. `track_stock = false` vende sob encomenda (sem limite).
- Toda alteração gera `stock_movements` (`entrada`, `saida`, `ajuste`, `reserva`, `liberacao`, `devolucao`) com saldo após o movimento, pedido e usuário.
- Reserva no momento do pedido; liberação automática na expiração (padrão 60 min, configurável em `store_settings`); nada é devolvido duas vezes (o saldo líquido por pedido é recalculado a partir das movimentações).

### Segurança

- Preço, frete, desconto e estoque são calculados no banco; o navegador só envia `productId` e quantidade.
- Funções de pedido executáveis apenas pela `service_role`; funções de admin verificam `has_role(auth.uid(), 'admin')`.
- RLS: cliente lê somente os próprios pedidos/itens/eventos; anônimos não leem pedidos; cupons só para admin.
- Pedido de convidado acessível por `public_token` (UUID v4) comparado em tempo constante.
- Cartão: tokenização no navegador pelo SDK do Mercado Pago; o servidor recebe apenas o token.
- Webhook: assinatura HMAC-SHA256 validada e pagamento sempre re-consultado na API antes de mudar o pedido; valor divergente gera alerta interno em vez de aprovar.
- Uploads: tamanho e MIME limitados, assinatura binária conferida, buckets privados, links assinados de 1 h.

---

## 3. Plano de migração por fases

| Fase | Entrega | Status |
| --- | --- | --- |
| 0 | Auditoria, arquitetura alvo e plano (este documento) | ✅ Concluída |
| 1 | Banco: migração `0004_ecommerce_core.sql` (categorias, estoque, clientes, cupons, pedidos, pagamentos, funções atômicas, RLS) + tipos | ✅ Concluída |
| 2 | Vitrine: catálogo sem GestECH, página de produto `/produto/$slug`, carrinho compartilhado e página `/carrinho`, personalização com texto + ponto + áudio + **imagens de exemplo** | ✅ Concluída |
| 3 | Checkout real: cotação no servidor, cupom, frete/retirada, CEP automático, criação do pedido com reserva, PIX e cartão Mercado Pago, webhook, expiração, página do pedido com acompanhamento | ✅ Concluída |
| 4 | Área do cliente `/conta`: login/cadastro, pedidos da conta (vinculados pelo e-mail confirmado), pedidos do navegador | ✅ Concluída (base) · próximos: endereços salvos e edição de perfil |
| 5 | Painel administrativo `/admin`: dashboard, produtos (estoque, galeria, preço promocional), categorias, controle e movimentação de estoque, pedidos (status, rastreio, notas), clientes, relatórios, cupons, configurações da loja | ✅ Concluída (migrações `0005_admin_panel.sql` e `0006_admin_complete.sql`; área do cliente `/conta/*`; anexos com PDF; administrador de desenvolvimento em `database/seeds/dev_admin.sql`) |
| 6 | Operação: e-mails transacionais (pedido criado/pago/enviado), cálculo de frete por CEP (Correios/Melhor Envio), notificação opcional ao GestECH, monitoramento | 🔜 Planejada |

### Fase 5 — detalhamento (próxima entrega)

- Layout `/admin` com rotas filhas: `admin/index` (dashboard), `admin/produtos`, `admin/categorias`, `admin/estoque`, `admin/estoque/movimentacoes`, `admin/pedidos`, `admin/pedidos/$id`, `admin/clientes`, `admin/relatorios`, `admin/cupons`, `admin/configuracoes`.
- Migração `0005_admin_reports.sql`: funções `admin_dashboard(período)` e `admin_sales_report(período)` (faturamento, ticket médio, pedidos por status, mais vendidos, estoque baixo).
- O CRUD legado de produtos continua funcionando até ser substituído.

---

## 4. Como colocar no ar (checklist)

1. **Banco** — aplique `database/migrations/0004_ecommerce_core.sql` uma única vez (peça ao Lovable "aplique esta migração SQL" ou cole no SQL Editor do Supabase). Ela foi testada em PostgreSQL 16 sobre as migrações 0000–0003.
2. **Estoque** — a migração deixa os produtos atuais com `track_stock = false` (vendem sob encomenda). Para controlar estoque de um produto: `update products set track_stock = true where id = …;` e lance a entrada com `select admin_adjust_stock(id, 'entrada', quantidade, 'Contagem inicial');` (logado como admin) — ou pelo painel da Fase 5.
3. **Mercado Pago** — em *Suas integrações*: crie a aplicação (Checkout Transparente / Pagamentos online), habilite uma **chave PIX** na conta e copie as credenciais. Cadastre nos Secrets: `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_PUBLIC_KEY`, `MERCADOPAGO_WEBHOOK_SECRET`, `PUBLIC_SITE_URL`.
4. **Webhook** — em *Webhooks > Configurar notificações*, URL `https://SEU-DOMINIO/api/webhooks/mercadopago`, evento **Pagamentos**. Copie a assinatura secreta para `MERCADOPAGO_WEBHOOK_SECRET`.
5. **Expiração** — agende `POST /api/cron/expire-orders` a cada 5 min (Lovable Cron com `LOVABLE_CRON_SECRET`) ou ative o `pg_cron` (comando comentado no fim da migração). Mesmo sem cron, reservas vencidas são liberadas a cada novo pedido e quando o pedido é consultado.
6. **Teste ponta a ponta** com credenciais `TEST-` e os cartões de teste do Mercado Pago (titular `APRO` aprova, `OTHE` recusa); depois troque pelas credenciais de produção.
7. **Cupom de exemplo** — `insert into coupons (code, type, value, min_subtotal) values ('BEMVINDO10', 'percent', 10, 50);`

---

## 5. Arquivos desta entrega

### Criados

| Arquivo | Finalidade |
| --- | --- |
| `database/migrations/0004_ecommerce_core.sql` | Schema e regras de negócio do e-commerce |
| `docs/AUDITORIA_E_PLANO.md` | Este documento |
| `.env.example` | Variáveis de ambiente necessárias |
| `src/lib/cart-store.ts` | Carrinho compartilhado e persistente |
| `src/lib/order-status.ts` | Tipos e rótulos de pedido/pagamento (navegador) |
| `src/lib/order-history.ts` | Pedidos feitos neste navegador |
| `src/lib/orders.server.ts` | Serviço de pedidos (cotação, criação, acesso, pagamentos, sincronização) |
| `src/lib/orders.functions.ts` | Server functions da loja |
| `src/lib/optional-auth.ts` | Middleware de autenticação opcional (checkout de convidado) |
| `src/lib/payments/mercadopago.server.ts` | Cliente Mercado Pago (PIX, cartão, consulta, assinatura do webhook) |
| `src/components/store/store-shell.tsx` | Cabeçalho, busca, carrinho lateral, menu, rodapé |
| `src/components/store/product-card.tsx` | Card de produto com estoque e oferta |
| `src/components/store/cart-contents.tsx` | Linhas do carrinho, carrinho vazio, gaveta |
| `src/components/store/safe-image.tsx` | Imagem com estado de indisponível |
| `src/components/checkout/mercadopago-sdk.ts` | Carregamento do SDK e do Card Payment Brick |
| `src/components/checkout/pix-panel.tsx` | QR Code PIX, copia e cola, contagem regressiva |
| `src/components/checkout/card-panel.tsx` | Formulário seguro de cartão |
| `src/routes/produto.$slug.tsx` | Página de produto |
| `src/routes/carrinho.tsx` | Página do carrinho |
| `src/routes/pedido.$id.tsx` | Pagamento e acompanhamento do pedido |
| `src/routes/conta.tsx` | Área do cliente |
| `src/routes/api/webhooks/mercadopago.ts` | Webhook de pagamentos |
| `src/routes/api/cron/expire-orders.ts` | Expiração de reservas |
| `src/test/ecommerce.test.ts` | Testes de estoque, carrinho e Mercado Pago |

### Alterados

| Arquivo | Mudança |
| --- | --- |
| `src/integrations/supabase/types.ts` | Novas tabelas, enums e funções |
| `src/lib/catalog.ts` | Slug, estoque, oferta, ordenação, referências no carrinho |
| `src/lib/catalog.server.ts` | Novos campos, links assinados em lote, validação de imagem |
| `src/lib/catalog.functions.ts` | Catálogo sem GestECH, `getProduct`, `listCategories`, imagens de referência |
| `src/lib/catalog-query.ts` | Queries de categorias e produto |
| `src/lib/product-schema.ts` | Validação de imagens de referência |
| `src/lib/checkout-schema.ts` | Schema do checkout real, cupom, cotação, formatadores |
| `src/components/storefront.tsx` | Reestruturado sobre `StoreShell` e `ProductCard` |
| `src/components/personalization.tsx` | Imagens de exemplo, estoque, "Comprar agora" |
| `src/components/admin-login.tsx` | `AuthForm` reutilizável (admin e cliente) |
| `src/routes/__root.tsx` | `Toaster` e textos em português |
| `src/routes/catalogo.tsx` | Busca pela URL (`?busca=`) |
| `src/routes/checkout.tsx` | Checkout real |
| `src/routes/personalizacao.$id.tsx` | Exibe imagens de referência |
| `src/routes/index.tsx` | Descrição SEO |
| `src/styles.css` | Estilos de produto, carrinho, checkout, pedido e conta |
| `src/test/checkout-schema.test.ts` | Atualizado para o novo checkout |
| `AGENTS.md` (regras da aplicação) | Novas regras de e-commerce |
| `roadmap.md` | Situação por fase |

### Removido

| Arquivo | Motivo |
| --- | --- |
| `src/lib/checkout.functions.ts` | Checkout simulado via GestECH local, substituído por `orders.functions.ts` |

`src/routeTree.gen.ts` é regenerado automaticamente pelo plugin do TanStack Router no `vite dev`/`vite build`.
