import { store } from '/src/store/state.js';
import { supabase } from '/src/supabase-config.js';
import { usuarioAMail, mailAUsuario, usuarioValido } from '/src/utils/usuario.js';

const PROFILE_COLUMNS_LEGADO = 'id,email,nombre,role,vendedor_id,activo,tiene_sueldo,sueldo_quincenal_dop,comision_pct,meta_mensual_usd';
let authListenerReady = false;

// La columna del sueldo paso a llamarse `sueldo_mensual_dop` (el valor siempre fue
// MENSUAL: 22000 = 11.000 por quincena, dos quincenas los dias 15 y 30).
// Hasta que se ejecute `v2/supabase-sql/002-renombrar-sueldo-a-mensual.sql` el
// proyecto puede tener el nombre viejo, asi que se detectan ambas columnas.
let columnaSueldoMensual = null;

async function detectarColumnaSueldo() {
  if (columnaSueldoMensual === null) {
    // Se lee `config` con select=* (siempre funciona y nunca da error por columnas):
    // la fila 'main' existe siempre y trae las columnas que hay realmente.
    const { data } = await supabase.from('config').select('*').eq('id', 'main').maybeSingle();
    const fila = data || {};
    const tieneNueva = 'sueldo_mensual_dop' in fila;
    const tieneVieja = 'sueldo_quincenal_dop' in fila;
    columnaSueldoMensual = tieneNueva || !tieneVieja;
  }
  return columnaSueldoMensual ? 'sueldo_mensual_dop' : 'sueldo_quincenal_dop';
}

/** Nombre real de la columna del sueldo en la BD. */
export async function nombreColumnaSueldo() {
  return detectarColumnaSueldo();
}

/** Lista de columnas de profiles a consultar (con el nombre del sueldo correcto). */
export async function columnasDePerfil() {
  const col = await detectarColumnaSueldo();
  return `id,email,nombre,role,vendedor_id,activo,tiene_sueldo,${col},comision_pct,meta_mensual_usd`;
}

export function mapProfile(row) {
  if (!row) return null;
  return {
    uid: row.id,
    email: row.email || '',
    usuario: mailAUsuario(row.email),
    nombre: row.nombre || (row.email ? row.email.split('@')[0] : 'Usuario'),
    role: row.role || 'vendedor',
    vendedorId: row.vendedor_id || '',
    activo: row.activo !== false,
    tieneSueldo: row.tiene_sueldo !== false,
    sueldoMensualDOP: Number(row.sueldo_mensual_dop ?? row.sueldo_quincenal_dop) || 0,
    comisionPct: row.comision_pct === null || row.comision_pct === undefined ? null : Number(row.comision_pct),
    metaMensualUSD: Number(row.meta_mensual_usd) || 0
  };
}

function clearAuth() {
  store.set('user', null);
  store.set('userData', null);
  store.set('isAdmin', false);
  store.set('vendedorId', null);
  store.set('vendedorConfig', null);
}

function applyProfile(user, profile) {
  store.set('user', { id: user.id, email: user.email });
  store.set('userData', profile);
  store.set('isAdmin', profile.role === 'admin');
  store.set('vendedorId', profile.vendedorId);
  store.set('vendedorConfig', profile);
}

async function loadProfile(user) {
  const columns = await columnasDePerfil();
  const { data, error } = await supabase
    .from('profiles')
    .select(columns)
    .eq('id', user.id)
    .maybeSingle();

  if (error) {
    if (error.code === 'PGRST205') {
      throw new Error('Falta ejecutar v2/supabase/schema.sql en Supabase (tabla profiles no existe).');
    }
    throw error;
  }
  return mapProfile(data);
}

export async function initAuth() {
  if (!authListenerReady) {
    authListenerReady = true;
    supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') clearAuth();
    });
  }

  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;

  const session = data.session;
  if (!session) {
    clearAuth();
    return null;
  }

  try {
    const profile = await loadProfile(session.user);
    if (!profile) {
      await supabase.auth.signOut();
      clearAuth();
      return null;
    }
    applyProfile(session.user, profile);
    return { user: session.user, profile };
  } catch (e) {
    clearAuth();
    throw e;
  }
}

/**
 * Inicia sesion con nombre de usuario (o email real).
 * El usuario se convierte en el email interno "usuario@voyage.local".
 */
export async function signIn(usuario, password) {
  const mail = usuarioAMail(usuario);
  if (!mail) throw new Error('Escribe tu usuario');

  const { data, error } = await supabase.auth.signInWithPassword({
    email: mail,
    password
  });
  if (error) throw error;

  const profile = await loadProfile(data.user);
  if (!profile) {
    await supabase.auth.signOut();
    throw new Error('Tu usuario no tiene perfil asignado. Contacta al administrador.');
  }
  applyProfile(data.user, profile);
  return profile;
}

/**
 * Crea un usuario usando la Edge Function "crear-usuario" (Supabase Admin API
 * con email_confirm: true). NO se envia ningun email, asi que no se consume el
 * limite de envio de Supabase y el usuario puede entrar de inmediato.
 *
 * La funcion exige que quien la llame sea admin: valida el JWT de la sesion y
 * el role del perfil.
 */
async function invocarCrearUsuario(payload) {
  const { data, error } = await supabase.functions.invoke('crear-usuario', { body: payload });
  if (error) {
    let detalle = error.message || 'No se pudo crear el usuario';
    const ctx = error.context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const cuerpo = await ctx.json();
        if (cuerpo && cuerpo.error) detalle = cuerpo.error;
      } catch (e) { /* se usa el mensaje por defecto */ }
    }
    throw new Error(detalle);
  }
  if (!data || !data.ok) throw new Error((data && data.error) || 'No se pudo crear el usuario');
  return data;
}

export async function logout() {
  await supabase.auth.signOut();
  clearAuth();
}

export function getCurrentUser() {
  return store.get('user');
}

export function getCurrentUserData() {
  return store.get('userData');
}

export function isAdmin() {
  return store.get('isAdmin') === true;
}

export function getVendedorId() {
  return store.get('vendedorId') || '';
}

export function getVendedorNombre() {
  return store.get('userData')?.nombre || '';
}

export async function fetchVendedorConfig() {
  const user = getCurrentUser();
  if (!user) return null;
  const profile = await loadProfile(user);
  if (profile) store.set('vendedorConfig', profile);
  return profile;
}

function slugifyVendedorId(nombre, usuario) {
  const base = (nombre || usuario || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 12);
  return base || 'VENDEDOR';
}

async function nextVendedorId(nombre, usuario) {
  const base = slugifyVendedorId(nombre, usuario);
  const { data } = await supabase.from('profiles').select('vendedor_id').like('vendedor_id', `${base}%`);
  const taken = new Set((data || []).map(r => r.vendedor_id));
  if (!taken.has(base)) return base;
  let i = 2;
  while (taken.has(`${base}${i}`)) i++;
  return `${base}${i}`;
}

export async function getAllVendedores() {
  const { data, error } = await supabase
    .from('profiles')
    .select(await columnasDePerfil())
    .order('nombre', { ascending: true });
  if (error) throw error;
  return (data || []).map(mapProfile);
}

/**
 * Crea un vendedor nuevo. El usuario escribe su "usuario" (sin email) y la
 * contrasena que el admin le comunicara; la app la crea con la Edge Function
 * "crear-usuario" (sin enviar ningun email).
 */
export async function createVendedor(data, password) {
  const usuario = String(data.usuario || '').trim().toLowerCase();
  const nombre = String(data.nombre || '').trim();
  if (!usuario || !nombre) throw new Error('Nombre y usuario son requeridos');

  const errorUsuario = usuarioValido(usuario);
  if (errorUsuario) throw new Error(errorUsuario);
  if (!password || password.length < 6) throw new Error('Contrasena minimo 6 caracteres');

  const vendedorId = await nextVendedorId(nombre, usuario);

  const resultado = await invocarCrearUsuario({
    usuario,
    password,
    nombre,
    vendedorId,
    role: 'vendedor',
    tieneSueldo: data.tieneSueldo !== false,
    sueldoMensualDOP: Number(data.sueldoMensualDOP) || 0,
    comisionPct: data.comisionPct === null || data.comisionPct === undefined || data.comisionPct === '' ? null : Number(data.comisionPct),
    metaMensualUSD: Number(data.metaMensualUSD) || 0
  });

  return {
    uid: resultado.uid,
    email: resultado.email,
    usuario: resultado.usuario || usuario,
    nombre,
    role: 'vendedor',
    vendedorId,
    activo: true,
    tieneSueldo: data.tieneSueldo !== false,
    sueldoMensualDOP: Number(data.sueldoMensualDOP) || 0,
    comisionPct: data.comisionPct ?? null,
    metaMensualUSD: Number(data.metaMensualUSD) || 0
  };
}

export async function updateVendedor(uid, updates) {
  const row = {};
  if (updates.nombre !== undefined) row.nombre = updates.nombre;
  if (updates.usuario !== undefined) row.email = usuarioAMail(updates.usuario);
  if (updates.activo !== undefined) row.activo = updates.activo;
  if (updates.tieneSueldo !== undefined) row.tiene_sueldo = updates.tieneSueldo;
  if (updates.sueldoMensualDOP !== undefined) row[await nombreColumnaSueldo()] = Number(updates.sueldoMensualDOP) || 0;
  if (updates.comisionPct !== undefined) {
    const pct = Number(updates.comisionPct);
    row.comision_pct = (updates.comisionPct === null || updates.comisionPct === '' || !Number.isFinite(pct)) ? null : pct;
  }
  if (updates.metaMensualUSD !== undefined) row.meta_mensual_usd = Number(updates.metaMensualUSD) || 0;
  row.updated_at = new Date().toISOString();

  const { error } = await supabase.from('profiles').update(row).eq('id', uid);
  if (error) throw error;
}

export async function deactivateVendedor(uid) {
  return updateVendedor(uid, { activo: false });
}

export function subscribeToVendedores(callback) {
  let active = true;

  const load = async () => {
    try {
      const vendedores = await getAllVendedores();
      if (!active) return;
      store.set('vendedores', vendedores);
      callback?.(vendedores);
    } catch (e) {
      console.error('Error cargando vendedores:', e);
    }
  };

  load();

  const channel = supabase
    .channel(`profiles-${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, load)
    .subscribe();

  return () => {
    active = false;
    supabase.removeChannel(channel);
  };
}

/** Alta rapida de un usuario (solo el admin). Usa la Edge Function: sin email. */
export async function createUsuarioRapido({ usuario, password, nombre, role = 'vendedor', tieneSueldo = true, sueldoMensualDOP = 22000, comisionPct = null, metaMensualUSD = 0 }) {
  const usuarioClean = String(usuario || '').trim().toLowerCase();
  const nombreClean = String(nombre || '').trim();
  if (!usuarioClean || !nombreClean || !password) throw new Error('Usuario, nombre y contrasena son requeridos');
  if (password.length < 6) throw new Error('Contrasena minimo 6 caracteres');

  const errorUsuario = usuarioValido(usuarioClean);
  if (errorUsuario) throw new Error(errorUsuario);

  const vendedorId = await nextVendedorId(nombreClean, usuarioClean);

  const resultado = await invocarCrearUsuario({
    usuario: usuarioClean,
    password,
    nombre: nombreClean,
    vendedorId,
    role,
    tieneSueldo: tieneSueldo !== false,
    sueldoMensualDOP: Number(sueldoMensualDOP) || 0,
    comisionPct: comisionPct === null || comisionPct === undefined || comisionPct === '' ? null : Number(comisionPct),
    metaMensualUSD: Number(metaMensualUSD) || 0
  });

  return {
    uid: resultado.uid,
    email: resultado.email,
    usuario: resultado.usuario || usuarioClean,
    nombre: nombreClean,
    role,
    vendedorId,
    activo: true,
    tieneSueldo: tieneSueldo !== false,
    sueldoMensualDOP: Number(sueldoMensualDOP) || 0,
    comisionPct: comisionPct ?? null,
    metaMensualUSD: Number(metaMensualUSD) || 0
  };
}

export async function changeVendedorRole(uid, role) {
  const { error } = await supabase.from('profiles').update({ role, updated_at: new Date().toISOString() }).eq('id', uid);
  if (error) throw error;
}
