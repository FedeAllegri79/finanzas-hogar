// Todos los cálculos (réplica de las fórmulas del Excel + préstamos + inversiones).
import { state, live, byId } from './store.js';
import * as Store from './store.js';
import { clamp } from './util.js';
import { tcMes, tcHoy, cclHoy } from './fx.js';
import { D, num, sum } from './util.js';

export const PERSONAS = ['fede', 'april'];
/** Mes desde el que se hace el seguimiento: antes de ese mes no se cuentan resúmenes de tarjeta (evita
 *  que las cuotas viejas de compras importadas inflen meses ya cerrados y el saldo entre ustedes). */
export const inicio = () => state.config.inicio || '';
export const antesDeInicio = (ym) => !!inicio() && ym < inicio();
const otra = (p) => (p === 'fede' ? 'april' : 'fede');

/* ======================= Conversión ======================= */
export function toARS(monto, moneda, ym, tcOp) {
  const v = num(monto);
  if (moneda !== 'USD') return v;
  return v * (num(tcOp) > 0 ? num(tcOp) : tcMes(ym));
}
export const movARS = (m) => toARS(m.monto, m.moneda, D.ym(m.fecha), m.tcOp);
// Consumo con tarjeta (si la tarjeta fue borrada, se cuenta como gasto normal en la fecha de compra)
export const esTarjeta = (m) => m.medio === 'tarjeta' && m.clase !== 'ingreso' && !!byId('tarjetas', m.tarjetaId);
/* Caché por revisión del estado (evita recalcular lo mismo cientos de veces por pantalla) */
const memo = new Map(); let memoRev = -1;
function cached(key, fn) { if (memoRev !== Store.rev) { memo.clear(); memoRev = Store.rev; } if (!memo.has(key)) memo.set(key, fn()); return memo.get(key); }

/* ======================= División ======================= */
export function divisionMetodo(ym) {
  const o = live('divMes').find((r) => r.id === ym);
  return { metodo: o?.metodo || state.config.divMetodo, pct: o?.pct ?? state.config.divPct };
}
/** Ingresos personales (sin compartidos) del mes, en ARS. */
export function ingresosPersonales(ym) { return cached('ing' + ym, () => ingresosPersonales0(ym)); }
function ingresosPersonales0(ym) {
  const out = { fede: 0, april: 0 };
  for (const m of live('movs')) if (m.clase === 'ingreso' && D.ym(m.fecha) === ym && out[m.deQuien] != null) out[m.deQuien] += movARS(m);
  return out;
}
/** Fracción de Fede para gastos compartidos según el método del mes. */
export function shareFede(ym, metodo) {
  const d = divisionMetodo(ym);
  const met = metodo || d.metodo;
  if (met === '5050') return 0.5;
  if (met === 'personalizado') return num(d.pct);
  const i = ingresosPersonales(ym);
  return i.fede + i.april > 0 ? i.fede / (i.fede + i.april) : 0.5;
}
/** Fracción que le corresponde a persona p de un registro (respeta el reparto propio del gasto, si tiene). */
export function fracDe(rec, p, ym) {
  const q = rec.deQuien || 'compartido';
  if (q === p) return 1;
  if (q === otra(p)) return 0;
  const sp = rec.split;
  if (sp && sp.modo === 'pct' && sp.fede !== '' && sp.fede != null) {
    const f = clamp(num(sp.fede) / 100, 0, 1);
    return p === 'fede' ? f : 1 - f;
  }
  if (sp && sp.modo === 'monto' && num(rec.monto) > 0 && sp.fede !== '' && sp.fede != null) {
    const f = clamp(num(sp.fede) / num(rec.monto), 0, 1);
    return p === 'fede' ? f : 1 - f;
  }
  const s = shareFede(ym);
  return p === 'fede' ? s : 1 - s;
}
const parte = (rec, montoARS, vista, ym) => (vista === 'hogar' ? montoARS : montoARS * fracDe(rec, vista, ym));

/* ======================= Tarjetas ======================= */
/** Mes de vencimiento del primer resumen en que entra un consumo (misma lógica que el Excel). */
export function primerResumen(m) {
  if (m.primerResumen) return m.primerResumen;
  const t = byId('tarjetas', m.tarjetaId);
  const ci = num(t?.diaCierre) || 25, ve = num(t?.diaVenc) || 5;
  const mc = D.addMonths(D.ym(m.fecha), D.day(m.fecha) <= ci ? 0 : 1);
  return D.addMonths(mc, ve <= ci ? 1 : 0);
}
export function tasaImp(t, tipo) {
  if (tipo === 'servDigital') return num(t.ivaServDig) + num(t.iibbServDig);
  if (tipo === 'turismo') return num(t.percepcion);
  return 0;
}
/** Cuotas de una tarjeta que vencen en el mes ym. */
export function cuotasTarjetaMes(t, ym) {
  const items = [];
  for (const m of live('movs')) {
    if (!esTarjeta(m) || m.tarjetaId !== t.id) continue;
    const n = Math.max(1, num(m.cuotas) || 1);
    const f = primerResumen(m);
    const idx = D.diffMonths(f, ym);
    if (idx < 0 || idx >= n) continue;
    const cuota = num(m.monto) / n;
    items.push({ m, idx: idx + 1, n, cuota, moneda: m.moneda || 'ARS', imp: cuota * tasaImp(t, m.tipoConsumo) });
  }
  return items;
}
export const resumenId = (tid, ym) => `${tid}_${ym}`;
export function resumenTarjeta(t, ym) { return cached('rt' + t.id + ym, () => resumenTarjeta0(t, ym)); }
function resumenTarjeta0(t, ym) {
  const tc = tcMes(ym);
  const items = cuotasTarjetaMes(t, ym);
  const cuotasARS = sum(items.filter((i) => i.moneda !== 'USD'), (i) => i.cuota);
  const cuotasUSD = sum(items.filter((i) => i.moneda === 'USD'), (i) => i.cuota);
  const r = live('resumenes').find((x) => x.id === resumenId(t.id, ym)) || {};
  // Impuestos: los reales del resumen importado (IVA, percepciones, sellos…) si están; si no, estimados con las tasas de la tarjeta
  const impReal = r.impReal && (r.impReal.ars != null || r.impReal.usd != null) ? r.impReal : null;
  const impUSD = impReal ? num(impReal.usd) : 0;
  const impARS = impReal ? num(impReal.ars) : sum(items.filter((i) => i.moneda !== 'USD'), (i) => i.imp) + sum(items.filter((i) => i.moneda === 'USD'), (i) => i.imp) * tc;
  const sellos = impReal ? 0 : (cuotasARS + cuotasUSD * tc + impARS) * num(t.sellos);
  const intereses = num(r.interesesCargos) * (1 + num(t.ivaIntereses));
  const estimadoARS = cuotasARS + impARS + sellos + intereses;
  const hayReal = (r.realARS !== '' && r.realARS != null) || (r.realUSD !== '' && r.realUSD != null);
  const pagos = (r.pagos || []).filter((p) => !p.deleted);
  const pagadoARS = sum(pagos, (p) => p.ars), pagadoUSD = sum(pagos, (p) => p.usd);
  const costoPago = sum(pagos, (p) => num(p.ars) + num(p.usd) * (num(p.tcCompra) > 0 ? num(p.tcCompra) : tc));
  const a = hayReal && r.realARS !== '' && r.realARS != null ? num(r.realARS) : estimadoARS;
  const u = hayReal && r.realUSD !== '' && r.realUSD != null ? num(r.realUSD) : cuotasUSD + impUSD;
  const saldoSinPagar = pagos.length ? Math.max(0, a - pagadoARS) + Math.max(0, u - pagadoUSD) * tc : a + u * tc;
  const gastoMes = pagos.length ? costoPago + saldoSinPagar : a + u * tc;
  let control = null;
  if (hayReal) {
    const tieneARS = r.realARS !== '' && r.realARS != null, tieneUSD = r.realUSD !== '' && r.realUSD != null;
    const difARS = tieneARS ? num(r.realARS) - estimadoARS : 0, difUSD = tieneUSD ? num(r.realUSD) - cuotasUSD - impUSD : 0;
    control = { difARS, difUSD, ok: Math.abs(difARS) + Math.abs(difUSD) * tc <= num(t.tolerancia) };
  }
  const estado = gastoMes === 0 ? '' : pagos.length ? (saldoSinPagar <= Math.max(1, num(t.tolerancia)) ? 'Pagado' : 'Pago parcial') : hayReal ? 'Resumen' : 'Estimado';
  // Reparto del gasto del mes entre los consumos (proporcional a cuota + impuesto, en ARS)
  const eq = items.map((i) => (i.cuota + (impReal ? 0 : i.imp)) * (i.moneda === 'USD' ? tc : 1));
  const tot = sum(eq);
  // Mercado Crédito: si se pagó más que las cuotas cargadas (cuotas de compras viejas que no están en la app),
  // la diferencia va aparte en vez de inflar las compras cargadas
  const credito = t.tipo === 'credito';
  const exceso = credito && pagos.length ? Math.max(0, gastoMes - tot) : 0;
  const base = exceso > 1 ? tot : gastoMes;
  const partes = items.map((i, k) => ({ ...i, ars: tot > 0 ? (base * eq[k]) / tot : 0 }));
  if (exceso > 1 && tot > 0) partes.push({ m: { deQuien: t.titular || 'compartido', categoriaId: 'cat_fijo_cuotas_prestamos', desc: 'Cuotas de compras no cargadas' }, ars: exceso, virtual: true });
  if (tot === 0 && gastoMes > 0) partes.push({ m: { deQuien: t.titular || 'compartido', categoriaId: credito ? 'cat_fijo_cuotas_prestamos' : 'cat_tarjeta_cargos', desc: credito ? 'Cuotas de compras no cargadas' : 'Cargos e intereses' }, ars: gastoMes, virtual: true });
  return { t, ym, tc, items: partes, noCargadas: partes.filter((p) => p.virtual && credito).reduce((a, p) => a + p.ars, 0), cuotasARS, cuotasUSD, impARS, impUSD, impReal: !!impReal, sellos, intereses, estimadoARS, hayReal, r, pagos, pagadoARS, pagadoUSD, costoPago, saldoSinPagar, gastoMes, control, estado };
}
export function proximoVenc(t, hoy = D.today()) {
  let ym = D.ym(hoy);
  if (hoy > D.dateIn(ym, t.diaVenc)) ym = D.addMonths(ym, 1);
  return { ym, fecha: D.dateIn(ym, t.diaVenc), dias: D.daysBetween(hoy, D.dateIn(ym, t.diaVenc)) };
}
export function proximoCierre(t, hoy = D.today()) {
  let ym = D.ym(hoy);
  if (hoy > D.dateIn(ym, t.diaCierre)) ym = D.addMonths(ym, 1);
  return { fecha: D.dateIn(ym, t.diaCierre), dias: D.daysBetween(hoy, D.dateIn(ym, t.diaCierre)) };
}
/** Saldo en cuotas pendientes (cuotas que vencen después del mes actual), en ARS equivalentes. */
export function saldoCuotasPendiente(t) {
  const cur = D.thisMonth(), tc = tcHoy();
  let tot = 0;
  for (const m of live('movs')) {
    if (!esTarjeta(m) || m.tarjetaId !== t.id) continue;
    const n = Math.max(1, num(m.cuotas) || 1), f = primerResumen(m);
    const restantes = Math.max(0, Math.min(n, n - D.diffMonths(f, cur) - 1));
    // (cuotas que vencen después del mes actual; la del mes actual se muestra en el resumen del mes)
    tot += (num(m.monto) / n) * restantes * (m.moneda === 'USD' ? tc : 1);
  }
  return tot;
}
export function estadoCuotas(m) {
  const n = Math.max(1, num(m.cuotas) || 1), f = primerResumen(m), cur = D.thisMonth();
  const t = byId('tarjetas', m.tarjetaId);
  // Cuotas de meses pasados: pagadas. La del mes actual (o siguientes, si se adelantó el pago): pagada si ya venció
  // o si el resumen de ese mes tiene pagos que lo cubren (p. ej. Mercado Pago pagado antes del vencimiento).
  let pagadas = Math.max(0, Math.min(n, D.diffMonths(f, cur)));
  const cubierto = (ym) => { if (!t) return false; const r = resumenTarjeta(t, ym); return r.pagos.length > 0 && r.saldoSinPagar <= Math.max(1, num(t.tolerancia)); };
  for (let ym = D.addMonths(f, pagadas); pagadas < n; ym = D.addMonths(ym, 1)) {
    if ((ym === cur && D.today() >= D.dateIn(cur, t?.diaVenc || 5)) || cubierto(ym)) pagadas++; else break;
  }
  return { n, pagadas, restantes: n - pagadas, ultimo: D.addMonths(f, n - 1), primero: f, saldo: (num(m.monto) / n) * (n - pagadas) };
}

/* ======================= Préstamos ======================= */
/** Recorre los movimientos de un préstamo: devenga intereses y asigna cada devolución primero a intereses, luego a capital. */
export function prestamoDetalle(L, hasta = D.today()) {
  const ev = [];
  if (num(L.capital) > 0) ev.push({ tipo: 'recibido', fecha: L.fecha, monto: num(L.capital), id: L.id + '_ini', tcOp: L.tcOp });
  for (const x of live('movPrest').filter((x) => x.prestamoId === L.id)) ev.push({ ...x, monto: num(x.monto) });
  ev.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.tipo === 'recibido' ? -1 : 1));
  const tipoI = L.interesTipo || 'ninguno', tna = num(L.interesValor) / 100;
  let capital = 0, intPend = 0, intTotal = 0, last = null, recibido = 0;
  const filas = [];
  const devengar = (hastaF) => {
    if (tipoI === 'tna' && last && hastaF > last && capital > 0) {
      const i = (capital * tna * D.daysBetween(last, hastaF)) / 365;
      intPend += i; intTotal += i;
    }
    last = last && hastaF < last ? last : hastaF;
  };
  if (tipoI === 'fijo' && num(L.interesValor) > 0) { intPend += num(L.interesValor); intTotal += num(L.interesValor); }
  for (const e of ev) {
    devengar(e.fecha);
    if (e.tipo === 'recibido') { capital += e.monto; recibido += e.monto; filas.push({ ...e, capital: e.monto, interes: 0, saldo: capital + intPend }); }
    else {
      const aInt = Math.min(e.monto, intPend);
      intPend -= aInt;
      const aCap = Math.min(e.monto - aInt, capital);
      capital -= aCap;
      filas.push({ ...e, interes: aInt, capital: aCap, exceso: e.monto - aInt - aCap, saldo: capital + intPend });
    }
  }
  devengar(hasta);
  const deuda = capital + intPend;
  return { L, filas, recibido, capital, intPend, intTotal, deuda, cancelado: recibido > 0 && deuda < 0.5, devuelto: sum(filas.filter((f) => f.tipo === 'devolucion'), (f) => f.monto) };
}
/** Movimientos de préstamos de un mes, para la vista dada (en ARS). */
export function prestamosMes(ym, vista) {
  const out = { recibido: 0, devCapital: 0, devInteres: 0, deudaViva: 0, items: [] };
  for (const L of live('prestamos')) {
    const det = prestamoDetalle(L);
    const rec = { deQuien: L.deudor === 'hogar' ? 'compartido' : L.deudor, split: L.split };
    const f = vista === 'hogar' ? 1 : fracDe(rec, vista, ym);
    if (f === 0) continue;
    for (const r of det.filas) {
      if (D.ym(r.fecha) !== ym) continue;
      const conv = (x) => toARS(x, L.moneda, ym, r.tcOp) * f;
      if (r.tipo === 'recibido') out.recibido += conv(r.capital);
      else { out.devCapital += conv(r.capital); out.devInteres += conv(r.interes); }
      out.items.push({ L, r, f });
    }
    out.deudaViva += toARS(det.deuda, L.moneda, D.thisMonth()) * f;
  }
  return out;
}

/* ======================= Ahorros ======================= */
export const ahorroARS = (a) => (a.tipo === 'retiro' ? -1 : 1) * toARS(a.monto, a.moneda, D.ym(a.fecha), a.tcOp);
export function ahorroNetoMes(ym, vista) {
  let t = 0;
  for (const a of live('ahorros')) if (D.ym(a.fecha) === ym) t += parte(a, ahorroARS(a), vista, ym);
  // Operaciones de inversión marcadas "cuenta como ahorro" (S-02): compra suma, venta/rescate resta
  for (const o of live('operaciones')) {
    if (!o.ahorro || D.ym(o.fecha) !== ym) continue;
    const s = ['compra', 'suscripcion', 'constitucion'].includes(o.tipo) ? 1 : ['venta', 'rescate'].includes(o.tipo) ? -1 : 0;
    if (!s) continue;
    const A = byId('activos', o.activoId);
    const rec = { deQuien: A?.titular === 'hogar' || !A ? 'compartido' : A.titular };
    const ars = toARS(num(o.cantidad) * num(o.precio) + s * num(o.comision), o.moneda, ym, o.tc);
    t += s * parte(rec, ars, vista, ym);
  }
  // Plazos fijos marcados "cuenta como ahorro": el capital suma en el mes de alta
  for (const A of live('activos')) {
    if (A.tipo !== 'plazoFijo' || !A.ahorroPF || D.ym(A.pfAlta) !== ym) continue;
    t += parte({ deQuien: A.titular === 'hogar' ? 'compartido' : A.titular }, num(A.pfCapital), vista, ym);
  }
  return t;
}
export function ahorrosSaldos() {
  const out = { ARS: 0, USD: 0, costoUSDenARS: 0, porInstr: {}, porDestino: {} };
  for (const a of live('ahorros')) {
    const s = a.tipo === 'retiro' ? -1 : 1, v = s * num(a.monto), mon = a.moneda === 'USD' ? 'USD' : 'ARS';
    out[mon] += v;
    if (mon === 'USD') out.costoUSDenARS += s * toARS(a.monto, 'USD', D.ym(a.fecha), a.tcOp);
    const k = a.instrumento || 'Otros';
    out.porInstr[k] ||= { ARS: 0, USD: 0 };
    out.porInstr[k][mon] += v;
    if (a.destino) { out.porDestino[a.destino] ||= { ARS: 0, USD: 0 }; out.porDestino[a.destino][mon] += v; }
  }
  const tc = tcHoy();
  out.totalARS = out.ARS + out.USD * tc;
  out.totalUSD = out.USD + out.ARS / tc;
  out.resultadoTC = out.USD * tc - out.costoUSDenARS;
  return out;
}
export function metaAvance(meta) {
  const d = ahorrosSaldos().porDestino[meta.id] || { ARS: 0, USD: 0 };
  const tc = tcHoy();
  const ahorrado = meta.moneda === 'USD' ? d.USD + d.ARS / tc : d.ARS + d.USD * tc;
  const falta = Math.max(0, num(meta.objetivo) - ahorrado);
  const meses = meta.fechaObjetivo ? Math.max(0, D.diffMonths(D.thisMonth(), D.ym(meta.fechaObjetivo))) : null;
  return { ahorrado, falta, avance: num(meta.objetivo) > 0 ? ahorrado / num(meta.objetivo) : 0, meses, mensual: meses ? falta / meses : meses === 0 ? falta : null, estado: falta <= 0 ? 'Cumplida' : meses === 0 ? 'Vencida' : 'En curso' };
}
export function viajeResumen(v) {
  const tc = tcHoy();
  const items = live('viajeItems').filter((i) => i.viajeId === v.id);
  const conv = (x, mon, tci) => (mon === 'USD' ? num(x) * (num(tci) || tc) : num(x));
  const presupuesto = sum(items, (i) => conv(i.presupuestado, i.moneda, i.tc));
  const gastado = sum(items, (i) => conv(i.real, i.moneda, i.tc));
  const d = ahorrosSaldos().porDestino[v.id] || { ARS: 0, USD: 0 };
  const ahorrado = d.ARS + d.USD * tc;
  const dias = v.ida && v.vuelta ? D.daysBetween(v.ida, v.vuelta) + 1 : null;
  return { items, presupuesto, gastado, ahorrado, falta: Math.max(0, presupuesto - ahorrado), cobertura: presupuesto > 0 ? ahorrado / presupuesto : null, dias, faltan: v.ida ? D.daysBetween(D.today(), v.ida) : null, porPersona: num(v.viajeros) > 0 ? presupuesto / num(v.viajeros) : null, porRubro: items.reduce((m, i) => { m[i.rubro || 'Otros'] = (m[i.rubro || 'Otros'] || 0) + conv(i.presupuestado, i.moneda, i.tc); return m; }, {}) };
}

/* ======================= Auto ======================= */
export function autoFilas() {
  const rows = live('auto').slice().sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  let prevKm = null;
  return rows.map((r) => {
    const kmAnt = num(r.kmAnterior) > 0 ? num(r.kmAnterior) : prevKm;
    const km = kmAnt != null && num(r.kmActual) > 0 ? num(r.kmActual) - kmAnt : null;
    if (num(r.kmActual) > 0) prevKm = num(r.kmActual);
    const l = num(r.litros), imp = num(r.importe);
    return { r, km, ppl: l > 0 ? imp / l : null, kml: km && l > 0 ? km / l : null, l100: km && l > 0 ? (l / km) * 100 : null, costoKm: km ? imp / km : null };
  });
}

/* ======================= Resumen del mes ======================= */
export function resumenMes(ym, vista = 'hogar') {
  const movs = live('movs').filter((m) => D.ym(m.fecha) === ym);
  const ingresos = sum(movs.filter((m) => m.clase === 'ingreso'), (m) => parte(m, movARS(m), vista, ym));
  const fijos = sum(movs.filter((m) => m.clase === 'fijo' && !esTarjeta(m)), (m) => parte(m, movARS(m), vista, ym));
  const variables = sum(movs.filter((m) => m.clase === 'variable' && !esTarjeta(m)), (m) => parte(m, movARS(m), vista, ym));
  let tarjetas = 0;
  if (!antesDeInicio(ym)) for (const t of live('tarjetas')) for (const it of resumenTarjeta(t, ym).items) tarjetas += parte(it.m, it.ars, vista, ym);
  const auto = sum(live('auto').filter((a) => D.ym(a.fecha) === ym), (a) => parte(a, num(a.importe), vista, ym));
  const pr = prestamosMes(ym, vista);
  const gastos = fijos + variables + tarjetas + auto + pr.devInteres;
  const ahorro = ahorroNetoMes(ym, vista);
  const balance = ingresos - gastos - ahorro;
  return {
    ym, vista, ingresos, fijos, variables, tarjetas, auto, interesesPrest: pr.devInteres, gastos, ahorro, balance,
    pctAhorro: ingresos > 0 ? ahorro / ingresos : null,
    prestamos: pr,
    disponible: balance + pr.recibido - pr.devCapital,
    gastosUSD: gastos / tcMes(ym),
  };
}
export function gastosPorCategoria(ym, vista = 'hogar') {
  const out = {};
  const add = (cat, v) => { if (v) out[cat] = (out[cat] || 0) + v; };
  for (const m of live('movs')) if (m.clase !== 'ingreso' && !esTarjeta(m) && D.ym(m.fecha) === ym) add(m.categoriaId || 'sin', parte(m, movARS(m), vista, ym));
  if (!antesDeInicio(ym)) for (const t of live('tarjetas')) for (const it of resumenTarjeta(t, ym).items) add(it.m.categoriaId || 'sin', parte(it.m, it.ars, vista, ym));
  add('cat_auto_combustible', sum(live('auto').filter((a) => D.ym(a.fecha) === ym), (a) => parte(a, num(a.importe), vista, ym)));
  add('cat_prestamo_intereses', prestamosMes(ym, vista).devInteres);
  return Object.entries(out).sort((a, b) => b[1] - a[1]);
}
export function presupuestoMes(ym, vista = 'hogar') {
  const g = Object.fromEntries(gastosPorCategoria(ym, vista));
  return live('categorias').filter((c) => c.tipo !== 'ingreso' && num(c.presupuesto) > 0).map((c) => ({ c, presu: num(c.presupuesto), gasto: g[c.id] || 0, pct: (g[c.id] || 0) / num(c.presupuesto) }));
}

/* ======================= División del mes (quién le debe a quién) ======================= */
function gastosDelMes(ym) {
  const E = [];
  for (const m of live('movs')) if (m.clase !== 'ingreso' && !esTarjeta(m) && D.ym(m.fecha) === ym) E.push({ rec: m, ars: movARS(m), pago: m.pago || 'comun' });
  for (const a of live('auto')) if (D.ym(a.fecha) === ym) E.push({ rec: a, ars: num(a.importe), pago: a.pago || 'comun' });
  if (!antesDeInicio(ym)) for (const t of live('tarjetas')) for (const it of resumenTarjeta(t, ym).items) E.push({ rec: it.m, ars: it.ars, pago: t.titular || 'comun' });
  // Devoluciones de préstamos: el interés siempre; el capital solo si el préstamo es del hogar
  // y lo devolvió uno de los dos de su bolsillo (S-07)
  for (const it of prestamosMes(ym, 'hogar').items) {
    if (it.r.tipo !== 'devolucion') continue;
    const hogar = it.L.deudor === 'hogar';
    const monto = it.r.interes + (hogar && ['fede', 'april'].includes(it.r.pago) ? it.r.capital : 0);
    if (monto > 0) E.push({ rec: { deQuien: hogar ? 'compartido' : it.L.deudor, split: it.L.split }, ars: toARS(monto, it.L.moneda, ym, it.r.tcOp), pago: it.r.pago || 'comun' });
  }
  return E;
}
export function divisionMes(ym) {
  const E = gastosDelMes(ym);
  const comp = E.filter((e) => !['fede', 'april'].includes(e.rec.deQuien));
  const C = sum(comp, (e) => e.ars);
  const pagoF = sum(comp.filter((e) => e.pago === 'fede'), (e) => e.ars);
  const pagoA = sum(comp.filter((e) => e.pago === 'april'), (e) => e.ars);
  const comun = C - pagoF - pagoA;
  const noComun = comp.filter((e) => e.pago !== 'comun');
  const leTocaF = sum(noComun, (e) => e.ars * fracDe(e.rec, 'fede', ym));
  const leTocaA = sum(noComun, (e) => e.ars * fracDe(e.rec, 'april', ym));
  const fPagoA = sum(E.filter((e) => e.rec.deQuien === 'april' && e.pago === 'fede'), (e) => e.ars);
  const aPagoF = sum(E.filter((e) => e.rec.deQuien === 'fede' && e.pago === 'april'), (e) => e.ars);
  const tr = live('transf').filter((x) => D.ym(x.fecha) === ym);
  const tAF = sum(tr.filter((x) => x.de === 'april'), (x) => toARS(x.monto, x.moneda, ym, x.tcOp));
  const tFA = sum(tr.filter((x) => x.de === 'fede'), (x) => toARS(x.monto, x.moneda, ym, x.tcOp));
  const saldo = pagoF - leTocaF + fPagoA - aPagoF - tAF + tFA; // + = April le debe a Fede
  const s = shareFede(ym);
  const ing = ingresosPersonales(ym);
  const metodos = ['5050', 'proporcional', 'personalizado'].map((met) => {
    const f = shareFede(ym, met);
    return { met, f, aporteF: f * C, aporteA: (1 - f) * C, pctIngF: ing.fede ? (f * C) / ing.fede : null, pctIngA: ing.april ? ((1 - f) * C) / ing.april : null };
  });
  return { ym, C, pagoF, pagoA, comun, leTocaF, leTocaA, fPagoA, aPagoF, tAF, tFA, saldo, s, ing, metodos, metodo: divisionMetodo(ym).metodo };
}
export function mesesConDatos() {
  const set = new Set();
  for (const c of ['movs', 'auto', 'ahorros', 'transf', 'movPrest', 'operaciones']) for (const r of live(c)) if (r.fecha) set.add(D.ym(r.fecha));
  for (const L of live('prestamos')) if (L.fecha) set.add(D.ym(L.fecha));
  for (const t of live('tarjetas')) for (const m of live('movs').filter((x) => esTarjeta(x) && x.tarjetaId === t.id)) {
    const f = primerResumen(m);
    for (let i = 0; i < Math.max(1, num(m.cuotas) || 1); i++) set.add(D.addMonths(f, i));
  }
  set.add(D.thisMonth());
  return [...set].filter((ym) => !antesDeInicio(ym)).sort();
}
export function saldoAcumulado(hastaYm) {
  return sum(mesesConDatos().filter((ym) => ym <= hastaYm), (ym) => divisionMes(ym).saldo);
}

/* ======================= Inflación ======================= */
export function inflacionTabla() {
  const ipc = Object.fromEntries(live('ipc').map((r) => [r.id, num(r.valor)]));
  const conDatos = mesesConDatos().filter((ym) => ym <= D.thisMonth());
  if (!conDatos.length) return [];
  const meses = D.range(conDatos[0], conDatos[conDatos.length - 1]); // meses calendario contiguos
  let idx = 100, prev = null, incompleto = false;
  const ultimoIPC = Object.keys(ipc).filter((m) => ipc[m] != null).sort().pop() || '';
  return meses.map((ym, k) => {
    const r = resumenMes(ym, 'hogar');
    // Falta un IPC solo si es de un mes ya publicado (el INDEC lo publica a mediados del mes siguiente)
    if (k > 0) { if (ipc[ym] != null) idx *= 1 + ipc[ym]; else if (ym <= ultimoIPC) incompleto = true; }
    const varG = prev && prev.gastos && r.gastos ? r.gastos / prev.gastos - 1 : null; // un mes sin gastos cargados no es una baja del 100 %
    const varI = prev && prev.ingresos && r.ingresos ? r.ingresos / prev.ingresos - 1 : null;
    const realG = r.gastos ? r.gastos / (idx / 100) : null;
    const row = { ym, ipc: ipc[ym] ?? null, idx, acum: idx / 100 - 1, incompleto: k > 0 && incompleto, gastos: r.gastos, ingresos: r.ingresos, varG, varI, ppG: varG != null && ipc[ym] != null ? (varG - ipc[ym]) * 100 : null, realG, ganaron: varI != null && ipc[ym] != null ? varI >= ipc[ym] : null };
    row.varReal = prev?.realG && realG ? realG / prev.realG - 1 : null;
    prev = row;
    return row;
  });
}

/* ======================= Inversiones ======================= */
export const TIPOS_ACTIVO = {
  cedear: 'CEDEAR', accionUS: 'Acción / ETF EE.UU.', accionAR: 'Acción argentina', bono: 'Bono', on: 'Obligación negociable',
  fci: 'FCI / Money market', plazoFijo: 'Plazo fijo', dolar: 'Dólares', cripto: 'Cripto', otro: 'Otro',
};
export const usaPrecioMercado = (A) => ['cedear', 'accionUS'].includes(A.tipo) || (A.tipo === 'cripto' && A.cgId);
/** Precio actual por unidad del activo, en USD. Devuelve {usd, fuente, fecha}. */
export function precioActual(A) {
  const ccl = cclHoy();
  if (A.tipo === 'dolar') return { usd: 1, fuente: '—' };
  if (A.tipo === 'plazoFijo') return null;
  if (num(A.precioManual) > 0 && (!usaPrecioMercado(A) || A.usarManual)) {
    const pm = num(A.precioManual);
    return { usd: A.monedaPrecio === 'USD' ? pm : pm / ccl, ars: A.monedaPrecio === 'USD' ? pm * ccl : pm, fuente: 'manual', fecha: A.precioManualFecha };
  }
  if (A.tipo === 'cripto') { const q = state.cache.precios['cg:' + A.cgId]; return q ? { usd: q.c, fuente: 'CoinGecko', fecha: q.d } : null; }
  const q = state.cache.precios[(A.usTicker || A.ticker || '').toUpperCase()];
  if (!q) return null;
  if (A.tipo === 'cedear') { const [N, M] = A.ratio || [1, 1]; return { usd: (q.c * num(M)) / num(N), fuente: 'Finnhub × ratio', fecha: q.d, subyacente: q.c, dp: q.dp }; }
  return { usd: q.c, fuente: 'Finnhub', fecha: q.d, dp: q.dp };
}
export function plazoFijoValor(A, hoy = D.today()) {
  const dias = A.pfAlta ? Math.max(0, Math.min(num(A.pfDias) || 0, D.daysBetween(A.pfAlta, hoy))) : 0;
  const interes = (num(A.pfCapital) * num(A.pfTna) / 100 * dias) / 365;
  const vence = A.pfAlta ? D.addDays(A.pfAlta, num(A.pfDias)) : null;
  return { capital: num(A.pfCapital), interes, total: num(A.pfCapital) + interes, vence, vencido: vence && hoy >= vence, interesFinal: (num(A.pfCapital) * num(A.pfTna) / 100 * num(A.pfDias)) / 365 };
}
/** Posición de un activo: cantidad, costo (USD, promedio ponderado), resultado realizado, dividendos, valor actual. */
export function posicion(A) {
  const ops = live('operaciones').filter((o) => o.activoId === A.id).sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  const ccl = cclHoy();
  const usdDe = (o, v) => (o.moneda === 'USD' ? v : v / (num(o.tc) > 0 ? num(o.tc) : cclHoy()));
  let qty = 0, costo = 0, realizado = 0, cobrado = 0, invertido = 0;
  for (const o of ops) {
    const q = num(o.cantidad), bruto = q * num(o.precio), com = num(o.comision);
    if (['compra', 'suscripcion'].includes(o.tipo)) { qty += q; costo += usdDe(o, bruto + com); invertido += usdDe(o, bruto + com); }
    else if (['venta', 'rescate'].includes(o.tipo)) {
      const prom = qty > 0 ? costo / qty : 0;
      const q2 = Math.min(q, qty);
      realizado += usdDe(o, bruto - com) - prom * q2;
      costo -= prom * q2; qty -= q2;
    } else if (['dividendo', 'renta', 'amortizacion'].includes(o.tipo)) cobrado += usdDe(o, bruto || num(o.monto));
  }
  let valorUSD = null, px = null;
  if (A.tipo === 'plazoFijo') {
    const pf = plazoFijoValor(A);
    valorUSD = pf.total / ccl; costo = num(A.pfCapital) / ccl; invertido = costo; qty = 1;
    return { A, ops, qty, costo, realizado, cobrado, invertido, valorUSD, valorARS: pf.total, px: null, pf, gan: valorUSD - costo, ganPct: costo ? valorUSD / costo - 1 : null };
  }
  px = precioActual(A);
  if (px) valorUSD = qty * px.usd;
  const gan = valorUSD != null ? valorUSD - costo : null;
  return { A, ops, qty, costo, realizado, cobrado, invertido, valorUSD, valorARS: valorUSD != null ? valorUSD * ccl : null, px, gan, ganPct: gan != null && costo > 0 ? gan / costo : null, ppc: qty > 0 ? costo / qty : null };
}
export function cartera(filtro = 'todos') {
  const pos = live('activos').filter((A) => filtro === 'todos' || A.titular === filtro).map(posicion).filter((p) => p.qty > 1e-9 || p.realizado || p.cobrado);
  const conValor = pos.filter((p) => p.valorUSD != null && p.qty > 1e-9);
  const valorUSD = sum(conValor, (p) => p.valorUSD);
  const costo = sum(conValor, (p) => p.costo);
  const porTipo = {};
  for (const p of conValor) porTipo[p.A.tipo] = (porTipo[p.A.tipo] || 0) + p.valorUSD;
  return { pos, valorUSD, valorARS: valorUSD * cclHoy(), costo, gan: valorUSD - costo, ganPct: costo ? valorUSD / costo - 1 : null, realizado: sum(pos, (p) => p.realizado), cobrado: sum(pos, (p) => p.cobrado), porTipo, sinPrecio: pos.filter((p) => p.valorUSD == null && p.qty > 1e-9) };
}
/** "¿Y si hubiera comprado SPY?": replica cada compra/venta de activos de mercado en USD, al precio de SPY de ese día. */
export function vsSPY(spyHist, filtro = 'todos') {
  if (!spyHist) return null;
  const fechas = Object.keys(spyHist).sort();
  const pxOn = (f) => { let lo = 0, hi = fechas.length - 1, ans = null; while (lo <= hi) { const mid = (lo + hi) >> 1; if (fechas[mid] <= f) { ans = fechas[mid]; lo = mid + 1; } else hi = mid - 1; } return ans ? spyHist[ans] : spyHist[fechas[0]]; };
  const q = state.cache.precios.SPY;
  const spyNow = q?.c || spyHist[fechas[fechas.length - 1]];
  let shares = 0, aportado = 0, valorReal = 0, n = 0;
  for (const A of live('activos').filter((A) => (filtro === 'todos' || A.titular === filtro) && ['cedear', 'accionUS', 'cripto', 'accionAR'].includes(A.tipo))) {
    const p = posicion(A);
    if (p.valorUSD == null) continue;
    // Las ventas sacan la misma plata de ambos escenarios; se comparan valor actual + cobrado (dividendos/rentas)
    valorReal += p.valorUSD + p.cobrado;
    for (const o of p.ops) {
      const usd = (o.moneda === 'USD' ? 1 : 1 / (num(o.tc) > 0 ? num(o.tc) : cclHoy())) * num(o.cantidad) * num(o.precio);
      if (['compra', 'suscripcion'].includes(o.tipo)) { shares += usd / pxOn(o.fecha); aportado += usd; n++; }
      else if (['venta', 'rescate'].includes(o.tipo)) { shares -= usd / pxOn(o.fecha); aportado -= usd; }
    }
  }
  if (!n) return null;
  const valorSPY = shares * spyNow;
  return { aportado, valorSPY, valorReal, dif: valorReal - valorSPY, spyNow, histHasta: fechas[fechas.length - 1], usaHoy: !!q };
}
