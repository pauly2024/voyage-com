// Ventas App - Main component for vendedor panel
import { store } from '/src/store/state.js';
import { initAuth, getCurrentUserData, getVendedorId, getVendedorNombre } from '/src/auth.js';
import { subscribeVentas, subscribeArqueoDiario, subscribeArqueoMensual, generateArqueoDiario, generateArqueoMensual, fetchGlobalConfig, subscribeGlobalConfig, fetchVendedorConfig, subscribeVendedorConfig, updateArqueoTours } from '/src/store/data.js';
import { fmtUSD, fmtDOP, fmtPct } from '/src/utils/currency.js';
import { formatDate, today, addDays } from '/src/utils/date.js';
import { exportToXLSX } from '/src/utils/exportXLSX.js';
import { validateSaleForm } from '/src/utils/validators.js';
import { renderLogin, renderSetupError } from '/src/login.js';

let unsubscribeVentas = null;
let unsubscribeArqueoDiario = null;
let unsubscribeArqueoMensual = null;
let unsubscribeGlobalConfig = null;
let unsubscribeVendedorConfig = null;

// Cola de operaciones de arqueo: evita que dos generaciones se pisen entre si
// (por ejemplo, registrar tours y pulsar "Generar" al mismo tiempo).
let arqueoQueue = Promise.resolve();
function enqueueArqueo(fn) {
  arqueoQueue = arqueoQueue.then(() => fn()).catch((e) => console.error(e));
  return arqueoQueue;
}

export async function initVentasApp() {
  let session;
  try {
    session = await initAuth();
  } catch (e) {
    renderSetupError(e.message);
    return;
  }

  if (!session) {
    renderLogin({ onSuccess: () => window.location.reload() });
    return;
  }

  try {
    await fetchGlobalConfig();
    await fetchVendedorConfig();
  } catch (e) {
    console.warn('No se pudo cargar la config:', e);
  }

  render();

  store.subscribe('ventas', renderStats);
  store.subscribe('ventas', renderTable);
  store.subscribe('arqueoDiario', renderArqueoDiario);
  store.subscribe('arqueoMensual', renderArqueoMensual);
  store.subscribe('config', renderConfigDependent);
  store.subscribe('vendedorConfig', renderConfigDependent);

  setupSubscriptions();

  setTimeout(() => {
    // Diario y mensual se autogeneran: el panel nunca sale con la tabla vacia.
    generateDailyArqueo();
    generateMonthlyArqueo();
  }, 500);
}

function render() {
  const app = document.getElementById('app');
  const userData = getCurrentUserData();

  app.innerHTML = `
    <header class="bg-[#090B10] border-b border-[#1E2536] sticky top-0 z-50" id="header"></header>

    <main class="p-4 sm:p-6 lg:p-8 flex flex-col gap-6 w-full max-w-[1600px] mx-auto bg-[#090B10]">

      <!-- Vendedor Context Bar (Centrada) -->
      <div class="flex flex-col items-center justify-center text-center gap-3 card p-6 bg-[#11151F] border border-[#1E2536]">
        <div class="w-12 h-12 rounded-xl bg-[#10B981]/20 border border-[#10B981]/40 flex items-center justify-center text-[#10B981] shadow-[0_0_15px_rgba(16,185,129,0.25)]">
          <span class="material-symbols-outlined text-[28px]">point_of_sale</span>
        </div>
        <div class="flex flex-col items-center gap-1.5">
          <span class="text-lg font-bold text-white tracking-tight">Panel de Ventas</span>
          <span class="text-sm text-[#94A3B8] font-medium">Ejecutivo: <strong class="text-[#10B981] font-bold">${userData?.nombre || 'Usuario'}</strong> • ${userData?.region || 'Región Caribe & Online'}</span>
        </div>
        <div class="mt-1">
          <span class="text-xs px-3.5 py-1.5 rounded-lg bg-[#11151F] border border-[#1E2536] text-[#94A3B8] font-medium shadow-inner">ID: ${getVendedorId() || '—'}</span>
        </div>
      </div>

      <!-- Global KPIs (6 Tarjetas: 3 + 3) -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <!-- 1. Ventas Totales USD -->
        <div class="card p-4 flex flex-col justify-between bg-[#11151F] border border-[#1E2536]">
          <div class="flex items-center justify-between mb-2">
            <span class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Ventas Totales USD</span>
            <span class="w-7 h-7 rounded-lg flex items-center justify-center bg-[#10B981]/20 border border-[#10B981]/40 text-[#10B981] shadow-[0_0_10px_rgba(16,185,129,0.2)]">
              <span class="material-symbols-outlined text-[16px]">attach_money</span>
            </span>
          </div>
          <div class="flex flex-col">
            <span id="kpi-total-usd" class="text-2xl font-extrabold text-white tracking-tight tabular-nums">$0.00</span>
            <span class="text-[#10B981] text-xs flex items-center font-bold mt-1.5">
              <span class="material-symbols-outlined text-[14px]">trending_up</span> <span id="kpi-ventas-count">0</span> ventas
            </span>
          </div>
        </div>

        <!-- 2. Ventas Totales DOP -->
        <div class="card p-4 flex flex-col justify-between bg-[#11151F] border border-[#1E2536]">
          <div class="flex items-center justify-between mb-2">
            <span class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Ventas Totales DOP</span>
            <span class="w-7 h-7 rounded-lg flex items-center justify-center bg-[#10B981]/20 border border-[#10B981]/40 text-[#10B981] shadow-[0_0_10px_rgba(16,185,129,0.2)]">
              <span class="material-symbols-outlined text-[16px]">currency_exchange</span>
            </span>
          </div>
          <div class="flex flex-col">
            <span id="kpi-total-dop" class="text-2xl font-extrabold text-white tracking-tight tabular-nums">RD 0</span>
            <span class="text-[#94A3B8] text-xs font-semibold mt-1.5">Tasa Base @ <span id="kpi-tasa">58.00</span></span>
          </div>
        </div>

        <!-- 3. In-House USD -->
        <div class="card p-4 flex flex-col justify-between bg-[#11151F] border border-[#1E2536]">
          <div class="flex items-center justify-between mb-2">
            <span class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">In-House USD</span>
            <span class="w-7 h-7 rounded-lg flex items-center justify-center bg-[#10B981]/20 border border-[#10B981]/40 text-[#10B981] shadow-[0_0_10px_rgba(16,185,129,0.2)]">
              <span class="material-symbols-outlined text-[16px]">storefront</span>
            </span>
          </div>
          <div class="flex flex-col">
            <span id="kpi-inhouse-usd" class="text-2xl font-extrabold text-[#10B981] tracking-tight tabular-nums">$0.00</span>
            <span class="text-[#94A3B8] text-xs font-semibold mt-1.5"><span id="kpi-inhouse-count">0</span> ventas</span>
          </div>
        </div>

        <!-- 4. Online USD -->
        <div class="card p-4 flex flex-col justify-between bg-[#11151F] border border-[#1E2536]">
          <div class="flex items-center justify-between mb-2">
            <span class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Online USD</span>
            <span class="w-7 h-7 rounded-lg flex items-center justify-center bg-[#10B981]/20 border border-[#10B981]/40 text-[#10B981] shadow-[0_0_10px_rgba(16,185,129,0.2)]">
              <span class="material-symbols-outlined text-[16px]">public</span>
            </span>
          </div>
          <div class="flex flex-col">
            <span id="kpi-online-usd" class="text-2xl font-extrabold text-[#10B981] tracking-tight tabular-nums">$0.00</span>
            <span class="text-[#94A3B8] text-xs font-semibold mt-1.5"><span id="kpi-online-count">0</span> ventas</span>
          </div>
        </div>

        <!-- 5. Comisión (Separada de Spiff) -->
        <div class="card p-4 flex flex-col justify-between bg-[#11151F] border border-[#1E2536]">
          <div class="flex items-center justify-between mb-2">
            <span class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Comisión</span>
            <span class="w-7 h-7 rounded-lg flex items-center justify-center bg-[#10B981]/20 border border-[#10B981]/40 text-[#10B981] shadow-[0_0_10px_rgba(16,185,129,0.2)]">
              <span class="material-symbols-outlined text-[16px]">payments</span>
            </span>
          </div>
          <div class="flex flex-col">
            <span id="kpi-comision-usd" class="text-2xl font-extrabold text-[#10B981] tracking-tight tabular-nums">$0.00</span>
            <span id="kpi-comision-dop" class="text-sm font-bold text-[#10B981] tracking-tight tabular-nums mt-1">RD 0</span>
            <span class="text-[#94A3B8] text-xs font-semibold mt-1.5"><span id="kpi-comision-pct">0</span>% procesable</span>
          </div>
        </div>

        <!-- 6. Spiff (Casilla independiente) -->
        <div class="card p-4 flex flex-col justify-between bg-[#11151F] border border-[#1E2536]">
          <div class="flex items-center justify-between mb-2">
            <span class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Spiff (Incentivos)</span>
            <span class="w-7 h-7 rounded-lg flex items-center justify-center bg-[#10B981]/20 border border-[#10B981]/40 text-[#10B981] shadow-[0_0_10px_rgba(16,185,129,0.2)]">
              <span class="material-symbols-outlined text-[16px]">bolt</span>
            </span>
          </div>
          <div class="flex flex-col">
            <span id="kpi-spiff-usd" class="text-2xl font-extrabold text-[#10B981] tracking-tight tabular-nums">$0.00</span>
            <span id="kpi-spiff-dop" class="text-sm font-bold text-[#10B981] tracking-tight tabular-nums mt-1">RD 0</span>
            <span class="text-[#94A3B8] text-xs font-semibold mt-1.5">Incentivos por venta</span>
          </div>
        </div>
      </div>

      <!-- Liquidación Total del Vendedor (bloque destacado a todo el ancho) -->
      <div class="card p-8 flex flex-col items-center justify-center">
        <div class="flex items-center justify-between w-full max-w-2xl mb-3 px-2">
          <span class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Liquidación Total del Vendedor</span>
          <span class="w-2 h-2 rounded-full bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.8)]"></span>
        </div>
        <div class="flex flex-col items-center text-center gap-1">
          <span id="kpi-total-ganancia-usd" class="text-4xl font-extrabold text-[#10B981] tracking-tight tabular-nums">$0.00</span>
          <span id="kpi-total-ganancia-dop" class="text-3xl font-bold text-[#10B981] tracking-tight tabular-nums">RD 0</span>
          <span class="text-xs text-[#94A3B8] font-semibold">Comisión + Spiff</span>
        </div>
      </div>

      <!-- Liquidación Total del Vendedor (bloque destacado a todo el ancho) -->
      <div class="card p-8 flex flex-col items-center justify-center bg-[#11151F] border border-[#1E2536]">
        <div class="flex items-center justify-between w-full max-w-2xl mb-3 px-2">
          <span class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Liquidación Total del Vendedor</span>
          <span class="w-2 h-2 rounded-full bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.8)]"></span>
        </div>
        <div class="flex flex-col items-center text-center gap-1">
          <span id="kpi-total-ganancia-usd" class="text-4xl font-extrabold text-[#10B981] tracking-tight tabular-nums">$0.00</span>
          <span id="kpi-total-ganancia-dop" class="text-3xl font-bold text-[#10B981] tracking-tight tabular-nums">RD 0</span>
          <span class="text-xs text-[#94A3B8] font-semibold">Comisión + Spiff</span>
        </div>
      </div>

      <!-- 1. Registro de Nueva Venta -->
      <div class="card p-5 space-y-4 bg-[#11151F] border border-[#1E2536]">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#1E2536] pb-4">
          <div class="flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-[#10B981]/20 border border-[#10B981]/40 flex items-center justify-center text-[#10B981]">
              <span class="material-symbols-outlined text-[20px]">add_shopping_cart</span>
            </div>
            <div>
              <h3 class="text-base font-bold text-white flex items-center gap-2">
                Registro de Nueva Venta
              </h3>
              <span class="text-xs text-[#94A3B8] font-medium">Procesa contratos directos con cálculo automático de down payment y split de comisiones.</span>
            </div>
          </div>
          <span id="formula-label" class="text-xs px-2.5 py-0.5 rounded bg-[#10B981]/20 border border-[#10B981]/40 text-[#10B981] font-bold uppercase tracking-window shadow-[0_0_10px_rgba(16,185,129,0.2)]">Fórmula 7% + Spiff</span>
        </div>

        <form class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3" id="saleForm">
          <!-- Día -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Día / Fecha</label>
            <input class="input-dark tabular-nums" type="date" name="dia" id="saleDate" required value="${today()}">
          </div>
          <!-- Paquete -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Paquete Voyage</label>
            <select class="input-dark tabular-nums" name="paquete" id="paqueteSelect" required>
              ${renderPaqueteOptions()}
            </select>
          </div>
          <!-- Monto USD -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Monto USD</label>
            <div class="relative">
              <span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-[#6B7280] font-bold">$</span>
              <input class="input-dark pl-8 tabular-nums" type="number" name="montoUSD" id="montoInput" step="0.01" min="0" required placeholder="0.00">
            </div>
          </div>
          <!-- % Procesable -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">% Procesable</label>
            <div class="relative">
              <input class="input-dark tabular-nums cursor-not-allowed" type="number" name="procesablePct" id="procesableInput" step="0.5" min="0" max="100" readonly>
              <span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-dark-400 font-bold">%</span>
            </div>
          </div>
          <!-- % Down Payment -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">% Down Payment</label>
            <div class="relative">
              <input class="input-dark tabular-nums" type="number" name="downPaymentPct" id="downInput" step="1" min="0" max="100" value="${store.get('config.defaultDownPaymentPct') || 40}">
              <span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-dark-400 font-bold">%</span>
            </div>
          </div>
          <!-- Spiff USD -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Spiff USD (Incentivo)</label>
            <div class="relative">
              <span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-success-400 font-bold">$</span>
              <input class="input-dark pl-8 tabular-nums" type="number" name="spiffUSD" step="0.01" min="0" placeholder="0.00">
            </div>
          </div>
          <!-- Canal -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Canal</label>
            <select class="input-dark tabular-nums" name="canal" id="saleChannel" required>
              <option value="Presencial">Presencial / In-House</option>
              <option value="Web Directa">Web Directa</option>
              <option value="Google Ads">Google Ads</option>
              <option value="Meta Ads">Meta Ads</option>
              <option value="Email Marketing">Email Marketing</option>
              <option value="Referido">Referido</option>
              <option value="Orgánico SEO">SEO</option>
              <option value="Otro">Otro Canal</option>
            </select>
          </div>
          <!-- Contrato Auto -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Contrato (Auto)</label>
            <input class="input-dark tabular-nums cursor-not-allowed" type="text" name="contratoAuto" id="contratoAuto" readonly>
          </div>
          <!-- Contrato Real -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">N° Contrato Real</label>
            <input class="input-dark tabular-nums uppercase font-bold" type="text" name="contratoReal" id="contratoReal" placeholder="CT-XXXX-XXXX">
          </div>
          <!-- Notas -->
          <div class="flex flex-col gap-1.5 lg:col-span-2">
            <label class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Notas de Cierre</label>
            <input class="input-dark" type="text" name="notas" id="saleNotes" placeholder="Ej: Pago mixto TDC + Cash USD en counter...">
          </div>
          <!-- Botones -->
          <div class="flex items-end gap-2">
            <button class="btn-primary text-xs font-bold flex items-center justify-center gap-1.5 shadow-[0_0_12px_rgba(14,165,233,0.3)]" type="submit">
              <span class="material-symbols-outlined text-[16px]">save</span> Guardar Venta
            </button>
            <button class="btn-secondary text-xs font-bold flex items-center justify-center gap-1.5" type="button" onclick="resetForm()">
              <span class="material-symbols-outlined text-[16px]">restart_alt</span> Limpiar
            </button>
          </div>
        </form>

        <form class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 bg-[#11151F] border border-[#1E2536] rounded-md p-3" id="saleForm">
          <!-- Día -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Día / Fecha</label>
            <input class="input-dark tabular-nums" type="date" name="dia" id="saleDate" required value="${today()}">
          </div>
          <!-- Paquete -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Paquete Voyage</label>
            <select class="input-dark tabular-nums" name="paquete" id="paqueteSelect" required>
              ${renderPaqueteOptions()}
            </select>
          </div>
          <!-- Monto USD -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Monto USD</label>
            <div class="relative">
              <span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-[#6B7280] font-bold">$</span>
              <input class="input-dark pl-8 tabular-nums" type="number" name="montoUSD" id="montoInput" step="0.01" min="0" required placeholder="0.00">
            </div>
          </div>
          <!-- % Procesable -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">% Procesable</label>
            <div class="relative">
              <input class="input-dark tabular-nums cursor-not-allowed" type="number" name="procesablePct" id="procesableInput" step="0.5" min="0" max="100" readonly>
              <span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[#6B7280] font-bold">%</span>
            </div>
          </div>
          <!-- % Down Payment -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">% Down Payment</label>
            <div class="relative">
              <input class="input-dark tabular-nums" type="number" name="downPaymentPct" id="downInput" step="1" min="0" max="100" value="${store.get('config.defaultDownPaymentPct') || 40}">
              <span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[#6B7280] font-bold">%</span>
            </div>
          </div>
          <!-- Spiff USD -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Spiff USD (Incentivo)</label>
            <div class="relative">
              <span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-[#10B981] font-bold">$</span>
              <input class="input-dark pl-8 tabular-nums" type="number" name="spiffUSD" step="0.01" min="0" placeholder="0.00">
            </div>
          </div>
          <!-- Canal -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Canal</label>
            <select class="input-dark tabular-nums" name="canal" id="saleChannel" required>
              <option value="Presencial">Presencial / In-House</option>
              <option value="Web Directa">Web Directa</option>
              <option value="Google Ads">Google Ads</option>
              <option value="Meta Ads">Meta Ads</option>
              <option value="Email Marketing">Email Marketing</option>
              <option value="Referido">Referido</option>
              <option value="Orgánico SEO">SEO</option>
              <option value="Otro">Otro Canal</option>
            </select>
          </div>
          <!-- Contrato Auto -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Contrato (Auto)</label>
            <input class="input-dark tabular-nums cursor-not-allowed" type="text" name="contratoAuto" id="contratoAuto" readonly>
          </div>
          <!-- Contrato Real -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">N° Contrato Real</label>
            <input class="input-dark tabular-nums uppercase font-bold" type="text" name="contratoReal" id="contratoReal" placeholder="CT-XXXX-XXXX">
          </div>
          <!-- Notas -->
          <div class="flex flex-col gap-1.5 lg:col-span-2">
            <label class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Notas de Cierre</label>
            <input class="input-dark" type="text" name="notas" id="saleNotes" placeholder="Ej: Pago mixto TDC + Cash USD en counter...">
          </div>
          <!-- Botones -->
          <div class="flex items-end gap-2">
            <button class="btn-primary text-xs font-bold flex items-center justify-center gap-1.5 shadow-[0_0_12px_rgba(14,165,233,0.3)]" type="submit">
              <span class="material-symbols-outlined text-[16px]">save</span> Guardar Venta
            </button>
            <button class="btn-secondary text-xs font-bold flex items-center justify-center gap-1.5" type="button" onclick="resetForm()">
              <span class="material-symbols-outlined text-[16px]">restart_alt</span> Limpiar
            </button>
          </div>
        </form>

        <!-- Cálculo en vivo -->
        <div class="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[#11151F] border border-[#1E2536] rounded-lg p-3.5">
          <div class="flex flex-col justify-between">
            <span class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Monto Venta</span>
            <div class="flex flex-col mt-1.5">
              <strong id="live-monto-usd" class="text-lg font-extrabold text-[#10B981] tabular-nums transition-colors">$0.00 USD</strong>
              <strong id="live-monto-dop" class="text-sm font-bold text-[#10B981] tabular-nums transition-colors">RD 0</strong>
            </div>
          </div>
          <div class="flex flex-col justify-between">
            <span class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Comisión</span>
            <div class="flex flex-col mt-1.5">
              <strong id="live-comision-usd" class="text-lg font-extrabold text-[#10B981] tabular-nums transition-colors">$0.00 USD</strong>
              <strong id="live-comision-dop" class="text-sm font-bold text-[#10B981] tabular-nums transition-colors">RD 0</strong>
            </div>
          </div>
          <div class="flex flex-col justify-between">
            <span class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Spiff</span>
            <div class="flex flex-col mt-1.5">
              <strong id="live-spiff-usd" class="text-lg font-extrabold text-[#10B981] tabular-nums transition-colors">$0.00 USD</strong>
              <strong id="live-spiff-dop" class="text-sm font-bold text-[#10B981] tabular-nums transition-colors">RD 0</strong>
            </div>
          </div>
          <div class="flex flex-col justify-between border border-[#10B981]/40 rounded-lg p-3.5">
            <span class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Total Liquidar</span>
            <div class="flex flex-col mt-1.5">
              <strong id="live-total-usd" class="text-lg font-extrabold text-white tabular-nums transition-colors">$0.00 USD</strong>
              <strong id="live-total-dop" class="text-sm font-bold text-[#10B981] tabular-nums transition-colors">RD 0</strong>
            </div>
          </div>
        </div>
      </div>

      <!-- Tabla de Ventas en Sesión -->
      <div class="card p-5 space-y-4 bg-[#11151F] border border-[#1E2536]">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#1E2536] pb-4">
          <div class="flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-[#10B981]/20 border border-[#10B981]/40 flex items-center justify-center text-[#10B981]">
              <span class="material-symbols-outlined text-[20px]">table_rows</span>
            </div>
            <div>
              <h3 class="text-base font-bold text-white flex items-center gap-2">
                Registro de Ventas en Sesión
              </h3>
              <span class="text-xs text-[#94A3B8] font-medium">Visualización consolidada de contratos cerrados y down payments calculados</span>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <span class="px-2 py-1 rounded-md text-[10px] font-black bg-[#11151F] text-[#10B981] border border-[#10B981]/40 shadow-[0_0_8px_rgba(16,185,129,0.2)]">
              Total Registros: <span id="sales-count" class="text-[#10B981] font-bold ml-1 tabular-nums">0</span>
            </span>
          </div>
        </div>

        <div class="overflow-x-auto rounded-xl border border-[#1E2536] shadow-inner bg-[#11151F]">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="bg-[#11151F] border-b border-[#1E2536]/60 text-[#7F8C8D] font-bold uppercase tracking-wider">
                <th class="p-3.5">Fecha</th>
                <th class="p-3.5">Paquete</th>
                <th class="p-3.5 text-right">Monto USD</th>
                <th class="p-3.5 text-right">Monto DOP</th>
                <th class="p-3.5 text-center">% Proc</th>
                <th class="p-3.5 text-center">% Down</th>
                <th class="p-3.5 text-right">Down DOP</th>
                <th class="p-3.5 text-right">Spiff</th>
                <th class="p-3.5 text-right">Comisión</th>
                <th class="p-3.5 text-right">Total Vend.</th>
                <th class="p-3.5">Contrato (Auto/Real)</th>
                <th class="p-3.5 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[#1E2536]/60 text-[#D1D5DB]" id="sales-table-body"></tbody>
          </table>
        </div>
      </div>

      <!-- Arqueo Diario -->
      <div class="card p-5 space-y-4 bg-[#11151F] border border-[#1E2536]">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#1E2536] pb-4">
          <div class="flex items-center gap-2">
            <div class="w-9 h-9 rounded-lg bg-[#10B981]/20 border border-[#10B981]/40 flex items-center justify-center text-[#10B981]">
              <span class="material-symbols-outlined text-[22px]">payments</span>
            </div>
            <div>
              <h3 class="text-base font-bold text-white flex items-center gap-2">
                Arqueo Diario
              </h3>
              <span class="text-xs text-[#94A3B8] font-medium">Conciliación de pagos down payment, comisiones brutas y balance de efectivo en mano</span>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <input class="input-dark w-auto text-sm font-semibold" type="date" id="arqueoDate" value="${today()}">
            <button class="btn-secondary text-xs font-bold flex items-center gap-1.5" onclick="generateDailyArqueo()" type="button">
              <span class="material-symbols-outlined text-[16px] text-[#10B981]">sync</span> Generar
            </button>
            <button class="btn-secondary text-xs font-bold flex items-center gap-1.5" onclick="exportDailyArqueo()" type="button">
              <span class="material-symbols-outlined text-[16px] text-[#10B981]">file_download</span> Exportar XLSX
            </button>
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 bg-[#11151F] border border-[#1E2536] rounded-lg p-3.5">
          <!-- Desglose Canales -->
          <div class="bg-[#11151F] border border-[#1E2536] rounded-lg p-3.5 flex flex-col justify-between">
            <span class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Desglose Canales</span>
            <div class="flex items-center justify-between mt-1.5">
              <div class="flex flex-col">
                <span class="text-[10px] text-[#6B7280] font-bold uppercase">IN-HOUSE</span>
                <span id="ad-inhouse-usd" class="text-lg font-extrabold text-[#10B981] tabular-nums">$0.00</span>
                <span id="ad-inhouse-dop" class="text-xs font-bold text-[#10B981] tabular-nums">RD 0</span>
              </div>
              <div class="text-right">
                <span class="text-[10px] text-[#6B7280] font-bold uppercase">ONLINE</span>
                <span id="ad-online-usd" class="text-lg font-extrabold text-[#10B981] tabular-nums">$0.00</span>
                <span id="ad-online-dop" class="text-xs font-bold text-[#10B981] tabular-nums">RD 0</span>
              </div>
            </div>
          </div>
          <!-- Total Facturado -->
          <div class="bg-[#11151F] border border-[#1E2536] rounded-lg p-3.5 flex flex-col justify-between">
            <span class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Total Facturado</span>
            <div class="flex flex-col mt-1.5">
              <span id="ad-total-usd" class="text-lg font-extrabold text-[#10B981] tabular-nums">$0.00</span>
              <span id="ad-total-dop" class="text-sm font-bold text-[#10B981] tabular-nums">RD 0</span>
            </div>
          </div>
          <!-- Comisión Acum. -->
          <div class="bg-[#11151F] border border-[#1E2536] rounded-lg p-3.5 flex flex-col justify-between">
            <span class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Comisión Acum.</span>
            <div class="flex flex-col mt-1.5">
              <span id="ad-comision-usd" class="text-lg font-extrabold text-[#10B981] tabular-nums">$0.00</span>
              <span id="ad-comision-dop" class="text-sm font-bold text-[#10B981] tabular-nums">RD 0</span>
              <span class="text-[10px] text-[#6B7280] font-bold uppercase">del día</span>
            </div>
          </div>
          <!-- Spiff Acum. -->
          <div class="bg-[#11151F] border border-[#1E2536] rounded-lg p-3.5 flex flex-col justify-between">
            <span class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Spiff Acum.</span>
            <div class="flex flex-col mt-1.5">
              <span id="ad-spiff-usd" class="text-lg font-extrabold text-[#10B981] tabular-nums">$0.00</span>
              <span id="ad-spiff-dop" class="text-sm font-bold text-[#10B981] tabular-nums">RD 0</span>
              <span class="text-[10px] text-[#6B7280] font-bold uppercase">del día</span>
            </div>
          </div>
          <!-- Total Vendedor -->
          <div class="bg-[#11151F] border border-[#10B981]/40 rounded-lg p-3.5 flex flex-col justify-between">
            <span class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Total Vendedor</span>
            <div class="flex flex-col mt-1.5">
              <span id="ad-vendedor-usd" class="text-lg font-extrabold text-white tabular-nums">$0.00</span>
              <span id="ad-vendedor-dop" class="text-sm font-bold text-[#10B981] tabular-nums">RD 0</span>
            </div>
          </div>
          <!-- Métricas de Cierre (Tours) -->
          <div class="bg-[#11151F] border border-[#1E2536] rounded-lg p-3.5 flex flex-col justify-between lg:col-span-3">
            <div class="flex items-center justify-between">
              <span class="text-xs text-[#94A3B8] font-bold uppercase tracking-wider">Métricas de Cierre (Tours)</span>
              <span class="text-xs text-[#10B981] font-bold">Conversión Comercial</span>
            </div>
            <div class="flex items-center gap-3 mt-2 flex-wrap">
              <div class="flex items-center gap-1">
                <span class="text-xs text-[#6B7280] font-semibold">Tours Presentados:</span>
                <input class="w-16 bg-[#11151F] text-white font-mono text-sm font-bold px-1 py-0.5 rounded text-center border border-[#1E2536] focus:outline-none focus:ring-1 focus:ring-[#10B981] shadow-inner" id="input-tours" max="500" min="0" oninput="calculateClosingRate()" onchange="onToursChange()" type="number" value="0">
              </div>
              <div class="h-5 w-px bg-[#1E2536]"></div>
              <div class="flex items-center gap-1">
                <span class="text-xs text-[#6B7280] font-semibold">Ventas Concretadas:</span>
                <span id="ad-ventas-concretadas" class="text-sm font-bold text-white">0</span>
              </div>
              <div class="h-5 w-px bg-[#1E2536]"></div>
              <div class="flex items-center gap-1">
                <span class="text-xs text-[#6B7280] font-semibold">Tasa de Cierre:</span>
                <span id="label-closing-rate" class="text-sm font-bold text-[#10B981]">0.0%</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Arqueo Mensual -->
      <div class="card p-5 space-y-4 bg-[#11151F] border border-[#1E2536]">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#1E2536] pb-4">
          <div class="flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-[#10B981]/20 border border-[#10B981]/40 flex items-center justify-center text-[#10B981]">
              <span class="material-symbols-outlined text-[20px]">payments</span>
            </div>
            <div>
              <h3 class="text-base font-bold text-white flex items-center gap-2">
                Arqueo Mensual (30 días)
              </h3>
              <span class="text-xs text-[#94A3B8] font-medium">Rango de auditoría fiscal y comisiones devengadas</span>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <input class="input-dark w-auto text-sm font-semibold" type="date" id="mensualDesde" value="${addDays(today(), -29)}">
            <span class="text-xs text-[#6B7280] font-medium">Hasta:</span>
            <input class="input-dark w-auto text-sm font-semibold" type="date" id="mensualHasta" value="${today()}">
            <button class="btn-secondary text-xs font-bold flex items-center gap-1.5" onclick="generateMonthlyArqueo()" type="button">
              <span class="material-symbols-outlined text-[16px] text-[#10B981]">sync</span> Generar
            </button>
            <button class="btn-secondary text-xs font-bold flex items-center gap-1.5" onclick="exportMonthlyArqueo()" type="button">
              <span class="material-symbols-outlined text-[16px] text-[#10B981]">file_download</span> Exportar XLSX
            </button>
          </div>
        </div>
        <div class="overflow-x-auto rounded-xl border border-[#1E2536] shadow-inner bg-[#11151F]">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="bg-[#11151F] border-b border-[#1E2536]/60 text-[#7F8C8D] font-bold uppercase tracking-wider">
                <th class="p-3.5">Período / Día</th>
                <th class="p-3.5 text-center">Ventas</th>
                <th class="p-3.5 text-right">In-House USD</th>
                <th class="p-3.5 text-right">Online USD</th>
                <th class="p-3.5 text-right">Total USD</th>
                <th class="p-3.5 text-right">Comisión USD</th>
                <th class="p-3.5 text-right">Spiff USD</th>
                <th class="p-3.5 text-right">% Cierre</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[#1E2536]/60 text-[#D1D5DB]" id="arqueo-mensual-body"></tbody>
            <tfoot id="arqueo-mensual-foot"></tfoot>
          </table>
        </div>
      </div>

      <!-- Exportación Global -->
      <div class="card p-5 space-y-4 bg-[#11151F] border border-[#1E2536]">
        <div class="flex items-center gap-2 text-[#10B981] mb-1">
          <span class="material-symbols-outlined text-[24px]">cloud_download</span>
          <h3 class="text-base font-bold text-white">Exportación Global</h3>
        </div>
        <p class="text-xs text-[#94A3B8]">Descarga consolidado de toda la base de ventas, comisiones y arqueos de la empresa.</p>
        <div class="flex flex-col sm:flex-row gap-3 pt-1">
          <button class="btn-primary text-xs font-bold flex items-center justify-center gap-1.5" onclick="exportAllXLSX()" type="button">
            <span class="material-symbols-outlined text-[16px]">table_chart</span> Exportar Todo XLSX
          </button>
          <button class="btn-secondary text-xs font-bold flex items-center justify-center gap-1.5" onclick="exportJSON()" type="button">
            <span class="material-symbols-outlined text-[16px]">data_object</span> Exportar Todo JSON
          </button>
        </div>
      </div>

      <!-- Footer -->
      <footer class="pt-4 pb-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-[#94A3B8] border-t border-[#1E2536]/60">
        <div class="flex items-center gap-2">
          <span class="w-2.5 h-2.5 rounded-full bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.8)]"></span>
          <span class="text-[#7F8C8D] font-semibold" id="userDisplay"></span>
        </div>
        <div>Motor de liquidación comercial v4.8.2 • Confidencial</div>
      </footer>
    </main>
  `;

  initFormHandlers();
  renderHeader();
  renderConfigDependent();
}

function renderPaqueteOptions() {
  const config = store.get('config') || {};
  const paquetes = config.paquetes || [];
  return paquetes.map(p => {
    const precio = p.priceUSD ? ` ($${Number(p.priceUSD).toLocaleString('en-US')} USD)` : '';
    return `<option value="${p.key}" data-price="${p.priceUSD || ''}">${p.key}${precio}</option>`;
  }).join('');
}

function initFormHandlers() {
  const form = document.getElementById('saleForm');
  form.addEventListener('submit', handleSubmit);

  const select = document.getElementById('paqueteSelect');
  if (select) select.addEventListener('change', (e) => handlePaqueteChange(e.target));

  const monto = document.getElementById('montoInput');
  if (monto) monto.addEventListener('input', recalculateLiveForm);

  const spiff = document.querySelector('[name="spiffUSD"]');
  if (spiff) spiff.addEventListener('input', recalculateLiveForm);

  const proc = document.getElementById('procesableInput');
  if (proc) proc.addEventListener('input', recalculateLiveForm);

  const down = document.getElementById('downInput');
  if (down) down.addEventListener('input', recalculateLiveForm);

  const arqueoDate = document.getElementById('arqueoDate');
  if (arqueoDate) arqueoDate.addEventListener('change', resubscribeArqueos);

  const mensualDesde = document.getElementById('mensualDesde');
  if (mensualDesde) mensualDesde.addEventListener('change', resubscribeArqueos);

  generateContratoAuto();
  recalculateLiveForm();
}

function handlePaqueteChange(select) {
  const selectedOption = select.options[select.selectedIndex];
  const price = selectedOption.dataset.price;
  const montoInput = document.getElementById('montoInput');
  if (price && montoInput) {
    montoInput.value = price;
    montoInput.classList.add('ring-2', 'ring-primary-500');
    setTimeout(() => montoInput.classList.remove('ring-2', 'ring-primary-500'), 1000);
  }
  recalculateLiveForm();
}

function getComisionPct() {
  const config = store.get('config') || {};
  const vendedor = store.get('vendedorConfig');
  const tieneSueldo = vendedor?.tieneSueldo ?? true;

  // % definido por el Admin al crear el vendedor (tiene prioridad)
  if (vendedor && vendedor.comisionPct !== null && vendedor.comisionPct !== undefined && !Number.isNaN(Number(vendedor.comisionPct))) {
    return Number(vendedor.comisionPct);
  }

  return tieneSueldo
    ? (Number(config.comisionConSueldoPct) || 7)
    : (Number(config.comisionSinSueldoPct) || 11);
}

function recalculateLiveForm() {
  const monto = parseFloat(document.getElementById('montoInput')?.value) || 0;
  const spiff = parseFloat(document.querySelector('[name="spiffUSD"]')?.value) || 0;
  const tc = Number(store.get('config.usdRateDOP')) || 58;
  const comisionPct = getComisionPct();

  const comisionUSD = monto * comisionPct / 100;
  const totalUSD = comisionUSD + spiff;

  setText('live-monto-usd', '$' + monto.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' USD');
  setText('live-monto-dop', 'RD ' + (monto * tc).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  setText('live-comision-usd', '$' + comisionUSD.toFixed(2) + ' USD');
  setText('live-comision-dop', 'RD ' + (comisionUSD * tc).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  setText('live-spiff-usd', '$' + spiff.toFixed(2) + ' USD');
  setText('live-spiff-dop', 'RD ' + (spiff * tc).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  setText('live-total-usd', '$' + totalUSD.toFixed(2) + ' USD');
  setText('live-total-dop', 'RD ' + (totalUSD * tc).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

  pulseLiveValues();
}

/** Resalta las cifras del calculo en vivo para que se note que se actualizaron. */
function pulseLiveValues() {
  ['live-monto-usd', 'live-monto-dop', 'live-comision-usd', 'live-comision-dop',
   'live-spiff-usd', 'live-spiff-dop', 'live-total-usd', 'live-total-dop'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('animate-pulse');
    void el.offsetWidth;
    el.classList.add('animate-pulse');
  });
}

function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.innerText = value;
}

function generateContratoAuto() {
  const year = new Date().getFullYear();
  const ventas = store.get('ventas') || [];
  // El store ya viene filtrado por vendedor: cuenta solo las ventas propias
  // del año (asi el admin no arrastra la numeracion de los demás).
  const thisYearVentas = ventas.filter(v => String(v.dia).startsWith(year.toString()));
  const nextNum = thisYearVentas.length + 1;
  const input = document.getElementById('contratoAuto');
  // Con el vendedor_id delante el numero de contrato no se repite entre
  // vendedores: VH 2026 PAUL 001 / VH 2026 XAVI 001.
  const propio = getVendedorId();
  const prefijo = propio ? `VH ${year} ${propio}` : `VH ${year}`;
  if (input) input.value = `${prefijo} ${String(nextNum).padStart(3, '0')}`;
}

function setupSubscriptions() {
  const vendedorId = getVendedorId();

  if (unsubscribeVentas) unsubscribeVentas();
  if (unsubscribeArqueoDiario) unsubscribeArqueoDiario();
  if (unsubscribeArqueoMensual) unsubscribeArqueoMensual();
  if (unsubscribeGlobalConfig) unsubscribeGlobalConfig();
  if (unsubscribeVendedorConfig) unsubscribeVendedorConfig();

  // El panel de ventas es PERSONAL: cada usuario ve solo sus ventas, incluso
  // el admin. Los totales de la empresa se ven en el panel de administracion.
  unsubscribeVentas = subscribeVentas(vendedorId, false, store.get('dateRange') || {}, () => {
    renderStats();
    renderTable();
    generateContratoAuto();
  });

  unsubscribeGlobalConfig = subscribeGlobalConfig(() => {
    renderConfigDependent();
  });

  unsubscribeVendedorConfig = subscribeVendedorConfig(() => {
    renderConfigDependent();
  });

  resubscribeArqueos();
}

function resubscribeArqueos() {
  const vendedorId = getVendedorId();

  if (unsubscribeArqueoDiario) unsubscribeArqueoDiario();
  if (unsubscribeArqueoMensual) unsubscribeArqueoMensual();

  const fecha = document.getElementById('arqueoDate')?.value || today();
  const desde = document.getElementById('mensualDesde')?.value || addDays(today(), -29);

  unsubscribeArqueoDiario = subscribeArqueoDiario(vendedorId, false, fecha);
  unsubscribeArqueoMensual = subscribeArqueoMensual(vendedorId, false, desde);
}

async function handleSubmit(event) {
  event.preventDefault();
  const form = event.target;
  const btn = form.querySelector('button[type="submit"]');
  const formData = new FormData(form);

  const venta = {
    dia: formData.get('dia'),
    tourNum: 0,
    paquete: formData.get('paquete'),
    montoUSD: parseFloat(formData.get('montoUSD')),
    procesablePct: getComisionPct(),
    downPaymentPct: parseFloat(formData.get('downPaymentPct')) || 0,
    spiffUSD: parseFloat(formData.get('spiffUSD')) || 0,
    contratoAuto: formData.get('contratoAuto'),
    contratoReal: formData.get('contratoReal'),
    canal: formData.get('canal'),
    notas: formData.get('notas') || ''
  };

  const { isValid, errors } = validateSaleForm(venta);
  if (!isValid) {
    alert('Errores:\n' + Object.values(errors).join('\n'));
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Guardando...';

  try {
    const { addVenta } = await import('/src/store/data.js');
    await addVenta(venta);
    resetForm();
    btn.disabled = false;
    btn.innerHTML = '<span class="material-symbols-outlined text-[16px]">save</span> Guardar Venta';
  } catch (e) {
    console.error(e);
    alert('Error guardando venta: ' + e.message);
    btn.disabled = false;
    btn.innerHTML = '<span class="material-symbols-outlined text-[16px]">save</span> Guardar Venta';
  }
}

function resetForm() {
  const form = document.getElementById('saleForm');
  if (form) form.reset();
  const proc = document.getElementById('procesableInput');
  if (proc) proc.value = getComisionPct();
  const down = document.getElementById('downInput');
  if (down) down.value = store.get('config.defaultDownPaymentPct') || 40;
  const dia = document.querySelector('[name="dia"]');
  if (dia) dia.value = today();
  generateContratoAuto();
  recalculateLiveForm();
}

function renderHeader() {
  const userData = getCurrentUserData();
  const header = document.getElementById('header');
  if (!header) return;
  header.innerHTML = `
    <div class="max-w-[1600px] mx-auto px-4 py-3 flex items-center justify-between">
      <div class="flex items-center gap-3">
        <div class="w-8 h-8 bg-gradient-to-br from-primary-500 to-primary-700 rounded-xl flex items-center justify-center">
          <svg class="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
        </div>
        <div>
          <h1 class="text-lg font-bold">Voyage.com</h1>
          <p class="text-xs text-dark-400">Panel de Ventas - ${userData?.nombre || 'Usuario'}</p>
        </div>
      </div>
      <div class="flex items-center gap-3">
        <span class="px-2 py-1 text-xs bg-primary-500/20 text-primary-400 rounded-full">${getVendedorId() || '—'}</span>
        <button onclick="logout()" class="px-3 py-1.5 text-sm bg-danger-600 hover:bg-danger-700 rounded-lg">Salir</button>
      </div>
    </div>
  `;
  const display = document.getElementById('userDisplay');
  if (display) display.textContent = `Voyage.com • Ventas • ${userData?.nombre || ''} (${getVendedorId() || ''})`;
}

function renderConfigDependent() {
  generateContratoAuto();
  renderStats();
  recalculateLiveForm();

  const proc = document.getElementById('procesableInput');
  if (proc) proc.value = getComisionPct();
  const formula = document.getElementById('formula-label');
  if (formula) formula.textContent = `Standard ${getComisionPct()}% + Spiff`;
}

function renderStats() {
  const config = store.get('config') || {};
  const tc = Number(config.usdRateDOP) || 58;
  const ventas = store.get('ventas') || [];

  const totalUSD = ventas.reduce((s, v) => s + (v.montoUSD || 0), 0);
  const comisionUSD = ventas.reduce((s, v) => s + (v.comisionUSD || 0), 0);
  const spiffUSD = ventas.reduce((s, v) => s + (v.spiffUSD || 0), 0);
  const totalVendUSD = comisionUSD + spiffUSD;

  const inHouse = ventas.filter(v => v.canal === 'Presencial');
  const online = ventas.filter(v => v.canal !== 'Presencial');
  const inHouseUSD = inHouse.reduce((s, v) => s + (v.montoUSD || 0), 0);
  const onlineUSD = online.reduce((s, v) => s + (v.montoUSD || 0), 0);

  setText('kpi-total-usd', '$' + totalUSD.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  setText('kpi-total-dop', 'RD ' + (totalUSD * tc).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  setText('kpi-ventas-count', String(ventas.length));
  setText('kpi-tasa', tc.toFixed(2));
  setText('kpi-inhouse-usd', '$' + inHouseUSD.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  setText('kpi-inhouse-count', String(inHouse.length));
  setText('kpi-online-usd', '$' + onlineUSD.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  setText('kpi-online-count', String(online.length));
  setText('kpi-comision-usd', '$' + comisionUSD.toFixed(2));
  setText('kpi-comision-dop', 'RD ' + (comisionUSD * tc).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  setText('kpi-comision-pct', String(getComisionPct()));
  setText('kpi-spiff-usd', '$' + spiffUSD.toFixed(2));
  setText('kpi-spiff-dop', 'RD ' + (spiffUSD * tc).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  setText('kpi-total-ganancia-usd', '$' + totalVendUSD.toFixed(2));
  setText('kpi-total-ganancia-dop', 'RD ' + (totalVendUSD * tc).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
}

function renderTable() {
  const tbody = document.getElementById('sales-table-body');
  const countEl = document.getElementById('sales-count');
  const ventas = store.get('ventas') || [];
  if (!tbody) return;

  countEl.innerText = ventas.length;

  if (!ventas.length) {
    tbody.innerHTML = '<tr><td colspan="12" class="p-8 text-center text-dark-400">No hay ventas registradas</td></tr>';
    return;
  }

  const tc = Number(store.get('config.usdRateDOP')) || 58;

  tbody.innerHTML = ventas.map(v => {
    const montoUSD = Number(v.montoUSD) || 0;
    const montoDOP = Number(v.montoDOP) || (montoUSD * tc);
    const downDOP = Number(v.downPaymentDOP) || 0;
    const spiff = Number(v.spiffUSD) || 0;
    const comision = Number(v.comisionUSD) || 0;
    const totalVend = Number(v.totalVendedorUSD) || (comision + spiff);
    const dia = String(v.dia || '');

    return `
      <tr class="hover:bg-dark-800/50 transition-colors">
        <td class="p-3.5 font-bold text-white">${dia ? dia.split('-').reverse().join('/') : '—'}</td>
        <td class="p-3.5 font-bold text-white"><div class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-primary-500"></span><span>${v.paquete || '—'}</span></div></td>
        <td class="p-3.5 text-right font-bold text-white tabular-nums">$${montoUSD.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
        <td class="p-3.5 text-right font-bold text-dark-400 tabular-nums">RD ${montoDOP.toLocaleString('en-US')}</td>
        <td class="p-3.5 text-center font-bold text-white">${(Number(v.procesablePct) || 0).toFixed(1)}%</td>
        <td class="p-3.5 text-center font-bold text-white">${(Number(v.downPaymentPct) || 0).toFixed(0)}%</td>
        <td class="p-3.5 text-right font-bold text-primary-400 tabular-nums">RD ${downDOP.toLocaleString('en-US', { minimumFractionDigits: 0 })}</td>
        <td class="p-3.5 text-right font-bold text-success-400 tabular-nums">+$${spiff.toFixed(2)}</td>
        <td class="p-3.5 text-right font-bold text-success-400 tabular-nums">$${comision.toFixed(2)}</td>
        <td class="p-3.5 text-right font-black text-primary-400 tabular-nums">$${totalVend.toFixed(2)}</td>
        <td class="p-3.5 font-mono text-xs"><div class="flex flex-col"><span class="text-primary-400 font-bold">${v.contratoAuto || '—'}</span><span class="text-dark-400 font-semibold">${v.contratoReal || '—'}</span></div></td>
        <td class="p-3.5 text-center"><button class="w-7 h-7 rounded-lg bg-dark-800 border border-dark-600 text-dark-300 hover:text-red-400 hover:border-red-400/50 flex items-center justify-center transition-all mx-auto" onclick="deleteSale('${v.id}')" title="Eliminar fila" type="button"><span class="material-symbols-outlined text-[16px]">delete</span></button></td>
      </tr>
    `;
  }).join('');
}

function renderArqueoDiario() {
  const ad = store.get('arqueoDiario');
  if (!ad) return;

  const tc = Number(store.get('config.usdRateDOP')) || 58;

  setText('ad-inhouse-usd', '$' + (Number(ad.inHouseUSD) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  setText('ad-inhouse-dop', 'RD ' + ((Number(ad.inHouseUSD) || 0) * tc).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  setText('ad-online-usd', '$' + (Number(ad.onlineUSD) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  setText('ad-online-dop', 'RD ' + ((Number(ad.onlineUSD) || 0) * tc).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  setText('ad-total-usd', '$' + (Number(ad.totalUSD) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  setText('ad-total-dop', 'RD ' + (Number(ad.totalDOP) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  setText('ad-comision-usd', '$' + (Number(ad.comisionesUSD) || 0).toFixed(2));
  setText('ad-comision-dop', 'RD ' + ((Number(ad.comisionesUSD) || 0) * tc).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  setText('ad-spiff-usd', '$' + (Number(ad.spiffUSD) || 0).toFixed(2));
  setText('ad-spiff-dop', 'RD ' + ((Number(ad.spiffUSD) || 0) * tc).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  setText('ad-vendedor-usd', '$' + (Number(ad.totalVendedorUSD) || 0).toFixed(2));
  setText('ad-vendedor-dop', 'RD ' + (Number(ad.totalVendedorDOP) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  setText('ad-ventas-concretadas', String(ad.ventasConMonto ?? ad.ventasCount ?? 0));

  const toursInput = document.getElementById('input-tours');
  if (toursInput && document.activeElement !== toursInput) toursInput.value = toursPropios(ad);

  calculateClosingRate();
}

/** Tours del propio usuario (su scope). El panel es personal. */
function toursPropios(ad) {
  if (!ad) return 0;
  return Number(ad.tours ?? ad.tourNum) || 0;
}

function calculateClosingRate() {
  const ad = store.get('arqueoDiario');
  const tours = parseInt(document.getElementById('input-tours')?.value) || 0;
  const ventas = Number(ad?.ventasConMonto ?? ad?.ventasCount ?? 0) || 0;
  const rate = tours > 0 ? Math.min(100, (ventas / tours) * 100).toFixed(1) : 0;
  setText('label-closing-rate', rate + '%');
}

function renderArqueoMensual() {
  const am = store.get('arqueoMensual');
  const tbody = document.getElementById('arqueo-mensual-body');
  const tfoot = document.getElementById('arqueo-mensual-foot');
  if (!tbody || !am || !am.dias) {
    if (tbody) tbody.innerHTML = '<tr><td colspan="8" class="p-8 text-center text-dark-400">Genera un arqueo mensual para ver detalles</td></tr>';
    if (tfoot) tfoot.innerHTML = '';
    return;
  }

  const tc = Number(store.get('config.usdRateDOP')) || 58;
  const dias = Object.values(am.dias).filter(d => (d.ventasCount || 0) > 0).sort((a, b) => a.fecha.localeCompare(b.fecha));

  let tVentas = 0, tInHouse = 0, tOnline = 0, tTotal = 0, tComision = 0, tSpiff = 0, tTours = 0, tConcretadas = 0;

  tbody.innerHTML = dias.map(d => {
    const ventas = d.ventasCount || 0;
    const tours = d.tours ?? d.tourNum ?? 0;
    const cierre = d.cierrePct || 0;
    tVentas += ventas; tInHouse += d.inHouseUSD || 0; tOnline += d.onlineUSD || 0;
    tTotal += d.totalUSD || 0; tComision += d.comisionesUSD || 0; tSpiff += d.spiffUSD || 0;
    tTours += tours; tConcretadas += d.ventasConMonto || 0;

    return `
      <tr class="hover:bg-dark-800/50 transition-colors">
        <td class="p-3.5 font-bold text-white">${formatDateShortSafe(d.fecha)}</td>
        <td class="p-3.5 text-center font-bold text-primary-400">${ventas}</td>
        <td class="p-3.5 text-right font-bold text-white tabular-nums">$${(d.inHouseUSD || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
        <td class="p-3.5 text-right font-bold text-dark-400 tabular-nums">$${(d.onlineUSD || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
        <td class="p-3.5 text-right font-bold text-white tabular-nums">$${(d.totalUSD || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
        <td class="p-3.5 text-right font-bold text-success-400 tabular-nums">$${(d.comisionesUSD || 0).toFixed(2)}</td>
        <td class="p-3.5 text-right font-bold text-success-400 tabular-nums">$${(d.spiffUSD || 0).toFixed(2)}</td>
        <td class="p-3.5 text-right font-bold text-success-400 tabular-nums">${tours > 0 ? (d.ventasConMonto ?? ventas) + '/' + tours + ' = ' + cierre.toFixed(1) + '%' : '—'}</td>
      </tr>
    `;
  }).join('');

  const cierreTotal = tTours > 0 ? Math.min(100, (tConcretadas / tTours) * 100).toFixed(1) + '%' : '—';
  tfoot.innerHTML = `
    <tr class="bg-dark-800 border-t-2 border-dark-600 font-bold text-white text-sm">
      <td class="p-3.5 uppercase text-primary-400">TOTALES PERÍODO</td>
      <td class="p-3.5 text-center text-primary-400 font-bold">${tVentas}</td>
      <td class="p-3.5 text-right text-white font-bold tabular-nums">$${tInHouse.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
      <td class="p-3.5 text-right text-primary-400 font-bold tabular-nums">$${tOnline.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
      <td class="p-3.5 text-right text-white font-extrabold tabular-nums">$${tTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
      <td class="p-3.5 text-right text-success-400 font-bold tabular-nums">$${tComision.toFixed(2)}</td>
      <td class="p-3.5 text-right text-success-400 font-bold tabular-nums">$${tSpiff.toFixed(2)}</td>
      <td class="p-3.5 text-right text-success-400 font-bold tabular-nums">${cierreTotal}</td>
    </tr>
  `;
}

function formatDateShortSafe(fecha) {
  if (!fecha) return '—';
  const parts = String(fecha).split('-');
  if (parts.length !== 3) return fecha;
  const meses = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const m = parseInt(parts[1], 10) - 1;
  return `${parts[2]} ${meses[m] || parts[1]} ${parts[0]}`;
}

async function generateDailyArqueo() {
  const fecha = document.getElementById('arqueoDate')?.value || today();
  try {
    await enqueueArqueo(() => generateArqueoDiario(fecha, getVendedorId(), false));
  } catch (e) {
    console.error(e);
    alert('Error generando arqueo: ' + e.message);
  }
}

async function generateMonthlyArqueo() {
  const desde = document.getElementById('mensualDesde')?.value;
  const hasta = document.getElementById('mensualHasta')?.value;
  if (!desde || !hasta) return alert('Selecciona rango de fechas');
  try {
    await enqueueArqueo(() => generateArqueoMensual(desde, getVendedorId(), false));
  } catch (e) {
    console.error(e);
    alert('Error generando arqueo mensual: ' + e.message);
  }
}

/** Confirma al usuario que el archivo salio. */
function avisarDescarga(archivo) {
  if (!archivo) return;
  alert('Listo: se descargó ' + archivo);
}

async function exportDailyArqueo() {
  const fecha = document.getElementById('arqueoDate')?.value || today();
  try {
    // Se asegura el arqueo del dia (con los tours guardados) antes de exportar.
    await enqueueArqueo(() => generateArqueoDiario(fecha, getVendedorId(), false));
    const ad = store.get('arqueoDiario');
    if (!ad) return alert('No hay arqueo para exportar');
    avisarDescarga(exportToXLSX({ arqueoDiario: ad }, `arqueo_diario_${getVendedorId()}_${ad.fecha}`));
  } catch (e) {
    console.error(e);
    alert('Error al exportar: ' + e.message);
  }
}

async function exportMonthlyArqueo() {
  const desde = document.getElementById('mensualDesde')?.value || addDays(today(), -29);
  try {
    await enqueueArqueo(() => generateArqueoMensual(desde, getVendedorId(), false));
    const am = store.get('arqueoMensual');
    if (!am) return alert('No hay arqueo mensual para exportar');
    avisarDescarga(exportToXLSX({ arqueoMensual: am }, `arqueo_mensual_${getVendedorId()}_${am.fechaInicio}`));
  } catch (e) {
    console.error(e);
    alert('Error al exportar: ' + e.message);
  }
}

async function exportAllXLSX() {
  const fecha = document.getElementById('arqueoDate')?.value || today();
  const desde = document.getElementById('mensualDesde')?.value || addDays(today(), -29);
  try {
    // Diario y mensual siempre se generan: el archivo sale completo.
    await enqueueArqueo(async () => {
      await generateArqueoDiario(fecha, getVendedorId(), false);
      await generateArqueoMensual(desde, getVendedorId(), false);
    });
    avisarDescarga(exportToXLSX({
      ventas: store.get('ventas'),
      arqueoDiario: store.get('arqueoDiario'),
      arqueoMensual: store.get('arqueoMensual'),
      config: store.get('config')
    }, `voyage_completo_${getVendedorId()}`));
  } catch (e) {
    console.error(e);
    alert('Error al exportar: ' + e.message);
  }
}

function exportJSON() {
  const data = {
    exportDate: new Date().toISOString(),
    vendedor: getVendedorNombre(),
    vendedorId: getVendedorId(),
    ventas: store.get('ventas'),
    arqueoDiario: store.get('arqueoDiario'),
    arqueoMensual: store.get('arqueoMensual'),
    config: store.get('config')
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `voyage_backup_${getVendedorId()}_${today()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

async function deleteSale(id) {
  if (!confirm('¿Eliminar esta venta?')) return;
  try {
    const { deleteVenta } = await import('/src/store/data.js');
    await deleteVenta(id);
    store.set('ventas', (store.get('ventas') || []).filter(v => v.id !== id));
  } catch (e) {
    console.error(e);
    alert('Error eliminando: ' + e.message);
  }
}

async function logout() {
  const { logout } = await import('/src/auth.js');
  await logout();
  window.location.href = '/index.html';
}

async function onToursChange() {
  const tours = parseInt(document.getElementById('input-tours')?.value) || 0;
  const ad = store.get('arqueoDiario');
  const fecha = ad?.fecha || document.getElementById('arqueoDate')?.value || today();
  // Cada quien registra en su propio scope (igual que sus ventas).
  const scope = getVendedorId() || 'global';
  await enqueueArqueo(async () => {
    await updateArqueoTours(scope, fecha, tours);
    // Se recalcula el arqueo del dia (el total empresa) y el mensual (% cierre).
    await generateArqueoDiario(fecha, getVendedorId(), false);
    const desde = document.getElementById('mensualDesde')?.value || addDays(today(), -29);
    await generateArqueoMensual(desde, getVendedorId(), false);
  });
}

window.handleSubmit = handleSubmit;
window.resetForm = resetForm;
window.handlePaqueteChange = handlePaqueteChange;
window.generateDailyArqueo = generateDailyArqueo;
window.generateMonthlyArqueo = generateMonthlyArqueo;
window.exportDailyArqueo = exportDailyArqueo;
window.exportMonthlyArqueo = exportMonthlyArqueo;
window.exportAllXLSX = exportAllXLSX;
window.exportJSON = exportJSON;
window.deleteSale = deleteSale;
window.logout = logout;
window.calculateClosingRate = calculateClosingRate;
window.onToursChange = onToursChange;

document.addEventListener('DOMContentLoaded', initVentasApp);
