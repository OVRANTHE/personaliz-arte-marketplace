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
