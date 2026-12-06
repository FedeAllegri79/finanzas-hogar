// Estado de la app, persistencia en IndexedDB y fusión por registro (para sincronizar dos teléfonos).
import { uid } from './util.js';

export const COLLS = [
  'movs',        // ingresos, gastos fijos y variables (incluye consumos con tarjeta)
  'recurrentes', // plantillas de gastos/ingresos fijos que se repiten cada mes
  'categorias',
  'tarjetas',
  'resumenes',   // datos reales de cada resumen de tarjeta (por tarjeta y mes de vencimiento)
  'transf',      // transferencias entre Fede y April
  'prestamos',
  'movPrest',    // recibido / devolución
  'ahorros',
  'metas',
  'viajes',
  'viajeItems',
  'auto',
  'ipc',         // id = 'YYYY-MM'
  'tcMes',       // id = 'YYYY-MM'
  'divMes',      // override del método de división por mes; id = 'YYYY-MM'
  'activos',
  'operaciones',
  'snapshots',   // valor total de la cartera por día; id = 'YYYY-MM-DD'
  'reglas',      // clasificación aprendida al importar PDF/fotos; id = 'r_<clave normalizada>'
];

/* ---------- Categorías por defecto (las del Excel) con ids fijos para que no se dupliquen al sincronizar ---------- */
const CAT_SEED = {
  ingreso: ['Sueldo', 'Aguinaldo', 'Bono / Premio', 'Freelance', 'Honorarios profesionales', 'Horas extra', 'Alquileres cobrados', 'Intereses / Inversiones', 'Venta', 'Reintegro', 'Regalo', 'Otros'],
  fijo: ['Alquiler / Hipoteca', 'Expensas', 'Luz', 'Gas', 'Agua', 'Internet', 'Celular', 'Prepaga / Salud', 'Seguro auto', 'Patente', 'Seguro hogar', 'Educación', 'Suscripciones', 'Gimnasio', 'Impuestos / Tasas', 'Cuotas / Préstamos', 'Otros fijos'],
  variable: ['Supermercado', 'Verdulería / Carnicería', 'Comida afuera / Delivery', 'Transporte público / Apps', 'Peajes / Estacionamiento', 'Mantenimiento auto', 'Salud / Farmacia', 'Ropa / Calzado', 'Hogar', 'Mascotas', 'Ocio / Salidas', 'Regalos', 'Cuidado personal', 'Cursos / Libros', 'Tecnología', 'Viajes', 'Otros variables'],
};
const PALETTE = ['#e7a3b8', '#f0b98f', '#e9cf73', '#9fd0b0', '#8fc3e0', '#b4a5e4', '#d79ad3', '#a7d7d7', '#c4b48a', '#a9b8cf', '#f2a6a0', '#9cc7a0'];
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
export function seedCategorias() {
  const out = [];
  for (const [tipo, list] of Object.entries(CAT_SEED))
    list.forEach((nombre, i) => out.push({ id: `cat_${tipo}_${slug(nombre)}`, tipo, nombre, color: PALETTE[i % PALETTE.length], presupuesto: 0, updatedAt: 0 }));
  return out;
}

export const DEFAULT_CONFIG = {
  id: 'config',
  updatedAt: 0,
  personas: { fede: 'Fede', april: 'April' },
  tcRef: 1500,          // respaldo si no hay TC del mes
  tcTipo: 'oficial',    // oficial | blue | bolsa (MEP) | contadoconliqui
  tcLado: 'venta',
  divMetodo: 'proporcional', // 5050 | proporcional | personalizado
  divPct: 0.6,          // % de Fede en "personalizado"
  finnhubKey: '',
  alertaCuotasPct: 60,
};

export function emptyState() {
  const s = { v: 1, config: { ...DEFAULT_CONFIG }, cache: { fx: null, fxHist: {}, precios: {}, metricas: {}, recos: {} } };
  for (const c of COLLS) s[c] = [];
  s.categorias = seedCategorias();
  return s;
}

export let state = emptyState();
/** Se incrementa con cada cambio (para invalidar cachés de cálculo). */
export let rev = 0;
/* Reloj híbrido: nunca menor que lo ya visto, así un teléfono con la hora atrasada no pierde siempre. */
function now() {
  const seen = Number(localStorage.getItem('fin.clock')) || 0;
  const t = Math.max(Date.now(), seen + 1);
  localStorage.setItem('fin.clock', t);
  return t;
}
function see(t) { if ((t || 0) > (Number(localStorage.getItem('fin.clock')) || 0)) localStorage.setItem('fin.clock', t); }
const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
const emit = (why) => { rev++; listeners.forEach((fn) => fn(why)); };

/* ---------- Lectura ---------- */
export const live = (coll) => state[coll].filter((r) => !r.deleted);
export const byId = (coll, id) => state[coll].find((r) => r.id === id && !r.deleted);
export const P = (id) => state.config.personas[id] || (id === 'compartido' ? 'Compartido' : id === 'comun' ? 'Cuenta común' : id === 'hogar' ? 'Hogar' : id);

/* ---------- Escritura ---------- */
let deviceId = localStorage.getItem('fin.device') || uid();
localStorage.setItem('fin.device', deviceId);
export const whoAmI = () => localStorage.getItem('fin.yo') || 'fede';

export function upsert(coll, rec) {
  const r = { ...rec, id: rec.id || uid(), updatedAt: now(), by: whoAmI() };
  const i = state[coll].findIndex((x) => x.id === r.id);
  if (i >= 0) state[coll][i] = r; else state[coll].push(r);
  persist();
  emit({ coll, id: r.id });
  return r;
}
export function remove(coll, id) {
  const i = state[coll].findIndex((x) => x.id === id);
  if (i < 0) return;
  state[coll][i] = { id, deleted: true, updatedAt: now(), by: whoAmI() };
  persist();
  emit({ coll, id, deleted: true });
}
export function setConfig(patch) {
  const t = now();
  const ts = { ...(state.config._ts || {}) };
  for (const k of Object.keys(patch)) ts[k] = t;
  state.config = { ...state.config, ...patch, _ts: ts, updatedAt: t };
  persist();
  emit({ coll: 'config' });
}
export function setCache(patch) {
  state.cache = { ...state.cache, ...patch };
  rev++;
  persist(false);
}

/* ---------- Fusión (sync) ----------
   Regla: por cada registro gana el updatedAt más alto. Las bajas son "lápidas" (deleted:true),
   así una baja en un teléfono no reaparece al sincronizar con el otro. */
const RESERVED = new Set(['v', 'config', 'cache', ...COLLS]);
function mergePagos(a = [], b = []) {
  const m = new Map();
  for (const x of [...a, ...b]) { const k = x.id || `${x.fecha}|${x.ars}|${x.usd}`; const cur = m.get(k); if (!cur || (x.updatedAt || 0) > (cur.updatedAt || 0)) m.set(k, { ...x, id: k }); }
  return [...m.values()];
}
export function mergeStates(local, remote) {
  const out = { ...local };
  for (const c of COLLS) {
    const map = new Map();
    for (const r of local[c] || []) map.set(r.id, r);
    for (const r of remote[c] || []) {
      see(r.updatedAt);
      const cur = map.get(r.id);
      let win = !cur || (r.updatedAt || 0) > (cur.updatedAt || 0) ? r : cur;
      // Pagos de tarjeta: se unen por id (dos teléfonos pueden cargar pagos distintos al mismo resumen)
      if (c === 'resumenes' && cur && !cur.deleted && !r.deleted) win = { ...win, pagos: mergePagos(cur.pagos, r.pagos) };
      map.set(r.id, win);
    }
    out[c] = [...map.values()];
  }
  // Config: cada clave gana por su propia marca de tiempo
  const lc = { ...DEFAULT_CONFIG, ...(local.config || {}) }, rc = { ...DEFAULT_CONFIG, ...(remote.config || {}) };
  const lts = lc._ts || {}, rts = rc._ts || {};
  const cfg = { ...lc }, ts = { ...lts };
  for (const k of new Set([...Object.keys(lc), ...Object.keys(rc)])) {
    if (k === '_ts' || k === 'updatedAt') continue;
    const tl = lts[k] ?? lc.updatedAt ?? 0, tr = rts[k] ?? rc.updatedAt ?? 0;
    if (tr > tl && k in rc) { cfg[k] = rc[k]; ts[k] = tr; }
  }
  cfg._ts = ts; cfg.updatedAt = Math.max(lc.updatedAt || 0, rc.updatedAt || 0);
  see(cfg.updatedAt);
  out.config = cfg;
  // Claves que esta versión no conoce (de una versión más nueva de la app): se conservan
  for (const k of Object.keys(remote)) if (!RESERVED.has(k) && !(k in out)) out[k] = remote[k];
  return out;
}
export function syncPayload() {
  const p = { v: 1, config: state.config };
  for (const k of Object.keys(state)) if (!RESERVED.has(k)) p[k] = state[k];
  // Orden estable por id: el mismo contenido produce el mismo JSON en los dos teléfonos
  for (const c of COLLS) p[c] = [...state[c]].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return p;
}
export function applyMerged(remote) {
  const before = JSON.stringify(syncPayload());
  state = { ...mergeStates(state, remote), cache: state.cache };
  const changed = before !== JSON.stringify(syncPayload());
  persist(false);
  if (changed) emit({ coll: '*', sync: true });
  return changed;
}
export function replaceState(s) {
  const base = emptyState();
  state = { ...base, ...s, config: { ...DEFAULT_CONFIG, ...(s.config || {}) }, cache: { ...base.cache, ...(s.cache || {}) } };
  for (const c of COLLS) state[c] ||= [];
  persist();
  emit({ coll: '*' });
}

/* ---------- IndexedDB ---------- */
const DB = 'finanzas-hogar', STORE = 'kv';
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export async function idbSet(key, val) {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(val, key);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}
export async function idbGet(key) {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE, 'readonly');
    const q = tx.objectStore(STORE).get(key);
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}

let saveTimer, dirtyListeners = new Set();
export const onLocalEdit = (fn) => dirtyListeners.add(fn);
function persist(userEdit = true) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => idbSet('state', JSON.parse(JSON.stringify(state))).catch((e) => console.error('IDB', e)), 150);
  if (userEdit) dirtyListeners.forEach((fn) => fn());
}
export async function load() {
  try {
    const s = await idbGet('state');
    if (s) {
      const base = emptyState();
      state = { ...base, ...s, config: { ...DEFAULT_CONFIG, ...s.config }, cache: { ...base.cache, ...(s.cache || {}) } };
      for (const c of COLLS) state[c] ||= [];
      // Categorías nuevas del seed que no estén (por ej. tras actualizar la app)
      const ids = new Set(state.categorias.map((c) => c.id));
      for (const c of seedCategorias()) if (!ids.has(c.id)) state.categorias.push(c);
    }
  } catch (e) { console.error('No se pudo leer IndexedDB', e); }
  rev++;
  return state;
}
