// Componentes de interfaz: íconos, hoja inferior con formularios, toasts, gráficos SVG simples.
import { esc, fmt, num } from './util.js';

export const ICON = {
  resumen: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
  movs: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  tarjetas: '<rect x="2" y="6" width="20" height="13" rx="2.5"/><path d="M2 10.5h20M6 15h4"/>',
  inversiones: '<path d="M3 17l6-6 4 4 8-8M14 7h7v7"/>',
  mas: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>',
  division: '<circle cx="8" cy="8" r="3.5"/><circle cx="16" cy="16" r="3.5"/><path d="M5 19L19 5"/>',
  prestamos: '<path d="M4 12h12M12 6l6 6-6 6"/><path d="M4 5v14"/>',
  ahorros: '<path d="M5 11a7 6 0 0 1 14 0v3a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z"/><path d="M9 17v3M15 17v3M12 5V3"/>',
  metas: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
  viajes: '<path d="M2.5 19.5h19M5 15l14-6.5a2 2 0 0 0-1.7-3.6L13 7 7 4 5 5l4 4-4 2-2-1-1 1 3 4z"/>',
  auto: '<path d="M5 16V11l2-5h10l2 5v5M3 16h18v2H3zM7 16v2M17 16v2"/><circle cx="7.5" cy="13" r=".8"/><circle cx="16.5" cy="13" r=".8"/>',
  inflacion: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  config: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  fijos: '<path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
  sync: '<path d="M20 11a8 8 0 0 0-14.9-3M4 13a8 8 0 0 0 14.9 3"/><path d="M4 4v4h4M20 20v-4h-4"/>',
  consultorio: '<path d="M7 3h10v18H7z"/><path d="M10 7h4M12 5v4M10 13h4M10 16h4"/>',
  cat: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
};
export const svg = (name, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24">${ICON[name] || ''}</svg>`;

/* ---------- Toast ---------- */
let toastT;
export function toast(msg, ms = 2200) {
  let t = document.querySelector('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), ms);
}

/* ---------- Parseo de números (acepta coma decimal) ---------- */
export function parseNum(s) {
  if (s == null) return '';
  let x = String(s).trim().replace(/\s|\$|US/g, '');
  if (x === '') return '';
  if (x.includes(',')) x = x.replace(/\./g, '').replace(',', '.');
  else if ((x.match(/\./g) || []).length > 1) x = x.replace(/\./g, '');
  const n = Number(x);
  return isNaN(n) ? '' : n;
}
const showNum = (v) => (v === '' || v == null ? '' : String(v).replace('.', ','));

/* ---------- Hoja inferior ---------- */
export function openSheet({ title, body, left = 'Cancelar', right = null, onRight, onClose }) {
  const bg = document.createElement('div'); bg.className = 'sheet-bg';
  const sh = document.createElement('div'); sh.className = 'sheet';
  sh.innerHTML = `<div class="hd"><button class="l">${esc(left)}</button><h2>${esc(title)}</h2><button class="r">${right ? esc(right) : ''}</button></div><div class="bd"></div>`;
  document.body.append(bg, sh);
  const bd = sh.querySelector('.bd');
  if (typeof body === 'string') bd.innerHTML = body; else if (body) bd.appendChild(body);
  requestAnimationFrame(() => { bg.classList.add('open'); sh.classList.add('open'); });
  const close = () => { bg.classList.remove('open'); sh.classList.remove('open'); setTimeout(() => { bg.remove(); sh.remove(); }, 260); onClose?.(); };
  bg.onclick = close;
  sh.querySelector('.l').onclick = close;
  if (right) sh.querySelector('.r').onclick = () => onRight?.(close);
  return { el: sh, bd, close };
}

/* ---------- Formularios ----------
   fields: {k, label, type: text|num|money|date|month|select|seg|switch|textarea|info|custom, opts, show(v), hint, big, cur}
   - money: guarda v[k] (número) y v[cur||'moneda'] (ARS/USD) */
export function openForm({ title, rec = {}, groups, onSave, onDelete, deleteLabel = 'Eliminar', saveLabel = 'Guardar', afterRender }) {
  const v = { ...rec };
  for (const g of groups) for (const f of g.fields) if (v[f.k] === undefined && f.def !== undefined) v[f.k] = typeof f.def === 'function' ? f.def(v) : f.def;
  const wrap = document.createElement('div');
  const render = () => {
    const html = groups.map((g) => {
      if (g.show && !g.show(v)) return '';
      const fs = g.fields.filter((f) => !f.show || f.show(v));
      if (!fs.length) return '';
      return `<div class="fgroup">${g.title ? `<div class="gt">${esc(g.title)}</div>` : ''}${fs.map((f) => fieldHtml(f, v)).join('')}</div>${g.note ? `<div class="note">${typeof g.note === 'function' ? g.note(v) : g.note}</div>` : ''}`;
    }).join('');
    wrap.innerHTML = html + (onDelete && rec.id ? `<button class="btn danger" data-del>${esc(deleteLabel)}</button>` : '');
    afterRender?.(wrap, v, render);
  };
  const all = () => groups.flatMap((g) => g.fields);
  wrap.addEventListener('input', (e) => {
    const k = e.target.dataset.k; if (!k) return;
    const f = all().find((x) => x.k === k);
    if (e.target.dataset.cur) v[e.target.dataset.cur] = e.target.value;
    else if (f && ['num', 'money'].includes(f.type)) v[k] = parseNum(e.target.value);
    else if (f?.type === 'switch') v[k] = e.target.checked;
    else v[k] = e.target.value;
    if (f?.live) f.live(v, wrap);
  });
  wrap.addEventListener('change', (e) => {
    const k = e.target.dataset.k; if (!k) return;
    const f = all().find((x) => x.k === k);
    if (e.target.tagName === 'SELECT' || f?.type === 'switch' || e.target.dataset.cur || f?.rerender) { f?.onChange?.(v); render(); }
  });
  wrap.addEventListener('click', (e) => {
    const b = e.target.closest('[data-segk]');
    if (b) { const f = all().find((x) => x.k === b.dataset.segk); v[b.dataset.segk] = b.dataset.val; f?.onChange?.(v); render(); return; }
    const s = e.target.closest('[data-sug]');
    if (s) { const f = all().find((x) => x.k === s.dataset.k); f?.onPick?.(v, s.dataset.sug); render(); return; }
    if (e.target.closest('[data-del]')) {
      if (confirm('¿Eliminar este registro?')) { onDelete(rec); sheet.close(); }
    }
  });
  render();
  const sheet = openSheet({
    title, body: wrap, right: saveLabel,
    onRight: (close) => {
      for (const f of all()) {
        if (f.show && !f.show(v)) continue;
        if (f.required && (v[f.k] === '' || v[f.k] == null)) { toast(`Completá: ${f.label}`); return; }
      }
      const r = onSave(v);
      if (r !== false) close();
    },
  });
  return { sheet, v, render };
}
function opts(f, v) { return typeof f.opts === 'function' ? f.opts(v) : f.opts || []; }
function fieldHtml(f, v) {
  const val = v[f.k];
  const lab = `<label>${esc(f.label || '')}</label>`;
  const hint = f.hint ? `<div class="hint">${typeof f.hint === 'function' ? f.hint(v) : esc(f.hint)}</div>` : '';
  switch (f.type) {
    case 'info': return `<div class="field col"><div class="small mut">${typeof f.html === 'function' ? f.html(v) : f.html}</div></div>`;
    case 'custom': return f.html(v);
    case 'textarea': return `<div class="field col">${lab}<textarea data-k="${f.k}" placeholder="${esc(f.placeholder || '')}">${esc(val ?? '')}</textarea></div>`;
    case 'switch': return `<div class="field">${lab}<div class="ctl"><label class="switch"><input type="checkbox" data-k="${f.k}" ${val ? 'checked' : ''}><span></span></label></div></div>${hint ? `<div class="field col">${hint}</div>` : ''}`;
    case 'seg': return `<div class="field ${f.label ? '' : 'col'}">${f.label ? lab : ''}<div class="seg">${opts(f, v).map((o) => `<button type="button" data-segk="${f.k}" data-val="${esc(o.v)}" class="${String(val) === String(o.v) ? 'on' : ''}">${esc(o.l)}</button>`).join('')}</div></div>`;
    case 'select': return `<div class="field">${lab}<div class="ctl"><select data-k="${f.k}">${f.empty !== false ? `<option value="">${esc(f.empty || '—')}</option>` : ''}${opts(f, v).map((o) => o.group ? `<optgroup label="${esc(o.group)}">${o.items.map((i) => `<option value="${esc(i.v)}" ${String(val) === String(i.v) ? 'selected' : ''}>${esc(i.l)}</option>`).join('')}</optgroup>` : `<option value="${esc(o.v)}" ${String(val) === String(o.v) ? 'selected' : ''}>${esc(o.l)}</option>`).join('')}</select></div></div>`;
    case 'money': {
      const ck = f.cur || 'moneda';
      const curSel = f.fixedCur ? `<span class="cur">${esc(f.fixedCur)}</span>` : `<select class="cur" data-k="${ck}" data-cur="${ck}"><option ${v[ck] !== 'USD' ? 'selected' : ''}>ARS</option><option ${v[ck] === 'USD' ? 'selected' : ''}>USD</option></select>`;
      return `<div class="field ${f.big ? 'big' : ''}">${f.big ? '' : lab}<div class="ctl">${curSel}<input data-k="${f.k}" inputmode="decimal" autocomplete="off" placeholder="${esc(f.placeholder || '0')}" value="${esc(showNum(val))}"></div></div>${hint ? `<div class="field col">${hint}</div>` : ''}${f.suggest ? f.suggest(v) : ''}`;
    }
    case 'num': return `<div class="field">${lab}<div class="ctl"><input data-k="${f.k}" inputmode="decimal" autocomplete="off" placeholder="${esc(f.placeholder || '')}" value="${esc(showNum(val))}">${f.unit ? `<span class="mut small">${esc(f.unit)}</span>` : ''}</div></div>${hint ? `<div class="field col">${hint}</div>` : ''}`;
    case 'date': case 'month': return `<div class="field">${lab}<div class="ctl"><input type="${f.type}" data-k="${f.k}" value="${esc(val ?? '')}"></div></div>${hint ? `<div class="field col">${hint}</div>` : ''}`;
    default: return `<div class="field">${lab}<div class="ctl"><input data-k="${f.k}" autocomplete="off" placeholder="${esc(f.placeholder || '')}" value="${esc(val ?? '')}" ${f.list ? `list="${f.list}"` : ''}></div></div>${hint ? `<div class="field col">${hint}</div>` : ''}${f.suggest ? f.suggest(v) : ''}`;
  }
}

/* ---------- Gráficos ---------- */
/** Barras agrupadas por mes. series: [{name, color, values[]}], labels[] */
export function barChart({ labels, series, h = 150, fmtY = fmt.compact }) {
  const W = 340, pad = { l: 48, r: 6, t: 8, b: 20 };
  const max = Math.max(1, ...series.flatMap((s) => s.values.map((x) => Math.abs(num(x)))));
  const nice = niceMax(max);
  const iw = W - pad.l - pad.r, ih = h - pad.t - pad.b;
  const gw = iw / Math.max(1, labels.length), bw = Math.min(16, (gw - 6) / series.length);
  let out = '';
  for (let i = 0; i <= 3; i++) { const y = pad.t + ih - (ih * i) / 3; out += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${y}" y2="${y}"/><text x="${pad.l - 4}" y="${y + 3}" text-anchor="end">${esc(fmtY((nice * i) / 3))}</text>`; }
  labels.forEach((lb, i) => {
    const x0 = pad.l + gw * i + (gw - bw * series.length) / 2;
    series.forEach((s, j) => {
      const v = Math.max(0, num(s.values[i]));
      const bh = (ih * v) / nice;
      out += `<rect x="${x0 + j * bw}" y="${pad.t + ih - bh}" width="${bw - 2}" height="${bh}" rx="3" fill="${s.color}"/>`;
    });
    out += `<text x="${pad.l + gw * i + gw / 2}" y="${h - 5}" text-anchor="middle">${esc(lb)}</text>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${h}">${out}</svg>`;
}
export function lineChart({ labels, series, h = 150, fmtY = (x) => fmt.pct(x, 0), zero = true }) {
  const W = 340, pad = { l: 48, r: 8, t: 8, b: 20 };
  const vals = series.flatMap((s) => s.values.filter((x) => x != null && isFinite(x)));
  if (!vals.length) return '<div class="empty small">Sin datos todavía</div>';
  let lo = Math.min(...vals, zero ? 0 : Infinity), hi = Math.max(...vals, zero ? 0 : -Infinity);
  if (hi === lo) { hi += 1; lo -= 1; }
  const iw = W - pad.l - pad.r, ih = h - pad.t - pad.b;
  const X = (i) => pad.l + (labels.length < 2 ? iw / 2 : (iw * i) / (labels.length - 1));
  const Y = (v) => pad.t + ih - (ih * (v - lo)) / (hi - lo);
  let out = '';
  for (let i = 0; i <= 3; i++) { const v = lo + ((hi - lo) * i) / 3; out += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${pad.l - 4}" y="${Y(v) + 3}" text-anchor="end">${esc(fmtY(v))}</text>`; }
  const step = Math.ceil(labels.length / 7);
  labels.forEach((lb, i) => { if (i % step === 0 || i === labels.length - 1) out += `<text x="${X(i)}" y="${h - 5}" text-anchor="middle">${esc(lb)}</text>`; });
  for (const s of series) {
    let d = '', pen = false;
    s.values.forEach((v, i) => { if (v == null || !isFinite(v)) { pen = false; return; } d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`; pen = true; });
    out += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
    s.values.forEach((v, i) => { if (v != null && isFinite(v) && labels.length < 16) out += `<circle cx="${X(i)}" cy="${Y(v)}" r="2.6" fill="${s.color}"/>`; });
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${h}">${out}</svg>`;
}
function niceMax(x) { const p = Math.pow(10, Math.floor(Math.log10(x))); const m = x / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; }
export function stackBar(parts) {
  const tot = parts.reduce((a, p) => a + Math.max(0, p.v), 0) || 1;
  return `<div class="stack">${parts.map((p) => `<i style="width:${(Math.max(0, p.v) / tot) * 100}%;background:${p.color}"></i>`).join('')}</div><div class="legend">${parts.map((p) => `<span><i style="background:${p.color}"></i>${esc(p.l)} ${p.txt ?? ''}</span>`).join('')}</div>`;
}
/** Colores bien distintos entre sí para gráficos (los de las categorías se repiten). */
export const PALETA = ['#8fc3e0', '#e7a3b8', '#9fd0b0', '#f0b98f', '#b4a5e4', '#e9cf73', '#a9b8cf'];
/** Anillo: parts [{l, v, color}], con el total (o un texto) en el centro y leyenda con %. */
export function donut(parts, { centro = '', sub = '', size = 150 } = {}) {
  const ps = parts.filter((p) => p.v > 0);
  const tot = ps.reduce((a, p) => a + p.v, 0);
  if (!tot) return '<div class="empty small">Sin datos todavía</div>';
  const R = 52, C = 2 * Math.PI * R;
  let off = 0, arcs = '';
  for (const p of ps) { const len = (p.v / tot) * C; arcs += `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${p.color}" stroke-width="20" stroke-dasharray="${Math.max(0, len - 1.5)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"/>`; off += len; }
  return `<div class="row" style="gap:14px;align-items:center"><svg viewBox="0 0 140 140" style="width:${size}px;height:${size}px;flex:none">${arcs}
    <text x="70" y="68" text-anchor="middle" style="font-size:15px;font-weight:700;fill:var(--tx)">${esc(centro)}</text><text x="70" y="86" text-anchor="middle" style="font-size:10px;fill:var(--mut)">${esc(sub)}</text></svg>
    <div class="grow small">${ps.map((p) => `<div class="row" style="gap:6px;margin:3px 0"><i style="width:10px;height:10px;border-radius:3px;background:${p.color};flex:none"></i><span class="grow" style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.l)}</span><b>${fmt.pct(p.v / tot, 0)}</b></div>`).join('')}</div></div>`;
}
/** Barras apiladas por mes: series [{name, color, values[]}]. */
export function stackedBars({ labels, series, h = 150, fmtY = fmt.compact }) {
  const W = 340, pad = { l: 48, r: 6, t: 8, b: 20 };
  const tots = labels.map((_, i) => series.reduce((a, s) => a + Math.max(0, num(s.values[i])), 0));
  const nice = niceMax(Math.max(1, ...tots));
  const iw = W - pad.l - pad.r, ih = h - pad.t - pad.b, gw = iw / Math.max(1, labels.length), bw = Math.min(26, gw - 8);
  let out = '';
  for (let i = 0; i <= 3; i++) { const y = pad.t + ih - (ih * i) / 3; out += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${y}" y2="${y}"/><text x="${pad.l - 4}" y="${y + 3}" text-anchor="end">${esc(fmtY((nice * i) / 3))}</text>`; }
  labels.forEach((lb, i) => {
    let y = pad.t + ih;
    const x = pad.l + gw * i + (gw - bw) / 2;
    for (const s of series) { const v = Math.max(0, num(s.values[i])); const bh = (ih * v) / nice; y -= bh; if (bh > 0) out += `<rect x="${x}" y="${y}" width="${bw}" height="${bh}" fill="${s.color}"/>`; }
    out += `<text x="${pad.l + gw * i + gw / 2}" y="${h - 5}" text-anchor="middle">${esc(lb)}</text>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${h}">${out}</svg><div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>`;
}
export const progress = (pct, color = 'var(--pos)') => `<div class="bar"><i style="width:${Math.max(0, Math.min(100, pct * 100))}%;background:${color}"></i></div>`;
