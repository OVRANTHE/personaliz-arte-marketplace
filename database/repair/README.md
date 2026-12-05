# Reparo do banco de produção

O banco em produção ficou no schema antigo (catálogo/WhatsApp). As migrações
`0004`–`0009` de `database/migrations/` nunca foram aplicadas e a `0004` não roda
como está porque `categories`, `orders`, `payments`, `store_settings` e
`support_tickets` já existem com outro formato.

`2026-11-30_reparo_producao.sql` é um script **operacional, de uso único**, que
faz a ponte entre o schema atual e o schema das migrações. Ele não substitui as
migrações e não deve ser incluído no fluxo normal de deploy.

## Antes de rodar

1. Faça backup do projeto Supabase (Database → Backups) e/ou exporte as tabelas
   `products` e `categories` em CSV.
2. Confirme que `orders`, `payments`, `coupons`, `customer_addresses`,
   `support_tickets` e `store_settings` estão vazios. O script **aborta** se
   encontrar qualquer registro nessas tabelas.
3. Rode o arquivo inteiro no SQL Editor do Supabase, uma única vez.

O script preserva os produtos e recria as categorias a partir dos produtos,
mantendo nome, posição e ativação. As tabelas antigas vazias são descartadas e
recriadas pelas migrações.

## Se um bloco falhar

O arquivo tem três blocos de transação:

1. verificações + limpeza do legado + `0004` adaptada;
2. `0007` (valores de enum);
3. `0005`, `0006`, `0008` e `0009`.

Se o bloco 1 falhar, nada foi alterado. Se o bloco 2 ou 3 falhar, o bloco 1 já
foi confirmado: **não rode o arquivo desde o começo** (a trava vai abortar).
Execute a partir do bloco que falhou ou peça ajuda com a mensagem de erro.

## Depois de rodar

- Publique o código novo. O site Lovable atual ainda é a versão antiga.
- Configure os Secrets: `SUPABASE_SERVICE_ROLE_KEY`, credenciais do Mercado Pago
  e `PUBLIC_SITE_URL`.
- Crie/confirme o usuário administrador. A migração `0001` dá papel `admin` ao
  e-mail `personalizartpersonalizart0@gmail.com` quando ele é confirmado. Para
  outro e-mail, crie o usuário no Auth e insira o papel em `public.user_roles`.
- Reenvie as fotos reais dos produtos pelo painel. O banco antigo só tinha duas
  URLs de imagem legadas e cinco produtos sem foto.
- Ligue o controle de estoque produto a produto no painel; a migração deixa
  `track_stock = false` nos produtos existentes de propósito.
