// Genera un XLSX de EJEMPLO con las dos hojas de arqueo (Diario y Mensual)
// tal como quedaran en la exportacion real. Sirve para revisar el formato
// antes de tocar el panel.
//
//   node tools/generar-ejemplo-arqueos.mjs
//
// Salida: public/ejemplo-arqueos.xlsx
import XLSX from 'xlsx';
import { fileURLToPath } from 'node:url';

const SALIDA = fileURLToPath(new URL('../public/ejemplo-arqueos.xlsx', import.meta.url));

// --- Formatos (los mismos que usa la exportacion real) -----------------------
const fmtUsd = (n) => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDop = (n) => 'RD ' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const fmtFecha = (fecha) => {
  const p = String(fecha || '').split('-');
  if (p.length !== 3) return fecha || '';
  const m = Number(p[1]) - 1;
  return `${p[2]} ${MESES[m] || p[1]} ${p[0]}`;
};
const fmtCierre = (ventas, tours) => {
  if (!tours || tours <= 0) return '—';
  return `${ventas}/${tours} = ${Math.min(100, (ventas / tours) * 100).toFixed(1)}%`;
};

// --- Datos de ejemplo (12 y 13 de nov 2026, reales del panel) ----------------
const TC = 58;
const dias = [
  { fecha: '2026-11-12', ventas: 3, inHouseUSD: 2700, onlineUSD: 0, totalUSD: 2700, comisionUSD: 189, spiffUSD: 50, vendedorUSD: 239, tours: 7 },
  { fecha: '2026-11-13', ventas: 1, inHouseUSD: 2000, onlineUSD: 0, totalUSD: 2000, comisionUSD: 140, spiffUSD: 40, vendedorUSD: 180, tours: 3 }
].map((d) => ({ ...d, ventasConMonto: d.ventas }));

const suma = dias.reduce((a, d) => ({
  ventas: a.ventas + d.ventas,
  ventasConMonto: a.ventasConMonto + d.ventasConMonto,
  inHouseUSD: a.inHouseUSD + d.inHouseUSD,
  onlineUSD: a.onlineUSD + d.onlineUSD,
  totalUSD: a.totalUSD + d.totalUSD,
  comisionUSD: a.comisionUSD + d.comisionUSD,
  spiffUSD: a.spiffUSD + d.spiffUSD,
  vendedorUSD: a.vendedorUSD + d.vendedorUSD,
  tours: a.tours + d.tours
}), { ventas: 0, ventasConMonto: 0, inHouseUSD: 0, onlineUSD: 0, totalUSD: 0, comisionUSD: 0, spiffUSD: 0, vendedorUSD: 0, tours: 0 });

// --- Hoja 1: Arqueo Diario ---------------------------------------------------
const filaDiario = (d, etiqueta) => ({
  Fecha: etiqueta,
  Ventas: d.ventas,
  'In-House USD': fmtUsd(d.inHouseUSD),
  'In-House RD': fmtDop(d.inHouseUSD * TC),
  'Online USD': fmtUsd(d.onlineUSD),
  'Online RD': fmtDop(d.onlineUSD * TC),
  'Total USD': fmtUsd(d.totalUSD),
  'Total RD': fmtDop(d.totalUSD * TC),
  'Comisión USD': fmtUsd(d.comisionUSD),
  'Comisión RD': fmtDop(d.comisionUSD * TC),
  'Spiff USD': fmtUsd(d.spiffUSD),
  'Spiff RD': fmtDop(d.spiffUSD * TC),
  'Total Vendedor USD': fmtUsd(d.vendedorUSD),
  'Total Vendedor RD': fmtDop(d.vendedorUSD * TC),
  'Tours Presentados': d.tours,
  'Tasa de Cierre': fmtCierre(d.ventasConMonto, d.tours)
});

const wsDiario = XLSX.utils.json_to_sheet([
  ...dias.map((d) => filaDiario(d, fmtFecha(d.fecha))),
  filaDiario(suma, 'TOTAL')
]);

// --- Hoja 2: Arqueo Mensual --------------------------------------------------
const filaMensual = (d, etiqueta) => ({
  'Período / Día': etiqueta,
  Ventas: d.ventas,
  'In-House USD': fmtUsd(d.inHouseUSD),
  'Online USD': fmtUsd(d.onlineUSD),
  'Total USD': fmtUsd(d.totalUSD),
  'Comisión USD': fmtUsd(d.comisionUSD),
  'Spiff USD': fmtUsd(d.spiffUSD),
  '% Cierre': fmtCierre(d.ventasConMonto, d.tours)
});

const wsMensual = XLSX.utils.json_to_sheet([
  ...dias.map((d) => filaMensual(d, fmtFecha(d.fecha))),
  filaMensual(suma, 'TOTALES PERÍODO')
]);

// --- Libro ------------------------------------------------------------------
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, wsDiario, 'Arqueo Diario');
XLSX.utils.book_append_sheet(wb, wsMensual, 'Arqueo Mensual');
XLSX.writeFile(wb, SALIDA);

console.log('Ejemplo generado:', SALIDA);
console.log('Hojas:', wb.SheetNames.join(', '));
