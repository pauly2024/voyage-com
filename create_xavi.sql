-- Crear usuario en auth.users directamente (como lo hace la Edge Function)
-- Usando el mismo patrón que la Edge Function: admin API con email_confirm=true

-- 1. Generar UUID para el nuevo usuario
-- 2. Insertar en auth.users
-- 3. Insertar en auth.identities
-- 4. Insertar en public.profiles

-- Usamos una transacción DO block para hacerlo todo junto
DO $$
DECLARE
  new_user_id uuid := gen_random_uuid();
  new_email text := 'xavi@voyage.local';
  new_password text := '000000';
  new_nombre text := 'Xavi';
  new_vendedor_id text := 'XAVI';
BEGIN
  -- Insertar en auth.users
  INSERT INTO auth.users (
    id,
    instance_id,
    email,
    encrypted_password,
    email_confirmed_at,
    created_at,
    updated_at,
    raw_user_meta_data,
    is_super_admin,
    role,
    aud
  ) VALUES (
    new_user_id,
    '00000000-0000-0000-0000-000000000000',
    new_email,
    crypt(new_password, gen_salt('bf')), -- bcrypt hash
    now(), -- email_confirm: true
    now(),
    now(),
    jsonb_build_object('nombre', new_nombre),
    false,
    'authenticated',
    'authenticated'
  );

  -- Insertar en auth.identities
  INSERT INTO auth.identities (
    id,
    user_id,
    identity_data,
    provider,
    provider_id,
    last_sign_in_at,
    created_at,
    updated_at
  ) VALUES (
    gen_random_uuid(),
    new_user_id,
    jsonb_build_object('sub', new_user_id, 'email', new_email),
    'email',
    new_user_id::text,
    now(),
    now(),
    now()
  );

  -- Insertar/actualizar en public.profiles
  INSERT INTO public.profiles (
    id, email, nombre, role, vendedor_id, activo, tiene_sueldo, sueldo_mensual_dop, meta_mensual_usd
  ) VALUES (
    new_user_id, new_email, new_nombre, 'vendedor', new_vendedor_id, true, true, 22000, 50000
  )
  ON CONFLICT (id) DO UPDATE SET
    role = 'vendedor',
    vendedor_id = new_vendedor_id,
    activo = true;

  RAISE NOTICE 'Usuario Xavi creado con ID: %', new_user_id;
END $$;