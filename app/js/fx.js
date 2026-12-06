// Tipo de cambio: cotización del día (dolarapi.com) e historial (argentinadatos.com).
// TC usado de un mes = 1) el cargado a mano o congelado para ese mes; 2) mes actual: cotización del día;
// 3) mes pasado: cierre del último día hábil del historial; 4) TC de referencia de Ajustes.
import { state, setCache, live, upsert } from './store.js';
import { D } from './util.js';

export const CASAS = { oficial: 'Oficial', bolsa: 'MEP', contadoconliqui: 'CCL', blue: 'Blue', tarjeta: 'Tarjeta', mayorista: 'Mayorista' };

export async function refreshFx() {
  try {
    const r = await fetch('https://dolarapi.com/v1/dolares', { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    const arr = await r.json();
    const fx = { at: Date.now(), casas: {} };
    for (const x of arr) fx.casas[x.casa] = { compra: x.compra, venta: x.venta, fecha: x.fechaActualizacion };
    setCache({ fx });
  } catch (e) { console.warn('dolarapi', e); }
  await refreshHist(state.config.tcTipo);
  if (state.config.tcTipo !== 'contadoconliqui') await refreshHist('contadoconliqui');
  freezePastMonths();
}

async function refreshHist(casa) {
  const h = state.cache.fxHist?.[casa];
  if (h && Date.now() - h.at < 12 * 3600e3) return;
  try {
    const r = await fetch(`https://api.argentinadatos.com/v1/cotizaciones/dolares/${casa}`);
    if (!r.ok) throw new Error(r.status);
    const arr = await r.json();
    const map = {};
    for (const x of arr) if (x.fecha >= '2024-01-01') map[x.fecha] = { compra: x.compra, venta: x.venta };
    setCache({ fxHist: { ...state.cache.fxHist, [casa]: { at: Date.now(), map } } });
  } catch (e) { console.warn('argentinadatos', casa, e); }
}

/** Cotización de una casa en una fecha (busca hacia atrás hasta 10 días). */
export function quoteOn(fecha, casa = state.config.tcTipo, lado = state.config.tcLado, strict = false) {
  const today = D.today();
  if (fecha >= today) {
    const c = state.cache.fx?.casas?.[casa];
    if (c && c[lado]) return c[lado];
  }
  const map = state.cache.fxHist?.[casa]?.map || {};
  let d = fecha;
  for (let i = 0; i < 10; i++) { if (map[d]?.[lado]) return map[d][lado]; d = D.addDays(d, -1); }
  if (strict || fecha < today) return null; // sin historial para una fecha pasada: no inventar con la de hoy
  const c = state.cache.fx?.casas?.[casa];
  return c?.[lado] || null;
}

/** TC usado para convertir USD→ARS en el mes ym. */
export function tcMes(ym) {
  const rec = live('tcMes').find((r) => r.id === ym);
  if (rec && Number(rec.valor) > 0) return Number(rec.valor);
  const auto = ym >= D.thisMonth() ? quoteOn(D.today()) : quoteOn(D.lastBusinessDay(ym));
  // Mes pasado sin historial (offline): se usa provisoriamente la de hoy, sin congelarla
  return auto || quoteOn(D.today()) || Number(state.config.tcRef) || 1;
}
export const tcHoy = () => quoteOn(D.today()) || Number(state.config.tcRef) || 1;
export const hayHistorial = (casa = state.config.tcTipo) => !!state.cache.fxHist?.[casa]?.map && Object.keys(state.cache.fxHist[casa].map).length > 0;
export const cclHoy = () => quoteOn(D.today(), 'contadoconliqui', 'venta') || tcHoy();

/** Fija el TC de meses ya cerrados (que tengan movimientos) para que ambos teléfonos usen el mismo valor. */
function freezePastMonths() {
  if (!hayHistorial()) return;
  const meses = new Set(live('movs').map((m) => D.ym(m.fecha)));
  const cur = D.thisMonth();
  for (const ym of meses) {
    if (ym >= cur || live('tcMes').some((r) => r.id === ym)) continue;
    const v = quoteOn(D.lastBusinessDay(ym), undefined, undefined, true);
    if (v) upsert('tcMes', { id: ym, valor: v, fuente: `auto ${state.config.tcTipo} ${state.config.tcLado}` });
  }
}

/** IPC mensual (variación %) desde argentinadatos. Devuelve [{ym, valor}] con valor en fracción. */
export async function fetchIPC() {
  const r = await fetch('https://api.argentinadatos.com/v1/finanzas/indices/inflacion');
  if (!r.ok) throw new Error('No se pudo traer el IPC (' + r.status + ')');
  const arr = await r.json();
  return arr.map((x) => ({ ym: String(x.fecha).slice(0, 7), valor: Number(x.valor) / 100 }));
}
