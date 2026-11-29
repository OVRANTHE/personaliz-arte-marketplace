# PersonalizArte — Auditoria da especificação de e-commerce completo (Fase 6)

Data: 28/11/2026 · Referência: "Atualização de escopo — e-commerce completo, Mercado Pago, área do cliente, área administrativa e BI".

Legenda: ✅ existe e atende · 🟡 parcial · ❌ não existe · ⚠️ contradiz a especificação

## 1. O que já existe

| Área | Situação | Onde |
| --- | --- | --- |
| Catálogo, página de produto, galeria com zoom, carrinho persistente | ✅ | `storefront.tsx`, `produto.$slug.tsx`, `cart-store.ts` |
| Checkout com preço/frete/cupom calculados no banco (`quote_order`, `place_order`) e reserva de estoque | ✅ | `checkout.tsx`, `orders.server.ts`, migração 0004 |
| PIX (QR Code, copia e cola, expiração) | ✅ | `pix-panel.tsx`, `mercadopago.server.ts` |
| Cartão de crédito com Card Payment Brick (token, sem dados de cartão no servidor) | ✅ | `card-panel.tsx`, `mercadopago-sdk.ts` |
| Webhook com validação `x-signature` e reconsulta do pagamento na API | ✅ | `api/webhooks/mercadopago.ts` |
| Expiração de reservas (cron + na consulta) | ✅ | `api/cron/expire-orders.ts`, `expire_pending_orders` |
| Tabelas de pedidos, itens, pagamentos, eventos, cupons, clientes, endereços, estoque | ✅ | migração 0004 |
| Área do cliente: resumo, perfil, pedidos, detalhe, endereços | ✅ (em `/conta`) | `conta.*.tsx` |
| Painel: dashboard, pedidos, produtos, categorias, estoque, clientes, cupons, relatórios, configurações | ✅ | `admin.*.tsx`, migrações 0005–0006 |
| Imagens: upload, remoção, reordenação, principal, biblioteca da loja | ✅ | `admin.produtos.$id.tsx` |
| Anexos do cliente (imagens, PDF, áudio) visíveis e baixáveis no painel | ✅ | `admin.pedidos.$id.tsx` |
| Relatório de vendas por período com CSV (dados reais) | ✅ | `admin_sales_report` |

## 2. Parcialmente implementado

| Item da especificação | Situação atual | Falta |
| --- | --- | --- |
| Cartão de débito | 🟡 Brick só oferece crédito | Habilitar débito no Brick e registrar `debit_card` |
| "Pago somente após webhook" | ⚠️ cartão aprovado na resposta da API e consulta automática ao abrir o pedido também marcam como pago; o admin também pode marcar "Pago" manualmente | Confirmação exclusiva pelo webhook |
| Conciliação automática | 🟡 reconsulta pontual | Registro de cada notificação recebida, tarifa e valor líquido do Mercado Pago, divergências visíveis |
| Registro de transações | 🟡 tabela `payments` sem tarifa, valor líquido, data de aprovação e reembolsos | Colunas novas + log de notificações |
| Reembolsos | ⚠️ admin muda o status para "Reembolsado" sem devolver o dinheiro | Reembolso real pela API do Mercado Pago, total ou parcial, confirmado pelo webhook |
| Estornos (chargeback) | ⚠️ tratados como "reembolsado" | Status próprio `charged_back` e alerta ao admin |
| Timeline Recebido → Pago → Em Produção → Separação → Enviado → Entregue / Cancelado | 🟡 falta "Separação" | Novo status `ready_to_ship` |
| Atualização em tempo real | 🟡 a página atualiza a cada 60 s | Supabase Realtime em pedidos, eventos e pagamentos |
| Cliente consulta pagamentos e comprovantes | 🟡 vê só o status | Lista de transações e comprovante imprimível |
| Rotas `/cliente/...` | 🟡 existem em `/conta/...` | Mover para `/cliente/...` e redirecionar as antigas |
| Login exclusivo `/admin/login` | 🟡 login embutido em `/admin` e opção na tela do cliente | Rota própria; painel redireciona para ela |
| Produtos: duplicar | ❌ | Duplicar produto com imagens |
| Imagens: trocar | 🟡 dá para remover e enviar outra, sem manter a posição | Substituir no mesmo lugar |
| Clientes: editar, frequência, ticket médio | 🟡 só consulta, total e quantidade | Edição e métricas |
| Produção | 🟡 só pela mudança de status do pedido | Quadro de produção (fila → produção → separação → envio) |
| Financeiro | 🟡 só no relatório | Módulo com recebimentos, tarifas, líquido, reembolsos, estornos e conciliação |

## 3. Não existe

| Item | Observação |
| --- | --- |
| Atendimento (chamados cliente ↔ loja) | Exige tabelas novas (`support_tickets`, `support_messages`) |
| BI com 8 dashboards (Vendas, Financeiro, Estoque, Produtos, Clientes, Funil, Produção, Atendimento) com KPIs, metas, semáforo, diagnóstico, recomendações, comparação de períodos e drill-down | Exige tabela de metas e funções de agregação |
| Funil (visitas → produto → carrinho → checkout → pedido → pago) | Não há registro de visitas e eventos; exige tabela de eventos e rastreamento próprio (sem ferramentas externas). O funil só terá dados a partir da implantação |

## 4. Inconsistências com a especificação

1. **WhatsApp como caminho de compra** ⚠️ — "Enviar pelo WhatsApp" no carrinho e no carrinho lateral, "Prefere combinar pelo WhatsApp?" no checkout e, com o pagamento desligado, o checkout manda concluir pelo WhatsApp. O WhatsApp deve ficar só como atendimento.
2. **Pedido marcado como pago fora do webhook** ⚠️ — ver item 2.
3. **"Reembolsado" sem devolver dinheiro** ⚠️ — ver item 2.
4. **Chargeback igual a reembolso** ⚠️.
5. **Produtos "sob consulta"** (sem preço) não podem ser comprados no site. Continuam permitidos, mas o painel deve sinalizar que estão fora da venda online.
6. **Rotas** `/conta` e o login do admin dentro do `/admin` diferem do padrão pedido.

## 5. Plano de execução

| Etapa | Entrega | Banco |
| --- | --- | --- |
| **1 · Fluxo de compra e pagamento** | Status "Separação"; cartão de débito; pago só pelo webhook; registro de notificações, tarifa e líquido; reembolso total/parcial pela API; estorno; comprovantes; tempo real; remoção do WhatsApp como compra; rotas `/cliente/*` e `/admin/login` | `0007_enum_values.sql`, `0008_payments_flow.sql` |
| **2 · Operação no painel** | Duplicar produto; trocar imagem; editar cliente com frequência e ticket médio; quadro de Produção; módulo Financeiro (recebimentos, tarifas, reembolsos, estornos, conciliação) | `0009_operations.sql` |
| **3 · Atendimento** | Chamados pelo cliente (por pedido ou geral) com mensagens e anexos; painel de atendimento com SLA | `0010_support.sql` |
| **4 · BI** | 8 dashboards com KPIs, metas editáveis, semáforo, diagnóstico e recomendações por regras sobre dados reais, comparação com o período anterior e drill-down para as listas do painel; registro de eventos do funil | `0011_bi.sql` |

### Situação

| Etapa | Status |
| --- | --- |
| 1 · Fluxo de compra e pagamento | ✅ Implementada (28/11/2026) — aplicar `0007`, depois `0005`/`0006` (reaplicar se já aplicadas) e `0008` |
| 2 · Operação no painel | ⏭️ Próxima |
| 3 · Atendimento | 🔜 |
| 4 · BI | 🔜 |

**Etapa 1 — o que mudou**

- Pedido só vira "Pago" pelo webhook validado do Mercado Pago. A resposta do cartão e a consulta da página deixam o pedido "em análise" até a notificação chegar. O admin não marca mais "Pago" nem "Reembolsado".
- Cada notificação recebida fica em `payment_notifications` (assinatura válida ou não, resultado do processamento).
- `payments` guarda tipo, tarifa, valor líquido, valor reembolsado e data de aprovação devolvidos pelo Mercado Pago.
- Reembolso total ou parcial pelo painel chama a API de reembolsos; o pedido muda para "Reembolsado" (e devolve o estoque) quando o webhook confirma. Estorno (chargeback) tem status próprio e alerta interno.
- Cartão de débito habilitado no Card Payment Brick.
- Status "Em separação" (`ready_to_ship`) e linha do tempo Recebido → Pago → Em produção → Separação → Enviado → Entregue.
- Cliente: `/cliente/minha-conta`, `/cliente/pedidos`, `/cliente/pedidos/$id` (tempo real via Supabase Realtime, pagamentos, rastreio), `/cliente/comprovante/$id`, `/cliente/perfil`, `/cliente/enderecos`. Endereços antigos `/conta/*` redirecionam.
- Admin: login exclusivo em `/admin/login`; o painel redireciona para lá quem não está autenticado.
- WhatsApp removido como caminho de compra (carrinho, carrinho lateral e checkout); continua como atendimento.

**Atenção em desenvolvimento:** o Mercado Pago só envia webhook para URL pública HTTPS (`PUBLIC_SITE_URL`). Em `localhost`, o pedido fica "em análise" até a notificação chegar — use a URL publicada ou um túnel HTTPS para testar o pagamento de ponta a ponta.

Regras mantidas em todas as etapas: dinheiro e estoque só em funções do Postgres; o navegador nunca grava pedidos, preços ou estoque; o painel exige `has_role` + RLS; o Mercado Pago é consultado pelo servidor; nenhum dado simulado.
