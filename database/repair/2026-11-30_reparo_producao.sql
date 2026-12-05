-- =============================================================================
-- PersonalizArte · Reparo do banco de produção (schema legado → loja completa)
--
-- PROBLEMA QUE ESTE ARQUIVO RESOLVE
--   O banco em produção ficou no schema antigo (catálogo/WhatsApp). As migrações
--   0004–0009 do repositório nunca foram aplicadas. Como as tabelas antigas
--   categories/orders/payments/store_settings/support_tickets já existem com
--   outro formato, a 0004 não roda como está.
--
-- O QUE ELE FAZ
--   1. Confere que o banco está no estado legado esperado e ABORTA se houver
--      pedidos, pagamentos, cupons, endereços, atendimentos ou configurações
--      antigas com dados (para não apagar nada sem backup).
--   2. Preserva os 7 produtos e recria as 3 categorias a partir deles.
--   3. Descarta apenas as tabelas antigas VAZIAS que serão recriadas pela 0004.
--   4. Aplica a 0004 adaptada (colunas slug/stock/specifications já existentes),
--      depois a 0007 (valores de enum) e por fim 0005, 0006, 0008 e 0009.
--
-- COMO USAR
--   - Faça backup/export antes (Supabase → Database → Backups; ou exporte as
--     tabelas products/categories em CSV).
--   - Cole o arquivo inteiro no SQL Editor do Supabase e execute UMA vez.
--   - São 3 blocos de transação. Se um bloco falhar, ele volta atrás inteiro;
--     NÃO rode o arquivo inteiro de novo. Envie o erro para análise.
--   - Depois de aplicar: publique o código novo (o site Lovable atual ainda é a
--     versão antiga) e configure os Secrets (SUPABASE_SERVICE_ROLE_KEY,
--     Mercado Pago, PUBLIC_SITE_URL).
--
-- Verificado localmente em PostgreSQL 18 sobre uma réplica do schema real.
-- =============================================================================

-- ############################################################################
-- BLOCO 1/3 · Base: verificações, limpeza do legado e migração 0004
-- ############################################################################
BEGIN;

SET LOCAL lock_timeout = '20s';
SET LOCAL statement_timeout = '15min';

-- -----------------------------------------------------------------------------
-- 1. Travas de segurança
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_type text;
  v_count bigint;
BEGIN
  IF to_regclass('public.products') IS NULL THEN
    RAISE EXCEPTION 'Tabela public.products não encontrada. Este script é para o banco atual da loja.';
  END IF;
  IF to_regclass('public.categories') IS NULL THEN
    RAISE EXCEPTION 'Tabela public.categories não encontrada. Este script espera o schema legado.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'slug'
  ) THEN
    RAISE EXCEPTION 'O banco não parece ser o schema legado esperado (products.slug ausente).';
  END IF;
  IF to_regclass('public.orders') IS NOT NULL AND EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'number'
  ) THEN
    RAISE EXCEPTION 'O schema novo já está aplicado (orders.number existe). Nada foi alterado.';
  END IF;

  SELECT data_type INTO v_type
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'categories' AND column_name = 'id';
  IF v_type IS DISTINCT FROM 'uuid' THEN
    RAISE EXCEPTION 'Esperava categories.id do tipo uuid (schema legado), encontrei %.', coalesce(v_type, 'ausente');
  END IF;

  -- Nada que será descartado pode ter dados.
  IF to_regclass('public.orders') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.orders' INTO v_count;
    IF v_count > 0 THEN
      RAISE EXCEPTION 'Existem % pedido(s) no schema antigo. Exporte/limpe antes de rodar o reparo.', v_count;
    END IF;
  END IF;
  IF to_regclass('public.payments') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.payments' INTO v_count;
    IF v_count > 0 THEN
      RAISE EXCEPTION 'Existem % pagamento(s) no schema antigo. Exporte/limpe antes de rodar o reparo.', v_count;
    END IF;
  END IF;
  IF to_regclass('public.coupons') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.coupons' INTO v_count;
    IF v_count > 0 THEN
      RAISE EXCEPTION 'Existem % cupom(ns) no schema antigo. Exporte/limpe antes de rodar o reparo.', v_count;
    END IF;
  END IF;
  IF to_regclass('public.customer_addresses') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.customer_addresses' INTO v_count;
    IF v_count > 0 THEN
      RAISE EXCEPTION 'Existem % endereço(s) no schema antigo. Exporte/limpe antes de rodar o reparo.', v_count;
    END IF;
  END IF;
  IF to_regclass('public.support_tickets') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.support_tickets' INTO v_count;
    IF v_count > 0 THEN
      RAISE EXCEPTION 'Existem % atendimento(s) no schema antigo. Exporte/limpe antes de rodar o reparo.', v_count;
    END IF;
  END IF;
  IF to_regclass('public.store_settings') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.store_settings' INTO v_count;
    IF v_count > 0 THEN
      RAISE EXCEPTION 'Existem % configuração(ões) no formato antigo. Exporte/limpe antes de rodar o reparo.', v_count;
    END IF;
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Preserva nomes/posições das categorias antes de recriá-las
-- -----------------------------------------------------------------------------
CREATE TEMP TABLE _repair_products_before ON COMMIT DROP AS
SELECT count(*)::bigint AS total FROM public.products;

CREATE TEMP TABLE _legacy_categories ON COMMIT DROP AS
SELECT DISTINCT ON (lower(btrim(name)))
       left(btrim(name), 80) AS name,
       coalesce(position, 0) AS position,
       coalesce(active, true) AS active
  FROM public.categories
 WHERE name IS NOT NULL AND btrim(name) <> ''
 ORDER BY lower(btrim(name)), position;

-- -----------------------------------------------------------------------------
-- 3. Normaliza os produtos para os novos CHECKs/índices
-- -----------------------------------------------------------------------------
UPDATE public.products
   SET description = left(coalesce(nullif(btrim(description), ''), name), 5000)
 WHERE description IS NULL
    OR btrim(description) = ''
    OR char_length(description) > 5000;

UPDATE public.products
   SET category = left(coalesce(nullif(btrim(category), ''), 'Sem categoria'), 80)
 WHERE category IS NULL
    OR btrim(category) = ''
    OR char_length(category) > 80
    OR category IS DISTINCT FROM btrim(category);

UPDATE public.products
   SET sku = 'PA-' || id
 WHERE sku IS NULL OR btrim(sku) = '';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.products
     WHERE sku IS NOT NULL
     GROUP BY sku
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Há SKUs duplicados em public.products. Corrija antes de rodar o reparo.';
  END IF;
END $$;

-- specifications no banco antigo é text (''), mas a 0006 espera jsonb.
DO $$
DECLARE
  v_type text;
  r record;
BEGIN
  SELECT data_type INTO v_type
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'specifications';

  IF v_type IS NULL THEN
    RETURN; -- a 0006 adiciona a coluna depois
  END IF;

  -- remove CHECKs antigos que citam a coluna (inclusive stock)
  FOR r IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'public.products'::regclass
       AND contype = 'c'
       AND (pg_get_constraintdef(oid) ILIKE '%specifications%'
            OR pg_get_constraintdef(oid) ILIKE '%description%'
            OR pg_get_constraintdef(oid) ILIKE '%stock%')
  LOOP
    EXECUTE format('ALTER TABLE public.products DROP CONSTRAINT %I', r.conname);
  END LOOP;

  IF v_type <> 'jsonb' THEN
    ALTER TABLE public.products ALTER COLUMN specifications DROP DEFAULT;
    ALTER TABLE public.products ALTER COLUMN specifications TYPE jsonb
      USING (
        CASE
          WHEN specifications IS NULL OR btrim(specifications::text) = '' THEN '[]'::jsonb
          WHEN btrim(specifications::text) ~ '^[\[{]' THEN btrim(specifications::text)::jsonb
          ELSE jsonb_build_array(jsonb_build_object('label', '', 'value', specifications::text))
        END
      );
  END IF;

  UPDATE public.products
     SET specifications = '[]'::jsonb
   WHERE specifications IS NULL OR jsonb_typeof(specifications) <> 'array';

  IF EXISTS (
    SELECT 1 FROM public.products
     WHERE jsonb_typeof(specifications) = 'array' AND jsonb_array_length(specifications) > 30
  ) THEN
    RAISE EXCEPTION 'Há produto com mais de 30 especificações. Reduza antes de rodar o reparo.';
  END IF;

  ALTER TABLE public.products ALTER COLUMN specifications SET DEFAULT '[]'::jsonb;
  ALTER TABLE public.products ALTER COLUMN specifications SET NOT NULL;
END $$;

-- stock: garante integer, default e >= 0
DO $$
DECLARE
  v_type text;
BEGIN
  SELECT data_type INTO v_type
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'stock';

  IF v_type IS NOT NULL AND v_type <> 'integer' THEN
    ALTER TABLE public.products ALTER COLUMN stock DROP DEFAULT;
    ALTER TABLE public.products ALTER COLUMN stock TYPE integer
      USING (coalesce(nullif(btrim(stock::text), ''), '0')::numeric::integer);
  END IF;
END $$;

UPDATE public.products SET stock = 0 WHERE stock IS NULL OR stock < 0;
ALTER TABLE public.products ALTER COLUMN stock SET DEFAULT 0;
ALTER TABLE public.products ALTER COLUMN stock SET NOT NULL;

-- Colunas extras do schema antigo que o código novo não envia no INSERT.
-- Se forem NOT NULL sem default, o cadastro de produto falharia; garante default.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT column_name, data_type
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'products'
       AND column_name IN ('subcategory', 'short_description', 'promotional_price',
                           'minimum_stock', 'unit_cost', 'weight', 'deleted_at')
       AND is_nullable = 'NO'
       AND column_default IS NULL
  LOOP
    EXECUTE format(
      'ALTER TABLE public.products ALTER COLUMN %I SET DEFAULT %s',
      r.column_name,
      CASE
        WHEN r.data_type IN ('smallint', 'integer', 'bigint', 'numeric', 'real', 'double precision') THEN '0'
        WHEN r.data_type = 'boolean' THEN 'false'
        WHEN r.data_type LIKE 'timestamp%' THEN 'now()'
        ELSE ''''''
      END
    );
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 4. Remove os objetos antigos que serão recriados pela 0004
-- -----------------------------------------------------------------------------
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_slug_key;
DROP INDEX IF EXISTS public.products_slug_key;
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_slug_format;
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_sku_key;
DROP INDEX IF EXISTS public.products_sku_key;
DROP INDEX IF EXISTS public.products_sku_unique;
DROP INDEX IF EXISTS public.products_category_idx;
DROP INDEX IF EXISTS public.products_published_idx;

DROP TABLE IF EXISTS public.payments CASCADE;
DROP TABLE IF EXISTS public.orders CASCADE;
DROP TABLE IF EXISTS public.coupons CASCADE;
DROP TABLE IF EXISTS public.customer_addresses CASCADE;
DROP TABLE IF EXISTS public.support_tickets CASCADE;
DROP TABLE IF EXISTS public.store_settings CASCADE;
DROP TABLE IF EXISTS public.categories CASCADE;
DROP SEQUENCE IF EXISTS public.order_number_seq CASCADE;

DROP TYPE IF EXISTS public.order_status;
DROP TYPE IF EXISTS public.payment_status;
DROP TYPE IF EXISTS public.payment_method;
DROP TYPE IF EXISTS public.stock_movement_type;
DROP TYPE IF EXISTS public.coupon_type;
DROP TYPE IF EXISTS public.shipping_method;

-- ############################################################################
-- Migração 0004 (adaptada: colunas já existentes e índices idempotentes)
-- ############################################################################
-- =============================================================================
-- PersonalizArte · 0004 · Núcleo de e-commerce
--
-- Transforma o catálogo + pedido por WhatsApp em uma loja completa:
-- categorias, estoque com movimentação, clientes, endereços, cupons, pedidos,
-- itens, pagamentos (Mercado Pago: PIX e cartão), linha do tempo do pedido,
-- configurações da loja e anexos de referência na personalização.
--
-- Toda regra que envolve dinheiro ou estoque roda dentro do Postgres, em
-- funções atômicas (place_order, release_order, mark_order_paid ...). O
-- servidor da aplicação apenas valida a entrada e chama essas funções com a
-- service role; o navegador nunca escreve pedidos diretamente.
--
-- Idempotência: este arquivo deve ser aplicado uma única vez (como as
-- migrações 0000–0003). Aplique pelo Lovable ("aplique esta migração") ou pelo
-- SQL Editor do Supabase.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tipos
-- -----------------------------------------------------------------------------
CREATE TYPE public.order_status AS ENUM (
  'pending_payment', 'paid', 'in_production', 'shipped', 'delivered',
  'cancelled', 'expired', 'refunded'
);
CREATE TYPE public.payment_status AS ENUM (
  'pending', 'in_process', 'approved', 'rejected', 'cancelled', 'refunded', 'expired'
);
CREATE TYPE public.payment_method AS ENUM ('pix', 'credit_card');
CREATE TYPE public.stock_movement_type AS ENUM (
  'entrada', 'saida', 'ajuste', 'reserva', 'liberacao', 'devolucao'
);
CREATE TYPE public.coupon_type AS ENUM ('percent', 'fixed', 'free_shipping');
CREATE TYPE public.shipping_method AS ENUM ('delivery', 'pickup');

-- -----------------------------------------------------------------------------
-- 2. Utilitários
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.slugify(value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT trim(BOTH '-' FROM regexp_replace(
    lower(translate(
      coalesce(value, ''),
      'áàâãäåéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
      'aaaaaaeeeeiiiiooooouuuucnAAAAAAEEEEIIIIOOOOOUUUUCN'
    )),
    '[^a-z0-9]+', '-', 'g'
  ))
$$;

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END
$$;

-- -----------------------------------------------------------------------------
-- 3. Configurações da loja (linha única)
-- -----------------------------------------------------------------------------
CREATE TABLE public.store_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  shipping_flat_rate numeric(10,2) NOT NULL DEFAULT 19.90 CHECK (shipping_flat_rate >= 0),
  free_shipping_min numeric(10,2) CHECK (free_shipping_min IS NULL OR free_shipping_min > 0),
  pickup_enabled boolean NOT NULL DEFAULT true,
  pickup_instructions text NOT NULL DEFAULT 'Retirada combinada pelo WhatsApp após a confirmação do pagamento.'
    CHECK (char_length(pickup_instructions) <= 300),
  reservation_minutes integer NOT NULL DEFAULT 60 CHECK (reservation_minutes BETWEEN 15 AND 1440),
  max_installments smallint NOT NULL DEFAULT 3 CHECK (max_installments BETWEEN 1 AND 12),
  production_days smallint NOT NULL DEFAULT 5 CHECK (production_days BETWEEN 0 AND 90),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.store_settings DEFAULT VALUES;
CREATE TRIGGER store_settings_touch BEFORE UPDATE ON public.store_settings
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Categorias
-- -----------------------------------------------------------------------------
CREATE TABLE public.categories (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 500),
  image_path text NOT NULL DEFAULT '',
  position integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX categories_name_unique ON public.categories (lower(name));
CREATE TRIGGER categories_touch BEFORE UPDATE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE OR REPLACE FUNCTION public.unique_category_slug(_name text, _ignore_id bigint DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  base text := coalesce(nullif(public.slugify(_name), ''), 'categoria');
  candidate text := base;
  n integer := 1;
BEGIN
  WHILE EXISTS (
    SELECT 1 FROM public.categories
     WHERE slug = candidate AND id IS DISTINCT FROM _ignore_id
  ) LOOP
    n := n + 1;
    candidate := base || '-' || n;
  END LOOP;
  RETURN candidate;
END
$$;

CREATE OR REPLACE FUNCTION public.categories_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.slug IS NULL OR btrim(NEW.slug) = '' THEN
    NEW.slug := public.unique_category_slug(NEW.name, NEW.id);
  ELSE
    NEW.slug := public.slugify(NEW.slug);
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER categories_slug BEFORE INSERT OR UPDATE OF slug, name ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.categories_before_write();

-- Mantém o nome da categoria nos produtos quando a categoria é renomeada.
CREATE OR REPLACE FUNCTION public.categories_after_rename()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.name IS DISTINCT FROM OLD.name THEN
    UPDATE public.products SET category = NEW.name WHERE category_id = NEW.id;
  END IF;
  RETURN NEW;
END
$$;

INSERT INTO public.categories (name, slug, position)
SELECT category, public.slugify(category), (row_number() OVER (ORDER BY min(id)))::integer
  FROM public.products
 GROUP BY category
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 5. Produtos: slug, categoria, estoque e atributos comerciais
-- -----------------------------------------------------------------------------
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS category_id bigint REFERENCES public.categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS stock integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
  ADD COLUMN IF NOT EXISTS track_stock boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS low_stock_threshold integer NOT NULL DEFAULT 3 CHECK (low_stock_threshold >= 0),
  ADD COLUMN IF NOT EXISTS compare_at_price numeric(10,2) CHECK (compare_at_price IS NULL OR compare_at_price > 0),
  ADD COLUMN IF NOT EXISTS cost_price numeric(10,2) CHECK (cost_price IS NULL OR cost_price >= 0),
  ADD COLUMN IF NOT EXISTS gallery_paths text[] NOT NULL DEFAULT '{}' CHECK (cardinality(gallery_paths) <= 8),
  ADD COLUMN IF NOT EXISTS allows_personalization boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS weight_grams integer CHECK (weight_grams IS NULL OR weight_grams >= 0),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Corrige o índice parcial de SKU: "upsert ... on conflict (sku)" (rota de
-- sincronização do GestECH) exige uma restrição única não parcial. Como NULLs
-- são distintos no Postgres, o comportamento continua o mesmo.
DROP INDEX IF EXISTS public.products_sku_unique;
CREATE UNIQUE INDEX IF NOT EXISTS products_sku_key ON public.products (sku);

UPDATE public.products p
   SET category_id = c.id
  FROM public.categories c
 WHERE lower(c.name) = lower(p.category);

UPDATE public.products SET slug = coalesce(nullif(public.slugify(name), ''), 'produto-' || id);
UPDATE public.products p
   SET slug = p.slug || '-' || p.id
 WHERE EXISTS (SELECT 1 FROM public.products o WHERE o.slug = p.slug AND o.id < p.id);

-- Produtos já existentes continuam vendáveis: o controle de estoque é ligado
-- produto a produto pelo administrador quando a contagem for lançada.
UPDATE public.products SET track_stock = false;

ALTER TABLE public.products
  ALTER COLUMN slug SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS products_slug_key ON public.products (slug);
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_slug_format;
ALTER TABLE public.products
  ADD CONSTRAINT products_slug_format CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

CREATE INDEX IF NOT EXISTS products_category_idx ON public.products (category_id);
CREATE INDEX IF NOT EXISTS products_published_idx ON public.products (published, featured);

CREATE OR REPLACE FUNCTION public.products_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  base text;
  candidate text;
  n integer := 1;
  v_category_id bigint;
BEGIN
  -- Slug: gerado a partir do nome quando vazio, normalizado quando informado.
  IF NEW.slug IS NOT NULL THEN
    NEW.slug := public.slugify(NEW.slug);
  END IF;
  IF NEW.slug IS NULL OR NEW.slug = '' THEN
    base := coalesce(nullif(public.slugify(NEW.name), ''), 'produto');
    candidate := base;
    WHILE EXISTS (
      SELECT 1 FROM public.products WHERE slug = candidate AND id IS DISTINCT FROM NEW.id
    ) LOOP
      n := n + 1;
      candidate := base || '-' || n;
    END LOOP;
    NEW.slug := candidate;
  END IF;

  -- Categoria: category_id é a fonte; "category" (texto) é mantido para
  -- compatibilidade com o cadastro legado e com a sincronização do GestECH.
  IF TG_OP = 'INSERT' THEN
    IF NEW.category_id IS NOT NULL THEN
      SELECT name INTO NEW.category FROM public.categories WHERE id = NEW.category_id;
    END IF;
  ELSIF NEW.category_id IS DISTINCT FROM OLD.category_id AND NEW.category_id IS NOT NULL THEN
    SELECT name INTO NEW.category FROM public.categories WHERE id = NEW.category_id;
  END IF;

  IF NEW.category_id IS NULL
     OR (TG_OP = 'UPDATE'
         AND NEW.category IS DISTINCT FROM OLD.category
         AND NEW.category_id IS NOT DISTINCT FROM OLD.category_id) THEN
    SELECT id INTO v_category_id FROM public.categories WHERE lower(name) = lower(NEW.category);
    IF v_category_id IS NULL THEN
      INSERT INTO public.categories (name, slug)
      VALUES (NEW.category, public.unique_category_slug(NEW.category))
      RETURNING id INTO v_category_id;
    END IF;
    NEW.category_id := v_category_id;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER products_before_write BEFORE INSERT OR UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.products_before_write();

CREATE TRIGGER categories_after_rename AFTER UPDATE OF name ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.categories_after_rename();

-- Fotos da galeria também podem ser lidas quando o produto está publicado.
DROP POLICY IF EXISTS published_product_photo ON storage.objects;
CREATE POLICY published_product_photo ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (
    bucket_id = 'product-photos'
    AND EXISTS (
      SELECT 1 FROM public.products p
       WHERE p.published AND (p.image_path = name OR name = ANY (p.gallery_paths))
    )
  );

-- -----------------------------------------------------------------------------
-- 6. Personalização: imagens de referência enviadas pelo cliente
-- -----------------------------------------------------------------------------
ALTER TABLE public.personalizations
  ADD COLUMN IF NOT EXISTS reference_paths text[] NOT NULL DEFAULT '{}' CHECK (cardinality(reference_paths) <= 3);

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('personalization-references', 'personalization-references', false, 5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;
-- Sem políticas para visitantes: leitura e escrita somente pelo servidor
-- (service role) com links assinados de curta duração.

-- -----------------------------------------------------------------------------
-- 7. Clientes e endereços
-- -----------------------------------------------------------------------------
CREATE TABLE public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  email text NOT NULL UNIQUE CHECK (email = lower(email) AND char_length(email) BETWEEN 3 AND 160),
  name text NOT NULL DEFAULT '' CHECK (char_length(name) <= 120),
  phone text NOT NULL DEFAULT '' CHECK (char_length(phone) <= 30),
  document text NOT NULL DEFAULT '' CHECK (char_length(document) <= 20),
  marketing_opt_in boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER customers_touch BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.customer_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT '' CHECK (char_length(label) <= 40),
  recipient text NOT NULL CHECK (char_length(recipient) BETWEEN 2 AND 120),
  zipcode text NOT NULL CHECK (zipcode ~ '^[0-9]{8}$'),
  street text NOT NULL CHECK (char_length(street) BETWEEN 1 AND 160),
  number text NOT NULL CHECK (char_length(number) BETWEEN 1 AND 20),
  complement text NOT NULL DEFAULT '' CHECK (char_length(complement) <= 80),
  neighborhood text NOT NULL CHECK (char_length(neighborhood) BETWEEN 1 AND 80),
  city text NOT NULL CHECK (char_length(city) BETWEEN 1 AND 80),
  state text NOT NULL CHECK (state ~ '^[A-Z]{2}$'),
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_addresses_customer_idx ON public.customer_addresses (customer_id);

-- -----------------------------------------------------------------------------
-- 8. Cupons
-- -----------------------------------------------------------------------------
CREATE TABLE public.coupons (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9_-]{3,30}$'),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 200),
  type public.coupon_type NOT NULL,
  value numeric(10,2) NOT NULL DEFAULT 0 CHECK (value >= 0),
  min_subtotal numeric(10,2) NOT NULL DEFAULT 0 CHECK (min_subtotal >= 0),
  max_discount numeric(10,2) CHECK (max_discount IS NULL OR max_discount > 0),
  usage_limit integer CHECK (usage_limit IS NULL OR usage_limit > 0),
  usage_count integer NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
  per_customer_limit integer CHECK (per_customer_limit IS NULL OR per_customer_limit > 0),
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (type <> 'percent' OR (value > 0 AND value <= 100)),
  CHECK (type <> 'fixed' OR value > 0),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);
CREATE TRIGGER coupons_touch BEFORE UPDATE ON public.coupons
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- 9. Pedidos, itens, pagamentos e linha do tempo
-- -----------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.order_number_seq START WITH 1001;

CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number text NOT NULL UNIQUE DEFAULT ('PA-' || nextval('public.order_number_seq')::text),
  public_token uuid NOT NULL DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  status public.order_status NOT NULL DEFAULT 'pending_payment',
  payment_status public.payment_status NOT NULL DEFAULT 'pending',
  payment_method public.payment_method,
  customer_name text NOT NULL CHECK (char_length(customer_name) BETWEEN 2 AND 120),
  customer_email text NOT NULL CHECK (char_length(customer_email) BETWEEN 3 AND 160),
  customer_phone text NOT NULL CHECK (char_length(customer_phone) BETWEEN 8 AND 30),
  customer_document text NOT NULL DEFAULT '' CHECK (char_length(customer_document) <= 20),
  shipping_method public.shipping_method NOT NULL DEFAULT 'delivery',
  shipping_address jsonb,
  subtotal numeric(10,2) NOT NULL CHECK (subtotal >= 0),
  discount numeric(10,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  shipping numeric(10,2) NOT NULL DEFAULT 0 CHECK (shipping >= 0),
  total numeric(10,2) NOT NULL CHECK (total > 0),
  coupon_id bigint REFERENCES public.coupons(id) ON DELETE SET NULL,
  coupon_code text,
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 1500),
  admin_note text NOT NULL DEFAULT '' CHECK (char_length(admin_note) <= 2000),
  tracking_code text NOT NULL DEFAULT '' CHECK (char_length(tracking_code) <= 60),
  stock_reserved boolean NOT NULL DEFAULT true,
  expires_at timestamptz,
  paid_at timestamptz,
  shipped_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (shipping_method = 'pickup' OR shipping_address IS NOT NULL)
);
CREATE INDEX orders_status_created_idx ON public.orders (status, created_at DESC);
CREATE INDEX orders_created_idx ON public.orders (created_at DESC);
CREATE INDEX orders_customer_idx ON public.orders (customer_id);
CREATE INDEX orders_user_idx ON public.orders (user_id);
CREATE INDEX orders_email_idx ON public.orders (lower(customer_email));
CREATE INDEX orders_pending_expiry_idx ON public.orders (expires_at) WHERE status = 'pending_payment';
CREATE TRIGGER orders_touch BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.order_items (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id bigint REFERENCES public.products(id) ON DELETE SET NULL,
  sku text NOT NULL DEFAULT '',
  name text NOT NULL,
  image text NOT NULL DEFAULT '',
  unit_price numeric(10,2) NOT NULL CHECK (unit_price >= 0),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 999),
  total numeric(10,2) NOT NULL CHECK (total >= 0),
  personalization_id uuid REFERENCES public.personalizations(id) ON DELETE SET NULL,
  personalization_text text NOT NULL DEFAULT '' CHECK (char_length(personalization_text) <= 1500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_items_order_idx ON public.order_items (order_id);
CREATE INDEX order_items_product_idx ON public.order_items (product_id);

CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'mercadopago',
  provider_payment_id text NOT NULL,
  method public.payment_method NOT NULL,
  status public.payment_status NOT NULL DEFAULT 'pending',
  status_detail text NOT NULL DEFAULT '',
  amount numeric(10,2) NOT NULL CHECK (amount >= 0),
  installments smallint NOT NULL DEFAULT 1 CHECK (installments BETWEEN 1 AND 24),
  pix_qr_code text,
  pix_qr_code_base64 text,
  pix_ticket_url text,
  expires_at timestamptz,
  card_brand text,
  card_last_four text,
  raw jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_payment_id)
);
CREATE INDEX payments_order_idx ON public.payments (order_id, created_at DESC);
CREATE TRIGGER payments_touch BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.order_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  status public.order_status,
  message text NOT NULL CHECK (char_length(message) <= 1000),
  visible_to_customer boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_events_order_idx ON public.order_events (order_id, created_at);

CREATE TABLE public.coupon_redemptions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  coupon_id bigint NOT NULL REFERENCES public.coupons(id) ON DELETE CASCADE,
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  customer_email text NOT NULL,
  discount numeric(10,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX coupon_redemptions_coupon_email_idx ON public.coupon_redemptions (coupon_id, lower(customer_email));

-- -----------------------------------------------------------------------------
-- 10. Movimentação de estoque
-- -----------------------------------------------------------------------------
CREATE TABLE public.stock_movements (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id bigint NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  type public.stock_movement_type NOT NULL,
  quantity integer NOT NULL CHECK (quantity <> 0),
  balance_after integer NOT NULL,
  reason text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 300),
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stock_movements_product_idx ON public.stock_movements (product_id, created_at DESC);
CREATE INDEX stock_movements_order_idx ON public.stock_movements (order_id);
CREATE INDEX stock_movements_created_idx ON public.stock_movements (created_at DESC);

-- -----------------------------------------------------------------------------
-- 11. Regras de negócio (funções atômicas)
-- -----------------------------------------------------------------------------

-- 11.1 Avalia um cupom para um subtotal e um e-mail.
CREATE OR REPLACE FUNCTION public.evaluate_coupon(_code text, _subtotal numeric, _email text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  c public.coupons;
  v_discount numeric(10,2) := 0;
  v_used integer;
BEGIN
  SELECT * INTO c FROM public.coupons WHERE code = upper(btrim(coalesce(_code, '')));
  IF NOT FOUND OR NOT c.active THEN
    RETURN jsonb_build_object('valid', false, 'message', 'Cupom inválido.');
  END IF;
  IF c.starts_at IS NOT NULL AND c.starts_at > now() THEN
    RETURN jsonb_build_object('valid', false, 'message', 'Este cupom ainda não está válido.');
  END IF;
  IF c.ends_at IS NOT NULL AND c.ends_at <= now() THEN
    RETURN jsonb_build_object('valid', false, 'message', 'Este cupom expirou.');
  END IF;
  IF c.usage_limit IS NOT NULL AND c.usage_count >= c.usage_limit THEN
    RETURN jsonb_build_object('valid', false, 'message', 'Este cupom atingiu o limite de usos.');
  END IF;
  IF _subtotal < c.min_subtotal THEN
    RETURN jsonb_build_object('valid', false, 'message',
      'Este cupom vale para compras a partir de R$ ' || replace(to_char(c.min_subtotal, 'FM9999990.00'), '.', ',') || '.');
  END IF;
  IF c.per_customer_limit IS NOT NULL AND coalesce(_email, '') <> '' THEN
    SELECT count(*) INTO v_used
      FROM public.coupon_redemptions r
      JOIN public.orders o ON o.id = r.order_id
     WHERE r.coupon_id = c.id
       AND lower(r.customer_email) = lower(btrim(_email))
       AND o.status NOT IN ('cancelled', 'expired');
    IF v_used >= c.per_customer_limit THEN
      RETURN jsonb_build_object('valid', false, 'message', 'Você já utilizou este cupom.');
    END IF;
  END IF;

  IF c.type = 'percent' THEN
    v_discount := round(_subtotal * c.value / 100, 2);
  ELSIF c.type = 'fixed' THEN
    v_discount := least(c.value, _subtotal);
  END IF;
  IF c.max_discount IS NOT NULL THEN
    v_discount := least(v_discount, c.max_discount);
  END IF;

  RETURN jsonb_build_object(
    'valid', true,
    'coupon_id', c.id,
    'code', c.code,
    'type', c.type,
    'description', c.description,
    'discount', v_discount,
    'free_shipping', c.type = 'free_shipping',
    'message', 'Cupom aplicado.'
  );
END
$$;

-- 11.2 Calcula o pedido com os preços e o estoque do banco (sem gravar nada).
-- Payload: { items: [{product_id, quantity}], coupon_code?, shipping_method?,
--            customer?: { email } }
CREATE OR REPLACE FUNCTION public.quote_order(_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  s public.store_settings;
  r record;
  err text;
  v_items jsonb := '[]'::jsonb;
  v_errors jsonb := '[]'::jsonb;
  v_subtotal numeric(10,2) := 0;
  v_discount numeric(10,2) := 0;
  v_shipping numeric(10,2) := 0;
  v_delivery numeric(10,2) := 0;
  v_coupon jsonb := NULL;
  v_coupon_error text := NULL;
  v_free_shipping boolean := false;
  v_code text := nullif(upper(btrim(coalesce(_payload->>'coupon_code', ''))), '');
  v_email text := lower(btrim(coalesce(_payload->'customer'->>'email', '')));
  v_method text := coalesce(nullif(_payload->>'shipping_method', ''), 'delivery');
BEGIN
  SELECT * INTO s FROM public.store_settings WHERE id = 1;

  IF jsonb_typeof(_payload->'items') IS DISTINCT FROM 'array'
     OR jsonb_array_length(_payload->'items') = 0 THEN
    v_errors := v_errors || to_jsonb('O carrinho está vazio.'::text);
  ELSIF jsonb_array_length(_payload->'items') > 50 THEN
    v_errors := v_errors || to_jsonb('O pedido pode ter no máximo 50 itens.'::text);
  ELSE
    FOR r IN
      SELECT e.ord,
             (e.value->>'product_id')::bigint AS product_id,
             (e.value->>'quantity')::integer AS quantity,
             p.id AS pid, p.name, p.price, p.published, p.track_stock, p.stock,
             sum((e.value->>'quantity')::integer)
               OVER (PARTITION BY (e.value->>'product_id')::bigint) AS product_total
        FROM jsonb_array_elements(_payload->'items') WITH ORDINALITY AS e(value, ord)
        LEFT JOIN public.products p ON p.id = (e.value->>'product_id')::bigint
       ORDER BY e.ord
    LOOP
      err := NULL;
      IF r.pid IS NULL OR NOT r.published THEN
        err := 'Um produto do carrinho não está mais disponível.';
      ELSIF r.price IS NULL THEN
        err := format('"%s" é sob consulta e não pode ser comprado online.', r.name);
      ELSIF r.quantity IS NULL OR r.quantity < 1 OR r.quantity > 999 THEN
        err := format('Quantidade inválida para "%s".', r.name);
      ELSIF r.track_stock AND r.product_total > r.stock THEN
        err := CASE WHEN r.stock = 0
                    THEN format('"%s" está esgotado.', r.name)
                    ELSE format('Estoque insuficiente para "%s": %s disponível(is).', r.name, r.stock)
               END;
      ELSE
        v_subtotal := v_subtotal + r.price * r.quantity;
      END IF;

      IF err IS NOT NULL THEN
        v_errors := v_errors || to_jsonb(err);
      END IF;

      v_items := v_items || jsonb_build_object(
        'product_id', r.product_id,
        'name', r.name,
        'unit_price', r.price,
        'quantity', r.quantity,
        'line_total', CASE WHEN err IS NULL THEN r.price * r.quantity ELSE 0 END,
        'stock', CASE WHEN r.track_stock THEN r.stock END,
        'error', err
      );
    END LOOP;
  END IF;

  IF v_code IS NOT NULL THEN
    v_coupon := public.evaluate_coupon(v_code, v_subtotal, v_email);
    IF (v_coupon->>'valid')::boolean THEN
      v_discount := (v_coupon->>'discount')::numeric;
      v_free_shipping := (v_coupon->>'free_shipping')::boolean;
    ELSE
      v_coupon_error := v_coupon->>'message';
      v_coupon := NULL;
    END IF;
  END IF;

  v_delivery := CASE
    WHEN v_free_shipping THEN 0
    WHEN s.free_shipping_min IS NOT NULL AND v_subtotal - v_discount >= s.free_shipping_min THEN 0
    ELSE s.shipping_flat_rate
  END;

  IF v_method = 'pickup' THEN
    IF NOT s.pickup_enabled THEN
      v_errors := v_errors || to_jsonb('A retirada não está disponível no momento.'::text);
    END IF;
    v_shipping := 0;
  ELSE
    v_shipping := v_delivery;
  END IF;

  RETURN jsonb_build_object(
    'items', v_items,
    'errors', v_errors,
    'subtotal', v_subtotal,
    'discount', v_discount,
    'shipping', v_shipping,
    'total', greatest(v_subtotal - v_discount, 0) + v_shipping,
    'coupon', v_coupon,
    'coupon_error', v_coupon_error,
    'delivery_fee', v_delivery,
    'pickup_enabled', s.pickup_enabled,
    'pickup_instructions', s.pickup_instructions,
    'free_shipping_min', s.free_shipping_min,
    'reservation_minutes', s.reservation_minutes,
    'max_installments', s.max_installments,
    'production_days', s.production_days
  );
END
$$;

-- 11.3 Devolve ao estoque o saldo reservado de um pedido (não devolve duas vezes).
CREATE OR REPLACE FUNCTION public.restock_order(_order_id uuid, _type public.stock_movement_type, _reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  v_balance integer;
BEGIN
  FOR r IN
    SELECT product_id, (-sum(quantity))::integer AS qty
      FROM public.stock_movements
     WHERE order_id = _order_id AND type IN ('reserva', 'liberacao', 'devolucao')
     GROUP BY product_id
    HAVING sum(quantity) < 0
     ORDER BY product_id
  LOOP
    UPDATE public.products SET stock = stock + r.qty WHERE id = r.product_id
    RETURNING stock INTO v_balance;
    IF FOUND THEN
      INSERT INTO public.stock_movements (product_id, type, quantity, balance_after, reason, order_id)
      VALUES (r.product_id, _type, r.qty, v_balance, left(_reason, 300), _order_id);
    END IF;
  END LOOP;
END
$$;

-- 11.4 Cancela ou expira um pedido ainda não pago, liberando estoque e cupom.
CREATE OR REPLACE FUNCTION public.release_order(_order_id uuid, _status public.order_status, _reason text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
BEGIN
  IF _status NOT IN ('cancelled', 'expired') THEN
    RAISE EXCEPTION 'Status inválido para liberação do pedido.' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND OR v_order.status <> 'pending_payment' THEN
    RETURN false;
  END IF;

  PERFORM public.restock_order(_order_id, 'liberacao', 'Pedido ' || v_order.number || ': ' || _reason);

  IF v_order.coupon_id IS NOT NULL THEN
    DELETE FROM public.coupon_redemptions WHERE order_id = _order_id;
    IF FOUND THEN
      UPDATE public.coupons SET usage_count = greatest(usage_count - 1, 0) WHERE id = v_order.coupon_id;
    END IF;
  END IF;

  UPDATE public.orders
     SET status = _status,
         payment_status = CASE WHEN _status = 'expired' THEN 'expired' ELSE 'cancelled' END::public.payment_status,
         stock_reserved = false,
         cancelled_at = now()
   WHERE id = _order_id;

  INSERT INTO public.order_events (order_id, status, message)
  VALUES (_order_id, _status, left(_reason, 1000));
  RETURN true;
END
$$;

-- 11.5 Expira reservas vencidas (chamada pelo cron e antes de cada pedido).
CREATE OR REPLACE FUNCTION public.expire_pending_orders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  n integer := 0;
BEGIN
  FOR v_id IN
    SELECT id FROM public.orders
     WHERE status = 'pending_payment'
       AND payment_status <> 'in_process'
       AND expires_at IS NOT NULL
       AND expires_at < now()
     ORDER BY expires_at
     LIMIT 200
     FOR UPDATE SKIP LOCKED
  LOOP
    IF public.release_order(v_id, 'expired', 'Reserva expirada sem confirmação de pagamento.') THEN
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END
$$;

-- 11.6 Cria o pedido: valida, precifica, reserva estoque e registra cupom.
-- Payload: {
--   user_id?, payment_method?, shipping_method, coupon_code?, note?,
--   customer: { name, email, phone, document },
--   address?: { zipcode, street, number, complement, neighborhood, city, state },
--   items: [{ product_id, quantity, personalization_id?, personalization_text? }]
-- }
CREATE OR REPLACE FUNCTION public.place_order(_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  q jsonb;
  v_customer jsonb := coalesce(_payload->'customer', '{}'::jsonb);
  v_address jsonb := _payload->'address';
  v_email text := lower(btrim(coalesce(_payload->'customer'->>'email', '')));
  v_name text := btrim(coalesce(_payload->'customer'->>'name', ''));
  v_phone text := btrim(coalesce(_payload->'customer'->>'phone', ''));
  v_document text := regexp_replace(coalesce(_payload->'customer'->>'document', ''), '[^0-9]', '', 'g');
  v_user uuid := nullif(_payload->>'user_id', '')::uuid;
  v_link_user uuid;
  v_method public.shipping_method := coalesce(nullif(_payload->>'shipping_method', ''), 'delivery')::public.shipping_method;
  v_code text := nullif(upper(btrim(coalesce(_payload->>'coupon_code', ''))), '');
  v_customer_id uuid;
  v_order public.orders;
  v_item jsonb;
  v_product public.products;
  v_pid bigint;
  v_qty integer;
  v_pers uuid;
  v_balance integer;
  r record;
BEGIN
  PERFORM public.expire_pending_orders();

  IF v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'Informe um e-mail válido.' USING ERRCODE = 'P0001';
  END IF;
  IF char_length(v_name) < 2 THEN
    RAISE EXCEPTION 'Informe seu nome completo.' USING ERRCODE = 'P0001';
  END IF;
  IF char_length(v_phone) < 8 THEN
    RAISE EXCEPTION 'Informe um telefone válido.' USING ERRCODE = 'P0001';
  END IF;
  IF v_method = 'delivery' AND jsonb_typeof(v_address) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Informe o endereço de entrega.' USING ERRCODE = 'P0001';
  END IF;

  -- Trava os produtos (ordem determinística evita deadlock) e o cupom.
  PERFORM 1 FROM public.products
   WHERE id IN (
     SELECT DISTINCT (e->>'product_id')::bigint
       FROM jsonb_array_elements(coalesce(_payload->'items', '[]'::jsonb)) e
   )
   ORDER BY id
   FOR UPDATE;
  IF v_code IS NOT NULL THEN
    PERFORM 1 FROM public.coupons WHERE code = v_code FOR UPDATE;
  END IF;

  q := public.quote_order(_payload);
  IF jsonb_array_length(q->'errors') > 0 THEN
    RAISE EXCEPTION '%', q->'errors'->>0 USING ERRCODE = 'P0001';
  END IF;
  IF q->>'coupon_error' IS NOT NULL THEN
    RAISE EXCEPTION '%', q->>'coupon_error' USING ERRCODE = 'P0001';
  END IF;
  IF (q->>'total')::numeric <= 0 THEN
    RAISE EXCEPTION 'O total do pedido precisa ser maior que zero.' USING ERRCODE = 'P0001';
  END IF;

  -- Cliente: vincula à conta somente se o e-mail do pedido for o da conta.
  IF v_user IS NOT NULL THEN
    SELECT u.id INTO v_link_user FROM auth.users u WHERE u.id = v_user AND lower(u.email) = v_email;
    SELECT id INTO v_customer_id FROM public.customers WHERE user_id = v_user;
  END IF;

  IF v_customer_id IS NOT NULL THEN
    UPDATE public.customers
       SET name = left(v_name, 120),
           phone = left(v_phone, 30),
           document = CASE WHEN v_document <> '' THEN left(v_document, 20) ELSE document END
     WHERE id = v_customer_id;
  ELSE
    INSERT INTO public.customers (email, name, phone, document, user_id)
    VALUES (v_email, left(v_name, 120), left(v_phone, 30), left(v_document, 20), v_link_user)
    ON CONFLICT (email) DO UPDATE
      SET name = EXCLUDED.name,
          phone = EXCLUDED.phone,
          document = CASE WHEN EXCLUDED.document <> '' THEN EXCLUDED.document ELSE public.customers.document END,
          user_id = coalesce(public.customers.user_id, EXCLUDED.user_id)
    RETURNING id INTO v_customer_id;
  END IF;

  INSERT INTO public.orders (
    customer_id, user_id, customer_name, customer_email, customer_phone, customer_document,
    shipping_method, shipping_address, subtotal, discount, shipping, total,
    coupon_id, coupon_code, note, payment_method, expires_at
  ) VALUES (
    v_customer_id, v_user, left(v_name, 120), v_email, left(v_phone, 30), left(v_document, 20),
    v_method,
    CASE WHEN v_method = 'delivery' THEN jsonb_build_object(
      'zipcode', left(regexp_replace(coalesce(v_address->>'zipcode', ''), '[^0-9]', '', 'g'), 8),
      'street', left(coalesce(v_address->>'street', ''), 160),
      'number', left(coalesce(v_address->>'number', ''), 20),
      'complement', left(coalesce(v_address->>'complement', ''), 80),
      'neighborhood', left(coalesce(v_address->>'neighborhood', ''), 80),
      'city', left(coalesce(v_address->>'city', ''), 80),
      'state', upper(left(coalesce(v_address->>'state', ''), 2))
    ) END,
    (q->>'subtotal')::numeric, (q->>'discount')::numeric, (q->>'shipping')::numeric, (q->>'total')::numeric,
    (q->'coupon'->>'coupon_id')::bigint, q->'coupon'->>'code',
    left(coalesce(_payload->>'note', ''), 1500),
    nullif(_payload->>'payment_method', '')::public.payment_method,
    now() + make_interval(mins => (q->>'reservation_minutes')::integer)
  )
  RETURNING * INTO v_order;

  FOR v_item IN SELECT value FROM jsonb_array_elements(_payload->'items') LOOP
    v_pid := (v_item->>'product_id')::bigint;
    v_qty := (v_item->>'quantity')::integer;
    v_pers := nullif(v_item->>'personalization_id', '')::uuid;
    SELECT * INTO v_product FROM public.products WHERE id = v_pid;

    IF v_pers IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.personalizations WHERE id = v_pers AND product_id = v_pid
    ) THEN
      RAISE EXCEPTION 'A personalização de "%" não foi encontrada. Personalize o produto novamente.', v_product.name
        USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.order_items (
      order_id, product_id, sku, name, image, unit_price, quantity, total,
      personalization_id, personalization_text
    ) VALUES (
      v_order.id, v_pid, coalesce(v_product.sku, 'PA-' || v_pid), v_product.name,
      CASE WHEN v_product.image_path <> '' THEN 'storage:' || v_product.image_path ELSE v_product.image END,
      v_product.price, v_qty, v_product.price * v_qty,
      v_pers, left(coalesce(v_item->>'personalization_text', ''), 1500)
    );
  END LOOP;

  FOR r IN
    SELECT (e->>'product_id')::bigint AS pid, sum((e->>'quantity')::integer)::integer AS qty
      FROM jsonb_array_elements(_payload->'items') e
     GROUP BY 1
     ORDER BY 1
  LOOP
    UPDATE public.products SET stock = stock - r.qty
     WHERE id = r.pid AND track_stock
    RETURNING stock INTO v_balance;
    IF FOUND THEN
      INSERT INTO public.stock_movements (product_id, type, quantity, balance_after, reason, order_id)
      VALUES (r.pid, 'reserva', -r.qty, v_balance, 'Reserva do pedido ' || v_order.number, v_order.id);
    END IF;
  END LOOP;

  IF v_order.coupon_id IS NOT NULL THEN
    UPDATE public.coupons SET usage_count = usage_count + 1 WHERE id = v_order.coupon_id;
    INSERT INTO public.coupon_redemptions (coupon_id, order_id, customer_email, discount)
    VALUES (v_order.coupon_id, v_order.id, v_email, v_order.discount);
  END IF;

  INSERT INTO public.order_events (order_id, status, message)
  VALUES (v_order.id, 'pending_payment', 'Pedido criado. Aguardando pagamento.');

  RETURN jsonb_build_object(
    'id', v_order.id,
    'number', v_order.number,
    'public_token', v_order.public_token,
    'subtotal', v_order.subtotal,
    'discount', v_order.discount,
    'shipping', v_order.shipping,
    'total', v_order.total,
    'expires_at', v_order.expires_at
  );
END
$$;

-- 11.7 Confirma o pagamento. Se a reserva já tinha expirado, tenta reservar
-- de novo; a falta de estoque fica registrada para a equipe resolver.
CREATE OR REPLACE FUNCTION public.mark_order_paid(_order_id uuid, _method public.payment_method)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  r record;
  v_balance integer;
  v_shortage text[] := '{}';
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado.' USING ERRCODE = 'P0001';
  END IF;
  IF v_order.status NOT IN ('pending_payment', 'expired', 'cancelled') THEN
    RETURN jsonb_build_object('changed', false, 'status', v_order.status);
  END IF;

  IF NOT v_order.stock_reserved THEN
    FOR r IN
      SELECT oi.product_id, max(oi.name) AS name, sum(oi.quantity)::integer AS qty
        FROM public.order_items oi
        JOIN public.products p ON p.id = oi.product_id
       WHERE oi.order_id = _order_id AND p.track_stock
       GROUP BY oi.product_id
       ORDER BY oi.product_id
    LOOP
      UPDATE public.products SET stock = stock - r.qty
       WHERE id = r.product_id AND stock >= r.qty
      RETURNING stock INTO v_balance;
      IF FOUND THEN
        INSERT INTO public.stock_movements (product_id, type, quantity, balance_after, reason, order_id)
        VALUES (r.product_id, 'reserva', -r.qty, v_balance,
                'Reserva refeita após pagamento do pedido ' || v_order.number, _order_id);
      ELSE
        v_shortage := array_append(v_shortage, r.name);
      END IF;
    END LOOP;

    IF v_order.coupon_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.coupon_redemptions WHERE order_id = _order_id) THEN
      UPDATE public.coupons SET usage_count = usage_count + 1 WHERE id = v_order.coupon_id;
      INSERT INTO public.coupon_redemptions (coupon_id, order_id, customer_email, discount)
      VALUES (v_order.coupon_id, _order_id, v_order.customer_email, v_order.discount);
    END IF;

    INSERT INTO public.order_events (order_id, status, message, visible_to_customer)
    VALUES (_order_id, 'paid',
            CASE WHEN cardinality(v_shortage) > 0
                 THEN 'Pagamento aprovado após o fim da reserva. Estoque insuficiente para: '
                      || array_to_string(v_shortage, ', ') || '. Verificar com o cliente.'
                 ELSE 'Pagamento aprovado após o fim da reserva; estoque reservado novamente.'
            END,
            false);
  END IF;

  UPDATE public.orders
     SET status = 'paid',
         payment_status = 'approved',
         payment_method = _method,
         paid_at = now(),
         stock_reserved = true,
         expires_at = NULL,
         cancelled_at = NULL
   WHERE id = _order_id;

  INSERT INTO public.order_events (order_id, status, message)
  VALUES (_order_id, 'paid', 'Pagamento aprovado. Seu pedido entrou na fila de produção.');

  RETURN jsonb_build_object('changed', true, 'status', 'paid', 'shortage', to_jsonb(v_shortage));
END
$$;

-- 11.8 Ajuste manual de estoque pelo administrador.
-- entrada/devolucao somam, saida subtrai, ajuste define o saldo final.
CREATE OR REPLACE FUNCTION public.admin_adjust_stock(
  _product_id bigint, _type public.stock_movement_type, _quantity integer, _reason text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_stock integer;
  v_delta integer;
  v_balance integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Somente administradores podem movimentar o estoque.' USING ERRCODE = '42501';
  END IF;
  IF _type NOT IN ('entrada', 'saida', 'ajuste', 'devolucao') THEN
    RAISE EXCEPTION 'Tipo de movimentação inválido.' USING ERRCODE = 'P0001';
  END IF;
  IF _quantity IS NULL OR _quantity < 0 OR (_type <> 'ajuste' AND _quantity = 0) THEN
    RAISE EXCEPTION 'Quantidade inválida.' USING ERRCODE = 'P0001';
  END IF;

  SELECT stock INTO v_stock FROM public.products WHERE id = _product_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produto não encontrado.' USING ERRCODE = 'P0001';
  END IF;

  v_delta := CASE _type
    WHEN 'entrada' THEN _quantity
    WHEN 'devolucao' THEN _quantity
    WHEN 'saida' THEN -_quantity
    ELSE _quantity - v_stock
  END;
  IF v_delta = 0 THEN
    RAISE EXCEPTION 'O saldo informado é igual ao atual.' USING ERRCODE = 'P0001';
  END IF;
  IF v_stock + v_delta < 0 THEN
    RAISE EXCEPTION 'Saída maior que o saldo disponível (%).', v_stock USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.products SET stock = stock + v_delta WHERE id = _product_id
  RETURNING stock INTO v_balance;

  INSERT INTO public.stock_movements (product_id, type, quantity, balance_after, reason, created_by)
  VALUES (_product_id, _type, v_delta, v_balance, left(coalesce(_reason, ''), 300), auth.uid());
  RETURN v_balance;
END
$$;

-- 11.9 Mudança de status pelo administrador, com regras de transição.
CREATE OR REPLACE FUNCTION public.admin_update_order_status(
  _order_id uuid, _status public.order_status, _message text DEFAULT '', _tracking_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_allowed public.order_status[];
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Somente administradores podem alterar pedidos.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado.' USING ERRCODE = 'P0001';
  END IF;

  v_allowed := CASE v_order.status
    WHEN 'pending_payment' THEN ARRAY['paid', 'cancelled']::public.order_status[]
    WHEN 'paid' THEN ARRAY['in_production', 'shipped', 'delivered', 'cancelled', 'refunded']::public.order_status[]
    WHEN 'in_production' THEN ARRAY['shipped', 'delivered', 'cancelled', 'refunded']::public.order_status[]
    WHEN 'shipped' THEN ARRAY['delivered', 'refunded']::public.order_status[]
    WHEN 'delivered' THEN ARRAY['refunded']::public.order_status[]
    ELSE ARRAY[]::public.order_status[]
  END;
  IF NOT (_status = ANY (v_allowed)) THEN
    RAISE EXCEPTION 'Não é possível mudar o pedido de % para %.', v_order.status, _status USING ERRCODE = 'P0001';
  END IF;

  IF v_order.status = 'pending_payment' AND _status = 'cancelled' THEN
    PERFORM public.release_order(_order_id, 'cancelled',
      coalesce(nullif(btrim(_message), ''), 'Pedido cancelado pela loja.'));
    RETURN jsonb_build_object('status', 'cancelled');
  END IF;

  IF v_order.status = 'pending_payment' AND _status = 'paid' THEN
    PERFORM public.mark_order_paid(_order_id, coalesce(v_order.payment_method, 'pix'));
    IF coalesce(btrim(_message), '') <> '' THEN
      INSERT INTO public.order_events (order_id, status, message, created_by)
      VALUES (_order_id, 'paid', left(_message, 1000), auth.uid());
    END IF;
    RETURN jsonb_build_object('status', 'paid');
  END IF;

  IF _status IN ('cancelled', 'refunded') THEN
    PERFORM public.restock_order(_order_id, 'devolucao',
      'Pedido ' || v_order.number || ' ' || CASE WHEN _status = 'cancelled' THEN 'cancelado' ELSE 'reembolsado' END);
  END IF;

  UPDATE public.orders
     SET status = _status,
         payment_status = CASE WHEN _status = 'refunded' THEN 'refunded'::public.payment_status ELSE payment_status END,
         stock_reserved = CASE WHEN _status IN ('cancelled', 'refunded') THEN false ELSE stock_reserved END,
         tracking_code = coalesce(left(btrim(_tracking_code), 60), tracking_code),
         shipped_at = CASE WHEN _status = 'shipped' THEN now() ELSE shipped_at END,
         delivered_at = CASE WHEN _status = 'delivered' THEN now() ELSE delivered_at END,
         cancelled_at = CASE WHEN _status IN ('cancelled', 'refunded') THEN now() ELSE cancelled_at END
   WHERE id = _order_id;

  INSERT INTO public.order_events (order_id, status, message, created_by)
  VALUES (
    _order_id, _status,
    coalesce(nullif(btrim(_message), ''), CASE _status
      WHEN 'in_production' THEN 'Seu pedido está em produção.'
      WHEN 'shipped' THEN 'Seu pedido foi enviado.'
      WHEN 'delivered' THEN 'Pedido entregue.'
      WHEN 'cancelled' THEN 'Pedido cancelado.'
      WHEN 'refunded' THEN 'Pagamento reembolsado.'
      ELSE 'Status atualizado.'
    END),
    auth.uid()
  );
  RETURN jsonb_build_object('status', _status);
END
$$;

-- 11.10 Vincula cliente e pedidos de convidado quando a conta confirma o e-mail.
CREATE OR REPLACE FUNCTION public.link_customer_account()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.email IS NULL OR NEW.email_confirmed_at IS NULL THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.customers WHERE user_id = NEW.id) THEN
    UPDATE public.customers SET user_id = NEW.id
     WHERE email = lower(NEW.email) AND user_id IS NULL;
  END IF;
  UPDATE public.orders SET user_id = NEW.id
   WHERE lower(customer_email) = lower(NEW.email) AND user_id IS NULL;
  RETURN NEW;
END
$$;
CREATE TRIGGER link_customer_account
  AFTER INSERT OR UPDATE OF email_confirmed_at ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.link_customer_account();

-- -----------------------------------------------------------------------------
-- 12. Permissões e RLS
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.evaluate_coupon(text, numeric, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.quote_order(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.restock_order(uuid, public.stock_movement_type, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_order(uuid, public.order_status, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.expire_pending_orders() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.place_order(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mark_order_paid(uuid, public.payment_method) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_adjust_stock(bigint, public.stock_movement_type, integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_update_order_status(uuid, public.order_status, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.link_customer_account() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.evaluate_coupon(text, numeric, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.quote_order(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.restock_order(uuid, public.stock_movement_type, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_order(uuid, public.order_status, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.expire_pending_orders() TO service_role;
GRANT EXECUTE ON FUNCTION public.place_order(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.mark_order_paid(uuid, public.payment_method) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_adjust_stock(bigint, public.stock_movement_type, integer, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_order_status(uuid, public.order_status, text, text) TO authenticated, service_role;

-- Tabelas novas: nenhuma permissão implícita; libera só o necessário.
REVOKE ALL ON public.store_settings, public.categories, public.customers, public.customer_addresses,
  public.coupons, public.orders, public.order_items, public.payments, public.order_events,
  public.coupon_redemptions, public.stock_movements FROM anon, authenticated;
GRANT ALL ON public.store_settings, public.categories, public.customers, public.customer_addresses,
  public.coupons, public.orders, public.order_items, public.payments, public.order_events,
  public.coupon_redemptions, public.stock_movements TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.order_number_seq TO service_role;

GRANT SELECT ON public.store_settings TO anon, authenticated;
GRANT UPDATE ON public.store_settings TO authenticated;
GRANT SELECT ON public.categories TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.categories TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.categories_id_seq TO authenticated;
GRANT SELECT, UPDATE ON public.customers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_addresses TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coupons TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.coupons_id_seq TO authenticated;
GRANT SELECT, UPDATE ON public.orders TO authenticated;
GRANT SELECT ON public.order_items, public.payments, public.order_events,
  public.coupon_redemptions, public.stock_movements TO authenticated;

ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupon_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;

-- Leitura pública
CREATE POLICY public_store_settings ON public.store_settings FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY public_categories ON public.categories FOR SELECT TO anon, authenticated USING (active);

-- Administração
CREATE POLICY admin_store_settings ON public.store_settings FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY admin_categories ON public.categories FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY admin_customers ON public.customers FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY admin_customer_addresses ON public.customer_addresses FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY admin_coupons ON public.coupons FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY admin_orders_select ON public.orders FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY admin_orders_update ON public.orders FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY admin_order_items ON public.order_items FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY admin_payments ON public.payments FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY admin_order_events ON public.order_events FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY admin_coupon_redemptions ON public.coupon_redemptions FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY admin_stock_movements ON public.stock_movements FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- Área do cliente: somente os próprios dados.
CREATE POLICY own_customer ON public.customers FOR SELECT TO authenticated
  USING (user_id = auth.uid());
CREATE POLICY own_customer_update ON public.customers FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY own_addresses ON public.customer_addresses FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.customers c WHERE c.id = customer_id AND c.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.customers c WHERE c.id = customer_id AND c.user_id = auth.uid()));
CREATE POLICY own_orders ON public.orders FOR SELECT TO authenticated
  USING (user_id = auth.uid());
CREATE POLICY own_order_items ON public.order_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()));
CREATE POLICY own_order_events ON public.order_events FOR SELECT TO authenticated
  USING (visible_to_customer AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()));

-- Clientes não alteram colunas sensíveis do próprio cadastro.
REVOKE UPDATE ON public.customers FROM authenticated;
GRANT UPDATE (name, phone, document, marketing_opt_in) ON public.customers TO authenticated;

-- -----------------------------------------------------------------------------
-- 13. Expiração automática (opcional, se a extensão pg_cron estiver ativa)
-- -----------------------------------------------------------------------------
-- SELECT cron.schedule('personalizarte-expire-orders', '*/5 * * * *',
--                      $cron$SELECT public.expire_pending_orders()$cron$);
-- Alternativa sem pg_cron: POST /api/cron/expire-orders com o segredo
-- LOVABLE_CRON_SECRET (ver src/routes/api/cron/expire-orders.ts).

-- -----------------------------------------------------------------------------
-- 5. Restaura posições/ativação das categorias antigas e confere o resultado
-- -----------------------------------------------------------------------------
INSERT INTO public.categories (name, slug, position, active)
SELECT l.name, public.unique_category_slug(l.name), l.position, l.active
  FROM _legacy_categories l
 WHERE NOT EXISTS (
   SELECT 1 FROM public.categories c WHERE lower(c.name) = lower(l.name)
 )
 ORDER BY l.position;

UPDATE public.categories c
   SET position = l.position,
       active = l.active
  FROM _legacy_categories l
 WHERE lower(c.name) = lower(l.name);

ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_stock_check;
ALTER TABLE public.products ADD CONSTRAINT products_stock_check CHECK (stock >= 0);

UPDATE public.products SET updated_at = now() WHERE updated_at IS NULL;
ALTER TABLE public.products ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.products ALTER COLUMN updated_at SET NOT NULL;

DO $$
DECLARE
  v_before bigint;
  v_after bigint;
BEGIN
  SELECT total INTO v_before FROM _repair_products_before;
  SELECT count(*) INTO v_after FROM public.products;
  IF v_after <> v_before THEN
    RAISE EXCEPTION 'Perda de produtos: antes %, depois %.', v_before, v_after;
  END IF;
  IF EXISTS (SELECT 1 FROM public.products WHERE category_id IS NULL) THEN
    RAISE EXCEPTION 'Há produto sem category_id após a migração.';
  END IF;
END $$;

COMMIT;

-- ############################################################################
-- BLOCO 2/3 · Migração 0007 (novos valores de enum)
-- Precisa de transação própria: um valor novo de enum só pode ser usado
-- depois que a transação que o criou terminar.
-- ############################################################################
BEGIN;
-- =============================================================================
-- PersonalizArte · 0007 · Novos valores de status
--
-- Arquivo separado porque um valor novo de enum só pode ser usado depois que a
-- transação que o criou terminar. Aplique ANTES da 0008 (e antes de reaplicar
-- 0005/0006, que já citam 'ready_to_ship').
--
--   order_status   + ready_to_ship  → "Separação" (entre produção e envio)
--   payment_method + debit_card     → cartão de débito
--   payment_status + charged_back   → estorno (chargeback) contestado pelo titular
-- =============================================================================

ALTER TYPE public.order_status ADD VALUE IF NOT EXISTS 'ready_to_ship' AFTER 'in_production';
ALTER TYPE public.payment_method ADD VALUE IF NOT EXISTS 'debit_card';
ALTER TYPE public.payment_status ADD VALUE IF NOT EXISTS 'charged_back';

COMMIT;

-- ############################################################################
-- BLOCO 3/3 · Migrações 0005, 0006, 0008 e 0009
-- ############################################################################
BEGIN;

SET LOCAL lock_timeout = '20s';
SET LOCAL statement_timeout = '15min';

-- =============================================================================
-- PersonalizArte · 0005 · Painel administrativo (Fase 5)
--
-- Não cria tabelas: usa somente as estruturas da 0004 (products, categories,
-- orders, order_items, customers, stock_movements). Acrescenta:
--   1. admin_dashboard(_days)              indicadores e séries do dashboard
--   2. admin_reorder_categories(_ids)      reordenação atômica das categorias
--   3. admin_delete_category(_id, _move)   exclusão segura (move os produtos)
--   4. política de leitura das imagens de categorias ativas no Storage e
--      correção da política de fotos de produtos publicados
--
-- Todas as funções verificam has_role(auth.uid(), 'admin') e são chamadas pelo
-- servidor com o token do administrador (RLS continua valendo).
-- Pode ser reaplicada. Requer a 0007 (status 'ready_to_ship'), aplicada antes.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Dashboard
-- Vendas = pedidos pagos e em andamento (paid, in_production, shipped,
-- delivered). Datas no fuso America/Sao_Paulo. Receita pela data do pagamento.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_dashboard(_days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  tz constant text := 'America/Sao_Paulo';
  v_days integer := least(greatest(coalesce(_days, 30), 7), 365);
  v_today date := (now() AT TIME ZONE tz)::date;
  v_from date := v_today - (v_days - 1);
  v_month_start date := date_trunc('month', now() AT TIME ZONE tz)::date;
  v_sold public.order_status[] := ARRAY['paid', 'in_production', 'ready_to_ship', 'shipped', 'delivered']::public.order_status[];
  v_result jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Acesso restrito a administradores.' USING ERRCODE = '42501';
  END IF;

  WITH sold AS (
    SELECT o.*, (coalesce(o.paid_at, o.created_at) AT TIME ZONE tz)::date AS sale_day
      FROM public.orders o
     WHERE o.status = ANY (v_sold)
  )
  SELECT jsonb_build_object(
    'period_days', v_days,
    'generated_at', now(),
    'totals', jsonb_build_object(
      'sales_count', (SELECT count(*) FROM sold),
      'sales_revenue', (SELECT coalesce(sum(total), 0) FROM sold),
      'period_revenue', (SELECT coalesce(sum(total), 0) FROM sold WHERE sale_day >= v_from),
      'period_sales', (SELECT count(*) FROM sold WHERE sale_day >= v_from),
      'month_revenue', (SELECT coalesce(sum(total), 0) FROM sold WHERE sale_day >= v_month_start),
      'month_sales', (SELECT count(*) FROM sold WHERE sale_day >= v_month_start),
      'average_ticket', (SELECT coalesce(round(avg(total), 2), 0) FROM sold WHERE sale_day >= v_from),
      'orders_today', (SELECT count(*) FROM public.orders WHERE (created_at AT TIME ZONE tz)::date = v_today),
      'revenue_today', (SELECT coalesce(sum(total), 0) FROM sold WHERE sale_day = v_today),
      'pending_payment', (SELECT count(*) FROM public.orders WHERE status = 'pending_payment'),
      'to_fulfill', (SELECT count(*) FROM public.orders WHERE status IN ('paid', 'in_production', 'ready_to_ship')),
      'customers', (SELECT count(*) FROM public.customers),
      'products_active', (SELECT count(*) FROM public.products WHERE published),
      'low_stock_count', (SELECT count(*) FROM public.products WHERE track_stock AND stock <= low_stock_threshold)
    ),
    'series', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
               'day', d.day::date,
               'revenue', coalesce(s.revenue, 0),
               'sales', coalesce(s.sales, 0),
               'orders', coalesce(c.orders, 0)
             ) ORDER BY d.day), '[]'::jsonb)
        -- d.day é timestamp (generate_series com intervalo); convertido para data acima.
        FROM generate_series(v_from::timestamp, v_today::timestamp, interval '1 day') AS d(day)
        LEFT JOIN (
          SELECT sale_day, sum(total) AS revenue, count(*) AS sales
            FROM sold WHERE sale_day >= v_from GROUP BY sale_day
        ) s ON s.sale_day = d.day::date
        LEFT JOIN (
          SELECT (created_at AT TIME ZONE tz)::date AS day, count(*) AS orders
            FROM public.orders
           WHERE created_at >= (v_from::timestamp AT TIME ZONE tz)
           GROUP BY 1
        ) c ON c.day = d.day::date
    ),
    'status_breakdown', (
      SELECT coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
        FROM (
          SELECT status, count(*) AS n FROM public.orders
           WHERE created_at >= (v_from::timestamp AT TIME ZONE tz)
           GROUP BY status
        ) x
    ),
    'top_products', (
      SELECT coalesce(jsonb_agg(t ORDER BY t.quantity DESC, t.revenue DESC), '[]'::jsonb)
        FROM (
          SELECT oi.product_id, max(oi.name) AS name, max(oi.sku) AS sku,
                 sum(oi.quantity)::integer AS quantity, sum(oi.total) AS revenue
            FROM public.order_items oi
            JOIN sold o ON o.id = oi.order_id
           WHERE o.sale_day >= v_from
           GROUP BY oi.product_id, CASE WHEN oi.product_id IS NULL THEN oi.name END
           ORDER BY 4 DESC, 5 DESC
           LIMIT 8
        ) t
    ),
    'low_stock', (
      SELECT coalesce(jsonb_agg(p ORDER BY p.stock, p.name), '[]'::jsonb)
        FROM (
          SELECT id, name, sku, stock, low_stock_threshold, published
            FROM public.products
           WHERE track_stock AND stock <= low_stock_threshold
           ORDER BY stock, name
           LIMIT 10
        ) p
    ),
    'recent_customers', (
      SELECT coalesce(jsonb_agg(c ORDER BY c.created_at DESC), '[]'::jsonb)
        FROM (
          SELECT cu.id, cu.name, cu.email, cu.created_at,
                 (SELECT count(*) FROM public.orders o WHERE o.customer_id = cu.id) AS orders,
                 (SELECT coalesce(sum(o.total), 0) FROM public.orders o
                   WHERE o.customer_id = cu.id AND o.status = ANY (v_sold)) AS spent
            FROM public.customers cu
           ORDER BY cu.created_at DESC
           LIMIT 8
        ) c
    ),
    'recent_orders', (
      SELECT coalesce(jsonb_agg(o ORDER BY o.created_at DESC), '[]'::jsonb)
        FROM (
          SELECT id, number, customer_name, status, total, created_at
            FROM public.orders
           ORDER BY created_at DESC
           LIMIT 8
        ) o
    )
  ) INTO v_result;

  RETURN v_result;
END
$$;

-- -----------------------------------------------------------------------------
-- 2. Reordenação de categorias: posição = ordem do array (1, 2, 3 ...).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_reorder_categories(_ids bigint[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Somente administradores podem reordenar categorias.' USING ERRCODE = '42501';
  END IF;
  IF _ids IS NULL OR cardinality(_ids) = 0 THEN
    RETURN;
  END IF;
  IF cardinality(_ids) <> (SELECT count(DISTINCT x) FROM unnest(_ids) x) THEN
    RAISE EXCEPTION 'Lista de categorias com itens repetidos.' USING ERRCODE = 'P0001';
  END IF;

  PERFORM 1 FROM public.categories WHERE id = ANY (_ids) ORDER BY id FOR UPDATE;

  UPDATE public.categories c
     SET position = x.ord::integer
    FROM unnest(_ids) WITH ORDINALITY AS x(id, ord)
   WHERE c.id = x.id AND c.position IS DISTINCT FROM x.ord::integer;

  -- Categorias fora da lista vão para o fim, mantendo a ordem relativa.
  UPDATE public.categories c
     SET position = cardinality(_ids) + r.rn::integer
    FROM (
      SELECT id, row_number() OVER (ORDER BY position, name) AS rn
        FROM public.categories WHERE NOT (id = ANY (_ids))
    ) r
   WHERE c.id = r.id;
END
$$;

-- -----------------------------------------------------------------------------
-- 3. Exclusão de categoria. Se houver produtos, eles precisam ser movidos para
-- outra categoria (_move_to); sem isso o gatilho products_before_write
-- recriaria a categoria a partir do nome em texto.
-- Retorna os caminhos de imagem a remover do Storage.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_delete_category(_id bigint, _move_to bigint DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_category public.categories;
  v_target public.categories;
  v_count integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Somente administradores podem excluir categorias.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_category FROM public.categories WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Categoria não encontrada.' USING ERRCODE = 'P0001';
  END IF;

  SELECT count(*) INTO v_count FROM public.products WHERE category_id = _id;

  IF v_count > 0 THEN
    IF _move_to IS NULL THEN
      RAISE EXCEPTION 'A categoria tem % produto(s). Escolha para qual categoria eles serão movidos.', v_count
        USING ERRCODE = 'P0001';
    END IF;
    IF _move_to = _id THEN
      RAISE EXCEPTION 'Escolha uma categoria diferente para receber os produtos.' USING ERRCODE = 'P0001';
    END IF;
    SELECT * INTO v_target FROM public.categories WHERE id = _move_to FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Categoria de destino não encontrada.' USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.products SET category_id = v_target.id WHERE category_id = _id;
  END IF;

  DELETE FROM public.categories WHERE id = _id;

  RETURN jsonb_build_object('moved', v_count, 'image_path', v_category.image_path);
END
$$;

REVOKE ALL ON FUNCTION public.admin_dashboard(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_reorder_categories(bigint[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_delete_category(bigint, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_dashboard(integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_reorder_categories(bigint[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_delete_category(bigint, bigint) TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Imagens de categorias (bucket privado product-photos, pasta categorias/).
-- A vitrine gera links assinados com a chave pública; libera apenas as imagens
-- de categorias ativas, como já é feito com as fotos de produtos publicados.
-- -----------------------------------------------------------------------------
-- Atenção: dentro do EXISTS, "name" sem qualificação seria a coluna da
-- categoria/produto (ambas têm "name"), não o nome do arquivo. Por isso
-- objects.name é qualificado. A política de fotos de produtos da 0004 tinha
-- esse defeito e é recriada aqui com a mesma regra, agora correta.
DROP POLICY IF EXISTS active_category_photo ON storage.objects;
CREATE POLICY active_category_photo ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (
    bucket_id = 'product-photos'
    AND EXISTS (
      SELECT 1 FROM public.categories c
       WHERE c.active AND c.image_path <> '' AND c.image_path = objects.name
    )
  );

DROP POLICY IF EXISTS published_product_photo ON storage.objects;
CREATE POLICY published_product_photo ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (
    bucket_id = 'product-photos'
    AND EXISTS (
      SELECT 1 FROM public.products p
       WHERE p.published AND (p.image_path = objects.name OR objects.name = ANY (p.gallery_paths))
    )
  );

-- Índice para "produtos mais vendidos" por período.
CREATE INDEX IF NOT EXISTS orders_status_paid_idx ON public.orders (status, paid_at DESC);


-- =============================================================================
-- PersonalizArte · 0006 · Painel completo, especificações e anexos do cliente
--
-- Não cria tabelas. Aplicar uma única vez, depois da 0005.
--   1. products.specifications (lista de especificações "rótulo: valor") e
--      descrição de até 5000 caracteres
--   2. Anexos da personalização: até 6 arquivos (imagens e PDF) de até 10 MB
--   3. Administrador lê personalizações e anexos pela RLS (sem service role)
--   4. admin_sales_report(_from, _to): relatório de vendas por período
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Produtos
-- -----------------------------------------------------------------------------
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS specifications jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_specifications_check;
ALTER TABLE public.products ADD CONSTRAINT products_specifications_check
  CHECK (jsonb_typeof(specifications) = 'array' AND jsonb_array_length(specifications) <= 30);

ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_description_check;
ALTER TABLE public.products ADD CONSTRAINT products_description_check
  CHECK (char_length(description) BETWEEN 1 AND 5000);

-- -----------------------------------------------------------------------------
-- 2. Anexos enviados pelo cliente na personalização
-- -----------------------------------------------------------------------------
ALTER TABLE public.personalizations DROP CONSTRAINT IF EXISTS personalizations_reference_paths_check;
ALTER TABLE public.personalizations ADD CONSTRAINT personalizations_reference_paths_check
  CHECK (cardinality(reference_paths) <= 6);

UPDATE storage.buckets
   SET file_size_limit = 10485760,
       allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
 WHERE id = 'personalization-references';

-- -----------------------------------------------------------------------------
-- 3. Leitura administrativa das personalizações e dos anexos
-- (visitantes continuam sem nenhuma política: só o servidor e o admin leem)
-- -----------------------------------------------------------------------------
GRANT SELECT ON public.personalizations TO authenticated;
DROP POLICY IF EXISTS admin_personalizations ON public.personalizations;
CREATE POLICY admin_personalizations ON public.personalizations
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS admin_personalization_files ON storage.objects;
CREATE POLICY admin_personalization_files ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id IN ('personalization-audio', 'personalization-references')
    AND public.has_role(auth.uid(), 'admin')
  );

-- -----------------------------------------------------------------------------
-- 4. Relatório de vendas
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_sales_report(_from date, _to date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  tz constant text := 'America/Sao_Paulo';
  v_from date := coalesce(_from, (now() AT TIME ZONE tz)::date - 29);
  v_to date := coalesce(_to, (now() AT TIME ZONE tz)::date);
  v_start timestamptz;
  v_end timestamptz;
  v_sold public.order_status[] := ARRAY['paid', 'in_production', 'ready_to_ship', 'shipped', 'delivered']::public.order_status[];
  v_result jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Acesso restrito a administradores.' USING ERRCODE = '42501';
  END IF;
  IF v_to < v_from THEN
    RAISE EXCEPTION 'A data final precisa ser posterior à inicial.' USING ERRCODE = 'P0001';
  END IF;
  IF v_to - v_from > 366 THEN
    RAISE EXCEPTION 'Escolha um período de até 1 ano.' USING ERRCODE = 'P0001';
  END IF;
  v_start := v_from::timestamp AT TIME ZONE tz;
  v_end := (v_to + 1)::timestamp AT TIME ZONE tz;

  WITH period_orders AS (
    SELECT * FROM public.orders WHERE created_at >= v_start AND created_at < v_end
  ),
  sold AS (
    SELECT o.*, (coalesce(o.paid_at, o.created_at) AT TIME ZONE tz)::date AS sale_day
      FROM public.orders o
     WHERE o.status = ANY (v_sold)
       AND coalesce(o.paid_at, o.created_at) >= v_start
       AND coalesce(o.paid_at, o.created_at) < v_end
  ),
  sold_items AS (
    SELECT oi.*, p.category_id
      FROM public.order_items oi
      JOIN sold s ON s.id = oi.order_id
      LEFT JOIN public.products p ON p.id = oi.product_id
  )
  SELECT jsonb_build_object(
    'from', v_from,
    'to', v_to,
    'totals', jsonb_build_object(
      'orders', (SELECT count(*) FROM period_orders),
      'sales', (SELECT count(*) FROM sold),
      'revenue', (SELECT coalesce(sum(total), 0) FROM sold),
      'subtotal', (SELECT coalesce(sum(subtotal), 0) FROM sold),
      'discount', (SELECT coalesce(sum(discount), 0) FROM sold),
      'shipping', (SELECT coalesce(sum(shipping), 0) FROM sold),
      'average_ticket', (SELECT coalesce(round(avg(total), 2), 0) FROM sold),
      'items', (SELECT coalesce(sum(quantity), 0) FROM sold_items),
      'cancelled', (SELECT count(*) FROM period_orders WHERE status IN ('cancelled', 'expired')),
      'refunded', (SELECT count(*) FROM period_orders WHERE status = 'refunded'),
      'new_customers', (SELECT count(*) FROM public.customers WHERE created_at >= v_start AND created_at < v_end)
    ),
    'by_day', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
               'day', d.day::date,
               'revenue', coalesce(s.revenue, 0),
               'sales', coalesce(s.sales, 0),
               'orders', coalesce(c.orders, 0)
             ) ORDER BY d.day), '[]'::jsonb)
        FROM generate_series(v_from::timestamp, v_to::timestamp, interval '1 day') AS d(day)
        LEFT JOIN (SELECT sale_day, sum(total) AS revenue, count(*) AS sales FROM sold GROUP BY sale_day) s
          ON s.sale_day = d.day::date
        LEFT JOIN (SELECT (created_at AT TIME ZONE tz)::date AS day, count(*) AS orders FROM period_orders GROUP BY 1) c
          ON c.day = d.day::date
    ),
    'by_status', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('status', status, 'count', n, 'total', t) ORDER BY n DESC), '[]'::jsonb)
        FROM (SELECT status, count(*) AS n, sum(total) AS t FROM period_orders GROUP BY status) x
    ),
    'by_payment', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('method', method, 'count', n, 'revenue', t) ORDER BY t DESC), '[]'::jsonb)
        FROM (SELECT coalesce(payment_method::text, 'indefinido') AS method, count(*) AS n, sum(total) AS t FROM sold GROUP BY 1) x
    ),
    'by_shipping', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('method', shipping_method, 'count', n, 'shipping', t) ORDER BY n DESC), '[]'::jsonb)
        FROM (SELECT shipping_method, count(*) AS n, sum(shipping) AS t FROM sold GROUP BY 1) x
    ),
    'top_products', (
      SELECT coalesce(jsonb_agg(t ORDER BY t.revenue DESC), '[]'::jsonb)
        FROM (
          SELECT product_id, max(name) AS name, max(sku) AS sku,
                 sum(quantity)::integer AS quantity, sum(total) AS revenue
            FROM sold_items
           GROUP BY product_id, CASE WHEN product_id IS NULL THEN name END
           ORDER BY 5 DESC
           LIMIT 20
        ) t
    ),
    'by_category', (
      SELECT coalesce(jsonb_agg(t ORDER BY t.revenue DESC), '[]'::jsonb)
        FROM (
          SELECT coalesce(c.name, 'Sem categoria') AS category,
                 sum(si.quantity)::integer AS quantity, sum(si.total) AS revenue
            FROM sold_items si
            LEFT JOIN public.categories c ON c.id = si.category_id
           GROUP BY 1
        ) t
    ),
    'coupons', (
      SELECT coalesce(jsonb_agg(t ORDER BY t.uses DESC), '[]'::jsonb)
        FROM (
          SELECT coupon_code AS code, count(*) AS uses, sum(discount) AS discount, sum(total) AS revenue
            FROM sold WHERE coupon_code IS NOT NULL GROUP BY coupon_code
        ) t
    )
  ) INTO v_result;

  RETURN v_result;
END
$$;

REVOKE ALL ON FUNCTION public.admin_sales_report(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_sales_report(date, date) TO authenticated, service_role;


-- =============================================================================
-- PersonalizArte · 0008 · Fluxo de pagamento, reembolsos, estornos e tempo real
--
-- Requer a 0007 aplicada (novos valores de enum). Pode ser executada mais de uma vez.
--
--   1. payments: tipo, tarifa, valor líquido, valor reembolsado e data de aprovação
--   2. payment_refunds: reembolsos pedidos ao Mercado Pago (total ou parcial)
--   3. payment_notifications: registro de cada notificação recebida (conciliação)
--   4. admin_update_order_status: inclui "Separação"; o admin NÃO marca pedido
--      como pago nem como reembolsado (isso vem só do webhook do Mercado Pago)
--   5. apply_payment_reversal: reembolso/estorno confirmado pelo webhook
--   6. RLS: cliente consulta os próprios pagamentos e reembolsos
--   7. Realtime: pedidos, eventos e pagamentos (respeitando a RLS)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Pagamentos: dados financeiros devolvidos pelo Mercado Pago
-- -----------------------------------------------------------------------------
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS payment_type text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS fee_amount numeric(10,2) CHECK (fee_amount IS NULL OR fee_amount >= 0),
  ADD COLUMN IF NOT EXISTS net_amount numeric(10,2),
  ADD COLUMN IF NOT EXISTS refunded_amount numeric(10,2) NOT NULL DEFAULT 0 CHECK (refunded_amount >= 0),
  ADD COLUMN IF NOT EXISTS approved_at timestamptz;

CREATE INDEX IF NOT EXISTS payments_status_idx ON public.payments (status, created_at DESC);

-- -----------------------------------------------------------------------------
-- 2. Reembolsos
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_refunds (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  payment_id uuid NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  provider_refund_id text,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (char_length(status) <= 40),
  reason text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 300),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider_refund_id)
);
CREATE INDEX IF NOT EXISTS payment_refunds_order_idx ON public.payment_refunds (order_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 3. Notificações recebidas (auditoria e conciliação)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_notifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider text NOT NULL DEFAULT 'mercadopago',
  topic text NOT NULL DEFAULT '' CHECK (char_length(topic) <= 60),
  action text NOT NULL DEFAULT '' CHECK (char_length(action) <= 60),
  resource_id text NOT NULL DEFAULT '' CHECK (char_length(resource_id) <= 60),
  request_id text NOT NULL DEFAULT '' CHECK (char_length(request_id) <= 120),
  signature_valid boolean NOT NULL DEFAULT false,
  result text NOT NULL DEFAULT 'received' CHECK (char_length(result) <= 300),
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);
CREATE INDEX IF NOT EXISTS payment_notifications_resource_idx ON public.payment_notifications (resource_id, received_at DESC);
CREATE INDEX IF NOT EXISTS payment_notifications_received_idx ON public.payment_notifications (received_at DESC);

REVOKE ALL ON public.payment_refunds, public.payment_notifications FROM anon, authenticated;
GRANT ALL ON public.payment_refunds, public.payment_notifications TO service_role;
GRANT SELECT ON public.payment_refunds, public.payment_notifications TO authenticated;
ALTER TABLE public.payment_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_payment_refunds ON public.payment_refunds;
CREATE POLICY admin_payment_refunds ON public.payment_refunds FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS own_payment_refunds ON public.payment_refunds;
CREATE POLICY own_payment_refunds ON public.payment_refunds FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()));
DROP POLICY IF EXISTS admin_payment_notifications ON public.payment_notifications;
CREATE POLICY admin_payment_notifications ON public.payment_notifications FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- -----------------------------------------------------------------------------
-- 4. Mudança de status pelo administrador
-- Pago e reembolsado não estão aqui: chegam somente pelo webhook do Mercado Pago.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_order_status(
  _order_id uuid, _status public.order_status, _message text DEFAULT '', _tracking_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_allowed public.order_status[];
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Somente administradores podem alterar pedidos.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado.' USING ERRCODE = 'P0001';
  END IF;

  v_allowed := CASE v_order.status
    WHEN 'pending_payment' THEN ARRAY['cancelled']::public.order_status[]
    WHEN 'paid' THEN ARRAY['in_production', 'ready_to_ship', 'shipped', 'delivered']::public.order_status[]
    WHEN 'in_production' THEN ARRAY['ready_to_ship', 'shipped', 'delivered']::public.order_status[]
    WHEN 'ready_to_ship' THEN ARRAY['shipped', 'delivered']::public.order_status[]
    WHEN 'shipped' THEN ARRAY['delivered']::public.order_status[]
    ELSE ARRAY[]::public.order_status[]
  END;
  IF NOT (_status = ANY (v_allowed)) THEN
    IF _status = 'paid' THEN
      RAISE EXCEPTION 'O pagamento é confirmado automaticamente pelo Mercado Pago.' USING ERRCODE = 'P0001';
    ELSIF _status IN ('refunded', 'cancelled') THEN
      RAISE EXCEPTION 'Pedido pago: faça o reembolso pelo painel; o status muda quando o Mercado Pago confirmar.' USING ERRCODE = 'P0001';
    END IF;
    RAISE EXCEPTION 'Não é possível mudar o pedido de % para %.', v_order.status, _status USING ERRCODE = 'P0001';
  END IF;

  IF v_order.status = 'pending_payment' AND _status = 'cancelled' THEN
    IF v_order.payment_status = 'in_process' THEN
      RAISE EXCEPTION 'Há um pagamento em análise no Mercado Pago. Aguarde o resultado.' USING ERRCODE = 'P0001';
    END IF;
    PERFORM public.release_order(_order_id, 'cancelled',
      coalesce(nullif(btrim(_message), ''), 'Pedido cancelado pela loja.'));
    RETURN jsonb_build_object('status', 'cancelled');
  END IF;

  UPDATE public.orders
     SET status = _status,
         tracking_code = coalesce(left(btrim(_tracking_code), 60), tracking_code),
         shipped_at = CASE WHEN _status = 'shipped' THEN now() ELSE shipped_at END,
         delivered_at = CASE WHEN _status = 'delivered' THEN now() ELSE delivered_at END
   WHERE id = _order_id;

  INSERT INTO public.order_events (order_id, status, message, created_by)
  VALUES (
    _order_id, _status,
    coalesce(nullif(btrim(_message), ''), CASE _status
      WHEN 'in_production' THEN 'Seu pedido está em produção.'
      WHEN 'ready_to_ship' THEN 'Seu pedido está pronto e em separação para envio.'
      WHEN 'shipped' THEN 'Seu pedido foi enviado.'
      WHEN 'delivered' THEN 'Pedido entregue.'
      ELSE 'Status atualizado.'
    END),
    auth.uid()
  );
  RETURN jsonb_build_object('status', _status);
END
$$;

-- -----------------------------------------------------------------------------
-- 5. Reembolso ou estorno confirmado pelo Mercado Pago (chamado pelo servidor
-- ao processar o webhook). Reembolso total: devolve estoque e marca o pedido
-- como reembolsado. Parcial: registra no histórico interno. Estorno
-- (chargeback): registra e alerta; a decisão operacional fica com a loja.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.apply_payment_reversal(
  _order_id uuid, _kind text, _refunded_total numeric, _reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('changed', false);
  END IF;

  IF _kind = 'charged_back' THEN
    IF v_order.payment_status <> 'charged_back' THEN
      UPDATE public.orders SET payment_status = 'charged_back' WHERE id = _order_id;
      INSERT INTO public.order_events (order_id, message, visible_to_customer)
      VALUES (_order_id, left('Estorno (chargeback) aberto pelo titular do cartão. ' || coalesce(_reason, ''), 1000), false);
    END IF;
    RETURN jsonb_build_object('changed', true, 'kind', 'charged_back');
  END IF;

  IF _kind <> 'refunded' THEN
    RAISE EXCEPTION 'Tipo de reversão inválido.' USING ERRCODE = 'P0001';
  END IF;

  IF v_order.status = 'refunded' THEN
    RETURN jsonb_build_object('changed', false, 'status', 'refunded');
  END IF;

  IF coalesce(_refunded_total, 0) + 0.009 >= v_order.total THEN
    IF v_order.status IN ('paid', 'in_production', 'ready_to_ship', 'shipped', 'delivered') THEN
      PERFORM public.restock_order(_order_id, 'devolucao', 'Pedido ' || v_order.number || ' reembolsado');
    END IF;
    UPDATE public.orders
       SET status = 'refunded',
           payment_status = 'refunded',
           stock_reserved = false,
           cancelled_at = coalesce(cancelled_at, now())
     WHERE id = _order_id;
    INSERT INTO public.order_events (order_id, status, message)
    VALUES (_order_id, 'refunded', 'Pagamento reembolsado pelo Mercado Pago.');
    RETURN jsonb_build_object('changed', true, 'status', 'refunded');
  END IF;

  INSERT INTO public.order_events (order_id, message, visible_to_customer)
  VALUES (_order_id, 'Reembolso parcial confirmado: R$ ' || replace(to_char(_refunded_total, 'FM9999990.00'), '.', ','), true);
  RETURN jsonb_build_object('changed', true, 'status', v_order.status, 'partial', true);
END
$$;

REVOKE ALL ON FUNCTION public.apply_payment_reversal(uuid, text, numeric, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_payment_reversal(uuid, text, numeric, text) TO service_role;

-- -----------------------------------------------------------------------------
-- 6. Cliente consulta os pagamentos dos próprios pedidos (comprovantes)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS own_payments ON public.payments;
CREATE POLICY own_payments ON public.payments FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()));

-- -----------------------------------------------------------------------------
-- 7. Realtime (Supabase): mudanças em pedidos, eventos e pagamentos chegam ao
-- navegador do dono do pedido e do administrador, sempre filtradas pela RLS.
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY ARRAY['orders', 'order_events', 'payments'] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
         WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
      END IF;
    END LOOP;
  END IF;
END
$$;


-- =============================================================================
-- PersonalizArte · 0009 · Camada de Business Intelligence (BI)
--
-- 1. Governança de KPIs: painéis (pesos do Health Score), definições de KPI
--    (meta, limites, peso, criticidade, tipo, frequência) e regras do Health
--    Score. Nada disso fica fixo no código: tudo é lido destas tabelas.
-- 2. Histórico de alterações (quem, quando, valor antigo, valor novo), gravado
--    por gatilho a cada UPDATE feito por um administrador.
-- 3. Captura real do funil (visitas, carrinho, checkout) em analytics_events.
-- 4. Atendimentos (support_tickets): primeira resposta, resolução e nota.
--
-- Escritas de configuração: apenas administradores (has_role) via RLS.
-- Eventos do funil: gravados pelo servidor com a service role (nunca pelo
-- navegador direto). Pode ser executado mais de uma vez.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Painéis (cada um com peso no Health Score global)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.kpi_dashboards (
  key text PRIMARY KEY CHECK (key ~ '^[a-z_]{2,30}$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 60),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 300),
  weight numeric(6,2) NOT NULL DEFAULT 1 CHECK (weight >= 0 AND weight <= 1000),
  position smallint NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

-- -----------------------------------------------------------------------------
-- 2. Definições de KPI
--
-- kpi_type:
--   higher_better  verde >= green_limit; amarelo >= yellow_limit; vermelho abaixo.
--                  red_limit = nível crítico (prioridade máxima abaixo dele).
--   lower_better   verde <= green_limit; amarelo <= yellow_limit; vermelho acima.
--                  red_limit = nível crítico (prioridade máxima acima dele).
--   range          verde dentro de [range_min, range_max]; yellow_limit e
--                  red_limit são tolerâncias em % sobre a borda da faixa.
-- Limites nulos são derivados da meta (maior melhor: 100% / 70%;
-- menor melhor: 100% / 130%).
-- unit: currency (R$), percent (0–100), count, days, hours, score (1–5).
-- scales_with_period: a meta é MENSAL e é proporcional aos dias do período.
-- param_value: parâmetro da regra (ex.: janela de dias, prazo de produção).
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.kpi_definitions (
  key text PRIMARY KEY CHECK (key ~ '^[a-z_]{3,40}$'),
  dashboard_key text NOT NULL REFERENCES public.kpi_dashboards(key) ON UPDATE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 400),
  unit text NOT NULL CHECK (unit IN ('currency', 'percent', 'count', 'days', 'hours', 'score')),
  kpi_type text NOT NULL CHECK (kpi_type IN ('higher_better', 'lower_better', 'range')),
  target numeric(14,4),
  green_limit numeric(14,4),
  yellow_limit numeric(14,4),
  red_limit numeric(14,4),
  range_min numeric(14,4),
  range_max numeric(14,4),
  weight numeric(6,2) NOT NULL DEFAULT 1 CHECK (weight >= 0 AND weight <= 100),
  criticality text NOT NULL DEFAULT 'media' CHECK (criticality IN ('baixa', 'media', 'alta', 'critica')),
  frequency text NOT NULL DEFAULT 'diaria'
    CHECK (frequency IN ('tempo_real', 'horaria', 'diaria', 'semanal', 'mensal')),
  scales_with_period boolean NOT NULL DEFAULT false,
  param_value numeric(14,4),
  param_label text NOT NULL DEFAULT '' CHECK (char_length(param_label) <= 80),
  position smallint NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  CHECK (kpi_type <> 'range' OR range_min IS NULL OR range_max IS NULL OR range_min <= range_max)
);
CREATE INDEX IF NOT EXISTS kpi_definitions_dashboard_idx
  ON public.kpi_definitions (dashboard_key, position);

-- -----------------------------------------------------------------------------
-- 3. Regras do Health Score (linha única)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bi_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  health_green_min numeric(5,2) NOT NULL DEFAULT 80 CHECK (health_green_min BETWEEN 0 AND 100),
  health_yellow_min numeric(5,2) NOT NULL DEFAULT 60 CHECK (health_yellow_min BETWEEN 0 AND 100),
  points_green numeric(5,2) NOT NULL DEFAULT 100 CHECK (points_green BETWEEN 0 AND 100),
  points_yellow numeric(5,2) NOT NULL DEFAULT 70 CHECK (points_yellow BETWEEN 0 AND 100),
  points_red numeric(5,2) NOT NULL DEFAULT 25 CHECK (points_red BETWEEN 0 AND 100),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  CHECK (health_yellow_min <= health_green_min),
  CHECK (points_red <= points_yellow AND points_yellow <= points_green)
);
INSERT INTO public.bi_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 4. Histórico de alterações da governança
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.kpi_change_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity text NOT NULL CHECK (entity IN ('kpi', 'dashboard', 'settings')),
  entity_key text NOT NULL,
  field text NOT NULL,
  old_value text,
  new_value text,
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_by_email text NOT NULL DEFAULT '',
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS kpi_change_log_changed_idx ON public.kpi_change_log (changed_at DESC);
CREATE INDEX IF NOT EXISTS kpi_change_log_entity_idx ON public.kpi_change_log (entity, entity_key, changed_at DESC);

CREATE OR REPLACE FUNCTION public.bi_config_touch()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.bi_config_log()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _old jsonb := to_jsonb(OLD) - 'updated_at' - 'updated_by';
  _new jsonb := to_jsonb(NEW) - 'updated_at' - 'updated_by';
  _field text;
  _entity_key text := coalesce(_new->>'key', _new->>'id', '');
  _email text := coalesce(auth.jwt()->>'email', '');
BEGIN
  FOR _field IN SELECT jsonb_object_keys(_new) LOOP
    IF (_old->_field) IS DISTINCT FROM (_new->_field) THEN
      INSERT INTO public.kpi_change_log
        (entity, entity_key, field, old_value, new_value, changed_by, changed_by_email)
      VALUES
        (TG_ARGV[0], _entity_key, _field, _old->>_field, _new->>_field, auth.uid(), _email);
    END IF;
  END LOOP;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS kpi_dashboards_touch ON public.kpi_dashboards;
CREATE TRIGGER kpi_dashboards_touch BEFORE UPDATE ON public.kpi_dashboards
  FOR EACH ROW EXECUTE FUNCTION public.bi_config_touch();
DROP TRIGGER IF EXISTS kpi_dashboards_log ON public.kpi_dashboards;
CREATE TRIGGER kpi_dashboards_log AFTER UPDATE ON public.kpi_dashboards
  FOR EACH ROW EXECUTE FUNCTION public.bi_config_log('dashboard');

DROP TRIGGER IF EXISTS kpi_definitions_touch ON public.kpi_definitions;
CREATE TRIGGER kpi_definitions_touch BEFORE UPDATE ON public.kpi_definitions
  FOR EACH ROW EXECUTE FUNCTION public.bi_config_touch();
DROP TRIGGER IF EXISTS kpi_definitions_log ON public.kpi_definitions;
CREATE TRIGGER kpi_definitions_log AFTER UPDATE ON public.kpi_definitions
  FOR EACH ROW EXECUTE FUNCTION public.bi_config_log('kpi');

DROP TRIGGER IF EXISTS bi_settings_touch ON public.bi_settings;
CREATE TRIGGER bi_settings_touch BEFORE UPDATE ON public.bi_settings
  FOR EACH ROW EXECUTE FUNCTION public.bi_config_touch();
DROP TRIGGER IF EXISTS bi_settings_log ON public.bi_settings;
CREATE TRIGGER bi_settings_log AFTER UPDATE ON public.bi_settings
  FOR EACH ROW EXECUTE FUNCTION public.bi_config_log('settings');

-- -----------------------------------------------------------------------------
-- 5. Funil: eventos reais de navegação (sem dados pessoais)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.analytics_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id text NOT NULL CHECK (session_id ~ '^[A-Za-z0-9-]{8,64}$'),
  event text NOT NULL CHECK (event IN ('page_view', 'product_view', 'add_to_cart', 'checkout_start')),
  path text NOT NULL DEFAULT '' CHECK (char_length(path) <= 300),
  product_id bigint REFERENCES public.products(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS analytics_events_created_idx ON public.analytics_events (created_at DESC);
CREATE INDEX IF NOT EXISTS analytics_events_event_created_idx ON public.analytics_events (event, created_at DESC);

-- -----------------------------------------------------------------------------
-- 6. Atendimentos
-- -----------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.support_ticket_seq START WITH 1001;

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number text NOT NULL UNIQUE DEFAULT ('AT-' || nextval('public.support_ticket_seq')::text),
  customer_name text NOT NULL DEFAULT '' CHECK (char_length(customer_name) <= 120),
  customer_email text NOT NULL DEFAULT '' CHECK (char_length(customer_email) <= 160),
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  channel text NOT NULL DEFAULT 'whatsapp'
    CHECK (channel IN ('whatsapp', 'email', 'instagram', 'telefone', 'site', 'outro')),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 2 AND 160),
  status text NOT NULL DEFAULT 'aberto'
    CHECK (status IN ('aberto', 'em_andamento', 'resolvido', 'cancelado')),
  opened_at timestamptz NOT NULL DEFAULT now(),
  first_response_at timestamptz,
  resolved_at timestamptz,
  rating smallint CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (first_response_at IS NULL OR first_response_at >= opened_at),
  CHECK (resolved_at IS NULL OR resolved_at >= opened_at)
);
CREATE INDEX IF NOT EXISTS support_tickets_opened_idx ON public.support_tickets (opened_at DESC);
DROP TRIGGER IF EXISTS support_tickets_touch ON public.support_tickets;
CREATE TRIGGER support_tickets_touch BEFORE UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- 7. RLS
-- -----------------------------------------------------------------------------
ALTER TABLE public.kpi_dashboards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kpi_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bi_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kpi_change_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_kpi_dashboards_select ON public.kpi_dashboards;
CREATE POLICY admin_kpi_dashboards_select ON public.kpi_dashboards FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS admin_kpi_dashboards_update ON public.kpi_dashboards;
CREATE POLICY admin_kpi_dashboards_update ON public.kpi_dashboards FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS admin_kpi_definitions_select ON public.kpi_definitions;
CREATE POLICY admin_kpi_definitions_select ON public.kpi_definitions FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS admin_kpi_definitions_update ON public.kpi_definitions;
CREATE POLICY admin_kpi_definitions_update ON public.kpi_definitions FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS admin_bi_settings_select ON public.bi_settings;
CREATE POLICY admin_bi_settings_select ON public.bi_settings FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS admin_bi_settings_update ON public.bi_settings;
CREATE POLICY admin_bi_settings_update ON public.bi_settings FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS admin_kpi_change_log ON public.kpi_change_log;
CREATE POLICY admin_kpi_change_log ON public.kpi_change_log FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS admin_analytics_events ON public.analytics_events;
CREATE POLICY admin_analytics_events ON public.analytics_events FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS admin_support_tickets ON public.support_tickets;
CREATE POLICY admin_support_tickets ON public.support_tickets FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- O administrador lê as configurações da loja (prazo de produção) e os
-- reembolsos já são legíveis por 0008. Nada além disso é aberto aqui.

-- -----------------------------------------------------------------------------
-- 8. Configuração inicial (editável em /admin/kpis; não sobrescreve ajustes)
-- -----------------------------------------------------------------------------
INSERT INTO public.kpi_dashboards (key, name, description, weight, position) VALUES
  ('vendas',      'Vendas',      'Receita, pedidos pagos, ticket médio e meta do período.', 20, 1),
  ('financeiro',  'Financeiro',  'Receita, custos (mercadoria + taxas), lucro bruto e margem.', 20, 2),
  ('estoque',     'Estoque',     'Valor imobilizado, cobertura em dias, itens críticos e zerados.', 12, 3),
  ('produtos',    'Produtos',    'Campeões de venda e faturamento, itens parados e margem.', 8, 4),
  ('clientes',    'Clientes',    'Base ativa, novos clientes, recompra e inatividade.', 15, 5),
  ('funil',       'Funil',       'Visitantes, carrinho, checkout, compras, conversão e abandono.', 10, 6),
  ('producao',    'Produção',    'Pedidos em produção, entregas no prazo, atrasos e tempo médio.', 10, 7),
  ('atendimento', 'Atendimento', 'Volume, primeira resposta, resolução e satisfação.', 5, 8)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.kpi_definitions
  (key, dashboard_key, name, description, unit, kpi_type, target, green_limit, yellow_limit, red_limit,
   range_min, range_max, weight, criticality, frequency, scales_with_period, param_value, param_label, position)
VALUES
  -- Vendas
  ('vendas_receita_liquida', 'vendas', 'Receita líquida', 'Total dos pedidos pagos menos reembolsos.', 'currency', 'higher_better', 10000, NULL, NULL, NULL, NULL, NULL, 3, 'alta', 'horaria', true, NULL, '', 1),
  ('vendas_pedidos_pagos', 'vendas', 'Pedidos pagos', 'Pedidos com pagamento aprovado no período.', 'count', 'higher_better', 50, NULL, NULL, NULL, NULL, NULL, 2, 'alta', 'horaria', true, NULL, '', 2),
  ('vendas_ticket_medio', 'vendas', 'Ticket médio', 'Receita líquida ÷ pedidos pagos.', 'currency', 'higher_better', 200, NULL, NULL, NULL, NULL, NULL, 2, 'media', 'diaria', false, NULL, '', 3),
  ('vendas_meta_atingida', 'vendas', 'Meta atingida', 'Receita líquida ÷ meta de receita do período.', 'percent', 'higher_better', 100, 100, 70, 40, NULL, NULL, 3, 'alta', 'horaria', false, NULL, '', 4),
  ('vendas_cancelamento', 'vendas', 'Taxa de cancelamento', 'Pedidos cancelados, expirados ou reembolsados ÷ pedidos criados.', 'percent', 'lower_better', 5, 5, 10, 20, NULL, NULL, 1, 'media', 'diaria', false, NULL, '', 5),
  -- Financeiro
  ('fin_receita', 'financeiro', 'Receita', 'Receita líquida reconhecida no período.', 'currency', 'higher_better', 10000, NULL, NULL, NULL, NULL, NULL, 2, 'alta', 'diaria', true, NULL, '', 1),
  ('fin_custos', 'financeiro', 'Custos', 'Custo das mercadorias vendidas (preço de custo × quantidade) + taxas do Mercado Pago.', 'currency', 'lower_better', 6000, NULL, NULL, NULL, NULL, NULL, 1, 'media', 'diaria', true, NULL, '', 2),
  ('fin_lucro_bruto', 'financeiro', 'Lucro bruto', 'Receita − custos.', 'currency', 'higher_better', 4000, NULL, NULL, NULL, NULL, NULL, 3, 'alta', 'diaria', true, NULL, '', 3),
  ('fin_margem', 'financeiro', 'Margem bruta', 'Lucro bruto ÷ receita.', 'percent', 'higher_better', 40, 40, 25, 15, NULL, NULL, 3, 'critica', 'diaria', false, NULL, '', 4),
  -- Estoque
  ('est_valor', 'estoque', 'Valor do estoque', 'Saldo em estoque × preço de custo (produtos com controle de estoque).', 'currency', 'range', NULL, NULL, 30, 60, 1000, 30000, 1, 'baixa', 'diaria', false, NULL, '', 1),
  ('est_cobertura', 'estoque', 'Cobertura de estoque', 'Dias que o estoque atual dura no ritmo médio de vendas.', 'days', 'range', NULL, NULL, 50, 75, 14, 60, 3, 'alta', 'diaria', false, 30, 'Dias de histórico de vendas', 2),
  ('est_criticos', 'estoque', 'Produtos críticos', 'Publicados com saldo no limite mínimo ou cobertura abaixo de 7 dias.', 'count', 'lower_better', 0, 0, 3, 6, NULL, NULL, 2, 'alta', 'horaria', false, 7, 'Cobertura mínima (dias)', 3),
  ('est_zerados', 'estoque', 'Produtos zerados', 'Publicados com controle de estoque e saldo zero.', 'count', 'lower_better', 0, 0, 2, 5, NULL, NULL, 2, 'critica', 'horaria', false, NULL, '', 4),
  -- Produtos
  ('prod_top_vendas', 'produtos', 'Top vendas', 'Unidades vendidas pelo produto líder do período.', 'count', 'higher_better', 20, NULL, NULL, NULL, NULL, NULL, 1, 'baixa', 'diaria', true, NULL, '', 1),
  ('prod_top_faturamento', 'produtos', 'Top faturamento', 'Faturamento do produto líder do período.', 'currency', 'higher_better', 2000, NULL, NULL, NULL, NULL, NULL, 1, 'media', 'diaria', true, NULL, '', 2),
  ('prod_sem_venda', 'produtos', 'Sem venda', 'Produtos publicados sem nenhuma venda na janela.', 'count', 'lower_better', 0, 0, 3, 8, NULL, NULL, 2, 'media', 'diaria', false, 30, 'Janela (dias)', 3),
  ('prod_maior_margem', 'produtos', 'Maior margem', 'Margem % do produto vendido mais rentável.', 'percent', 'higher_better', 50, 50, 35, 20, NULL, NULL, 1, 'baixa', 'diaria', false, NULL, '', 4),
  -- Clientes
  ('cli_ativos', 'clientes', 'Clientes ativos', 'Clientes com compra paga na janela até o fim do período.', 'count', 'higher_better', 50, NULL, NULL, NULL, NULL, NULL, 2, 'media', 'diaria', false, 90, 'Janela de atividade (dias)', 1),
  ('cli_novos', 'clientes', 'Novos clientes', 'Clientes cuja primeira compra paga aconteceu no período.', 'count', 'higher_better', 20, NULL, NULL, NULL, NULL, NULL, 2, 'media', 'diaria', true, NULL, '', 2),
  ('cli_recompra', 'clientes', 'Taxa de recompra', 'Clientes do período com 2+ compras pagas no histórico.', 'percent', 'higher_better', 25, 25, 10, 5, NULL, NULL, 3, 'alta', 'diaria', false, NULL, '', 3),
  ('cli_inativos', 'clientes', 'Clientes inativos', 'Parcela da base que comprou antes e não compra há mais que a janela.', 'percent', 'lower_better', 40, 40, 60, 75, NULL, NULL, 2, 'media', 'semanal', false, 90, 'Janela de inatividade (dias)', 4),
  -- Funil
  ('fun_visitantes', 'funil', 'Visitantes', 'Sessões únicas com visita à loja.', 'count', 'higher_better', 3000, NULL, NULL, NULL, NULL, NULL, 2, 'media', 'horaria', true, NULL, '', 1),
  ('fun_carrinho', 'funil', 'Taxa de carrinho', 'Sessões que adicionaram ao carrinho ÷ visitantes.', 'percent', 'higher_better', 8, 8, 4, 2, NULL, NULL, 1, 'media', 'horaria', false, NULL, '', 2),
  ('fun_checkout', 'funil', 'Taxa de checkout', 'Sessões que iniciaram o checkout ÷ sessões com carrinho.', 'percent', 'higher_better', 60, 60, 40, 25, NULL, NULL, 1, 'media', 'horaria', false, NULL, '', 3),
  ('fun_compras', 'funil', 'Compras', 'Pedidos pagos no período.', 'count', 'higher_better', 50, NULL, NULL, NULL, NULL, NULL, 1, 'alta', 'horaria', true, NULL, '', 4),
  ('fun_conversao', 'funil', 'Conversão', 'Compras ÷ visitantes.', 'percent', 'higher_better', 3, 3, 1.5, 0.8, NULL, NULL, 3, 'alta', 'horaria', false, NULL, '', 5),
  ('fun_abandono', 'funil', 'Abandono de carrinho', 'Sessões com carrinho que não viraram compra.', 'percent', 'lower_better', 50, 49.99, 70, 85, NULL, NULL, 2, 'alta', 'horaria', false, NULL, '', 6),
  -- Produção
  ('pro_em_producao', 'producao', 'Em produção', 'Pedidos pagos ainda não concluídos (fila atual).', 'count', 'lower_better', 15, 15, 25, 40, NULL, NULL, 1, 'media', 'tempo_real', false, NULL, '', 1),
  ('pro_no_prazo', 'producao', 'Concluídos no prazo', 'Pedidos concluídos dentro do prazo de produção.', 'percent', 'higher_better', 90, 90, 75, 50, NULL, NULL, 3, 'alta', 'diaria', false, NULL, 'Prazo em dias (vazio = configuração da loja)', 2),
  ('pro_atrasados', 'producao', 'Atrasados', 'Pedidos na fila há mais tempo que o prazo de produção.', 'count', 'lower_better', 0, 0, 2, 5, NULL, NULL, 3, 'critica', 'tempo_real', false, NULL, 'Prazo em dias (vazio = configuração da loja)', 3),
  ('pro_tempo_medio', 'producao', 'Tempo médio de produção', 'Dias entre o pagamento e a conclusão (pronto/enviado).', 'days', 'lower_better', 5, 5, 7, 10, NULL, NULL, 2, 'media', 'diaria', false, NULL, '', 4),
  -- Atendimento
  ('at_atendimentos', 'atendimento', 'Atendimentos', 'Atendimentos abertos no período.', 'count', 'lower_better', 30, NULL, NULL, NULL, NULL, NULL, 1, 'baixa', 'diaria', true, NULL, '', 1),
  ('at_primeira_resposta', 'atendimento', 'Tempo de 1ª resposta', 'Horas entre a abertura e a primeira resposta.', 'hours', 'lower_better', 2, 2, 6, 24, NULL, NULL, 2, 'alta', 'horaria', false, NULL, '', 2),
  ('at_resolucao', 'atendimento', 'Taxa de resolução', 'Atendimentos resolvidos ÷ abertos no período.', 'percent', 'higher_better', 90, 90, 70, 50, NULL, NULL, 2, 'media', 'diaria', false, NULL, '', 3),
  ('at_satisfacao', 'atendimento', 'Satisfação', 'Nota média (1 a 5) dos atendimentos avaliados.', 'score', 'higher_better', 4.5, 4.5, 3.5, 2.5, NULL, NULL, 3, 'alta', 'diaria', false, NULL, '', 4)
ON CONFLICT (key) DO NOTHING;

COMMIT;

-- ############################################################################
-- CONFERÊNCIA
-- ############################################################################
SELECT
  (SELECT count(*) FROM public.products)        AS produtos,
  (SELECT count(*) FROM public.categories)      AS categorias,
  (SELECT count(*) FROM public.orders)          AS pedidos,
  (SELECT count(*) FROM public.order_items)     AS itens_de_pedido,
  (SELECT count(*) FROM public.stock_movements) AS movimentos_estoque,
  (SELECT count(*) FROM public.kpi_definitions) AS kpis;

SELECT count(*) FILTER (WHERE category_id IS NULL) AS produtos_sem_categoria
  FROM public.products;

SELECT p.proname
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public'
   AND p.proname IN ('quote_order', 'place_order', 'mark_order_paid', 'release_order',
                     'expire_pending_orders', 'admin_dashboard', 'admin_adjust_stock',
                     'admin_update_order_status', 'apply_payment_reversal')
 ORDER BY p.proname;
