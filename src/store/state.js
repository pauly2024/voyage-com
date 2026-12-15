// Reactive State Store
class ReactiveStore {
  constructor(initialState = {}) {
    this.state = new Proxy(initialState, {
      set: (target, prop, value) => {
        target[prop] = value;
        this.notify(prop, value);
        return true;
      }
    });
    this.listeners = new Map();
    this.computed = new Map();
  }

  get(path) {
    return path.split('.').reduce((obj, key) => obj?.[key], this.state);
  }

  set(path, value) {
    const keys = path.split('.');
    const lastKey = keys.pop();
    const target = keys.reduce((obj, key) => obj[key], this.state);
    if (target) target[lastKey] = value;
  }

  subscribe(path, callback) {
    if (!this.listeners.has(path)) this.listeners.set(path, new Set());
    this.listeners.get(path).add(callback);
    return () => this.listeners.get(path)?.delete(callback);
  }

  notify(path, value) {
    this.listeners.get(path)?.forEach(cb => cb(value));
    // Also notify parent paths
    const parts = path.split('.');
    while (parts.length > 1) {
      parts.pop();
      const parentPath = parts.join('.');
      this.listeners.get(parentPath)?.forEach(cb => cb(this.get(parentPath)));
    }
  }

  // Computed values
  defineComputed(name, fn, deps = []) {
    this.computed.set(name, { fn, deps, value: fn(this) });
    deps.forEach(dep => {
      this.subscribe(dep, () => {
        const newValue = fn(this);
        if (newValue !== this.computed.get(name).value) {
          this.computed.get(name).value = newValue;
          this.notify(name, newValue);
        }
      });
    });
    return () => this.computed.get(name).value;
  }
}

// Initial state
const initialState = {
  // Auth
  user: null,
  userData: null,
  isAdmin: false,
  vendedorId: null,
  
  // Data
  ventas: [],
  config: {
    monthlyTargetUSD: 100000,
    realTargetUSD: 50000,
    minCloseRatePct: 40,
    defaultProcesablePct: 7,
    defaultDownPaymentPct: 40,
    comisionConSueldoPct: 7,
    comisionSinSueldoPct: 11,
    sueldoMensualDOP: 22000,
    usdRateDOP: 58,
    paquetes: [
      { key: '1 Año', priceUSD: 1000 },
      { key: '2 Años', priceUSD: 2000 },
      { key: '3 Años', priceUSD: 3500 },
      { key: '5 Años', priceUSD: 5000 },
      { key: 'Packs', priceUSD: null, parent: 'Personalizado' },
      { key: 'Solo Certificados', priceUSD: null, parent: 'Personalizado' },
      { key: 'Certificados + Plataforma', priceUSD: null, parent: 'Personalizado' },
      { key: 'Personalizado', priceUSD: null }
    ],
    canalesInHouse: ['Presencial'],
    canalesOnline: ['Web Directa', 'Google Ads', 'Meta Ads', 'Email Marketing', 'Referido', 'Orgánico SEO', 'Otro']
  },
  
  // Vendedores
  vendedores: [],
  vendedorConfig: null,
  
  // Arqueos
  arqueoDiario: null,
  arqueoMensual: null,
  arqueoGlobal: null,
  
  // UI State
  activeTab: 'ventas',
  dateRange: { from: null, to: null },
  selectedDate: null,
  loading: false,
  error: null,
  
  // Form state
  saleForm: {
    dia: null,
    tourNum: '',
    paquete: '',
    montoUSD: '',
    procesablePct: 7,
    downPaymentPct: 40,
    spiffUSD: '',
    contratoAuto: '',
    contratoReal: '',
    canal: 'Presencial',
    notas: ''
  }
};

export const store = new ReactiveStore(initialState);

// Computed values
store.defineComputed('ventasFiltradas', (s) => {
  const { ventas, dateRange, vendedorId } = s.state;
  let filtered = ventas || [];
  
  // Filter by vendedor (if not admin)
  if (vendedorId && !s.state.isAdmin) {
    filtered = filtered.filter(v => v.vendedorId === vendedorId);
  }
  
  // Filter by date range
  if (dateRange.from) {
    filtered = filtered.filter(v => v.dia >= dateRange.from);
  }
  if (dateRange.to) {
    filtered = filtered.filter(v => v.dia <= dateRange.to);
  }
  
  return filtered.sort((a, b) => new Date(b.dia) - new Date(a.dia));
}, ['ventas', 'dateRange', 'vendedorId', 'isAdmin']);

store.defineComputed('ventasInHouse', (s) => (s.get('ventasFiltradas') || []).filter(v => v.canal === 'Presencial'), ['ventasFiltradas']);
store.defineComputed('ventasOnline', (s) => (s.get('ventasFiltradas') || []).filter(v => v.canal !== 'Presencial'), ['ventasFiltradas']);

store.defineComputed('totalesInHouse', (s) => {
  const ventas = s.get('ventasInHouse') || [];
  return {
    totalUSD: ventas.reduce((sum, v) => sum + (v.montoUSD || 0), 0),
    count: ventas.length,
    comisionesUSD: ventas.reduce((sum, v) => sum + (v.comisionUSD || 0), 0),
    spiffUSD: ventas.reduce((sum, v) => sum + (v.spiffUSD || 0), 0),
    downPaymentUSD: ventas.reduce((sum, v) => sum + (v.montoUSD * (v.downPaymentPct || 0) / 100), 0)
  };
}, ['ventasInHouse']);

store.defineComputed('totalesOnline', (s) => {
  const ventas = s.get('ventasOnline') || [];
  return {
    totalUSD: ventas.reduce((sum, v) => sum + (v.montoUSD || 0), 0),
    count: ventas.length,
    comisionesUSD: ventas.reduce((sum, v) => sum + (v.comisionUSD || 0), 0),
    spiffUSD: ventas.reduce((sum, v) => sum + (v.spiffUSD || 0), 0),
    downPaymentUSD: ventas.reduce((sum, v) => sum + (v.montoUSD * (v.downPaymentPct || 0) / 100), 0)
  };
}, ['ventasOnline']);

export function useStore() {
  return store;
}