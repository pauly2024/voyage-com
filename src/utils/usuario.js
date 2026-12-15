// Identidad de acceso por nombre de usuario.
//
// Supabase Auth exige internamente un "email" con formato valido, asi que la app
// usa un dominio interno fijo: el usuario escribe "cuba" y por dentro se
// autentica como "cuba@voyage.local". No se envia ningun email, no hay
// confirmaciones y no se consume el limite de envio de Supabase.
//
// Si el texto ya trae "@" se respeta tal cual (cuentas reales historicas).

export const DOMINIO_INTERNO = 'voyage.local';

/** Convierte lo que escribe el usuario en el email interno de Supabase. */
export function usuarioAMail(usuario) {
  const u = String(usuario || '').trim().toLowerCase();
  if (!u) return '';
  if (u.includes('@')) return u;
  return `${u}@${DOMINIO_INTERNO}`;
}

/** Recupera el nombre de usuario a partir del email interno. */
export function mailAUsuario(mail) {
  return String(mail || '').trim().split('@')[0];
}

/** Valida un nombre de usuario: letras, numeros, punto, guion y guion bajo. */
export function usuarioValido(usuario) {
  const u = String(usuario || '').trim();
  if (u.length < 3) return 'El usuario debe tener al menos 3 caracteres';
  if (u.length > 40) return 'El usuario no puede pasar de 40 caracteres';
  if (!/^[a-zA-Z0-9._-]+$/.test(u)) {
    return 'El usuario solo admite letras, numeros, punto, guion y guion bajo';
  }
  return null;
}
