import { supabase } from '/src/supabase-config.js';
import { store } from '/src/store/state.js';
import { mapProfile, columnasDePerfil, nombreColumnaSueldo } from '/src/auth.js';
import { today } from '/src/utils/date.js';
import {
  calculateSaleTotals,
  calculateArqueoDiario,
  calculateArqueoMensual,
  calculateArqueoGlobal
} from '/src/utils/calculations.js';

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

// Revision del store de ventas. Una carga (realtime) que se lanzo ANTES de una
// mutacion local puede resolverse DESPUES y dejar el store obsoleto (por ejemplo
// resucitar una venta recien eliminada). Al mutar localmente se incrementa la
// revision y la carga que no coincida se descarta.
let ventasRevision = 0;

function channelId(prefix) {
  return `${prefix}-${Math.random().toString(36).slice(2)}`;
}

function mapConfig(row) {
  const base = store.get('config') || {};
  if (!row) return base;
  return {
    ...base,
    monthlyTargetUSD: num(row.monthly_target_usd, base.monthlyTargetUSD),
    realTargetUSD: num(row.real_target_usd, base.realTargetUSD),
    minCloseRatePct: num(row.min_close_rate_pct, base.minCloseRatePct),
    defaultProcesablePct: num(row.default_procesable_pct, base.defaultProcesablePct),
    defaultDownPaymentPct: num(row.default_down_payment_pct, base.defaultDownPaymentPct),
    comisionConSueldoPct: num(row.comision_con_sueldo_pct, base.comisionConSueldoPct),
    comisionSinSueldoPct: num(row.comision_sin_sueldo_pct, base.comisionSinSueldoPct),
    sueldoMensualDOP: num(row.sueldo_mensual_dop ?? row.sueldo_quincenal_dop, base.sueldoMensualDOP ?? base.sueldoQuincenalDOP),
    usdRateDOP: num(row.usd_rate_dop, base.usdRateDOP),
    paquetes: Array.isArray(row.paquetes) && row.paquetes.length ? row.paquetes : base.paquetes
  };
}

export async function fetchGlobalConfig() {
  const { data, error } = await supabase.from('config').select('*').eq('id', 'main').maybeSingle();
  if (error) {
    if (error.code === 'PGRST205') {
      throw new Error('Falta ejecutar v2/supabase/schema.sql en Supabase (tabla config no existe).');
    }
    throw error;
  }
  const config = mapConfig(data);
  store.set('config', config);
  return config;
}

export function subscribeGlobalConfig(callback) {
  let active = true;

  const load = async () => {
    try {
      const config = await fetchGlobalConfig();
      if (active) callback?.(config);
    } catch (e) {
      console.error('Error cargando config:', e);
    }
  };

  load();

  const channel = supabase
    .channel(channelId('config'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'config', filter: 'id=eq.main' }, load)
    .subscribe();

  return () => {
    active = false;
    supabase.removeChannel(channel);
  };
}

export async function saveGlobalConfig(config) {
  const current = store.get('config') || {};
  const row = {
    id: 'main',
    monthly_target_usd: num(config.monthlyTargetUSD, current.monthlyTargetUSD),
    real_target_usd: num(config.realTargetUSD, current.realTargetUSD),
    min_close_rate_pct: num(config.minCloseRatePct, current.minCloseRatePct),
    default_procesable_pct: num(config.defaultProcesablePct, current.defaultProcesablePct),
    default_down_payment_pct: num(config.defaultDownPaymentPct, current.defaultDownPaymentPct),
    comision_con_sueldo_pct: num(config.comisionConSueldoPct, current.comisionConSueldoPct),
    comision_sin_sueldo_pct: num(config.comisionSinSueldoPct, current.comisionSinSueldoPct),
    [await nombreColumnaSueldo()]: num(config.sueldoMensualDOP ?? config.sueldoQuincenalDOP, current.sueldoMensualDOP ?? current.sueldoQuincenalDOP),
    usd_rate_dop: num(config.usdRateDOP, current.usdRateDOP),
    paquetes: config.paquetes || current.paquetes || [],
    updated_at: new Date().toISOString()
  };

  const { error } = await supabase.from('config').upsert(row, { onConflict: 'id' });
  if (error) throw error;
  store.set('config', { ...store.get('config'), ...config });
}

export function mapVenta(row) {
  const usdRate = num(store.get('config.usdRateDOP'), 58);
  const downPaymentUSD = num(row.down_payment_usd);
  const totalVendedorUSD = num(row.total_vendedor_usd);
  const montoUSD = num(row.monto_usd);
  const procesablePct = num(row.procesable_pct);
  return {
    id: row.id,
    dia: row.dia,
    tourNum: num(row.tour_num),
    paquete: row.paquete || '',
    montoUSD,
    montoDOP: montoUSD * usdRate,
    procesablePct,
    procesableUSD: montoUSD * procesablePct / 100,
    downPaymentPct: num(row.down_payment_pct),
    spiffUSD: num(row.spiff_usd),
    usdRate,
    contratoAuto: row.contrato_auto || '',
    contratoReal: row.contrato_real || '',
    canal: row.canal || 'Presencial',
    notas: row.notas || '',
    comisionPct: num(row.comision_pct),
    comisionUSD: num(row.comision_usd),
    totalVendedorUSD,
    totalVendedorDOP: totalVendedorUSD * usdRate,
    downPaymentUSD,
    downPaymentDOP: downPaymentUSD * usdRate,
    vendedorId: row.vendedor_id || '',
    vendedorNombre: row.vendedor_nombre || '',
    createdAt: row.created_at
  };
}

export function subscribeVentas(vendedorId, isAdminUser, dateRange = {}, onChange) {
  let active = true;

  const load = async () => {
    const rev = ventasRevision;
    try {
      let q = supabase
        .from('ventas')
        .select('*')
        .order('dia', { ascending: false })
        .order('created_at', { ascending: false });

      if (!isAdminUser) q = q.eq('vendedor_id', vendedorId);
      if (dateRange.from) q = q.gte('dia', dateRange.from);
      if (dateRange.to) q = q.lte('dia', dateRange.to);

      const { data, error } = await q;
      if (error) throw error;
      if (!active) return;
      if (rev !== ventasRevision) return; // hubo una mutacion local durante la carga
      store.set('ventas', (data || []).map(mapVenta));
      onChange?.();
    } catch (e) {
      console.error('Error cargando ventas:', e);
    }
  };

  load();

  const subscription = { event: '*', schema: 'public', table: 'ventas' };
  if (!isAdminUser && vendedorId) subscription.filter = `vendedor_id=eq.${vendedorId}`;

  const channel = supabase
    .channel(channelId('ventas'))
    .on('postgres_changes', subscription, load)
    .subscribe();

  return () => {
    active = false;
    supabase.removeChannel(channel);
  };
}

export async function addVenta(venta) {
  const user = store.get('user');
  const userData = store.get('userData');
  if (!user?.id || !userData?.vendedorId) {
    throw new Error('Tu perfil no tiene vendedor_id asignado');
  }

  const totals = calculateSaleTotals(venta, store.get('config'), store.get('vendedorConfig') || userData);

  const row = {
    user_id: user.id,
    vendedor_id: userData.vendedorId,
    vendedor_nombre: userData.nombre,
    dia: venta.dia,
    tour_num: totals.tourNum,
    paquete: venta.paquete,
    monto_usd: totals.montoUSD,
    procesable_pct: totals.procesablePct,
    down_payment_pct: totals.downPaymentPct,
    spiff_usd: totals.spiffUSD,
    contrato_auto: venta.contratoAuto || '',
    contrato_real: venta.contratoReal || '',
    canal: venta.canal,
    notas: venta.notas || '',
    comision_pct: totals.comisionPct,
    comision_usd: totals.comisionUSD,
    total_vendedor_usd: totals.totalVendedorUSD,
    down_payment_usd: totals.downPaymentUSD,
    updated_at: new Date().toISOString()
  };

  const { data, error } = await supabase.from('ventas').insert(row).select().single();
  if (error) throw error;
  ventasRevision++;
  const nuevaVenta = mapVenta(data);
  const ventasActuales = store.get('ventas') || [];
  store.set('ventas', [...ventasActuales, nuevaVenta]);
  return nuevaVenta;
}

export async function updateVenta(ventaId, updates) {
  const row = { updated_at: new Date().toISOString() };
  if (updates.dia !== undefined) row.dia = updates.dia;
  if (updates.tourNum !== undefined) row.tour_num = updates.tourNum;
  if (updates.paquete !== undefined) row.paquete = updates.paquete;
  if (updates.montoUSD !== undefined) row.monto_usd = updates.montoUSD;
  if (updates.procesablePct !== undefined) row.procesable_pct = updates.procesablePct;
  if (updates.downPaymentPct !== undefined) row.down_payment_pct = updates.downPaymentPct;
  if (updates.spiffUSD !== undefined) row.spiff_usd = updates.spiffUSD;
  if (updates.contratoAuto !== undefined) row.contrato_auto = updates.contratoAuto;
  if (updates.contratoReal !== undefined) row.contrato_real = updates.contratoReal;
  if (updates.canal !== undefined) row.canal = updates.canal;
  if (updates.notas !== undefined) row.notas = updates.notas;

  const { error } = await supabase.from('ventas').update(row).eq('id', ventaId);
  if (error) throw error;
}

export async function deleteVenta(ventaId) {
  const { error } = await supabase.from('ventas').delete().eq('id', ventaId);
  if (error) throw error;
  ventasRevision++;
  const ventasActuales = store.get('ventas') || [];
  store.set('ventas', ventasActuales.filter(v => v.id !== ventaId));
}

function scopeFor(vendedorId, isAdminUser) {
  return isAdminUser ? 'global' : vendedorId;
}

async function fetchVentasForDate(fecha, vendedorId, isAdminUser) {
  let q = supabase.from('ventas').select('*').eq('dia', fecha);
  if (!isAdminUser) q = q.eq('vendedor_id', vendedorId);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(mapVenta);
}

async function fetchVentasRange(from, to, vendedorId, isAdminUser) {
  let q = supabase.from('ventas').select('*').gte('dia', from).lte('dia', to);
  if (!isAdminUser) q = q.eq('vendedor_id', vendedorId);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(mapVenta);
}

async function fetchActiveProfiles() {
  const { data, error } = await supabase
    .from('profiles')
    .select(await columnasDePerfil())
    .eq('activo', true);
  if (error) throw error;
  return (data || []).map(mapProfile);
}

async function saveArqueoDiarioRow(scope, fecha, arqueo) {
  const row = {
    owner_id: store.get('user')?.id,
    scope,
    fecha,
    data: arqueo,
    updated_at: new Date().toISOString()
  };
  const { error } = await supabase
    .from('arqueos_diarios')
    .upsert(row, { onConflict: 'scope,fecha' });
  if (error) throw error;
}

export async function updateArqueoTours(scope, fecha, tours) {
  const { data: current, error: fetchError } = await supabase
    .from('arqueos_diarios')
    .select('*')
    .eq('scope', scope)
    .eq('fecha', fecha)
    .maybeSingle();
  if (fetchError) throw fetchError;

  let arqueo = current?.data || {};
  let ventasConMonto = Number(arqueo.ventasConMonto) || 0;
  let ventasCount = Number(arqueo.ventasCount) || 0;

  // Si todavia no existe la fila del dia, se calcula con las ventas de la fecha
  // para no perder datos y para que el % de cierre no quede en 0.
  if (!current) {
    const esGlobal = scope === 'global';
    const ventas = await fetchVentasForDate(fecha, esGlobal ? null : scope, esGlobal);
    ventasConMonto = ventas.filter(v => (Number(v.montoUSD) || 0) > 0).length;
    ventasCount = ventas.length;
    arqueo = { fecha, ventasConMonto, ventasCount };
  }

  const cierrePct = tours > 0 ? Math.min(100, (ventasConMonto / tours) * 100) : 0;
  const nuevo = { ...arqueo, fecha, tours, tourNum: tours, cierrePct };

  const row = {
    owner_id: store.get('user')?.id,
    scope,
    fecha,
    data: nuevo,
    updated_at: new Date().toISOString()
  };
  const { error } = await supabase
    .from('arqueos_diarios')
    .upsert(row, { onConflict: 'scope,fecha' });
  if (error) throw error;

  store.set('arqueoDiario', nuevo);
  return { tours, cierrePct };
}

/**
 * Tours guardados en arqueos_diarios agrupados por scope:
 *   { PAUL: { '2026-11-12': 7 }, CUBADENT: { ... } }
 * Un vendedor solo puede leer su propio scope (RLS); un admin lee todos.
 */
export async function fetchToursPorScope(from, to) {
  let q = supabase
    .from('arqueos_diarios')
    .select('scope,fecha,data')
    .gte('fecha', from)
    .lte('fecha', to);
  const { data, error } = await q;
  if (error) throw error;

  const out = {};
  (data || []).forEach(row => {
    const d = row.data || {};
    const t = Number(d.tours ?? d.tourNum) || 0;
    if (t <= 0) return;
    out[row.scope] = out[row.scope] || {};
    out[row.scope][row.fecha] = t;
  });
  return out;
}

/** Tours por dia de la empresa: suma de los vendedores (fallback al scope global). */
export function toursPorDiaAgregados(porScope) {
  const porFecha = {};
  Object.entries(porScope || {}).forEach(([scope, porFechaScope]) => {
    const esGlobal = scope === 'global';
    Object.entries(porFechaScope).forEach(([fecha, t]) => {
      const acc = porFecha[fecha] || (porFecha[fecha] = { global: 0, otros: 0 });
      if (esGlobal) acc.global += Number(t) || 0;
      else acc.otros += Number(t) || 0;
    });
  });

  const out = {};
  Object.entries(porFecha).forEach(([fecha, v]) => {
    out[fecha] = v.otros > 0 ? v.otros : v.global;
  });
  return out;
}

async function saveArqueoMensualRow(scope, fechaInicio, arqueo) {
  const row = {
    owner_id: store.get('user')?.id,
    scope,
    fecha_inicio: fechaInicio,
    data: arqueo,
    updated_at: new Date().toISOString()
  };
  const { error } = await supabase
    .from('arqueos_mensuales')
    .upsert(row, { onConflict: 'scope,fecha_inicio' });
  if (error) throw error;
}

export function subscribeArqueoDiario(vendedorId, isAdminUser, fecha) {
  const scope = scopeFor(vendedorId, isAdminUser);
  let active = true;

  const load = async () => {
    const { data, error } = await supabase
      .from('arqueos_diarios')
      .select('*')
      .eq('scope', scope)
      .eq('fecha', fecha)
      .maybeSingle();
    if (error) {
      console.error('Error cargando arqueo diario:', error);
      return;
    }
    if (!active) return;
    store.set('arqueoDiario', data ? data.data : null);
  };

  load();

  const channel = supabase
    .channel(channelId('arqueo-diario'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'arqueos_diarios', filter: `scope=eq.${scope}` }, load)
    .subscribe();

  return () => {
    active = false;
    supabase.removeChannel(channel);
  };
}

export async function generateArqueoDiario(fecha, vendedorId, isAdminUser) {
  const config = store.get('config');
  // Los tours viven en arqueos_diarios: se leen antes de recalcular para no perderlos.
  const porScope = await fetchToursPorScope(fecha, fecha);
  const toursPropios = Number(porScope[vendedorId]?.[fecha]) || 0;
  const agregados = toursPorDiaAgregados(porScope);
  let arqueo;

  if (isAdminUser) {
    const [ventas, vendedores] = await Promise.all([
      fetchVentasForDate(fecha, null, true),
      fetchActiveProfiles()
    ]);
    const toursPorVendedor = {};
    Object.entries(porScope).forEach(([scope, porFecha]) => {
      toursPorVendedor[scope] = Number(porFecha[fecha]) || 0;
    });
    arqueo = calculateArqueoGlobal({
      fecha,
      ventas,
      vendedores,
      config,
      tours: Number(agregados[fecha]) || 0,
      toursPorVendedor
    });
    store.set('arqueoGlobal', arqueo);
  } else {
    const ventas = await fetchVentasForDate(fecha, vendedorId, false);
    arqueo = calculateArqueoDiario({
      fecha,
      ventas,
      config,
      vendedorConfig: store.get('vendedorConfig'),
      vendedorId,
      isAdmin: false,
      tours: toursPropios
    });
  }

  await saveArqueoDiarioRow(scopeFor(vendedorId, isAdminUser), fecha, arqueo);
  store.set('arqueoDiario', arqueo);
  return arqueo;
}

export function subscribeArqueoMensual(vendedorId, isAdminUser, fechaInicio) {
  const scope = scopeFor(vendedorId, isAdminUser);
  let active = true;

  const load = async () => {
    const { data, error } = await supabase
      .from('arqueos_mensuales')
      .select('*')
      .eq('scope', scope)
      .eq('fecha_inicio', fechaInicio)
      .maybeSingle();
    if (error) {
      console.error('Error cargando arqueo mensual:', error);
      return;
    }
    if (!active) return;
    store.set('arqueoMensual', data ? data.data : null);
  };

  load();

  const channel = supabase
    .channel(channelId('arqueo-mensual'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'arqueos_mensuales', filter: `scope=eq.${scope}` }, load)
    .subscribe();

  return () => {
    active = false;
    supabase.removeChannel(channel);
  };
}

export async function generateArqueoMensual(fechaInicio, vendedorId, isAdminUser) {
  const config = store.get('config');
  const start = new Date(`${fechaInicio}T00:00:00`);
  const end = new Date(start);
  end.setDate(end.getDate() + 29);
  const fechaFin = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;

  const ventas = await fetchVentasRange(fechaInicio, fechaFin, vendedorId, isAdminUser);

  // Tours por dia (persistidos en arqueos_diarios): el admin ve la suma de los
  // vendedores, el vendedor ve los suyos.
  const porScope = await fetchToursPorScope(fechaInicio, fechaFin);
  const toursPorDia = isAdminUser
    ? toursPorDiaAgregados(porScope)
    : (porScope[vendedorId] || {});

  let vendedorConfig = store.get('vendedorConfig');
  if (isAdminUser) {
    const profiles = await fetchActiveProfiles();
    const totalMensual = profiles.reduce((sum, p) => sum + (p.tieneSueldo ? (p.sueldoMensualDOP ?? p.sueldoQuincenalDOP ?? 0) : 0), 0);
    vendedorConfig = { tieneSueldo: totalMensual > 0, sueldoMensualDOP: totalMensual };
  }

  const arqueo = calculateArqueoMensual({ fechaInicio, ventas, config, vendedorConfig, toursPorDia });
  await saveArqueoMensualRow(scopeFor(vendedorId, isAdminUser), fechaInicio, arqueo);
  store.set('arqueoMensual', arqueo);
  return arqueo;
}

export function subscribeArqueoGlobal(fecha) {
  let active = true;

  const load = async () => {
    const { data, error } = await supabase
      .from('arqueos_diarios')
      .select('*')
      .eq('scope', 'global')
      .eq('fecha', fecha)
      .maybeSingle();
    if (error) {
      console.error('Error cargando arqueo global:', error);
      return;
    }
    if (!active) return;
    store.set('arqueoGlobal', data ? data.data : null);
  };

  load();

  const channel = supabase
    .channel(channelId('arqueo-global'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'arqueos_diarios', filter: 'scope=eq.global' }, load)
    .subscribe();

  return () => {
    active = false;
    supabase.removeChannel(channel);
  };
}

/**
 * Genera el arqueo global del admin.
 * Sin rango (desde/hasta vacios) incluye TODAS las ventas; con rango, solo ese periodo.
 */
export async function generateArqueoGlobal(desde, hasta) {
  const config = store.get('config');
  const [ventas, vendedores] = await Promise.all([
    (desde || hasta)
      ? fetchVentasRange(desde || '1970-01-01', hasta || '2999-12-31', null, true)
      : fetchVentasRange('1970-01-01', '2999-12-31', null, true),
    fetchActiveProfiles()
  ]);

  const arqueo = calculateArqueoGlobal({ fecha: hasta || today(), ventas, vendedores, config });
  await saveArqueoDiarioRow('global', today(), arqueo);
  store.set('arqueoGlobal', arqueo);
  return arqueo;
}

export async function fetchVendedorConfig() {
  const vendedorId = store.get('vendedorId');
  if (!vendedorId) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select(await columnasDePerfil())
    .eq('vendedor_id', vendedorId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const config = mapProfile(data);
  store.set('vendedorConfig', config);
  return config;
}

export function subscribeVendedorConfig(callback) {
  let active = true;

  const load = async () => {
    try {
      const config = await fetchVendedorConfig();
      if (!active) return;
      callback?.(config);
    } catch (e) {
      console.error('Error cargando config vendedor:', e);
    }
  };

  load();

  const channel = supabase
    .channel(channelId('vendedor-config'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles', filter: `vendedor_id=eq.${store.get('vendedorId')}` }, load)
    .subscribe();

  return () => {
    active = false;
    supabase.removeChannel(channel);
  };
}
