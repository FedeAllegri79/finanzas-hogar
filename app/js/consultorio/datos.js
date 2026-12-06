// Consultorio de April: pacientes, cobros (con su comprobante) y facturas.
// Es un espacio APARTE del hogar: se guarda en el teléfono y se sincroniza cifrado con una contraseña
// propia (no la del hogar) en datos/consultorio.enc.json del mismo repositorio privado.
// Quien no tenga esa contraseña (el otro teléfono) no puede leerlo.
// Cada comprobante (imagen) va en su propio archivo cifrado: datos/consultorio/comp/<id>.enc.json.
import { idbGet, idbSet, upsert as upsertHogar, remove as removeHogar, state as hogar } from '../store.js';
import { syncCfg, readRemote, writeRemote, Conflict } from '../sync.js';
import { decryptJSON } from '../crypto.js';
import { D, uid, num, debounce } from '../util.js';

export const COLS = ['pacientes', 'cobros', 'facturas'];
const PATH = 'datos/consultorio.enc.json';
const pathImg = (id) => `datos/consultorio/comp/${id}.enc.json`;
const vacio = () => ({ v: 1, config: { descripcion: 'Sesiones de psicoterapia individual', puntoVenta: '', miCuit: '', sumarAlHogar: true, updatedAt: 0 }, pacientes: [], cobros: [], facturas: [] });

export let cs = vacio();
const ls = (k, v) => (v === undefined ? localStorage.getItem(k) || '' : v ? localStorage.setItem(k, v) : localStorage.removeItem(k));
export const consCfg = {
  get activo() { return ls('fin.cons.on') === '1'; },
  get pass() { return ls('fin.cons.pass'); },
};

let reloj = 0;
const ahora = () => (reloj = Math.max(Date.now(), reloj + 1));
const oyentes = new Set();
export const alCambiar = (fn) => oyentes.add(fn);
const avisar = () => oyentes.forEach((fn) => fn());

/* ---------- Registros ---------- */
export const vivos = (c) => cs[c].filter((x) => !x.deleted);
export const porId = (c, id) => cs[c].find((x) => x.id === id && !x.deleted) || null;
export function guardar(c, rec) {
  const r = { ...rec, id: rec.id || uid(), updatedAt: ahora() };
  const i = cs[c].findIndex((x) => x.id === r.id);
  if (i >= 0) cs[c][i] = r; else cs[c].push(r);
  persistir();
  return r;
}
export function borrar(c, id) {
  const i = cs[c].findIndex((x) => x.id === id);
  if (i >= 0) cs[c][i] = { id, deleted: true, updatedAt: ahora() };
  persistir();
}
export function setCfg(patch) { cs.config = { ...cs.config, ...patch, updatedAt: ahora() }; persistir(); }

/** Fusión por registro: gana el updatedAt más alto (las bajas son lápidas). */
export function fusionar(a, b) {
  const out = { ...a, config: (b.config?.updatedAt || 0) > (a.config?.updatedAt || 0) ? b.config : a.config };
  for (const c of COLS) {
    const m = new Map((a[c] || []).map((r) => [r.id, r]));
    for (const r of b[c] || []) { const cur = m.get(r.id); if (!cur || (r.updatedAt || 0) > (cur.updatedAt || 0)) m.set(r.id, r); }
    out[c] = [...m.values()].sort((x, y) => (x.id < y.id ? -1 : 1));
  }
  return out;
}
export function reemplazar(s) { cs = { ...vacio(), ...s }; for (const c of COLS) cs[c] ||= []; }

/* ---------- Guardado local y sincronización ---------- */
let pend = false;
function persistir() {
  idbSet('consultorio', JSON.parse(JSON.stringify(cs))).catch((e) => console.error('IDB consultorio', e));
  pend = true;
  avisar();
  sumarAlHogar();
  sincronizarLuego();
}
export async function cargar() {
  const s = await idbGet('consultorio').catch(() => null);
  if (s) reemplazar(s);
  return cs;
}
const puedeSync = () => consCfg.activo && consCfg.pass && syncCfg.token && syncCfg.repo;

/** Valida la contraseña contra el archivo remoto (si existe). Devuelve 'nuevo' | 'existe'. */
export async function probarPass(pass) {
  if (!syncCfg.token) return 'local';
  const rem = await readRemote(PATH);
  if (!rem) return 'nuevo';
  await decryptJSON(rem.env, pass); // lanza si la contraseña no es la correcta
  return 'existe';
}
export function activar(pass) { ls('fin.cons.pass', pass); ls('fin.cons.on', '1'); }
export function desactivar() { ls('fin.cons.pass', ''); ls('fin.cons.on', ''); }

export const estadoSync = { estado: 'off', error: null };
let corriendo = null;
export function sincronizar() {
  if (!puedeSync()) return Promise.resolve();
  if (corriendo) return corriendo;
  corriendo = (async () => {
    estadoSync.estado = 'sync';
    try {
      for (let i = 0; i < 4; i++) {
        try {
          const rem = await readRemote(PATH);
          let remoto = null;
          if (rem) { remoto = await decryptJSON(rem.env, consCfg.pass); const antes = JSON.stringify(cs); cs = fusionar(cs, remoto); if (JSON.stringify(cs) !== antes) { await idbSet('consultorio', JSON.parse(JSON.stringify(cs))); avisar(); } }
          if (!remoto || JSON.stringify(cs) !== JSON.stringify(fusionar(remoto, remoto))) await writeRemote(cs, rem, PATH, consCfg.pass);
          break;
        } catch (e) { if (!(e instanceof Conflict) || i === 3) throw e; await new Promise((r) => setTimeout(r, 500)); }
      }
      await subirImagenes();
      pend = false;
      estadoSync.estado = 'ok'; estadoSync.error = null;
    } catch (e) { estadoSync.estado = 'error'; estadoSync.error = e.message; } finally { corriendo = null; }
  })();
  return corriendo;
}
const sincronizarLuego = debounce(() => sincronizar(), 3000);

/* ---------- Comprobantes (imágenes) ---------- */
export async function guardarImagen(id, dataUrl) { await idbSet('cimg:' + id, dataUrl); }
/** Imagen de un comprobante: del teléfono o, si no está (otro teléfono / reinstalación), del repositorio. */
export async function imagen(id) {
  const loc = await idbGet('cimg:' + id).catch(() => null);
  if (loc) return loc;
  if (!puedeSync()) return null;
  const rem = await readRemote(pathImg(id)).catch(() => null);
  if (!rem) return null;
  const { img } = await decryptJSON(rem.env, consCfg.pass);
  await idbSet('cimg:' + id, img);
  return img;
}
async function subirImagenes() {
  for (const c of vivos('cobros')) {
    if (!c.tieneComp || c.compSubido) continue;
    const img = await idbGet('cimg:' + c.id).catch(() => null);
    if (!img) continue;
    const rem = await readRemote(pathImg(c.id)).catch(() => null);
    if (!rem) await writeRemote({ img }, null, pathImg(c.id), consCfg.pass);
    const i = cs.cobros.findIndex((x) => x.id === c.id);
    cs.cobros[i] = { ...cs.cobros[i], compSubido: true, updatedAt: ahora() };
  }
  await idbSet('consultorio', JSON.parse(JSON.stringify(cs)));
}

/** Achica una imagen (o la 1ª página de un PDF ya dibujada en un canvas) a JPEG de hasta 1400 px. */
export async function aJpeg(fuente, max = 1400) {
  const img = fuente instanceof HTMLCanvasElement ? fuente : await createImageBitmap(fuente);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
  cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
  return cv.toDataURL('image/jpeg', 0.8);
}

/* ---------- Cálculos ---------- */
/** Documento del pagador normalizado a DNI (de un CUIT/CUIL se toman los 8 del medio). */
export function docKey(s) {
  const d = String(s || '').replace(/\D/g, '');
  if (d.length === 11) return d.slice(2, 10).replace(/^0+/, '');
  return d.length >= 6 && d.length <= 8 ? d.replace(/^0+/, '') : '';
}
export const mesDe = (c) => c.mes || D.ym(c.fecha);
/** Pacientes con cobros que se facturan en el mes ym. */
export function resumenMes(ym) {
  const cob = vivos('cobros').filter((c) => mesDe(c) === ym);
  const grupos = new Map();
  for (const c of cob) { const k = c.pacienteId || 'sin'; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(c); }
  const filas = [...grupos.entries()].map(([pid, cobros]) => {
    const p = porId('pacientes', pid);
    const total = Math.round(cobros.reduce((a, c) => a + num(c.monto), 0) * 100) / 100;
    const fac = vivos('facturas').find((f) => f.ym === ym && f.pacienteId === pid);
    return { p, pid, cobros: cobros.sort((a, b) => (a.fecha < b.fecha ? -1 : 1)), total, fac };
  }).sort((a, b) => (a.p?.nombre || 'zzz').localeCompare(b.p?.nombre || 'zzz'));
  return { ym, filas, total: filas.reduce((a, f) => a + f.total, 0), facturadas: filas.filter((f) => f.fac).length };
}
/** Datos para cargar en "Comprobantes en línea" (Factura C a consumidor final con CUIT). */
export function datosFactura(fila, ym, hoy = D.today()) {
  const p = fila.p || {};
  const doc = String(p.cuitFactura || '').replace(/\D/g, '');
  const hon = num(p.honorario);
  const n = hon > 0 && Math.abs(fila.total / hon - Math.round(fila.total / hon)) < 0.001 ? Math.round(fila.total / hon) : 1;
  return {
    puntoVenta: cs.config.puntoVenta || '', tipo: 'Factura C', fecha: hoy, concepto: 'Servicios',
    desde: `${ym}-01`, hasta: D.dateIn(ym, 31), vtoPago: hoy,
    condicionIVA: 'Consumidor Final', tipoDoc: doc.length === 11 ? 'CUIT' : doc ? 'DNI' : '—', nroDoc: doc,
    detalle: `${cs.config.descripcion || 'Sesiones de psicoterapia individual'} - ${D.monthLabel(ym).replace(/^./, (x) => x.toUpperCase())}`,
    cantidad: n, precio: Math.round((fila.total / n) * 100) / 100, total: fila.total,
  };
}

/* ---------- Ingreso de April en el hogar (solo el total del mes) ---------- */
let ultimoHogar = '';
export function sumarAlHogar() {
  if (!cs.config.sumarAlHogar) return;
  const tot = {};
  for (const c of vivos('cobros')) { const ym = D.ym(c.fecha); tot[ym] = (tot[ym] || 0) + num(c.monto); }
  const firma = JSON.stringify(tot);
  if (firma === ultimoHogar) return;
  ultimoHogar = firma;
  for (const m of hogar.movs) if (m.consultorio && !m.deleted && !(m.id.slice(5) in tot)) removeHogar('movs', m.id);
  for (const [ym, monto] of Object.entries(tot)) {
    const id = `cons_${ym}`;
    const prev = hogar.movs.find((m) => m.id === id);
    const m = Math.round(monto * 100) / 100;
    if (prev && !prev.deleted && num(prev.monto) === m && prev.categoriaId === 'cat_ingreso_honorarios_profesionales') continue;
    upsertHogar('movs', { ...(prev && !prev.deleted ? prev : {}), id, clase: 'ingreso', desc: 'Honorarios profesionales (consultorio)', monto: m, moneda: 'ARS', categoriaId: 'cat_ingreso_honorarios_profesionales', fecha: D.ym(D.today()) === ym ? D.today() : D.dateIn(ym, 31), deQuien: 'april', pago: 'april', medio: 'transferencia', estado: 'pagado', consultorio: true });
  }
}
