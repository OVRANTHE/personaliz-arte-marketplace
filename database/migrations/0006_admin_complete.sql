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
