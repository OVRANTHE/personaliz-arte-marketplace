-- =============================================================================
-- PersonalizArte · Administrador de DESENVOLVIMENTO (script único)
--
--   E-mail: admin@personalizarte.com
--   Senha:  Admin@123456
--
-- Cole este arquivo inteiro no SQL Editor do Supabase (Lovable Cloud) e execute.
-- Ele cria a conta já confirmada (se ainda não existir), define a senha e dá o
-- papel de administrador. Pode ser executado mais de uma vez.
--
-- Quem é administrador: tabela public.user_roles, linha com role = 'admin'
-- para o user_id do Supabase Auth (verificado por public.has_role).
--
-- NÃO use esta conta em produção: a senha está escrita neste repositório.
-- Para remover depois:
--   DELETE FROM auth.users WHERE lower(email) = 'admin@personalizarte.com';
-- =============================================================================

DO $$
DECLARE
  v_email constant text := 'admin@personalizarte.com';
  v_password constant text := 'Admin@123456';
  v_user uuid;
BEGIN
  SELECT id INTO v_user FROM auth.users WHERE lower(email) = v_email;

  IF v_user IS NULL THEN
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
    -- Conta já existe: garante senha e e-mail confirmado.
    UPDATE auth.users
       SET encrypted_password = extensions.crypt(v_password, extensions.gen_salt('bf')),
           email_confirmed_at = coalesce(email_confirmed_at, now()),
           updated_at = now()
     WHERE id = v_user;
  END IF;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_user, 'admin')
  ON CONFLICT (user_id, role) DO NOTHING;
END
$$;

-- Conferência: deve listar admin@personalizarte.com com role = admin.
SELECT u.email, ur.role, u.email_confirmed_at IS NOT NULL AS email_confirmado
  FROM public.user_roles ur
  JOIN auth.users u ON u.id = ur.user_id
 WHERE ur.role = 'admin';
