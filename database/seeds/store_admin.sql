-- =============================================================================
-- PersonalizArte · Administrador da LOJA (script único)
--
-- Dá o papel de administrador à conta da loja. Cole no SQL Editor do Supabase
-- (Lovable Cloud) e execute. Pode ser executado mais de uma vez.
--
-- ANTES DE EXECUTAR: troque COLOQUE_A_SENHA_AQUI pela senha da conta
-- (mínimo 8 caracteres). NÃO salve este arquivo com a senha preenchida.
--   · Se a conta ainda não existe, ela é criada já confirmada com essa senha.
--   · Se a conta já existe, a senha é redefinida para essa e o e-mail é
--     marcado como confirmado.
--   · Se você deixar COLOQUE_A_SENHA_AQUI, uma conta existente mantém a senha
--     atual (só recebe a permissão de admin); conta inexistente não é criada.
--
-- Quem é administrador: tabela public.user_roles com role = 'admin'
-- (verificado por public.has_role em cada ação do painel).
-- =============================================================================

DO $$
DECLARE
  v_email constant text := 'personalizartpersonalizart0@gmail.com';
  v_password constant text := 'COLOQUE_A_SENHA_AQUI';
  v_has_password constant boolean := v_password <> 'COLOQUE_A_SENHA_AQUI';
  v_user uuid;
BEGIN
  IF v_has_password AND char_length(v_password) < 8 THEN
    RAISE EXCEPTION 'A senha precisa de pelo menos 8 caracteres.';
  END IF;

  SELECT id INTO v_user FROM auth.users WHERE lower(email) = v_email;

  IF v_user IS NULL THEN
    IF NOT v_has_password THEN
      RAISE EXCEPTION 'A conta % ainda não existe. Preencha a senha no script para criá-la.', v_email;
    END IF;
    v_user := gen_random_uuid();

    INSERT INTO auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new
    ) VALUES (
      '00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated', v_email,
      extensions.crypt(v_password, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(),
      '', '', '', ''
    );

    INSERT INTO auth.identities (
      id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at
    ) VALUES (
      gen_random_uuid(), v_user, v_user::text, 'email',
      jsonb_build_object('sub', v_user::text, 'email', v_email, 'email_verified', true),
      now(), now(), now()
    );
  ELSE
    UPDATE auth.users
       SET encrypted_password = CASE
             WHEN v_has_password THEN extensions.crypt(v_password, extensions.gen_salt('bf'))
             ELSE encrypted_password
           END,
           email_confirmed_at = coalesce(email_confirmed_at, now()),
           updated_at = now()
     WHERE id = v_user;
  END IF;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_user, 'admin')
  ON CONFLICT (user_id, role) DO NOTHING;
END
$$;

-- Conferência: deve listar a conta da loja com role = admin e e-mail confirmado.
SELECT u.email, ur.role, u.email_confirmed_at IS NOT NULL AS email_confirmado
  FROM public.user_roles ur
  JOIN auth.users u ON u.id = ur.user_id
 WHERE ur.role = 'admin';
