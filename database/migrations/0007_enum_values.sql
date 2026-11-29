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
