// Utilidades generales: fechas, dinero, ids, escape HTML.

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2));

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const num = (x) => (x === '' || x == null || isNaN(Number(x)) ? 0 : Number(x));
export const round2 = (x) => Math.round(x * 100) / 100;

/* ---------- Fechas (ISO 'YYYY-MM-DD', mes 'YYYY-MM') ---------- */
const pad = (n) => String(n).padStart(2, '0');
export const D = {
  today() {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  },
  thisMonth() { return D.today().slice(0, 7); },
  ym(date) { return String(date || '').slice(0, 7); },
  day(date) { return Number(String(date).slice(8, 10)); },
  addMonths(ym, n) {
    let [y, m] = ym.split('-').map(Number);
    m += n;
    y += Math.floor((m - 1) / 12);
    m = ((((m - 1) % 12) + 12) % 12) + 1;
    return `${y}-${pad(m)}`;
  },
  diffMonths(a, b) { // b - a en meses
    const [ya, ma] = a.split('-').map(Number), [yb, mb] = b.split('-').map(Number);
    return (yb - ya) * 12 + (mb - ma);
  },
  daysInMonth(ym) { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); },
  dateIn(ym, day) { return `${ym}-${pad(clamp(Number(day) || 1, 1, D.daysInMonth(ym)))}`; },
  toDate(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); },
  daysBetween(a, b) { return Math.round((D.toDate(b) - D.toDate(a)) / 86400000); },
  addDays(iso, n) { const t = D.toDate(iso); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); },
  lastBusinessDay(ym) {
    let d = D.dateIn(ym, 31);
    while ([0, 6].includes(D.toDate(d).getUTCDay())) d = D.addDays(d, -1);
    return d;
  },
  monthLabel(ym, short = false) {
    const [y, m] = ym.split('-').map(Number);
    const n = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][m - 1];
    return short ? `${n.slice(0, 3)} ${String(y).slice(2)}` : `${n} ${y}`;
  },
  fmt(iso) { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y.slice(2)}`; },
  range(from, to) { const out = []; for (let m = from; m <= to; m = D.addMonths(m, 1)) out.push(m); return out; },
};

/* ---------- Dinero ---------- */
const nf0 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmt = {
  ars(x, dec = false) { const v = num(x); return (v < 0 ? '−$' : '$') + (dec ? nf2 : nf0).format(Math.abs(v)); },
  usd(x, dec = true) { const v = num(x); return (v < 0 ? '−US$' : 'US$') + (dec ? nf2 : nf0).format(Math.abs(v)); },
  money(x, moneda, dec) { return moneda === 'USD' ? fmt.usd(x, dec ?? true) : fmt.ars(x, dec); },
  n(x, d = 2) { return new Intl.NumberFormat('es-AR', { maximumFractionDigits: d }).format(num(x)); },
  pct(x, d = 1) { if (x == null || !isFinite(x)) return '—'; return new Intl.NumberFormat('es-AR', { maximumFractionDigits: d, minimumFractionDigits: d }).format(x * 100) + ' %'; },
  compact(x) {
    const v = Math.abs(num(x)), s = num(x) < 0 ? '−' : '';
    if (v >= 1e9) return s + '$' + nf2.format(v / 1e9).replace(/,00$/, '') + ' MM';
    if (v >= 1e6) return s + '$' + nf2.format(v / 1e6).replace(/,00$/, '') + ' M';
    if (v >= 1e3) return s + '$' + nf0.format(v / 1e3) + ' k';
    return s + '$' + nf0.format(v);
  },
};

export const sum = (arr, f = (x) => x) => arr.reduce((a, x) => a + num(f(x)), 0);
export const groupBy = (arr, f) => arr.reduce((m, x) => { const k = f(x); (m[k] ||= []).push(x); return m; }, {});
export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
