// Currency & Number Formatting
export const USD_RATE_DOP = 58; // Default, will be overridden by config

export function fmtUSD(amount, options = {}) {
  const { minimumFractionDigits = 0, maximumFractionDigits = minimumFractionDigits, compact = false } = options;
  if (compact && Math.abs(amount) >= 1000) {
    return new Intl.NumberFormat('es-US', {
      style: 'currency',
      currency: 'USD',
      notation: 'compact',
      minimumFractionDigits: 0,
      maximumFractionDigits: 1
    }).format(amount);
  }
  return new Intl.NumberFormat('es-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits,
    maximumFractionDigits
  }).format(amount || 0);
}

export function fmtDOP(amount, options = {}) {
  const { minimumFractionDigits = 0, maximumFractionDigits = minimumFractionDigits, compact = false } = options;
  if (compact && Math.abs(amount) >= 1000) {
    return new Intl.NumberFormat('es-DO', {
      style: 'currency',
      currency: 'DOP',
      notation: 'compact',
      minimumFractionDigits: 0,
      maximumFractionDigits: 1
    }).format(amount);
  }
  return new Intl.NumberFormat('es-DO', {
    style: 'currency',
    currency: 'DOP',
    minimumFractionDigits,
    maximumFractionDigits
  }).format(amount || 0);
}

export function fmtNumber(amount, decimals = 2) {
  return new Intl.NumberFormat('es-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(amount || 0);
}

export function fmtPct(amount, decimals = 1) {
  return `${fmtNumber(amount, decimals)}%`;
}

export function parseUSD(str) {
  return parseFloat(String(str).replace(/[$,]/g, '')) || 0;
}

export function parseDOP(str) {
  return parseFloat(String(str).replace(/[$\s,]/g, '')) || 0;
}

// Convert using current rate from config
export function usdToDop(usd, rate = USD_RATE_DOP) {
  return (usd || 0) * rate;
}

export function dopToUsd(dop, rate = USD_RATE_DOP) {
  return (dop || 0) / rate;
}