// Indicadores económicos (argentinadatos.com) y comparativa de aumentos contra la inflación.
// Datos públicos: IPC mensual e interanual (INDEC), riesgo país y tasas de plazo fijo por banco.
// Se guardan en la caché local (no se sincronizan) y se refrescan una vez por día.
import { state, setCache, live, upsert } from './store.js';
import { D, num } from './util.js';

const API = 'https://api.argentinadatos.com/v1/finanzas';
const DIA = 24 * 3600e3;
const pct = (v) => (Math.abs(num(v)) > 1 ? num(v) / 100 : num(v)); // la API a veces da 3,2 (%) y a veces 0,032

async function json(path) { const r = await fetch(API + path); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json(); }

/** Trae los indicadores (como mucho una vez por día, salvo forzar). Copia el IPC a la tabla de inflación de la app. */
export async function refrescarIndicadores(forzar = false) {
  const c = state.cache.eco;
  if (!forzar && c && Date.now() - c.at < DIA) return c;
  const [ipc, inter, riesgo, pf] = await Promise.allSettled([json('/indices/inflacion'), json('/indices/inflacionInteranual'), json('/indices/riesgo-pais/ultimo'), json('/tasas/plazoFijo')]);
  const eco = { at: Date.now(), ...(c || {}) };
  if (ipc.status === 'fulfilled') eco.ipc = Object.fromEntries(ipc.value.map((x) => [String(x.fecha).slice(0, 7), num(x.valor) / 100]));
  if (inter.status === 'fulfilled') eco.interanual = inter.value.slice(-24).map((x) => ({ ym: String(x.fecha).slice(0, 7), valor: num(x.valor) / 100 }));
  if (riesgo.status === 'fulfilled') eco.riesgo = riesgo.value;
  if (pf.status === 'fulfilled') eco.pf = pf.value.map((b) => ({ entidad: b.entidad, tna: pct(b.tnaClientes), tnaNo: pct(b.tnaNoClientes), enlace: b.enlace })).filter((b) => b.tna > 0).sort((a, b) => b.tna - a.tna);
  eco.error = [ipc, inter, riesgo, pf].some((x) => x.status === 'rejected') ? 'Algunos datos no se pudieron traer' : null;
  setCache({ eco });
  copiarIPC(eco.ipc);
  return eco;
}
/** El IPC oficial completa la tabla de Inflación (desde 24 meses atrás); lo cargado a mano no se pisa. */
function copiarIPC(ipc) {
  if (!ipc) return;
  const desde = D.addMonths(D.thisMonth(), -24);
  for (const [ym, v] of Object.entries(ipc)) {
    if (ym < desde) continue;
    const cur = live('ipc').find((r) => r.id === ym);
    if (cur?.manual || (cur && Math.abs(num(cur.valor) - v) < 1e-9)) continue;
    upsert('ipc', { id: ym, valor: v, fuente: 'argentinadatos' });
  }
}

/** IPC por mes: oficial de la caché, con lo cargado a mano encima. */
export function mapaIPC() {
  const m = { ...(state.cache.eco?.ipc || {}) };
  for (const r of live('ipc')) m[r.id] = num(r.valor);
  return m;
}
/** Inflación acumulada entre el nivel de precios de m0 y el de m1 (meses m0+1 … m1). Usa los meses publicados. */
export function ipcAcumulado(m0, m1, ipc = mapaIPC()) {
  let f = 1, hasta = null, faltan = 0;
  for (let m = D.addMonths(m0, 1); m <= m1; m = D.addMonths(m, 1)) { if (ipc[m] != null) { f *= 1 + ipc[m]; hasta = m; } else faltan++; }
  return { valor: f - 1, hasta, faltan };
}

/* ---------- Aumentos contra la inflación ---------- */
/** Serie mensual de un concepto: {ym → monto en pesos}. */
function serieFijo(rec) {
  const s = {};
  for (const m of live('movs')) if (m.recurrenteId === rec.id && m.estado !== 'pendiente' && (m.moneda || 'ARS') === 'ARS') s[D.ym(m.fecha)] = (s[D.ym(m.fecha)] || 0) + num(m.monto);
  return s;
}
function serieIngreso(persona, cat) {
  const s = {};
  for (const m of live('movs')) if (m.clase === 'ingreso' && m.deQuien === persona && m.categoriaId === cat && (m.moneda || 'ARS') === 'ARS') s[D.ym(m.fecha)] = (s[D.ym(m.fecha)] || 0) + num(m.monto);
  return s;
}
/** Compara el primer y el último mes con dato dentro de la ventana (por defecto 12 meses). */
export function comparar(serie, meses = 12, hoy = D.thisMonth(), ipc = mapaIPC()) {
  const ms = Object.keys(serie).filter((m) => m >= D.addMonths(hoy, -meses) && m <= hoy && serie[m] > 0).sort();
  if (ms.length < 2) return null;
  const m0 = ms[0], m1 = ms[ms.length - 1];
  const aumento = serie[m1] / serie[m0] - 1;
  const inf = ipcAcumulado(m0, m1, ipc);
  if (!inf.hasta) return null;
  // Si el último IPC publicado es anterior a m1, se compara contra la inflación hasta donde hay dato
  return { m0, m1, v0: serie[m0], v1: serie[m1], aumento, inflacion: inf.valor, ipcHasta: inf.hasta, faltan: inf.faltan, pp: (aumento - inf.valor) * 100, real: (1 + aumento) / (1 + inf.valor) - 1 };
}
/** Todos los conceptos comparables: fijos mensuales (gastos) e ingresos por persona y categoría. */
export function aumentosVsInflacion(meses = 12) {
  const ipc = mapaIPC(), out = [];
  for (const r of live('recurrentes')) {
    if (r.clase !== 'fijo') continue;
    const c = comparar(serieFijo(r), meses, D.thisMonth(), ipc);
    if (c) out.push({ tipo: 'gasto', nombre: r.desc, ...c });
  }
  const grupos = new Set(live('movs').filter((m) => m.clase === 'ingreso').map((m) => `${m.deQuien}|${m.categoriaId}`));
  for (const g of grupos) {
    const [persona, cat] = g.split('|');
    const c = comparar(serieIngreso(persona, cat), meses, D.thisMonth(), ipc);
    if (c) out.push({ tipo: 'ingreso', persona, cat, ...c });
  }
  return out.sort((a, b) => (a.tipo === b.tipo ? b.pp - a.pp : a.tipo === 'ingreso' ? -1 : 1));
}

/** Tasa real de un plazo fijo a 30 días contra la última inflación mensual publicada. */
export function tasaReal(tna, ipcMes) {
  const mensual = (num(tna) * 30) / 365;
  return { mensual, real: (1 + mensual) / (1 + num(ipcMes)) - 1 };
}
