// Date utilities for 30-day rolling periods
export function today() {
  return new Date().toISOString().split('T')[0];
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function formatDateShort(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' });
}

export function addDays(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

export function addMonths(dateStr, months) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setMonth(d.getMonth() + months);
  return d.toISOString().split('T')[0];
}

export function getMonthStart(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(1);
  return d.toISOString().split('T')[0];
}

export function getMonthEnd(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setMonth(d.getMonth() + 1);
  d.setDate(0);
  return d.toISOString().split('T')[0];
}

export function get30DayRange(startDate) {
  const start = new Date(startDate + 'T00:00:00');
  const end = new Date(start);
  end.setDate(end.getDate() + 29);
  return {
    start: start.toISOString().split('T')[0],
    end: end.toISOString().split('T')[0]
  };
}

export function getDaysInRange(startDate, endDate) {
  const days = [];
  const current = new Date(startDate + 'T00:00:00');
  const end = new Date(endDate + 'T00:00:00');
  
  while (current <= end) {
    days.push(current.toISOString().split('T')[0]);
    current.setDate(current.getDate() + 1);
  }
  return days;
}

export function isQuincenaDay(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  const day = d.getDate();
  return day === 15 || day === 30 || day === 31;
}

export function getQuincenaDaysInRange(startDate, endDate) {
  const days = getDaysInRange(startDate, endDate);
  return days.filter(d => {
    const day = new Date(d + 'T00:00:00').getDate();
    return day === 15 || day === 30 || day === 31;
  });
}

export function dateToKey(dateStr) {
  return dateStr.replace(/-/g, '');
}

export function keyToDate(key) {
  return `${key.slice(0,4)}-${key.slice(4,6)}-${key.slice(6,8)}`;
}