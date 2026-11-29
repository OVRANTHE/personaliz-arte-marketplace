# PersonalizArte

## Etapa 1 — Catálogo e pedidos pelo WhatsApp (concluída)
- [x] Identidade visual, catálogo, pesquisa, categorias, personalização, carrinho e mensagem de pedido pelo WhatsApp.
- [x] Destaques, sobre, contatos, SEO; WhatsApp (12) 99113-0311 e Instagram @personalizarte012.
- [x] Sete produtos reais com preços, capacidades e dimensões.
- [x] Acesso administrativo protegido e cadastro/edição de produtos com foto.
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
- [x] Fase 5 · Painel administrativo completo: dashboard, pedidos (status, rastreio, anotações, anexos do cliente), produtos (especificações, galeria, fotos da loja), categorias, estoque e movimentações, clientes, cupons, relatórios com CSV e configurações.
- [x] Fase 5 · Área do cliente separada: `/conta`, `/conta/perfil`, `/conta/pedidos`, `/conta/pedidos/$id`, `/conta/enderecos`; checkout preenchido com o perfil.
- [x] Fase 5 · Anexos do cliente: fotos, logos, artes (PDF) e áudio, com nome original e download no painel.
- [ ] Aplicar `database/migrations/0005_admin_panel.sql` e `0006_admin_complete.sql` no Supabase.
- [ ] Criar o administrador de desenvolvimento (`database/seeds/dev_admin.sql`) e importar as fotos em /admin/produtos > "Importar fotos da loja".
- [ ] Favoritos do cliente (exige uma tabela nova; não incluído).
- [ ] Fase 6 · E-mails transacionais, frete por CEP e notificação opcional ao GestECH.
