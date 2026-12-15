-- Actualizar password del admin paulvaleric@hotmail.com
UPDATE auth.users
SET encrypted_password = crypt('talcomosoy2026', gen_salt('bf')),
    updated_at = now()
WHERE email = 'paulvaleric@hotmail.com';