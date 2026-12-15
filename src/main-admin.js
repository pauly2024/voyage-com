// Admin App - Main component for administrador panel
import { store } from '/src/store/state.js';
import { initAuth, getCurrentUserData, isAdmin, getVendedorId, logout, getAllVendedores, createVendedor, updateVendedor, deactivateVendedor, subscribeToVendedores, changeVendedorRole } from '/src/auth.js';
import { subscribeArqueoGlobal, generateArqueoGlobal, generateArqueoMensual, subscribeVentas, fetchGlobalConfig, subscribeGlobalConfig } from '/src/store/data.js';
import { fmtUSD, fmtDOP, fmtPct } from '/src/utils/currency.js';
import { formatDate, today, addDays } from '/src/utils/date.js';
import { exportToXLSX } from '/src/utils/exportXLSX.js';
import { validateVendedorForm, validateConfigForm } from '/src/utils/validators.js';
import { renderLogin, renderAccessDenied, renderSetupError } from '/src/login.js';
import { mailAUsuario } from '/src/utils/usuario.js';

let unsubscribeVendedores = null;
let unsubscribeArqueoGlobal = null;
let unsubscribeVentas = null;
let unsubscribeGlobalConfig = null;
let activeTab = 'dashboard';
// El formulario de config marca 'dirty' mientras el admin edita, para que un
// refresco en background (realtime) no pise lo que esta escribiendo.
let configFormDirty = false;

export async function initAdminApp() {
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
  if (!isAdmin()) {
    renderAccessDenied();
    return;
  }

  try {
    await fetchGlobalConfig();
  } catch (e) {
    console.warn('No se pudo cargar la config global:', e);
  }

  render();
  setupTabNavigation();
  setupSubscriptions();
  renderTabs();
}

function render() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <header class="bg-dark-950 border-b border-dark-700 sticky top-0 z-50" id="header"></header>

    <main class="p-4 sm:p-6 lg:p-8 flex flex-col gap-6 w-full max-w-[1600px] mx-auto">

      <!-- Admin Context Bar (Centrada) -->
      <div class="flex flex-col items-center justify-center text-center gap-3 card p-6">
        <div class="w-12 h-12 rounded-xl bg-primary-500/20 border border-primary-500/40 flex items-center justify-center text-primary-400 shadow-[0_0_15px_rgba(56,189,248,0.25)]">
          <span class="material-symbols-outlined text-[28px]">admin_panel_settings</span>
        </div>
        <div class="flex flex-col items-center gap-1.5">
          <div class="flex items-center justify-center gap-2 flex-wrap">
            <span class="text-lg font-bold text-white tracking-tight">Panel de Administración</span>
            <span class="px-2.5 py-0.5 rounded-full bg-success-500/20 border border-success-500/40 text-success-400 text-xs uppercase tracking-wider font-bold shadow-[0_0_10px_rgba(74,222,128,0.2)]">Acceso Directo Admin</span>
          </div>
          <span class="text-sm text-dark-300 font-medium">Administrador: <strong class="text-primary-400 font-bold">Paul Valerio Naar</strong> • Rol: Superadmin • Todos los vendedores</span>
        </div>
        <div class="mt-1 flex items-center gap-2">
          <span class="text-xs px-3.5 py-1.5 rounded-lg bg-dark-800 border border-dark-600 text-dark-200 font-medium shadow-inner">Q3 2026. Semana 37</span>
          <a href="index.html" class="text-xs px-3.5 py-1.5 rounded-lg bg-primary-500/20 border border-primary-500/40 text-primary-400 font-bold uppercase tracking-wider shadow-[0_0_10px_rgba(56,189,248,0.2)] hover:bg-primary-500/30">Panel de Ventas</a>
        </div>
      </div>

      <!-- Navigation Tabs Bar -->
      <div class="flex items-center justify-center gap-6 overflow-x-auto border-b border-dark-700 pb-3">
        <button data-tab="dashboard" class="tab-active flex items-center gap-2 pb-2 text-sm font-semibold"><span class="material-symbols-outlined text-[18px]">dashboard</span> Dashboard Global</button>
        <button data-tab="vendedores" class="tab-inactive flex items-center gap-2 pb-2 text-sm font-medium"><span class="material-symbols-outlined text-[18px]">badge</span> Vendedores</button>
        <button data-tab="arqueo" class="tab-inactive flex items-center gap-2 pb-2 text-sm font-medium"><span class="material-symbols-outlined text-[18px]">account_balance_wallet</span> Arqueo Global</button>
        <button data-tab="metas" class="tab-inactive flex items-center gap-2 pb-2 text-sm font-medium"><span class="material-symbols-outlined text-[18px]">analytics</span> Metas</button>
        <button data-tab="config" class="tab-inactive flex items-center gap-2 pb-2 text-sm font-medium"><span class="material-symbols-outlined text-[18px]">settings</span> Config Global</button>
      </div>

      <!-- Tab Panels -->
      <div id="tab-dashboard"></div>
      <div id="tab-vendedores" class="hidden"></div>
      <div id="tab-arqueo" class="hidden"></div>
      <div id="tab-metas" class="hidden"></div>
      <div id="tab-config" class="hidden"></div>
    </main>

    <!-- Modales (fuera de los contenedores re-renderizados) -->
    <!-- Modal Vendedor -->
    <div id="vendedorModal" class="fixed inset-0 bg-black/50 hidden items-center justify-center z-50 p-4">
      <div class="card w-full max-w-md max-h-[90vh] overflow-y-auto">
        <div class="p-5 border-b border-dark-700 flex justify-between items-center">
          <h3 class="text-base font-bold text-white" id="modalTitle">Nuevo Vendedor</h3>
          <button onclick="closeVendedorModal()" class="text-dark-400 hover:text-white text-2xl leading-none" type="button">&times;</button>
        </div>
        <form id="vendedorForm" class="p-5 space-y-3" onsubmit="return saveVendedor(event)">
          <input type="hidden" name="uid" id="vendedorUid">
          <div>
            <label class="block text-xs text-dark-300 font-bold uppercase tracking-wider mb-1">ID Vendedor</label>
            <input type="text" name="vendedorId" readonly class="input-dark cursor-not-allowed" id="vendedorIdInput">
          </div>
          <div>
            <label class="block text-xs text-dark-300 font-bold uppercase tracking-wider mb-1">Nombre *</label>
            <input type="text" name="nombre" required class="input-dark" placeholder="Juan Pérez">
          </div>
          <div>
            <label class="block text-xs text-dark-300 font-bold uppercase tracking-wider mb-1">Usuario *</label>
            <input type="text" name="usuario" required autocomplete="off" class="input-dark" placeholder="juan.perez">
            <span class="text-[10px] text-dark-400 font-medium">Con este usuario entra el vendedor (sin correo electronico)</span>
          </div>
          <div id="passwordField">
            <label class="block text-xs text-dark-300 font-bold uppercase tracking-wider mb-1">Contraseña *</label>
            <input type="text" name="password" required class="input-dark" placeholder="Mínimo 6 caracteres">
            <span class="text-[10px] text-dark-400 font-medium">Tu le pones la contraseña y se la comunicas al vendedor</span>
          </div>
          <div class="flex items-center gap-3">
            <input type="checkbox" name="tieneSueldo" id="tieneSueldo" class="w-4 h-4 accent-primary-500" onchange="toggleSueldoField()">
            <label for="tieneSueldo" class="text-sm">Tiene sueldo</label>
          </div>
          <div id="sueldoField" class="hidden space-y-3">
            <div>
              <label class="block text-xs text-dark-300 font-bold uppercase tracking-wider mb-1">Sueldo Mensual DOP *</label>
              <input type="number" name="sueldoMensualDOP" step="100" min="0" class="input-dark tabular-nums" value="22000">
              <span class="text-[10px] text-dark-400 font-medium">Mensual, pagado en dos quincenas (días 15 y 30)</span>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs text-dark-300 font-bold uppercase tracking-wider mb-1">% Procesable</label>
                <input type="number" name="comisionPct" step="0.5" min="0" max="100" class="input-dark tabular-nums" id="vendedorComisionPct" value="7">
              </div>
              <div>
                <label class="block text-xs text-dark-300 font-bold uppercase tracking-wider mb-1">Meta Mensual USD *</label>
                <input type="number" name="metaMensualUSD" step="1" min="0" required class="input-dark tabular-nums" value="10000">
              </div>
            </div>
          </div>
          <div class="flex gap-3 pt-3 border-t border-dark-700">
            <button type="submit" class="btn-primary flex-1 py-2 text-xs font-bold">Guardar</button>
            <button type="button" onclick="closeVendedorModal()" class="btn-secondary flex-1 py-2 text-xs font-bold">Cancelar</button>
          </div>
        </form>
      </div>
    </div>

    <!-- Modal Metas -->
    <div id="metasModal" class="fixed inset-0 bg-black/50 hidden items-center justify-center z-50 p-4">
      <div class="card w-full max-w-md max-h-[90vh] overflow-y-auto">
        <div class="p-5 border-b border-dark-700 flex justify-between items-center">
          <h3 class="text-base font-bold text-white">Actualizar Metas</h3>
          <button onclick="closeMetasModal()" class="text-dark-400 hover:text-white text-2xl leading-none" type="button">&times;</button>
        </div>
        <form id="metasForm" class="p-5 space-y-3" onsubmit="return saveMetas(event)">
          <input type="hidden" name="uid" id="metaUid">
          <div id="metasFields"></div>
          <div class="flex gap-3 pt-3 border-t border-dark-700">
            <button type="submit" class="btn-primary flex-1 py-2 text-xs font-bold">Guardar</button>
            <button type="button" onclick="closeMetasModal()" class="btn-secondary flex-1 py-2 text-xs font-bold">Cancelar</button>
          </div>
        </form>
      </div>
    </div>


    <footer class="pt-4 pb-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-dark-400 text-xs border-t border-dark-700">
      <div class="flex items-center gap-2">
        <span class="w-2.5 h-2.5 rounded-full bg-success-400 shadow-[0_0_8px_rgba(74,222,128,0.8)]"></span>
        <span class="text-dark-200 font-semibold">Voyage • Administración • Paul Valerio Naar (Superadmin)</span>
      </div>
      <div>Motor de liquidación comercial v4.8.2 • Confidencial</div>
    </footer>
  `;

  renderHeader();
  renderDashboard();
  renderVendedores();
  renderArqueoGlobal();
  renderArqueoGlobalDia();
  renderArqueoGlobalResumen();
  renderMetas();
  renderConfig();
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
          <h1 class="text-lg font-bold">Voyage.com <span class="text-primary-400 text-sm font-normal">Admin</span></h1>
          <p class="text-xs text-dark-400">Paul Valerio Naar • Administrador</p>
        </div>
      </div>
      <div class="flex items-center gap-4">
        <span class="px-2 py-1 text-xs bg-primary-500/20 text-primary-400 rounded-full">MODO ADMIN</span>
        <a href="index.html" class="px-3 py-1.5 text-xs bg-dark-800 border border-dark-600 text-primary-400 font-bold uppercase tracking-wider hover:border-primary-400 rounded-lg">Ver como Vendedor</a>
        <button onclick="logout()" class="px-3 py-1.5 text-xs bg-danger-600 hover:bg-danger-700 text-white font-bold uppercase tracking-wider rounded-lg">Salir</button>
      </div>
    </div>
  `;
}

function setupTabNavigation() {
  document.querySelectorAll('[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      document.querySelectorAll('[data-tab]').forEach(b => {
        b.classList.remove('tab-active');
        b.classList.add('tab-inactive');
      });
      btn.classList.remove('tab-inactive');
      btn.classList.add('tab-active');
      renderTabs();
    });
  });
}

function renderTabs() {
  const panels = ['dashboard', 'vendedores', 'arqueo', 'metas', 'config'];
  panels.forEach(p => {
    const el = document.getElementById('tab-' + p);
    if (el) el.classList.toggle('hidden', p !== activeTab);
  });
}

// ===================== DASHBOARD =====================
function renderDashboard() {
  const container = document.getElementById('tab-dashboard');
  const vendedores = store.get('vendedores') || [];
  const ventas = store.get('ventas') || [];
  const config = store.get('config') || {};
  const tc = Number(config.usdRateDOP) || 58;

  const totalVentasUSD = ventas.reduce((s, v) => s + (v.montoUSD || 0), 0);
  const totalComisionesUSD = ventas.reduce((s, v) => s + (v.comisionUSD || 0), 0);
  const totalSpiffUSD = ventas.reduce((s, v) => s + (v.spiffUSD || 0), 0);
  const totalVendedorUSD = totalComisionesUSD + totalSpiffUSD;
  const totalDownPaymentDOP = ventas.reduce((s, v) => s + (v.downPaymentDOP || 0), 0);

  const hoy = today();
  const ventasHoy = ventas.filter(v => v.dia === hoy);
  const ventasHoyUSD = ventasHoy.reduce((s, v) => s + (v.montoUSD || 0), 0);

  const meta = Number(config.monthlyTargetUSD) || 100000;
  const progreso = meta > 0 ? (totalVentasUSD / meta) * 100 : 0;

  container.innerHTML = `
    <!-- 5 KPI Cards (Comisión y Spiff separados) -->
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
      <!-- 1. Ventas Totales USD -->
      <div class="card p-4 flex flex-col justify-between">
        <div class="flex items-center justify-between mb-2">
          <span class="text-xs text-dark-300 font-bold uppercase tracking-wider">Ventas Totales USD</span>
          <span class="w-7 h-7 rounded-lg flex items-center justify-center bg-primary-500/20 border border-primary-500/40 text-primary-400 shadow-[0_0_10px_rgba(56,189,248,0.2)]"><span class="material-symbols-outlined text-[16px]">attach_money</span></span>
        </div>
        <div class="flex flex-col">
          <span class="text-2xl font-extrabold text-white tracking-tight tabular-nums">${fmtUSD(totalVentasUSD, { minimumFractionDigits: 2 })}</span>
          <span class="text-success-400 text-xs flex items-center font-bold mt-1.5"><span class="material-symbols-outlined text-[14px]">trending_up</span> ${progreso.toFixed(1)}% vs meta</span>
        </div>
      </div>

      <!-- 2. Ventas Totales DOP -->
      <div class="card p-4 flex flex-col justify-between">
        <div class="flex items-center justify-between mb-2">
          <span class="text-xs text-dark-300 font-bold uppercase tracking-wider">Ventas Totales DOP</span>
          <span class="w-7 h-7 rounded-lg flex items-center justify-center bg-success-500/20 border border-success-500/40 text-success-400 shadow-[0_0_10px_rgba(74,222,128,0.2)]"><span class="material-symbols-outlined text-[16px]">currency_exchange</span></span>
        </div>
        <div class="flex flex-col">
          <span class="text-2xl font-extrabold text-white tracking-tight tabular-nums">RD ${(totalVentasUSD * tc).toLocaleString('en-US')}</span>
          <span class="text-dark-300 text-xs font-semibold mt-1.5">Tasa Base @ ${tc.toFixed(2)}</span>
        </div>
      </div>

      <!-- 3. Vendedores Activos -->
      <div class="card p-4 flex flex-col justify-between">
        <div class="flex items-center justify-between mb-2">
          <span class="text-xs text-dark-300 font-bold uppercase tracking-wider">Vendedores Activos</span>
          <span class="w-7 h-7 rounded-lg flex items-center justify-center bg-primary-500/20 border border-primary-500/40 text-primary-400 shadow-[0_0_10px_rgba(56,189,248,0.2)]"><span class="material-symbols-outlined text-[16px]">people</span></span>
        </div>
        <div class="flex flex-col">
          <span class="text-2xl font-extrabold text-white tracking-tight tabular-nums">${vendedores.filter(v => v.activo).length} <span class="text-sm font-normal text-dark-400">/ ${vendedores.length}</span></span>
          <span class="text-dark-300 text-xs font-semibold mt-1.5">${ventasHoy.length} transacciones hoy</span>
        </div>
      </div>

      <!-- 4. Comisiones Brutas (Separado de Spiff) -->
      <div class="card p-4 flex flex-col justify-between">
        <div class="flex items-center justify-between mb-2">
          <span class="text-xs text-dark-300 font-bold uppercase tracking-wider">Comisiones Brutas</span>
          <span class="w-7 h-7 rounded-lg flex items-center justify-center bg-warning-500/20 border border-warning-500/40 text-warning-400 shadow-[0_0_10px_rgba(251,191,36,0.2)]"><span class="material-symbols-outlined text-[16px]">stars</span></span>
        </div>
        <div class="flex flex-col">
          <span class="text-2xl font-extrabold text-warning-400 tracking-tight tabular-nums">${fmtUSD(totalComisionesUSD, { minimumFractionDigits: 2 })}</span>
          <span class="text-sm font-bold text-success-400 tracking-tight tabular-nums mt-1">RD ${(totalComisionesUSD * tc).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          <span class="text-dark-300 text-xs font-semibold mt-1.5">Solo comisiones base</span>
        </div>
      </div>

      <!-- 5. Spiff (Casilla independiente) -->
      <div class="card p-4 flex flex-col justify-between">
        <div class="flex items-center justify-between mb-2">
          <span class="text-xs text-dark-300 font-bold uppercase tracking-wider">Spiff (Incentivos)</span>
          <span class="w-7 h-7 rounded-lg flex items-center justify-center bg-success-500/20 border border-success-500/40 text-success-400 shadow-[0_0_10px_rgba(74,222,128,0.2)]"><span class="material-symbols-outlined text-[16px]">bolt</span></span>
        </div>
        <div class="flex flex-col">
          <span class="text-2xl font-extrabold text-success-400 tracking-tight tabular-nums">${fmtUSD(totalSpiffUSD, { minimumFractionDigits: 2 })}</span>
          <span class="text-sm font-bold text-success-400 tracking-tight tabular-nums mt-1">RD ${(totalSpiffUSD * tc).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          <span class="text-dark-300 text-xs font-semibold mt-1.5">Incentivos por venta</span>
        </div>
      </div>
    </div>

    <!-- 1. Resumen Empresa (Mes Actual) -->
    <div class="card p-5 space-y-4 mt-6">
      <div class="flex items-center justify-between border-b border-dark-700 pb-3">
        <div class="flex items-center gap-2">
          <span class="material-symbols-outlined text-primary-400 text-[22px]">corporate_fare</span>
          <h2 class="text-base font-bold text-white">Resumen Empresa (Mes Actual)</h2>
        </div>
        <span class="text-xs px-2.5 py-1 rounded bg-dark-800 text-dark-200 font-bold border border-dark-600">T/C: 1 USD = ${tc.toFixed(2)} DOP</span>
      </div>

      <div class="bg-dark-800 border border-dark-600 rounded-xl p-3">
        <button class="w-full flex items-center justify-between gap-2 text-left" onclick="toggleMetaPanel()" type="button" aria-expanded="false" id="metaPanelToggle">
          <span class="flex items-center gap-2">
            <span class="text-xs text-dark-300 font-bold uppercase tracking-wider">Meta Mensual Voyage</span>
            <span id="metaPanelValue" class="text-xs text-white font-bold tabular-nums">${fmtUSD(meta, { minimumFractionDigits: 2 })} USD</span>
          </span>
          <span class="flex items-center gap-2">
            <span id="metaPanelPct" class="text-xs text-success-400 font-bold tabular-nums">${progreso.toFixed(1)}%</span>
            <span class="material-symbols-outlined text-dark-300 text-[18px]" id="metaPanelIcon">expand_more</span>
          </span>
        </button>
        <div id="metaPanelBody" class="hidden mt-3">
          <div class="w-full h-2 rounded-full bg-dark-900 overflow-hidden relative border border-dark-600 shadow-inner">
            <div class="h-full bg-primary-500 rounded-full" style="width: ${Math.min(100, progreso)}%"></div>
          </div>
          <div class="flex justify-between items-center mt-2 text-xs text-dark-300 font-semibold">
            <span>0 USD</span>
            <span class="text-white font-bold">${(meta / 1000).toFixed(0)}k Meta</span>
            <span class="text-success-400 font-extrabold">${(totalVentasUSD / 1000).toFixed(1)}k Cierre Real</span>
          </div>
          <p class="text-[10px] text-dark-400 font-medium mt-2">La meta mensual global se edita en Config Global.</p>
        </div>
      </div>

      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
        <div class="bg-dark-800 border border-dark-600 rounded-xl p-3 flex justify-between items-center">
          <div class="flex flex-col">
            <span class="text-xs text-dark-300 font-semibold uppercase">Total Ventas USD</span>
            <span class="text-sm font-bold text-white tabular-nums">${fmtUSD(totalVentasUSD, { minimumFractionDigits: 2 })}</span>
          </div>
          <span class="material-symbols-outlined text-primary-400 text-[22px]">attach_money</span>
        </div>
        <div class="bg-dark-800 border border-dark-600 rounded-xl p-3 flex justify-between items-center">
          <div class="flex flex-col">
            <span class="text-xs text-dark-300 font-semibold uppercase">Total Ventas DOP (@ ${tc.toFixed(2)})</span>
            <span class="text-sm font-bold text-white font-mono tabular-nums">RD ${(totalVentasUSD * tc).toLocaleString('en-US')}</span>
          </div>
          <span class="material-symbols-outlined text-primary-400 text-[22px]">currency_exchange</span>
        </div>
        <div class="bg-dark-800 border border-dark-600 rounded-xl p-3 flex justify-between items-center">
          <div class="flex flex-col">
            <span class="text-xs text-dark-300 font-semibold uppercase">Comisiones + Spiff</span>
            <span class="text-sm font-bold text-warning-400 font-mono tabular-nums">${fmtUSD(totalVendedorUSD, { minimumFractionDigits: 2 })} USD</span>
            <span class="text-xs font-bold text-success-400 font-mono tabular-nums">RD ${(totalVendedorUSD * tc).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
          <span class="material-symbols-outlined text-warning-400 text-[22px]">stars</span>
        </div>
        <div class="bg-dark-800 border border-dark-600 rounded-xl p-3 flex justify-between items-center">
          <div class="flex flex-col">
            <span class="text-xs text-dark-300 font-semibold uppercase">Efectivo Esperado (Down)</span>
            <span class="text-sm font-bold text-white font-mono tabular-nums">RD ${totalDownPaymentDOP.toLocaleString('en-US')}</span>
          </div>
          <span class="material-symbols-outlined text-success-400 text-[22px]">savings</span>
        </div>
      </div>

      <div class="flex items-center justify-between text-xs text-dark-300 border-t border-dark-700 pt-3">
        <span class="font-medium">Auditoría de Balance: En regla con política de caja</span>
        <span class="text-success-400 flex items-center gap-1.5 font-bold"><span class="w-2 h-2 rounded-full bg-success-400"></span> Margen Operativo Óptimo</span>
      </div>
    </div>
    <!-- 2. Top Vendedores del Mes -->
    <div class="card p-5 space-y-4 mt-6">
      <div class="flex items-center justify-between border-b border-dark-700 pb-3">
        <h3 class="text-base font-bold text-white flex items-center gap-2">
          <span class="material-symbols-outlined text-warning-400 text-[20px]">trophy</span> Top Vendedores del Mes
        </h3>
        <span class="text-[10px] font-bold text-dark-400">RANKING POR USD</span>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        ${calculateTopVendedores(ventas, vendedores, config).map((v, i) => `
          <div class="bg-dark-800 border border-dark-600 rounded-xl p-3.5 flex items-center justify-between">
            <div class="flex items-center gap-2.5">
              <span class="w-7 h-7 rounded-lg ${i === 0 ? 'bg-primary-500/20 border border-primary-500/40 text-primary-400' : 'bg-dark-700 border border-dark-600 text-dark-200'} font-black text-xs flex items-center justify-center">${i + 1}</span>
              <div>
                <div class="text-xs font-bold text-white">${v.nombre} <span class="text-[10px] text-primary-400 font-mono">${v.vendedorId}</span></div>
                <div class="text-[10px] text-dark-300">${v.tieneSueldo ? 'Con sueldo' : 'Sin sueldo'} • ${getVendedorComisionPct(v)}% • ${v.count} ventas</div>
              </div>
            </div>
            <div class="text-right">
              <div class="text-xs font-black text-primary-400 tabular-nums">${fmtUSD(v.totalUSD)} USD</div>
              <div class="text-[10px] text-success-400 font-bold">${fmtPct(v.progreso)} meta</div>
            </div>
          </div>
        `).join('') || '<p class="text-xs text-dark-400 text-center py-4">Sin ventas registradas</p>'}
      </div>

      <div class="bg-dark-800 border border-dark-600 rounded-xl p-3 flex items-center justify-between text-xs">
        <span class="text-dark-300 font-semibold">Top ${Math.min(4, calculateTopVendedores(ventas, vendedores, config).length)} generan la mayor parte del total facturado</span>
        <button class="text-primary-400 font-bold hover:underline flex items-center gap-1" onclick="switchTab('vendedores')" type="button">Ver tabla completa <span class="material-symbols-outlined text-[16px]">arrow_forward</span></button>
      </div>
    </div>

  `;
}

function calculateTopVendedores(ventas, vendedores, config) {
  const stats = {};
  ventas.forEach(v => {
    if (!stats[v.vendedorId]) stats[v.vendedorId] = { totalUSD: 0, count: 0 };
    stats[v.vendedorId].totalUSD += v.montoUSD || 0;
    stats[v.vendedorId].count++;
  });

  return vendedores
    .filter(v => v.activo && stats[v.vendedorId]?.count > 0)
    .map(v => {
      const s = stats[v.vendedorId] || { totalUSD: 0, count: 0 };
      const meta = v.metaMensualUSD || 0;
      return {
        ...v,
        totalUSD: s.totalUSD,
        count: s.count,
        progreso: meta > 0 ? (s.totalUSD / meta) * 100 : 0
      };
    })
    .sort((a, b) => b.totalUSD - a.totalUSD)
    .slice(0, 10);
}

// ===================== VENDEDORES =====================
function renderVendedores() {
  const container = document.getElementById('tab-vendedores');
  const vendedores = store.get('vendedores') || [];

  container.innerHTML = `
    <div class="card p-5 space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-dark-700 pb-4">
        <div class="flex items-center gap-2">
          <div class="w-8 h-8 rounded-lg bg-primary-500/20 border border-primary-500/40 flex items-center justify-center text-primary-400"><span class="material-symbols-outlined text-[20px]">group</span></div>
          <div>
            <h2 class="text-base font-bold text-white">Gestión de Vendedores</h2>
            <span class="text-xs text-dark-300 font-medium">Listado directo de personal comercial y esquemas de liquidación</span>
          </div>
        </div>
        <button class="btn-primary text-xs font-bold flex items-center gap-1.5 shadow-[0_0_12px_rgba(14,165,233,0.3)]" onclick="openVendedorModal()" type="button"><span class="material-symbols-outlined text-[16px]">person_add</span> + Nuevo Vendedor</button>
      </div>

      <div class="overflow-x-auto rounded-xl border border-dark-600 shadow-inner bg-dark-900">
        <table class="w-full text-left border-collapse text-xs">
          <thead>
            <tr class="bg-dark-800 border-b border-dark-600 text-dark-300 font-bold uppercase tracking-wider">
              <th class="p-3.5">ID</th>
              <th class="p-3.5">Nombre &amp; Contacto</th>
              <th class="p-3.5">Rol</th>
              <th class="p-3.5">Comisión</th>
              <th class="p-3.5 text-right">Meta USD</th>
              <th class="p-3.5 text-right">Ventas #</th>
              <th class="p-3.5 text-center">Estado</th>
              <th class="p-3.5 text-center">Acciones</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-dark-700/60 text-dark-200">
            ${vendedores.map(v => `
              <tr class="hover:bg-dark-800/50 transition-colors" data-id="${v.uid}">
                <td class="p-3.5 font-mono text-primary-400 font-bold">${v.vendedorId}</td>
            <td class="p-3.5">
              <span class="font-bold text-white block">${v.nombre}</span>
              <span class="text-[11px] text-dark-400 font-normal font-mono">${v.usuario || mailAUsuario(v.email)}</span>
            </td>
                <td class="p-3.5 text-white">${v.role === 'admin' ? 'Admin' : 'Vendedor'}</td>
                <td class="p-3.5"><span class="px-2 py-0.5 rounded bg-dark-800 font-mono font-bold border ${v.tieneSueldo ? 'border-primary-500/40 text-primary-400' : 'border-secondary-400/40 text-secondary'}">${getVendedorComisionPct(v)}%</span></td>
                <td class="p-3.5 text-right font-mono text-white font-semibold tabular-nums">${fmtUSD(v.metaMensualUSD || 0)}</td>
                <td class="p-3.5 text-right font-mono tabular-nums">${getVentasCount(v.vendedorId)}</td>
                <td class="p-3.5 text-center"><span class="px-2.5 py-1 rounded-md text-[10px] font-black ${v.activo ? 'bg-success-500/20 text-success-400 border border-success-500/40' : 'bg-dark-800 border border-dark-600 text-dark-400'}">${v.activo ? 'ACTIVO' : 'INACTIVO'}</span></td>
<td class="p-3.5 text-center">
                  <div class="flex items-center justify-center gap-1.5">
                    <button class="w-7 h-7 rounded-lg bg-dark-800 border border-dark-600 text-dark-300 hover:text-white hover:border-primary-400 flex items-center justify-center transition-all mx-auto" onclick="editVendedor('${v.uid}')" title="Editar" type="button"><span class="material-symbols-outlined text-[15px]">edit</span></button>
                    ${v.vendedorId === 'PAUL' ? `<button class="w-7 h-7 rounded-lg bg-dark-800 border border-dark-600 text-dark-300 hover:text-white hover:border-primary-400 flex items-center justify-center transition-all mx-auto" onclick="changeVendedorRole('${v.uid}', 'admin')" title="Cambiar a Admin" type="button"><span class="material-symbols-outlined text-[15px]">toggle_on</span></button>` : ''}
                    <button class="w-7 h-7 rounded-lg bg-dark-800 border border-dark-600 text-dark-300 hover:text-white hover:border-primary-400 flex items-center justify-center transition-all mx-auto" onclick="toggleVendedor('${v.uid}', ${v.activo})" title="${v.activo ? 'Desactivar' : 'Activar'}" type="button"><span class="material-symbols-outlined text-[15px]">${v.activo ? 'toggle_off' : 'toggle_on'}</span></button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <div class="flex items-center justify-between text-xs text-dark-300 border-t border-dark-700 pt-3">
        <span class="font-medium text-white">Mostrando ${vendedores.length} de ${vendedores.length} vendedores registrados</span>
        <div class="flex items-center gap-2">
          <button class="p-1.5 rounded bg-dark-800 text-white hover:bg-dark-700 border border-dark-600" type="button"><span class="material-symbols-outlined text-[16px]">chevron_left</span></button>
          <span class="px-2 text-white font-bold">Página 1 de 1</span>
          <button class="p-1.5 rounded bg-dark-800 text-white hover:bg-dark-700 border border-dark-600" type="button"><span class="material-symbols-outlined text-[16px]">chevron_right</span></button>
        </div>
      </div>
    </div>

  `;
}

function getVendedorComisionPct(v) {
  if (v && v.comisionPct !== null && v.comisionPct !== undefined && !Number.isNaN(Number(v.comisionPct))) {
    return Number(v.comisionPct);
  }
  const config = store.get('config') || {};
  return v?.tieneSueldo
    ? (Number(config.comisionConSueldoPct) || 7)
    : (Number(config.comisionSinSueldoPct) || 11);
}

function getVentasCount(vendedorId) {
  return (store.get('ventas') || []).filter(v => v.vendedorId === vendedorId).length;
}

// ===================== ARQUEO GLOBAL =====================
function renderArqueoGlobal() {
  const container = document.getElementById('tab-arqueo');
  const config = store.get('config') || {};
  const tc = Number(config.usdRateDOP) || 58;

  container.innerHTML = `
    <div class="card p-5 space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-dark-700 pb-4">
      <div>
        <h3 class="text-base font-bold text-white flex items-center gap-2">
          <span class="material-symbols-outlined text-success-400 text-[20px]">payments</span> Arqueo Global (Todos los Vendedores)
        </h3>
        <p class="text-xs text-dark-300 mt-0.5">Resumen diario y mensual de la empresa + detalle venta por venta.</p>
      </div>
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-xs text-dark-400 font-semibold">Desde:</span>
          <input class="input-dark w-auto text-sm font-semibold" type="date" id="arqueoGlobalDesde">
          <span class="text-xs text-dark-400 font-semibold">Hasta:</span>
          <input class="input-dark w-auto text-sm font-semibold" type="date" id="arqueoGlobalHasta">
          <button class="btn-secondary text-xs font-bold flex items-center gap-1.5" onclick="generateGlobalArqueo()" type="button"><span class="material-symbols-outlined text-[16px] text-primary-400">sync</span> Actualizar</button>
          <button class="btn-secondary text-xs font-bold flex items-center gap-1.5" onclick="exportGlobalArqueo()" type="button"><span class="material-symbols-outlined text-[16px] text-success-400">file_download</span> Exportar XLSX</button>
        </div>
      </div>

      <!-- Resumen del dia (empresa) -->
      <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2" id="arqueoGlobalDiaCards"></div>

      <!-- Detalle por dia (empresa) -->
      <div class="overflow-x-auto rounded-xl border border-dark-600 shadow-inner bg-dark-900">
        <table class="w-full text-left border-collapse text-xs">
          <thead>
            <tr class="bg-dark-800 border-b border-dark-600 text-dark-300 font-bold uppercase tracking-wider">
              <th class="p-3.5">Periodo / Dia</th>
              <th class="p-3.5 text-center">Ventas</th>
              <th class="p-3.5 text-right">In-House USD</th>
              <th class="p-3.5 text-right">Online USD</th>
              <th class="p-3.5 text-right">Total USD</th>
              <th class="p-3.5 text-right">Comision USD</th>
              <th class="p-3.5 text-right">Spiff USD</th>
              <th class="p-3.5 text-right">% Cierre</th>
            </tr>
          </thead>
          <tbody id="arqueoGlobalResumenBody" class="divide-y divide-dark-700/60 text-dark-200">
            <tr><td colspan="8" class="p-8 text-center text-dark-400">Pulsa "Actualizar" para ver el arqueo de la empresa</td></tr>
          </tbody>
          <tfoot id="arqueoGlobalResumenFoot"></tfoot>
        </table>
      </div>

      <!-- Detalle venta por venta -->
      <div class="overflow-x-auto rounded-xl border border-dark-600 shadow-inner bg-dark-900">
        <table class="w-full text-left border-collapse text-xs">
          <thead>
            <tr class="bg-dark-800 border-b border-dark-600 text-dark-300 font-bold uppercase tracking-wider">
              <th class="p-3.5">Fecha</th>
              <th class="p-3.5">Vendedor</th>
              <th class="p-3.5">Paquete</th>
              <th class="p-3.5">Contrato (Auto/Real)</th>
              <th class="p-3.5 text-right">Monto USD</th>
              <th class="p-3.5 text-right">Monto DOP</th>
            </tr>
          </thead>
          <tbody id="arqueoGlobalBody" class="divide-y divide-dark-700/60 text-dark-200">
            <tr><td colspan="6" class="p-8 text-center text-dark-400">Sin ventas en el rango seleccionado</td></tr>
          </tbody>
          <tfoot id="arqueoGlobalFoot"></tfoot>
        </table>
      </div>
    </div>
  `;
}

// ===================== METAS =====================
function renderMetas() {
  const container = document.getElementById('tab-metas');
  const vendedores = store.get('vendedores') || [];
  const ventas = store.get('ventas') || [];

  container.innerHTML = `
    <div class="card p-5 space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-dark-700 pb-4">
        <div>
          <h3 class="text-base font-bold text-white flex items-center gap-2">
            <span class="material-symbols-outlined text-primary-400 text-[20px]">analytics</span> Metas Individuales
          </h3>
          <p class="text-xs text-dark-300 mt-0.5">Progreso de cada vendedor contra su meta mensual</p>
        </div>
        <button class="btn-primary text-xs font-bold flex items-center gap-1.5 shadow-[0_0_12px_rgba(14,165,233,0.4)]" onclick="openMetasModal()" type="button"><span class="material-symbols-outlined text-[16px]">flag</span> Actualizar Metas</button>
      </div>

      <div class="overflow-x-auto rounded-xl border border-dark-600 shadow-inner bg-dark-900">
        <table class="w-full text-left border-collapse text-xs">
          <thead>
            <tr class="bg-dark-800 border-b border-dark-600 text-dark-300 font-bold uppercase tracking-wider">
              <th class="p-3.5">Vendedor</th>
              <th class="p-3.5 text-right">Meta Mensual USD</th>
              <th class="p-3.5 text-right">Vendido Mes USD</th>
              <th class="p-3.5 text-right">Progreso</th>
              <th class="p-3.5 text-right">Ventas #</th>
              <th class="p-3.5 text-right">Ticket Promedio</th>
              <th class="p-3.5 text-right">Comisión Estimada</th>
              <th class="p-3.5">Acción</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-dark-700/60 text-dark-200">
            ${vendedores.filter(v => v.activo).map(v => {
              const vVentas = ventas.filter(vv => vv.vendedorId === v.vendedorId);
              const totalUSD = vVentas.reduce((s, x) => s + (x.montoUSD || 0), 0);
              const count = vVentas.length;
              const avgTicket = count > 0 ? totalUSD / count : 0;
              const comisionPct = getVendedorComisionPct(v);
              const comisionEst = totalUSD * comisionPct / 100;
              const progreso = v.metaMensualUSD > 0 ? (totalUSD / v.metaMensualUSD) * 100 : 0;

              return `
                <tr class="hover:bg-dark-800/50 transition-colors">
                  <td class="p-3.5 font-bold text-white">${v.nombre}</td>
                  <td class="p-3.5 text-right font-mono tabular-nums">${fmtUSD(v.metaMensualUSD || 0)}</td>
                  <td class="p-3.5 text-right font-mono font-bold ${totalUSD > 0 ? 'text-primary-400' : ''} tabular-nums">${fmtUSD(totalUSD)}</td>
                  <td class="p-3.5 text-right">
                    <div class="w-32 h-2 bg-dark-700 rounded-full ml-auto">
                      <div class="h-full ${progreso >= 100 ? 'bg-success-500' : progreso >= 75 ? 'bg-warning-500' : 'bg-primary-500'} rounded-full" style="width: ${Math.min(100, progreso)}%"></div>
                    </div>
                    <span class="text-[10px] font-bold ${progreso >= 100 ? 'text-success-400' : progreso >= 75 ? 'text-warning-400' : 'text-primary-400'}">${fmtPct(progreso)}</span>
                  </td>
                  <td class="p-3.5 text-right font-mono tabular-nums">${count}</td>
                  <td class="p-3.5 text-right font-mono tabular-nums">${fmtUSD(avgTicket)}</td>
                  <td class="p-3.5 text-right font-mono font-bold text-warning-400 tabular-nums">${fmtUSD(comisionEst)}</td>
                  <td class="p-3.5"><button class="text-primary-400 hover:text-primary-300 text-xs font-bold" onclick="editMeta('${v.uid}')" type="button">Editar</button></td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>

  `;
}

// ===================== CONFIG =====================
function renderConfig() {
  const container = document.getElementById('tab-config');
  const config = store.get('config') || {};
  const tc = Number(config.usdRateDOP) || 58;
  const comisionConSueldo = Number(config.comisionConSueldoPct) || 7;
  const comisionSinSueldo = Number(config.comisionSinSueldoPct) || 11;
  // Si el admin esta editando el formulario, un refresco en background no debe
  // pisar lo que esta escribiendo.
  const dirty = configFormDirty;

  container.innerHTML = `
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <!-- Configuración Global -->
      <div class="card p-5 space-y-4">
        <div class="flex items-center gap-2 border-b border-dark-700 pb-3">
          <span class="material-symbols-outlined text-primary-400 text-[20px]">tune</span>
          <h3 class="text-base font-bold text-white">Configuración Global</h3>
        </div>

        <div class="space-y-2.5">
          <div class="bg-dark-800 border border-dark-600 rounded-xl p-3.5">
            <div class="flex justify-between items-center mb-1.5"><span class="text-xs text-dark-300 font-bold uppercase tracking-wider">Tasa USD/DOP</span><span class="text-xs text-primary-400 font-bold tabular-nums">${tc.toFixed(2)}</span></div>
            <input class="input-dark tabular-nums" type="number" id="cfgUsdRate" value="${dirty ? (document.getElementById("cfgUsdRate")?.value ?? tc) : tc}" step="0.01">
          </div>
          <div class="bg-dark-800 border border-dark-600 rounded-xl p-3.5">
            <div class="flex justify-between items-center mb-1.5"><span class="text-xs text-dark-300 font-bold uppercase tracking-wider">Comisión con Sueldo</span><span class="text-xs text-warning-400 font-bold tabular-nums">${comisionConSueldo.toFixed(2)}%</span></div>
            <input class="input-dark tabular-nums" type="number" id="cfgComisionConSueldo" value="${dirty ? (document.getElementById("cfgComisionConSueldo")?.value ?? comisionConSueldo) : comisionConSueldo}" step="0.5">
          </div>
          <div class="bg-dark-800 border border-dark-600 rounded-xl p-3.5">
            <div class="flex justify-between items-center mb-1.5"><span class="text-xs text-dark-300 font-bold uppercase tracking-wider">Comisión sin Sueldo</span><span class="text-xs text-warning-400 font-bold tabular-nums">${comisionSinSueldo.toFixed(2)}%</span></div>
            <input class="input-dark tabular-nums" type="number" id="cfgComisionSinSueldo" value="${dirty ? (document.getElementById("cfgComisionSinSueldo")?.value ?? comisionSinSueldo) : comisionSinSueldo}" step="0.5">
          </div>
          <div class="bg-dark-800 border border-dark-600 rounded-xl p-3.5">
            <div class="flex justify-between items-center mb-1.5"><span class="text-xs text-dark-300 font-bold uppercase tracking-wider">Sueldo Mensual DOP</span><span class="text-xs text-success-400 font-bold tabular-nums">RD ${(Number(config.sueldoMensualDOP ?? config.sueldoQuincenalDOP) || 22000).toLocaleString('en-US')}</span></div>
            <input class="input-dark tabular-nums mb-1" type="number" id="cfgSueldo" value="${dirty ? (document.getElementById("cfgSueldo")?.value ?? (Number(config.sueldoMensualDOP ?? config.sueldoQuincenalDOP) || 22000)) : (Number(config.sueldoMensualDOP ?? config.sueldoQuincenalDOP) || 22000)}" step="100">
            <span class="text-[10px] text-dark-400 font-medium">Mensual, pagado en dos quincenas (días 15 y 30)</span>
          </div>
          <div class="bg-dark-800 border border-dark-600 rounded-xl p-3.5">
            <div class="flex justify-between items-center mb-1.5"><span class="text-xs text-dark-300 font-bold uppercase tracking-wider">Meta Mensual USD</span><span class="text-xs text-primary-400 font-bold tabular-nums">${fmtUSD(Number(config.monthlyTargetUSD) || 100000, { minimumFractionDigits: 2 })}</span></div>
            <input class="input-dark tabular-nums" type="number" id="cfgMonthlyTarget" value="${dirty ? (document.getElementById("cfgMonthlyTarget")?.value ?? (Number(config.monthlyTargetUSD) || 100000)) : (Number(config.monthlyTargetUSD) || 100000)}" step="1000" min="0">
          </div>
          <div class="bg-dark-800 border border-dark-600 rounded-xl p-3.5">
            <div class="flex justify-between items-center mb-1.5"><span class="text-xs text-dark-300 font-bold uppercase tracking-wider">% Down Payment Default</span><span class="text-xs text-primary-400 font-bold tabular-nums">${(Number(config.defaultDownPaymentPct) || 40).toFixed(0)}%</span></div>
            <input class="input-dark tabular-nums" type="number" id="cfgDownPayment" value="${dirty ? (document.getElementById("cfgDownPayment")?.value ?? (Number(config.defaultDownPaymentPct) || 40)) : (Number(config.defaultDownPaymentPct) || 40)}" step="1">
          </div>
          <div class="bg-dark-800 border border-dark-600 rounded-xl p-3.5">
            <div class="flex justify-between items-center mb-1"><span class="text-xs text-dark-300 font-bold uppercase tracking-wider">Spiff por Venta</span><span class="text-xs text-primary-400 font-bold">Editable</span></div>
            <span class="text-xs text-dark-400">Sin valor por defecto; se edita por venta individual.</span>
          </div>
        </div>
      </div>

      <!-- Paquetes Disponibles -->
      <div class="card p-5 space-y-4">
        <div class="flex items-center gap-2 border-b border-dark-700 pb-3">
          <span class="material-symbols-outlined text-success-400 text-[20px]">package</span>
          <h3 class="text-base font-bold text-white">Paquetes Disponibles</h3>
        </div>
        <div class="space-y-2.5" id="paquetesConfig">
          ${(config.paquetes || []).map(p => `
            <div class="flex justify-between items-center bg-dark-800 border border-dark-600 rounded-xl p-3.5">
              <span class="text-xs font-semibold text-white">${p.key}</span>
              ${p.priceUSD
                ? `<span class="text-xs font-bold text-primary-400 font-mono tabular-nums">${fmtUSD(p.priceUSD)} USD</span>`
                : `<span class="text-xs font-medium text-dark-400">Editable</span>`}
            </div>
          `).join('')}
        </div>
        <p class="text-xs text-dark-400">Las variantes sin precio fijo (Packs, Solo Certificados, Certificados + Plataforma, Personalizado) se editan manualmente en la venta.</p>
      </div>
    </div>

    <div class="flex gap-3 pt-4 border-t border-dark-700">
      <button class="btn-primary px-6 py-3 text-xs font-bold" onclick="saveGlobalConfig()" type="button">Guardar Configuración</button>
      <button class="btn-secondary px-6 py-3 text-xs font-bold" onclick="resetGlobalConfig()" type="button">Restablecer Defaults</button>
    </div>

    <!-- Exportación Global -->
    <div class="card p-5 space-y-4 mt-6">
      <div class="flex items-center gap-2 text-primary-400 mb-1">
        <span class="material-symbols-outlined text-[24px]">cloud_download</span>
        <h3 class="text-base font-bold text-white">Exportación Global</h3>
      </div>
      <p class="text-xs text-dark-300">Descarga consolidado de toda la base de ventas, comisiones y arqueos de la empresa.</p>
      <div class="flex flex-col sm:flex-row gap-3 pt-1">
        <button class="btn-primary text-xs font-bold flex items-center justify-center gap-1.5 shadow-[0_0_12px_rgba(14,165,233,0.3)]" onclick="exportAdminXLSX()" type="button">
          <span class="material-symbols-outlined text-[16px]">table_chart</span> Exportar Todo XLSX
        </button>
        <button class="btn-secondary text-xs font-bold flex items-center justify-center gap-1.5" onclick="exportAdminJSON()" type="button">
          <span class="material-symbols-outlined text-[16px]">data_object</span> Exportar Todo JSON
        </button>
      </div>
    </div>
  `;

  // Detecta si el admin esta editando el formulario de configuracion.
  ['cfgUsdRate','cfgComisionConSueldo','cfgComisionSinSueldo','cfgSueldo','cfgDownPayment','cfgMonthlyTarget'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', () => { configFormDirty = true; });
  });
}

// ===================== EVENT HANDLERS =====================
window.toggleMetaPanel = function() {
  const body = document.getElementById('metaPanelBody');
  const icon = document.getElementById('metaPanelIcon');
  const toggle = document.getElementById('metaPanelToggle');
  if (!body) return;
  const abierto = body.classList.toggle('hidden') === false;
  if (icon) icon.textContent = abierto ? 'expand_less' : 'expand_more';
  if (toggle) toggle.setAttribute('aria-expanded', abierto ? 'true' : 'false');
};

// ===================== EVENT HANDLERS =====================
window.openVendedorModal = function(uid = null) {
  const modal = document.getElementById('vendedorModal');
  const form = document.getElementById('vendedorForm');
  form.reset();

  if (uid) {
    const v = (store.get('vendedores') || []).find(x => x.uid === uid);
    if (v) {
      document.getElementById('modalTitle').textContent = 'Editar Vendedor';
      document.getElementById('vendedorUid').value = v.uid;
      document.getElementById('vendedorIdInput').value = v.vendedorId;
      form.nombre.value = v.nombre;
      form.usuario.value = v.usuario || mailAUsuario(v.email);
      form.password.removeAttribute('required');
      form.password.placeholder = 'Dejar vacío para no cambiar';
      form.tieneSueldo.checked = v.tieneSueldo;
      form.sueldoMensualDOP.value = v.sueldoMensualDOP ?? v.sueldoQuincenalDOP ?? 22000;
      document.getElementById('vendedorComisionPct').value = getVendedorComisionPct(v);
      form.metaMensualUSD.value = v.metaMensualUSD || 0;
      toggleSueldoField();
    }
  } else {
    document.getElementById('modalTitle').textContent = 'Nuevo Vendedor';
    document.getElementById('vendedorUid').value = '';
    document.getElementById('vendedorIdInput').value = '';
    form.password.setAttribute('required', '');
    form.password.placeholder = 'Mínimo 6 caracteres';
    form.tieneSueldo.checked = true;
    form.sueldoMensualDOP.value = 22000;
    document.getElementById('vendedorComisionPct').value = Number(store.get('config.comisionConSueldoPct')) || 7;
    form.metaMensualUSD.value = 10000;
    toggleSueldoField();
  }
  modal.classList.remove('hidden');
  modal.classList.add('flex');
};

window.closeVendedorModal = function() {
  document.getElementById('vendedorModal').classList.add('hidden');
  document.getElementById('vendedorModal').classList.remove('flex');
};

window.toggleSueldoField = function() {
  const field = document.getElementById('sueldoField');
  const checkbox = document.getElementById('tieneSueldo');
  if (checkbox.checked) field.classList.remove('hidden');
  else field.classList.add('hidden');
};

window.saveVendedor = async function(event) {
  event.preventDefault();
  const form = event.target;
  const formData = new FormData(form);

  const data = {
    nombre: formData.get('nombre'),
    usuario: formData.get('usuario'),
    tieneSueldo: formData.get('tieneSueldo') === 'on',
    sueldoMensualDOP: parseFloat(formData.get('sueldoMensualDOP')) || 0,
    comisionPct: parseFloat(formData.get('comisionPct')),
    metaMensualUSD: parseFloat(formData.get('metaMensualUSD')) || 0
  };

  const password = formData.get('password') || '';
  const uid = formData.get('uid') || '';

  // Al editar, la contraseña vacía significa "no cambiarla": no es un campo requerido.
  const { isValid, errors } = validateVendedorForm({
    ...data,
    password,
    passwordRequerida: !uid
  });
  if (!isValid) {
    alert('Errores:\n' + Object.values(errors).join('\n'));
    return;
  }

  try {
    if (uid) {
      await updateVendedor(uid, data);
      closeVendedorModal();
    } else {
      const creado = await createVendedor(data, password);
      closeVendedorModal();
      mostrarCredenciales(creado, password);
    }
  } catch (e) {
    console.error(e);
    alert('Error: ' + e.message);
  }
};

/** Escapa texto para insertarlo en el HTML del modal de credenciales. */
function escaparTexto(valor) {
  return String(valor ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Muestra las credenciales del vendedor nuevo para que el admin se las comunique. */
function mostrarCredenciales(creado, password) {
  const usuario = escaparTexto(creado?.usuario || creado?.email || '');
  const clave = escaparTexto(password || '');
  const anterior = document.getElementById('credencialesModal');
  if (anterior) anterior.remove();

  const modal = document.createElement('div');
  modal.id = 'credencialesModal';
  modal.className = 'fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4';
  modal.innerHTML = `
    <div class="card p-6 w-full max-w-md space-y-4">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 rounded-xl bg-success-500/20 border border-success-500/40 flex items-center justify-center text-success-400">
          <span class="material-symbols-outlined text-[22px]">person_check</span>
        </div>
        <div>
          <h3 class="text-base font-bold text-white">Vendedor creado</h3>
          <span class="text-xs text-dark-300">Pasale estos datos al vendedor</span>
        </div>
      </div>
      <div class="space-y-2">
        <div class="bg-dark-800 border border-dark-600 rounded-lg p-3">
          <div class="text-[10px] text-dark-400 font-bold uppercase">Usuario</div>
          <div class="text-sm font-bold text-white font-mono">${usuario}</div>
        </div>
        <div class="bg-dark-800 border border-dark-600 rounded-lg p-3">
          <div class="text-[10px] text-dark-400 font-bold uppercase">Contraseña</div>
          <div class="text-sm font-bold text-success-400 font-mono">${clave}</div>
        </div>
      </div>
      <div class="flex gap-2">
        <button class="btn-primary flex-1 py-2 text-xs font-bold" onclick="copiarCredenciales()" type="button">Copiar</button>
        <button class="btn-secondary flex-1 py-2 text-xs font-bold" onclick="cerrarCredenciales()" type="button">Cerrar</button>
      </div>
      <p class="text-[10px] text-dark-400">El vendedor entra en el panel con su usuario y esta contraseña. No se envió ningún correo.</p>
    </div>`;
  document.body.appendChild(modal);

  window._credencialesTexto = `Usuario: ${creado?.usuario || ''}\nContrasena: ${password || ''}`;
  window.copiarCredenciales = async function() {
    try {
      await navigator.clipboard.writeText(window._credencialesTexto);
      alert('Datos copiados al portapapeles');
    } catch (e) {
      alert('Copia manual:\n' + window._credencialesTexto);
    }
  };
  window.cerrarCredenciales = function() {
    document.getElementById('credencialesModal')?.remove();
  };
}

window.editVendedor = function(uid) {
  openVendedorModal(uid);
};

window.toggleVendedor = async function(uid, activo) {
  const nuevoEstado = !activo;
  const accion = nuevoEstado ? 'activar' : 'desactivar';
  if (!confirm(`¿Desea ${accion} este vendedor?`)) return;
  try {
    await updateVendedor(uid, { activo: nuevoEstado });
  } catch (e) {
    console.error(e);
    alert('Error: ' + e.message);
  }
};

window.openMetasModal = function(uid = null) {
  const modal = document.getElementById('metasModal');
  const fields = document.getElementById('metasFields');
  const vendedores = store.get('vendedores') || [];

  if (uid) {
    const v = vendedores.find(x => x.uid === uid);
    if (v) {
      fields.innerHTML = `
        <input type="hidden" name="uid" value="${v.uid}">
        <div>
          <label class="block text-xs text-dark-300 font-bold uppercase tracking-wider mb-1">${v.nombre}</label>
          <input type="number" name="meta_${v.uid}" step="1" min="0" class="input-dark tabular-nums mt-1" value="${v.metaMensualUSD || 0}" placeholder="Meta USD">
        </div>
      `;
    }
  } else {
    const activos = vendedores.filter(v => v.activo);
    fields.innerHTML = activos.length ? activos.map(v => `
      <div>
        <label class="block text-xs text-dark-300 font-bold uppercase tracking-wider mb-1">${v.nombre} (${v.vendedorId})</label>
        <input type="number" name="meta_${v.uid}" step="1" min="0" class="input-dark tabular-nums mt-1" value="${v.metaMensualUSD || 0}" placeholder="Meta USD">
      </div>
    `).join('') : '<p class="text-xs text-dark-400">No hay vendedores activos todavia.</p>';
  }

  modal.classList.remove('hidden');
  modal.classList.add('flex');
};

window.closeMetasModal = function() {
  document.getElementById('metasModal').classList.add('hidden');
  document.getElementById('metasModal').classList.remove('flex');
};

window.saveMetas = async function(event) {
  event.preventDefault();
  const formData = new FormData(event.target);
  const updates = {};

  for (const [key, value] of formData.entries()) {
    if (key.startsWith('meta_')) {
      updates[key.replace('meta_', '')] = parseFloat(value) || 0;
    }
  }

  try {
    for (const [uid, meta] of Object.entries(updates)) {
      await updateVendedor(uid, { metaMensualUSD: meta });
    }
    closeMetasModal();
  } catch (e) {
    console.error(e);
    alert('Error: ' + e.message);
  }
};

window.editMeta = function(uid) {
  openMetasModal(uid);
};

window.switchTab = function(tab) {
  const btn = document.querySelector(`[data-tab="${tab}"]`);
  if (btn) btn.click();
};

window.generateGlobalArqueo = async function() {
  const desde = document.getElementById('arqueoGlobalDesde')?.value || '';
  const hasta = document.getElementById('arqueoGlobalHasta')?.value || '';
  try {
    await generateArqueoGlobal(desde, hasta);
    // El detalle por dia de la empresa (scope global) tambien se genera.
    await generateArqueoMensual(rangoMensualGlobal(), getVendedorId(), true);
    renderArqueoGlobalTable();
    renderArqueoGlobalDia();
    renderArqueoGlobalResumen();
  } catch (e) {
    console.error(e);
    alert('Error: ' + e.message);
  }
};

/** Ventas del admin dentro del rango indicado (vacio = todas). */
function ventasParaArqueoGlobal() {
  const desde = document.getElementById('arqueoGlobalDesde')?.value || '';
  const hasta = document.getElementById('arqueoGlobalHasta')?.value || '';
  const todas = store.get('ventas') || [];
  if (!desde && !hasta) return todas;
  return todas.filter((v) => {
    const d = String(v.dia || '');
    if (desde && d < desde) return false;
    if (hasta && d > hasta) return false;
    return true;
  });
}

/** Tabla de detalle: una fila por venta, con el total al pie. */
/** Formato corto de fecha: 12 Nov 2026 */
function formatDateShortSafe(fecha) {
  if (!fecha) return '—';
  const parts = String(fecha).split('-');
  if (parts.length !== 3) return fecha;
  const meses = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const m = parseInt(parts[1], 10) - 1;
  return parts[2] + ' ' + (meses[m] || parts[1]) + ' ' + parts[0];
}

function renderArqueoGlobalTable() {
  const tbody = document.getElementById('arqueoGlobalBody');
  const tfoot = document.getElementById('arqueoGlobalFoot');
  if (!tbody) return;

  const ventas = ventasParaArqueoGlobal();

  if (!ventas.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="p-8 text-center text-dark-400">Sin ventas en el rango seleccionado</td></tr>';
    if (tfoot) tfoot.innerHTML = '';
    return;
  }

  tbody.innerHTML = ventas.map(v => `
    <tr class="hover:bg-dark-800/50 transition-colors">
      <td class="p-3.5 font-bold text-white">${formatDateShortSafe(v.dia)}</td>
      <td class="p-3.5 text-white">${v.vendedorNombre || v.vendedorId || '—'}</td>
      <td class="p-3.5 text-white">${v.paquete || '—'}</td>
      <td class="p-3.5 font-mono"><div class="flex flex-col"><span class="text-primary-400 font-bold">${v.contratoAuto || '—'}</span><span class="text-dark-400 font-semibold">${v.contratoReal || '—'}</span></div></td>
      <td class="p-3.5 text-right font-bold text-white tabular-nums">${fmtUSD(v.montoUSD || 0, { minimumFractionDigits: 2 })}</td>
      <td class="p-3.5 text-right font-bold text-success-400 tabular-nums">${fmtUSD(v.montoDOP || 0, { minimumFractionDigits: 2 })}</td>
    </tr>
  `).join('');

  if (tfoot) {
    const totalUSD = ventas.reduce((s, v) => s + (v.montoUSD || 0), 0);
    const totalDOP = ventas.reduce((s, v) => s + (v.montoDOP || 0), 0);
    tfoot.innerHTML = `
      <tr class="bg-dark-800 border-t-2 border-dark-600 font-bold text-white text-sm">
        <td class="p-3.5 uppercase text-primary-400">TOTAL</td>
        <td class="p-3.5"></td>
        <td class="p-3.5"></td>
        <td class="p-3.5"></td>
        <td class="p-3.5 text-right text-white font-extrabold tabular-nums">${fmtUSD(totalUSD, { minimumFractionDigits: 2 })}</td>
        <td class="p-3.5 text-right text-success-400 font-bold tabular-nums">${fmtUSD(totalDOP, { minimumFractionDigits: 2 })}</td>
      </tr>
    `;
  }
}

/** Confirma al usuario que el archivo salio. */
function avisarDescarga(archivo) {
  if (!archivo) return;
  alert('Listo: se descargó ' + archivo);
}

/** Rango de 30 dias del arqueo mensual global (el del panel de ventas). */
function rangoMensualGlobal() {
  const desde = document.getElementById('arqueoGlobalDesde')?.value || '';
  return desde || addDays(today(), -29);
}

/** Tarjetas con el resumen del dia de la empresa (scope global). */
function renderArqueoGlobalDia() {
  const cont = document.getElementById('arqueoGlobalDiaCards');
  if (!cont) return;
  const ad = store.get('arqueoGlobal');
  const tc = Number(store.get('config.usdRateDOP')) || 58;

  if (!ad) {
    cont.innerHTML = '<p class="text-xs text-dark-400 col-span-full">Pulsa "Actualizar" para ver el arqueo del dia de la empresa.</p>';
    return;
  }

  const usd = (n) => '$' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dop = (n) => 'RD ' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const items = [
    ['Total Facturado', usd(ad.totalUSD), dop(ad.totalDOP)],
    ['In-House', usd(ad.inHouseUSD), dop((Number(ad.inHouseUSD) || 0) * tc)],
    ['Online', usd(ad.onlineUSD), dop((Number(ad.onlineUSD) || 0) * tc)],
    ['Comisión', usd(ad.comisionesUSD), dop(ad.comisionesDOP)],
    ['Spiff', usd(ad.spiffUSD), dop(ad.spiffDOP)],
    ['Total Vendedor', usd(ad.totalVendedorUSD), dop(ad.totalVendedorDOP)],
    ['Tours', String(ad.tours ?? ad.tourNum ?? 0), ''],
    ['% Cierre', (Number(ad.cierrePct) || 0).toFixed(1) + '%', '']
  ];

  cont.innerHTML = items.map(([titulo, principal, secundario]) => `
    <div class="bg-dark-800 border border-dark-600 rounded-lg p-3 flex flex-col">
      <span class="text-[10px] text-dark-400 font-bold uppercase">${titulo}</span>
      <span class="text-sm font-extrabold text-white tabular-nums mt-1">${principal}</span>
      ${secundario ? `<span class="text-[10px] font-bold text-success-400 tabular-nums">${secundario}</span>` : ''}
    </div>`).join('');
}

/** Detalle por dia del arqueo mensual de la empresa + TOTALES del periodo. */
function renderArqueoGlobalResumen() {
  const tbody = document.getElementById('arqueoGlobalResumenBody');
  const tfoot = document.getElementById('arqueoGlobalResumenFoot');
  if (!tbody) return;

  const am = store.get('arqueoMensual');
  if (!am || !am.dias) {
    tbody.innerHTML = '<tr><td colspan="8" class="p-8 text-center text-dark-400">Pulsa "Actualizar" para ver el arqueo de la empresa</td></tr>';
    if (tfoot) tfoot.innerHTML = '';
    return;
  }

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
      </tr>`;
  }).join('');

  const cierreTotal = tTours > 0 ? Math.min(100, (tConcretadas / tTours) * 100).toFixed(1) + '%' : '—';

  if (tfoot) {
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
      </tr>`;
  }
}

window.exportGlobalArqueo = async function() {
  const desde = document.getElementById('arqueoGlobalDesde')?.value || '';
  const hasta = document.getElementById('arqueoGlobalHasta')?.value || '';
  try {
    // Si no hay arqueo global todavia, se genera: antes abortaba sin descargar nada.
    let arqueo = store.get('arqueoGlobal');
    if (!arqueo) {
      await generateArqueoGlobal(desde, hasta);
      arqueo = store.get('arqueoGlobal');
    }
    // El mensual global tambien se genera para que el archivo salga completo.
    await generateArqueoMensual(rangoMensualGlobal(), getVendedorId(), true);
    const mensual = store.get('arqueoMensual');
    if (!arqueo) return alert('No hay arqueo para exportar');
    avisarDescarga(exportToXLSX({
      arqueoDiario: arqueo,
      arqueoMensual: mensual
    }, `arqueo_global_${arqueo.fecha}`));
  } catch (e) {
    console.error(e);
    alert('Error al exportar: ' + e.message);
  }
};

window.exportAdminXLSX = async function() {
  try {
    const desde = document.getElementById('arqueoGlobalDesde')?.value || '';
    const hasta = document.getElementById('arqueoGlobalHasta')?.value || '';
    if (!store.get('arqueoGlobal')) await generateArqueoGlobal(desde, hasta);
    await generateArqueoMensual(rangoMensualGlobal(), getVendedorId(), true);
    avisarDescarga(exportToXLSX({
      ventas: store.get('ventas'),
      arqueoDiario: store.get('arqueoGlobal'),
      arqueoMensual: store.get('arqueoMensual'),
      config: store.get('config'),
      vendedores: store.get('vendedores')
    }, `voyage_admin_${today()}`));
  } catch (e) {
    console.error(e);
    alert('Error al exportar: ' + e.message);
  }
};

window.exportAdminJSON = async function() {
  try {
    const desde = document.getElementById('arqueoGlobalDesde')?.value || '';
    const hasta = document.getElementById('arqueoGlobalHasta')?.value || '';
    if (!store.get('arqueoGlobal')) await generateArqueoGlobal(desde, hasta);
    await generateArqueoMensual(rangoMensualGlobal(), getVendedorId(), true);
    const data = {
      exportDate: new Date().toISOString(),
      ventas: store.get('ventas'),
      arqueoGlobal: store.get('arqueoGlobal'),
      arqueoMensual: store.get('arqueoMensual'),
      config: store.get('config'),
      vendedores: store.get('vendedores')
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `voyage_admin_${today()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    avisarDescarga(a.download);
  } catch (e) {
    console.error(e);
    alert('Error al exportar: ' + e.message);
  }
};

window.saveGlobalConfig = async function() {
  const monthlyTargetUSD = parseFloat(document.getElementById('cfgMonthlyTarget')?.value) || Number(store.get('config.monthlyTargetUSD')) || 100000;
  const config = {
    monthlyTargetUSD,
    // La meta real nunca puede superar la meta mensual.
    realTargetUSD: Math.min(Number(store.get('config.realTargetUSD')) || 50000, monthlyTargetUSD),
    minCloseRatePct: Number(store.get('config.minCloseRatePct')) || 40,
    defaultProcesablePct: Number(store.get('config.defaultProcesablePct')) || 7,
    defaultDownPaymentPct: parseFloat(document.getElementById('cfgDownPayment').value) || 40,
    comisionConSueldoPct: parseFloat(document.getElementById('cfgComisionConSueldo').value) || 7,
    comisionSinSueldoPct: parseFloat(document.getElementById('cfgComisionSinSueldo').value) || 11,
    sueldoMensualDOP: parseFloat(document.getElementById('cfgSueldo').value) || 22000,
    usdRateDOP: parseFloat(document.getElementById('cfgUsdRate').value) || 58
  };

  const { isValid, errors } = validateConfigForm(config);
  if (!isValid) {
    alert('Errores:\n' + Object.values(errors).join('\n'));
    return;
  }

  try {
    const { saveGlobalConfig } = await import('/src/store/data.js');
    await saveGlobalConfig(config);
    configFormDirty = false;
    alert('Configuración guardada');
  } catch (e) {
    console.error(e);
    alert('Error: ' + e.message);
  }
};

window.resetGlobalConfig = async function() {
  if (!confirm('¿Restablecer configuración a defaults?')) return;

  const targets = {
    cfgMonthlyTarget: 100000,
    cfgUsdRate: 58,
    cfgComisionConSueldo: 7,
    cfgComisionSinSueldo: 11,
    cfgSueldo: 22000,
    cfgDownPayment: 40
  };

  Object.entries(targets).forEach(([id, value]) => {
    const el = document.getElementById(id);
    if (el) el.value = value;
  });
  configFormDirty = false;

  // Persiste los defaults en Supabase (no solo en los inputs).
  try {
    const { saveGlobalConfig } = await import('/src/store/data.js');
    await saveGlobalConfig({
      monthlyTargetUSD: parseFloat(document.getElementById('cfgMonthlyTarget')?.value) || Number(store.get('config.monthlyTargetUSD')) || 100000,
      realTargetUSD: Number(store.get('config.realTargetUSD')) || 50000,
      minCloseRatePct: Number(store.get('config.minCloseRatePct')) || 40,
      defaultProcesablePct: Number(store.get('config.defaultProcesablePct')) || 7,
      defaultDownPaymentPct: Number(targets.cfgDownPayment),
      comisionConSueldoPct: Number(targets.cfgComisionConSueldo),
      comisionSinSueldoPct: Number(targets.cfgComisionSinSueldo),
      sueldoMensualDOP: Number(targets.cfgSueldo),
      usdRateDOP: Number(targets.cfgUsdRate)
    });
    alert('Configuración restablecida a los valores por defecto');
  } catch (e) {
    console.error(e);
    alert('Error al restablecer la configuración: ' + e.message);
  }
};

window.logout = async function() {
  const { logout } = await import('/src/auth.js');
  await logout();
  window.location.href = '/index.html';
};

// ===================== SUBSCRIPTIONS =====================
function setupSubscriptions() {
  if (!isAdmin()) return;

  if (unsubscribeVendedores) unsubscribeVendedores();
  if (unsubscribeVentas) unsubscribeVentas();
  if (unsubscribeGlobalConfig) unsubscribeGlobalConfig();
  if (unsubscribeArqueoGlobal) unsubscribeArqueoGlobal();

  unsubscribeVendedores = subscribeToVendedores((vendedores) => {
    store.set('vendedores', vendedores);
    renderVendedores();
    renderMetas();
    renderDashboard();
  });
  unsubscribeVentas = subscribeVentas(null, true, {}, () => {
    renderDashboard();
    renderMetas();
    renderArqueoGlobalTable();
  });
  unsubscribeGlobalConfig = subscribeGlobalConfig(() => {
    renderConfig();
    renderDashboard();
  });
  unsubscribeArqueoGlobal = subscribeArqueoGlobal(today());
  store.subscribe('arqueoGlobal', () => { renderArqueoGlobalTable(); renderArqueoGlobalDia(); });
  store.subscribe('arqueoMensual', () => renderArqueoGlobalResumen());
}

document.addEventListener('DOMContentLoaded', initAdminApp);
