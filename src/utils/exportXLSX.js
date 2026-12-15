// XLSX Export utilities
// Los encabezados NO usan guiones bajos: se exportan como "Comisiones DOP",
// "Total Vendedor USD", "% Cierre", etc.
//
// Las hojas de arqueo replican lo que muestra el panel:
//   - "Arqueo Diario": una fila por dia con ventas + fila TOTAL al final.
//   - "Arqueo Mensual": la tabla del panel + fila TOTALES PERÍODO al final.

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

/** 2026-11-13 -> "13 Nov 2026" (igual que el panel). */
function fmtFecha(fecha) {
  const p = String(fecha || '').split('-');
  if (p.length !== 3) return fecha || '';
  const m = Number(p[1]) - 1;
  return `${p[2]} ${MESES[m] || p[1]} ${p[0]}`;
}

const fmtUsd = (n) => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDop = (n) => 'RD ' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "3/7 = 42.9%" (o "—" si no hay tours). */
function fmtCierre(ventas, tours) {
  if (!tours || tours <= 0) return '—';
  return `${ventas}/${tours} = ${Math.min(100, (ventas / tours) * 100).toFixed(1)}%`;
}

/** Normaliza un dia (del arqueo mensual o diario) a la misma forma. */
function normalizaDia(d) {
  const ventas = Number(d.ventasCount ?? d.ventas) || 0;
  const concretadas = Number(d.ventasConMonto ?? ventas) || 0;
  return {
    fecha: d.fecha || '',
    ventas,
    concretadas,
    inHouseUSD: Number(d.inHouseUSD) || 0,
    onlineUSD: Number(d.onlineUSD) || 0,
    totalUSD: Number(d.totalUSD) || 0,
    comisionUSD: Number(d.comisionesUSD ?? d.comisionUSD) || 0,
    spiffUSD: Number(d.spiffUSD) || 0,
    vendedorUSD: Number(d.totalVendedorUSD) || 0,
    tours: Number(d.tours ?? d.tourNum) || 0
  };
}

/** Suma de varios dias para la fila de total. */
function totalDias(dias) {
  return dias.reduce((a, d) => ({
    fecha: 'TOTAL',
    ventas: a.ventas + d.ventas,
    concretadas: a.concretadas + d.concretadas,
    inHouseUSD: a.inHouseUSD + d.inHouseUSD,
    onlineUSD: a.onlineUSD + d.onlineUSD,
    totalUSD: a.totalUSD + d.totalUSD,
    comisionUSD: a.comisionUSD + d.comisionUSD,
    spiffUSD: a.spiffUSD + d.spiffUSD,
    vendedorUSD: a.vendedorUSD + d.vendedorUSD,
    tours: a.tours + d.tours
  }), { fecha: 'TOTAL', ventas: 0, concretadas: 0, inHouseUSD: 0, onlineUSD: 0, totalUSD: 0, comisionUSD: 0, spiffUSD: 0, vendedorUSD: 0, tours: 0 });
}

/** Fila del bloque diario (USD + RD). */
function filaDiario(d, tc, etiqueta) {
  return {
    Fecha: etiqueta ?? fmtFecha(d.fecha),
    Ventas: d.ventas,
    'In-House USD': fmtUsd(d.inHouseUSD),
    'In-House RD': fmtDop(d.inHouseUSD * tc),
    'Online USD': fmtUsd(d.onlineUSD),
    'Online RD': fmtDop(d.onlineUSD * tc),
    'Total USD': fmtUsd(d.totalUSD),
    'Total RD': fmtDop(d.totalUSD * tc),
    'Comisión USD': fmtUsd(d.comisionUSD),
    'Comisión RD': fmtDop(d.comisionUSD * tc),
    'Spiff USD': fmtUsd(d.spiffUSD),
    'Spiff RD': fmtDop(d.spiffUSD * tc),
    'Total Vendedor USD': fmtUsd(d.vendedorUSD),
    'Total Vendedor RD': fmtDop(d.vendedorUSD * tc),
    'Tours Presentados': d.tours,
    'Tasa de Cierre': fmtCierre(d.concretadas, d.tours)
  };
}

/** Fila de la tabla mensual (como el panel). */
function filaMensual(d, etiqueta) {
  return {
    'Período / Día': etiqueta ?? fmtFecha(d.fecha),
    Ventas: d.ventas,
    'In-House USD': fmtUsd(d.inHouseUSD),
    'Online USD': fmtUsd(d.onlineUSD),
    'Total USD': fmtUsd(d.totalUSD),
    'Comisión USD': fmtUsd(d.comisionUSD),
    'Spiff USD': fmtUsd(d.spiffUSD),
    '% Cierre': fmtCierre(d.concretadas, d.tours)
  };
}

export function exportToXLSX(data, filename) {
  if (typeof XLSX === 'undefined') {
    console.error('SheetJS (XLSX) not loaded');
    alert('Error: no se pudo cargar el motor de Excel. Recarga la pagina e intentalo de nuevo.');
    return null;
  }

  const wb = XLSX.utils.book_new();
  const dateStr = new Date().toISOString().split('T')[0];

  // Hoja 1: Ventas
  if (data.ventas && data.ventas.length > 0) {
    const ventasRows = data.ventas.map(v => ({
      Fecha: v.dia,
      Tour: v.tourNum || '',
      Paquete: v.paquete || '',
      'Monto USD': v.montoUSD || 0,
      'Monto DOP': v.montoDOP || (v.montoUSD * v.usdRate) || 0,
      '% Procesable': v.procesablePct || 0,
      '% Down Payment': v.downPaymentPct || 0,
      'Down Payment USD': v.downPaymentUSD || 0,
      'Down Payment DOP': v.downPaymentDOP || 0,
      'Spiff USD': v.spiffUSD || 0,
      'Comisión Pct': v.comisionPct || 0,
      'Comisión USD': v.comisionUSD || 0,
      'Total Vendedor USD': v.totalVendedorUSD || 0,
      'Total Vendedor DOP': v.totalVendedorDOP || 0,
      'Contrato Auto': v.contratoAuto || '',
      'Contrato Real': v.contratoReal || '',
      Canal: v.canal || '',
      Notas: v.notas || '',
      Vendedor: v.vendedorNombre || '',
      'Vendedor ID': v.vendedorId || ''
    }));
    const ws1 = XLSX.utils.json_to_sheet(ventasRows);
    // Set column widths
    ws1['!cols'] = [
      { wch: 12 }, { wch: 6 }, { wch: 20 }, { wch: 12 }, { wch: 12 },
      { wch: 14 }, { wch: 14 }, { wch: 16 }, { wch: 16 },
      { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 18 }, { wch: 18 },
      { wch: 18 }, { wch: 18 }, { wch: 16 }, { wch: 30 }, { wch: 20 }, { wch: 14 }
    ];
    XLSX.utils.book_append_sheet(wb, ws1, 'Ventas');
  }

  // Tasa USD/DOP (del config o deducida del propio arqueo)
  const am = data.arqueoMensual;
  const ad = data.arqueoDiario;
  let tc = Number(data.config?.usdRateDOP) || 0;
  if (!tc && am?.totales?.totalUSD) tc = Number(am.totales.totalDOP) / Number(am.totales.totalUSD);
  if (!tc && ad?.totalUSD) tc = Number(ad.totalDOP) / Number(ad.totalUSD);
  if (!tc) tc = 58;

  // Hoja 2: Arqueo Diario (una fila por dia con ventas + fila TOTAL al final)
  const diasMensual = am?.dias
    ? Object.values(am.dias)
        .map(normalizaDia)
        .filter((d) => d.ventas > 0)
        .sort((a, b) => a.fecha.localeCompare(b.fecha))
    : [];

  const diasDiario = diasMensual.length > 0
    ? diasMensual
    : (ad ? [normalizaDia(ad)] : []);

  const ws2 = diasDiario.length > 0
    ? XLSX.utils.json_to_sheet([
        ...diasDiario.map((d) => filaDiario(d, tc)),
        filaDiario(totalDias(diasDiario), tc, 'TOTAL')
      ])
    : XLSX.utils.json_to_sheet([{
        Aviso: 'No hay arqueo diario para exportar. Genera el arqueo diario y vuelve a exportar.'
      }]);
  XLSX.utils.book_append_sheet(wb, ws2, 'Arqueo Diario');

  // Hoja 3: Arqueo Mensual (tabla del panel + TOTALES PERÍODO al final)
  const ws3 = diasMensual.length > 0
    ? XLSX.utils.json_to_sheet([
        ...diasMensual.map((d) => filaMensual(d)),
        filaMensual(totalDias(diasMensual), 'TOTALES PERÍODO')
      ])
    : XLSX.utils.json_to_sheet([{
      Aviso: 'No hay arqueo mensual generado. Genera el arqueo mensual y vuelve a exportar.'
    }]);
  XLSX.utils.book_append_sheet(wb, ws3, 'Arqueo Mensual');

  // Hoja 4: Config
  if (data.config) {
    const c = data.config;
    const configRows = [
      { Parametro: 'Meta Mensual USD', Valor: c.monthlyTargetUSD || 100000 },
      { Parametro: 'Meta Real USD', Valor: c.realTargetUSD || 50000 },
      { Parametro: '% Cierre Mínimo', Valor: c.minCloseRatePct || 40 },
      { Parametro: '% Procesable Default', Valor: c.defaultProcesablePct || 7 },
      { Parametro: '% Down Payment Default', Valor: c.defaultDownPaymentPct || 40 },
      { Parametro: 'Sueldo Mensual DOP', Valor: c.sueldoMensualDOP ?? c.sueldoQuincenalDOP ?? 22000 },
      { Parametro: 'Tasa USD/DOP', Valor: c.usdRateDOP || 58 }
    ];

    // Paquetes
    if (c.paquetes) {
      c.paquetes.forEach((p, i) => {
        configRows.push({
          Parametro: `Paquete ${i+1}: ${p.key}`,
          Valor: p.priceUSD ? `$${p.priceUSD} USD` : 'Manual'
        });
      });
    }

    const ws4 = XLSX.utils.json_to_sheet(configRows);
    XLSX.utils.book_append_sheet(wb, ws4, 'Config');
  }

  // Hoja 5: Vendedores (if admin)
  if (data.vendedores && data.vendedores.length > 0) {
    const vendRows = data.vendedores.map(v => ({
      ID: v.vendedorId || '',
      Nombre: v.nombre || '',
      Usuario: v.usuario || String(v.email || '').split('@')[0],
      Rol: v.role || 'vendedor',
      'Sueldo Mensual DOP': v.sueldoMensualDOP ?? v.sueldoQuincenalDOP ?? 0,
      'Tiene Sueldo': v.tieneSueldo ? 'Sí' : 'No',
      'Comisión Pct': v.tieneSueldo ? 7 : 11,
      'Meta Mensual USD': v.metaMensualUSD || 0,
      Activo: v.activo ? 'Sí' : 'No'
    }));
    const ws5 = XLSX.utils.json_to_sheet(vendRows);
    XLSX.utils.book_append_sheet(wb, ws5, 'Vendedores');
  }

  // Write file
  const outFilename = `${filename || 'voyage_sales'}_${dateStr}.xlsx`;
  XLSX.writeFile(wb, outFilename);

  return outFilename;
}

export function exportArqueoDiarioToXLSX(arqueo, vendedorNombre = '') {
  return exportToXLSX({ arqueoDiario: arqueo }, `arqueo_diario_${vendedorNombre || 'vendedor'}`);
}

export function exportArqueoMensualToXLSX(arqueo, vendedorNombre = '') {
  return exportToXLSX({ arqueoMensual: arqueo }, `arqueo_mensual_${vendedorNombre || 'vendedor'}`);
}

export function exportVentasToXLSX(ventas, vendedorNombre = '') {
  return exportToXLSX({ ventas }, `ventas_${vendedorNombre || 'vendedor'}`);
}
