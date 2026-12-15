export function calculateSaleTotals(venta, config, vendedorConfig) {
  const montoUSD = Number(venta.montoUSD) || 0;
  const downPaymentPct = Number(venta.downPaymentPct) || Number(config?.defaultDownPaymentPct) || 40;
  const spiffUSD = Number(venta.spiffUSD) || 0;
  const usdRate = Number(config?.usdRateDOP) || 58;

  const tieneSueldo = vendedorConfig?.tieneSueldo ?? true;

  // % procesable: definido por el Admin al crear el vendedor; si no, usa el config global
  const configPct = tieneSueldo
    ? (Number(config?.comisionConSueldoPct) || 7)
    : (Number(config?.comisionSinSueldoPct) || 11);
  const vendedorPct = vendedorConfig?.comisionPct;
  const comisionPct = vendedorPct === null || vendedorPct === undefined || Number.isNaN(Number(vendedorPct))
    ? configPct
    : Number(vendedorPct);
  const procesablePct = Number(venta.procesablePct) || comisionPct;

  const comisionUSD = montoUSD * comisionPct / 100;
  const totalVendedorUSD = comisionUSD + spiffUSD;
  const totalVendedorDOP = totalVendedorUSD * usdRate;
  const downPaymentUSD = montoUSD * downPaymentPct / 100;
  const downPaymentDOP = downPaymentUSD * usdRate;
  const procesableUSD = montoUSD * procesablePct / 100;

  return {
    ...venta,
    montoUSD,
    procesablePct,
    downPaymentPct,
    comisionPct,
    comisionUSD,
    spiffUSD,
    totalVendedorUSD,
    totalVendedorDOP,
    downPaymentUSD,
    downPaymentDOP,
    procesableUSD,
    usdRate
  };
}

export function calculateCierrePct(ventasConMonto, tourNum) {
  if (!tourNum || tourNum <= 0) return 0;
  return Math.min(100, (ventasConMonto / tourNum) * 100);
}

/**
 * El valor almacenado (profiles.sueldo_mensual_dop / config.sueldo_mensual_dop)
 * es el SUELDO MENSUAL. Se paga en dos quincenas (dias 15 y 30):
 *   - quincena = mensual / 2
 *   - diario   = mensual / 30
 */
function resolveSueldo(config, vendedorConfig) {
  const mensual = Number(vendedorConfig?.sueldoMensualDOP ?? vendedorConfig?.sueldoQuincenalDOP)
    || Number(config?.sueldoMensualDOP ?? config?.sueldoQuincenalDOP)
    || 22000;
  const quincenal = mensual / 2;
  const tieneSueldo = vendedorConfig?.tieneSueldo ?? true;
  return {
    mensual,
    quincenal,
    diario: tieneSueldo ? mensual / 30 : 0,
    tieneSueldo
  };
}

function aggregateVentas(ventas, usdRate) {
  const acc = {
    inHouseUSD: 0,
    onlineUSD: 0,
    totalUSD: 0,
    totalDOP: 0,
    comisionesUSD: 0,
    spiffUSD: 0,
    totalVendedorUSD: 0,
    downPaymentUSD: 0,
    efectivoEsperadoDOP: 0,
    tourNum: 0,
    ventasConMonto: 0,
    ventasCount: 0
  };

  (ventas || []).forEach(v => {
    const monto = Number(v.montoUSD) || 0;
    acc.totalUSD += monto;
    acc.comisionesUSD += Number(v.comisionUSD) || 0;
    acc.spiffUSD += Number(v.spiffUSD) || 0;
    acc.totalVendedorUSD += Number(v.totalVendedorUSD) || 0;
    acc.downPaymentUSD += Number(v.downPaymentUSD) || 0;
    acc.efectivoEsperadoDOP += (Number(v.downPaymentUSD) || 0) * usdRate;
    acc.ventasCount++;

    if (monto > 0) acc.ventasConMonto++;
    if (v.tourNum) acc.tourNum = Math.max(acc.tourNum, Number(v.tourNum) || 0);

    if (v.canal === 'Presencial') acc.inHouseUSD += monto;
    else acc.onlineUSD += monto;
  });

  acc.totalDOP = acc.totalUSD * usdRate;
  return acc;
}

export function calculateArqueoDiario({ fecha, ventas = [], config = {}, vendedorConfig = null, vendedorId = null, isAdmin = false, tours = null }) {
  const usdRate = Number(config?.usdRateDOP) || 58;
  const sueldo = resolveSueldo(config, vendedorConfig);
  const acc = aggregateVentas(ventas, usdRate);

  const comisionesDOP = acc.comisionesUSD * usdRate;
  const spiffDOP = acc.spiffUSD * usdRate;
  const totalVendedorDOP = acc.totalVendedorUSD * usdRate;
  const netoEmpresaDOP = acc.totalDOP - comisionesDOP - sueldo.diario;

  // Los tours se guardan en arqueos_diarios (no en la venta): si no hay valor
  // persistido se usa el que venga en la venta.
  const toursFinal = Number(tours) > 0 ? Number(tours) : acc.tourNum;

  return {
    fecha,
    vendedorId,
    isAdmin,
    inHouseUSD: acc.inHouseUSD,
    onlineUSD: acc.onlineUSD,
    totalUSD: acc.totalUSD,
    totalDOP: acc.totalDOP,
    comisionesUSD: acc.comisionesUSD,
    spiffUSD: acc.spiffUSD,
    totalVendedorUSD: acc.totalVendedorUSD,
    comisionesDOP,
    spiffDOP,
    totalVendedorDOP,
    downPaymentUSD: acc.downPaymentUSD,
    efectivoEsperadoDOP: acc.efectivoEsperadoDOP,
    efectivoRealDOP: acc.efectivoEsperadoDOP,
    diferenciaDOP: 0,
    sueldoDiarioDOP: sueldo.diario,
    netoEmpresaDOP,
    tours: toursFinal,
    tourNum: toursFinal,
    ventasConMonto: acc.ventasConMonto,
    cierrePct: calculateCierrePct(acc.ventasConMonto, toursFinal),
    ventasCount: acc.ventasCount,
    usdRate,
    generatedAt: new Date().toISOString()
  };
}

function toDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function calculateArqueoMensual({ fechaInicio, ventas = [], config = {}, vendedorConfig = null, toursPorDia = {} }) {
  const usdRate = Number(config?.usdRateDOP) || 58;
  const sueldo = resolveSueldo(config, vendedorConfig);

  const startDate = new Date(`${fechaInicio}T00:00:00`);
  const dias = {};

  for (let i = 0; i < 30; i++) {
    const d = new Date(startDate);
    d.setDate(d.getDate() + i);
    const key = toDateKey(d);
    dias[key] = {
      fecha: key,
      inHouseUSD: 0,
      onlineUSD: 0,
      totalUSD: 0,
      totalDOP: 0,
      efectivoEsperadoDOP: 0,
      efectivoRealDOP: 0,
      diferenciaDOP: 0,
      comisionesUSD: 0,
      spiffUSD: 0,
      totalVendedorUSD: 0,
      comisionesDOP: 0,
      totalVendedorDOP: 0,
      sueldoDiarioDOP: sueldo.diario,
      netoEmpresaDOP: 0,
      ventasCount: 0,
      ventasConMonto: 0,
      cierrePct: 0,
      tourNum: 0
    };
  }

  (ventas || []).forEach(v => {
    const day = dias[v.dia];
    if (!day) return;
    const monto = Number(v.montoUSD) || 0;
    day.totalUSD += monto;
    day.comisionesUSD += Number(v.comisionUSD) || 0;
    day.spiffUSD += Number(v.spiffUSD) || 0;
    day.totalVendedorUSD += Number(v.totalVendedorUSD) || 0;
    day.efectivoEsperadoDOP += (Number(v.downPaymentUSD) || 0) * usdRate;
    day.ventasCount++;
    if (monto > 0) day.ventasConMonto++;
    if (v.tourNum) day.tourNum = Math.max(day.tourNum, Number(v.tourNum) || 0);
    if (v.canal === 'Presencial') day.inHouseUSD += monto;
    else day.onlineUSD += monto;
  });

  const totales = {
    inHouseUSD: 0,
    onlineUSD: 0,
    totalUSD: 0,
    totalDOP: 0,
    efectivoEsperadoDOP: 0,
    efectivoRealDOP: 0,
    diferenciaDOP: 0,
    comisionesUSD: 0,
    spiffUSD: 0,
    totalVendedorUSD: 0,
    comisionesDOP: 0,
    spiffDOP: 0,
    totalVendedorDOP: 0,
    sueldosDOP: sueldo.tieneSueldo ? sueldo.mensual : 0,
    netoEmpresaDOP: 0,
    tours: 0,
    ventasConMonto: 0,
    cierrePct: 0
  };

  Object.values(dias).forEach(d => {
    d.totalDOP = d.totalUSD * usdRate;
    d.comisionesDOP = d.comisionesUSD * usdRate;
    d.spiffDOP = d.spiffUSD * usdRate;
    d.totalVendedorDOP = d.totalVendedorUSD * usdRate;
    d.efectivoRealDOP = d.efectivoEsperadoDOP;
    d.diferenciaDOP = 0;
    // Los tours persistidos en arqueos_diarios mandan sobre el tour de la venta.
    const tours = Number(toursPorDia?.[d.fecha]) > 0 ? Number(toursPorDia[d.fecha]) : (d.tourNum || 0);
    d.tours = tours;
    d.tourNum = tours;
    d.cierrePct = calculateCierrePct(d.ventasConMonto, tours);
    d.netoEmpresaDOP = d.totalDOP - d.comisionesDOP - d.sueldoDiarioDOP;

    totales.inHouseUSD += d.inHouseUSD;
    totales.onlineUSD += d.onlineUSD;
    totales.totalUSD += d.totalUSD;
    totales.totalDOP += d.totalDOP;
    totales.efectivoEsperadoDOP += d.efectivoEsperadoDOP;
    totales.comisionesUSD += d.comisionesUSD;
    totales.spiffUSD += d.spiffUSD;
    totales.totalVendedorUSD += d.totalVendedorUSD;
    totales.comisionesDOP += d.comisionesDOP;
    totales.spiffDOP += d.spiffDOP;
    totales.totalVendedorDOP += d.totalVendedorDOP;
    totales.tours += d.tours;
    totales.ventasConMonto += d.ventasConMonto;
  });

  totales.efectivoRealDOP = totales.efectivoEsperadoDOP;
  totales.diferenciaDOP = 0;
  totales.netoEmpresaDOP = totales.totalDOP - totales.comisionesDOP - totales.sueldosDOP;
  totales.cierrePct = calculateCierrePct(totales.ventasConMonto, totales.tours);

  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + 29);

  return {
    fechaInicio: toDateKey(startDate),
    fechaFin: toDateKey(endDate),
    dias,
    totales,
    sueldoMensualDOP: sueldo.mensual,
    sueldoQuincenalDOP: sueldo.quincenal,
    tieneSueldo: sueldo.tieneSueldo,
    generatedAt: new Date().toISOString()
  };
}

export function calculateArqueoGlobal({ fecha, ventas = [], vendedores = [], config = {}, tours = null, toursPorVendedor = {} }) {
  const usdRate = Number(config?.usdRateDOP) || 58;

  const global = {
    fecha,
    inHouseUSD: 0,
    onlineUSD: 0,
    totalUSD: 0,
    totalDOP: 0,
    efectivoEsperadoDOP: 0,
    efectivoRealDOP: 0,
    diferenciaDOP: 0,
    comisionesUSD: 0,
    spiffUSD: 0,
    totalVendedorUSD: 0,
    comisionesDOP: 0,
    spiffDOP: 0,
    totalVendedorDOP: 0,
    sueldosDOP: 0,
    netoEmpresaDOP: 0,
    vendedores: {}
  };

  const profilesByVendedor = new Map((vendedores || []).map(v => [v.vendedorId, v]));
  const groups = new Map();
  let tourNum = 0;
  let ventasConMonto = 0;
  let ventasCount = 0;

  (ventas || []).forEach(v => {
    const vid = v.vendedorId || 'SIN_ASIGNAR';
    if (!groups.has(vid)) groups.set(vid, []);
    groups.get(vid).push(v);
  });

  groups.forEach((ventasGrupo, vid) => {
    const profile = profilesByVendedor.get(vid);
    const sueldo = profile && profile.role !== 'admin'
      ? resolveSueldo(config, profile)
      : { quincenal: 0, diario: 0, tieneSueldo: false };
    const acc = aggregateVentas(ventasGrupo, usdRate);
    const comisionesDOP = acc.comisionesUSD * usdRate;
    const spiffDOP = acc.spiffUSD * usdRate;
    const totalVendedorDOP = acc.totalVendedorUSD * usdRate;

    // Tours del vendedor: los persistidos en arqueos_diarios (su propio scope).
    const toursVendedor = Number(toursPorVendedor?.[vid]) > 0
      ? Number(toursPorVendedor[vid])
      : acc.tourNum;

    global.inHouseUSD += acc.inHouseUSD;
    global.onlineUSD += acc.onlineUSD;
    global.totalUSD += acc.totalUSD;
    global.totalDOP += acc.totalDOP;
    global.efectivoEsperadoDOP += acc.efectivoEsperadoDOP;
    global.comisionesUSD += acc.comisionesUSD;
    global.spiffUSD += acc.spiffUSD;
    global.totalVendedorUSD += acc.totalVendedorUSD;
    global.comisionesDOP += comisionesDOP;
    global.spiffDOP += spiffDOP;
    global.totalVendedorDOP += totalVendedorDOP;
    global.sueldosDOP += sueldo.diario;
    tourNum = Math.max(tourNum, acc.tourNum);
    ventasConMonto += acc.ventasConMonto;
    ventasCount += acc.ventasCount;

    global.vendedores[vid] = {
      nombre: profile?.nombre || vid,
      vendedorId: vid,
      inHouseUSD: acc.inHouseUSD,
      onlineUSD: acc.onlineUSD,
      totalUSD: acc.totalUSD,
      totalDOP: acc.totalDOP,
      efectivoEsperadoDOP: acc.efectivoEsperadoDOP,
      comisionesUSD: acc.comisionesUSD,
      comisionesDOP,
      spiffUSD: acc.spiffUSD,
      spiffDOP,
      totalVendedorUSD: acc.totalVendedorUSD,
      totalVendedorDOP,
      sueldoDiarioDOP: sueldo.diario,
      ventasCount: acc.ventasCount,
      ventasConMonto: acc.ventasConMonto,
      tours: toursVendedor,
      tourNum: toursVendedor,
      cierrePct: calculateCierrePct(acc.ventasConMonto, toursVendedor)
    };
  });

  (vendedores || []).forEach(v => {
    if (global.vendedores[v.vendedorId]) return;
    if (v.role === 'admin') return;
    const sueldo = resolveSueldo(config, v);
    global.sueldosDOP += sueldo.diario;
    const toursVendedor = Number(toursPorVendedor?.[v.vendedorId]) || 0;
    global.vendedores[v.vendedorId] = {
      nombre: v.nombre,
      vendedorId: v.vendedorId,
      inHouseUSD: 0,
      onlineUSD: 0,
      totalUSD: 0,
      totalDOP: 0,
      efectivoEsperadoDOP: 0,
      comisionesUSD: 0,
      comisionesDOP: 0,
      spiffUSD: 0,
      spiffDOP: 0,
      totalVendedorUSD: 0,
      totalVendedorDOP: 0,
      sueldoDiarioDOP: sueldo.diario,
      ventasCount: 0,
      ventasConMonto: 0,
      tours: toursVendedor,
      tourNum: toursVendedor,
      cierrePct: 0
    };
  });

  global.efectivoRealDOP = global.efectivoEsperadoDOP;
  global.diferenciaDOP = 0;
  global.netoEmpresaDOP = global.totalDOP - global.comisionesDOP - global.sueldosDOP;
  // Tours de la empresa: la suma de los vendedores del dia (o el valor persistido global).
  const toursGlobal = Number(tours) > 0
    ? Number(tours)
    : Object.values(global.vendedores).reduce((s, v) => s + (Number(v.tours) || 0), 0);
  global.tours = toursGlobal;
  global.tourNum = toursGlobal;
  global.ventasConMonto = ventasConMonto;
  global.ventasCount = ventasCount;
  global.cierrePct = calculateCierrePct(ventasConMonto, toursGlobal);
  global.usdRate = usdRate;
  global.generatedAt = new Date().toISOString();

  return global;
}
