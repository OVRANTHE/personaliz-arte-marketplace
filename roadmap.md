# PersonalizArte

## Etapa 1 — Catálogo e pedidos pelo WhatsApp (concluída)
- [x] Identidade visual, catálogo, pesquisa, categorias, personalização, carrinho e mensagem de pedido pelo WhatsApp.
- [x] Destaques, sobre, contatos, SEO; WhatsApp (12) 99113-0311 e Instagram @personalizarte012.
- [x] Sete produtos reais com preços, capacidades e dimensões.
- [x] Gestão operacional integrada ao CRM GestECH.
- [x] Marcação clicável na foto e gravação/anexo de áudio.

## Etapa 2 — E-commerce completo (ver docs/AUDITORIA_E_PLANO.md)
- [x] Fase 0 · Auditoria e plano de migração.
- [x] Fase 1 · Banco: categorias, estoque com movimentação, clientes, cupons, pedidos, pagamentos, funções atômicas e RLS.
- [x] Fase 2 · Página de produto, carrinho compartilhado, personalização com imagens de exemplo.
- [x] Fase 3 · Checkout com cotação no servidor, cupom, frete/retirada, PIX e cartão (Mercado Pago), webhook e expiração de reservas.
- [x] Fase 4 · Área do cliente com pedidos (base).
- [ ] Aplicar `database/migrations/0004_ecommerce_core.sql` no Supabase.
- [ ] Cadastrar credenciais do Mercado Pago e configurar o webhook.
- [ ] Lançar o estoque inicial dos produtos que terão controle de saldo.
- [x] Fase 5 · Operação da loja pelo CRM GestECH; o site não expõe painel administrativo.
- [x] Fase 5 · Área do cliente separada: `/conta`, `/conta/perfil`, `/conta/pedidos`, `/conta/pedidos/$id`, `/conta/enderecos`; checkout preenchido com o perfil.
- [x] Fase 5 · Anexos do cliente: fotos, logos, artes (PDF) e áudio, com nome original e download no painel.
- [ ] Favoritos do cliente (exige uma tabela nova; não incluído).
- [ ] Fase 6 · E-mails transacionais, frete por CEP e notificação opcional ao GestECH.
