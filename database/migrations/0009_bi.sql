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
