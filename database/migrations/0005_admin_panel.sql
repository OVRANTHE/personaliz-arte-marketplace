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
