// Convierte documentos leídos (parse.js) en una propuesta de cambios revisable, y la aplica.
// Reglas de clasificación: primero las aprendidas (colección "reglas", lo que el usuario confirmó en la
// pantalla de revisión), después las reglas por defecto de abajo (acordadas el 05/12/2026).
import { state, live, byId, upsert, setConfig, P, whoAmI } from '../store.js';
import { D, num, uid } from '../util.js';
import { resumenTarjeta } from '../calc.js';

/* ---------- Clave normalizada de una descripción (sin períodos, números de póliza ni referencias) ---------- */
export function clave(desc) {
  // Quitar períodos al final ("26/11", "10/26", "11 26") antes de tokenizar
  let s = String(desc || '');
  for (let i = 0; i < 2; i++) s = s.replace(/(^|[^\d])\d{1,2}[/ ]\d{2}\s*$/, '$1');
  let t = s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  t = t.filter((x) => !/^\d{5,}$/.test(x)).map((x) => (/[a-z]/.test(x) && /\d/.test(x) ? x.replace(/\d+/g, '') : x)).filter(Boolean);
  while (t.length > 1 && /^\d$/.test(t[t.length - 1])) t.pop(); // "Dubini 3"
  return t.join(' ');
}

/* ---------- Reglas por defecto ---------- */
const R = (test, r) => ({ test, ...r });
export const REGLAS_DEFECTO = [
  R(/^o s d e|^osde/, { clase: 'fijo', categoriaId: 'cat_fijo_prepaga_salud', deQuien: 'fede', nombre: 'OSDE' }),
  R(/^smg 04/, { clase: 'fijo', categoriaId: 'cat_fijo_seguro_auto', deQuien: 'fede', nombre: 'Seguro del auto (SMG)', dudoso: 'Verificá: póliza 04 = seguro del auto' }),
  R(/^smg 24/, { clase: 'fijo', categoriaId: 'cat_fijo_seguro_hogar', deQuien: 'compartido', nombre: 'Seguro de incendio (SMG)', dudoso: 'Verificá: póliza 24 = seguro de incendio' }),
  R(/^c pque|^aut urba|^autopista|^ausol|^aubasa|peaje/, { clase: 'variable', categoriaId: 'cat_variable_peajes_estacionamiento', deQuien: 'fede' }),
  R(/^pago arba automotor|patente/, { clase: 'fijo', categoriaId: 'cat_fijo_patente', deQuien: 'fede', nombre: 'Patente del auto' }),
  R(/^pago edesur|^pago edenor/, { clase: 'fijo', categoriaId: 'cat_fijo_luz', deQuien: 'compartido', nombre: 'Luz (EDESUR)' }),
  R(/^pago metrogas|^pago naturgy/, { clase: 'fijo', categoriaId: 'cat_fijo_gas', deQuien: 'compartido', nombre: 'Gas (Metrogas)' }),
  R(/^pago aysa/, { clase: 'fijo', categoriaId: 'cat_fijo_agua', deQuien: 'compartido', nombre: 'Agua (AySA)' }),
  R(/^transf alquiler/, { clase: 'fijo', categoriaId: 'cat_fijo_alquiler_hipoteca', deQuien: 'compartido', nombre: 'Alquiler' }),
  R(/^transf expensa/, { clase: 'fijo', categoriaId: 'cat_fijo_expensas', deQuien: 'compartido', nombre: 'Expensas' }),
  R(/^tasa/, { clase: 'fijo', categoriaId: 'cat_fijo_impuestos_tasas', deQuien: 'compartido', nombre: 'Tasa municipal' }),
  R(/telecentro|fibertel|personal flow|^flow|movistar|claro hogar|iplan|internet/, { clase: 'fijo', categoriaId: 'cat_fijo_internet', deQuien: 'compartido', pago: 'april', nombre: 'Internet' }),
  R(/^anthropic|^github|^microsoft|^garmin|^google|^apple com|^spotify|^netflix|^disney|^hbo|^max |^youtube|^openai|^dropbox|^icloud/, { clase: 'fijo', categoriaId: 'cat_fijo_suscripciones', deQuien: 'fede' }),
  R(/^ypf|^shell|^axion|^puma/, { clase: 'variable', categoriaId: 'cat_variable_mantenimiento_auto', deQuien: 'fede' }),
];
/** Regla que aplica a una clave: aprendida > por defecto > null. */
export function reglaPara(k) {
  const apr = live('reglas').find((r) => r.id === 'r_' + k);
  if (apr) return { ...apr, origen: 'aprendida' };
  const d = REGLAS_DEFECTO.find((r) => r.test.test(k));
  return d ? { ...d, origen: 'defecto' } : null;
}
const bonito = (s) => String(s || '').replace(/\s+/g, ' ').replace(/\*/g, ' ').trim().toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());

/* ---------- Tarjeta del resumen ---------- */
/** Mismo número de cuenta aunque cambie el formato ("0001234567" en la app, "1234567-0-1" en el resumen). */
export function cuentaCoincide(a, b) {
  const x = String(a || '').replace(/\D/g, '').replace(/^0+/, ''), y = String(b || '').replace(/\D/g, '').replace(/^0+/, '');
  if (x.length < 6 || y.length < 6) return false;
  const k = Math.min(7, x.length, y.length);
  return x.slice(0, k) === y.slice(0, k);
}
const esMarca = (t, marca) => t.tipo !== 'credito' && (t.marca === marca || (!t.marca && new RegExp(marca === 'MASTERCARD' ? 'master' : marca === 'AMEX' ? 'amex|american' : 'visa', 'i').test(t.nombre)));
/** Tarjeta de un documento: por número de cuenta; si no, la única tarjeta de esa marca (incluye las que se crean en esta misma importación). */
function tarjetaDe(doc, nuevas = []) {
  const ts = [...live('tarjetas'), ...nuevas];
  const porCuenta = ts.find((t) => t.cuenta && doc.cuenta && cuentaCoincide(t.cuenta, doc.cuenta));
  if (porCuenta) return porCuenta;
  const deMarca = ts.filter((t) => esMarca(t, doc.marca) && (!t.cuenta || !doc.cuenta));
  return deMarca.length === 1 ? deMarca[0] : null;
}
/** Pago ya registrado: mismo n° de operación, mismo id, o mismo importe con fecha a ±3 días (el resumen muestra la fecha de acreditación). */
export function pagoDuplicado(pagos, p) {
  return (pagos || []).some((x) => !x.deleted && ((p.ref && x.ref === p.ref) || x.id === p.id
    || (Math.abs(num(x.ars) - num(p.ars)) < 0.01 && Math.abs(num(x.usd) - num(p.usd)) < 0.01 && Math.abs(D.daysBetween(x.fecha, p.fecha)) <= 3)));
}
const pagosDe = (rid) => state.resumenes.find((r) => r.id === rid && !r.deleted)?.pagos || [];
const r2 = (x) => Math.round(x * 100) / 100;

/* ======================= Construir la propuesta ======================= */
/** Devuelve [{doc, titulo, items:[...], avisos:[]}] — cada item es editable antes de aplicar. */
let lote = null; // lo que se va creando en esta importación (tarjetas nuevas), para que los demás documentos lo encuentren
const ORDEN = { resumen: 0, mpCompra: 1, mpCuotas: 1, mpDetallePago: 2, pagoTarjeta: 2, mpPago: 3 };
export function construirPlan(docs) {
  const grupos = [];
  lote = { tarjetas: [], mc: [] };
  const ordenados = [...docs].sort((a, b) => (ORDEN[a.tipo] ?? 5) - (ORDEN[b.tipo] ?? 5));
  // Compras de Mercado Pago: se junta cada "Detalle de las cuotas" con su compra
  const compras = ordenados.filter((d) => d.tipo === 'mpCompra'), cuotas = ordenados.filter((d) => d.tipo === 'mpCuotas');
  const pares = emparejarMp(compras, cuotas);
  for (const doc of ordenados) {
    if (doc.tipo === 'resumen') grupos.push(planResumen(doc));
    else if (['pago', 'transferencia', 'tasa'].includes(doc.tipo)) grupos.push(planComprobante(doc));
    else if (doc.tipo === 'pagoTarjeta') grupos.push(planPagoTarjeta(doc));
    else if (doc.tipo === 'recibida') grupos.push(planRecibida(doc));
    else if (doc.tipo === 'dolares') grupos.push(planDolares(doc));
    else if (doc.tipo === 'mpCompra') grupos.push(planMpCompra(doc, pares.get(doc)));
    else if (doc.tipo === 'mpCuotas') { if (![...pares.values()].includes(doc)) grupos.push(planMpCompra(null, doc)); }
    else if (doc.tipo === 'mpPago') grupos.push(planMpPago(doc));
    else if (doc.tipo === 'mpDetallePago') grupos.push(planMpDetallePago(doc));
    else if (doc.tipo === 'movimiento') grupos.push({ doc, titulo: doc.desc || doc.archivo, items: [], avisos: ['Leí el movimiento pero no sé qué es: por ahora reconozco pagos de tarjeta y transferencias recibidas. Cargalo a mano.'] });
    else grupos.push({ doc, titulo: doc.archivo, items: [], avisos: ['No reconozco este documento. Leo resúmenes de tarjeta, comprobantes y capturas de "Detalle" de Banco Galicia, compra/venta de dólares, tasas municipales y capturas de Créditos de Mercado Pago.'] });
  }
  return grupos;
}

function planResumen(doc) {
  const avisos = [];
  const t = tarjetaDe(doc, lote?.tarjetas);
  const tarjetaNueva = t ? null : { id: uid(), nombre: `${doc.marca === 'MASTERCARD' ? 'Mastercard' : 'Visa'} Galicia`, banco: 'Galicia', marca: doc.marca, cuenta: doc.cuenta, titular: 'fede', diaCierre: D.day(doc.cierre), diaVenc: D.day(doc.venc), ivaServDig: 0.21, iibbServDig: 0.02, percepcion: 0.3, sellos: 0.012, ivaIntereses: 0.21, tolerancia: 500 };
  if (tarjetaNueva) lote?.tarjetas.push(tarjetaNueva);
  const tid = t?.id || tarjetaNueva.id;
  const tit = t?.titular || 'fede';
  const ymV = D.ym(doc.venc);
  // Control: suma de consumos + impuestos = total a pagar
  const sumARS = doc.consumos.filter((c) => c.moneda === 'ARS').reduce((a, c) => a + c.monto, 0) + doc.impuestos.reduce((a, i) => a + i.ars, 0);
  const sumUSD = doc.consumos.filter((c) => c.moneda === 'USD').reduce((a, c) => a + c.monto, 0) + doc.impuestos.reduce((a, i) => a + i.usd, 0);
  const cuadra = Math.abs(sumARS - num(doc.totalARS)) < 1 && Math.abs(sumUSD - num(doc.totalUSD)) < 0.05;
  if (!cuadra) avisos.push(`La suma de lo leído (${fmtN(sumARS)} + US$ ${fmtN(sumUSD)}) no coincide con el total del resumen (${fmtN(doc.totalARS)} + US$ ${fmtN(doc.totalUSD)}). Revisá que no falte ningún consumo.`);
  if (tarjetaNueva) avisos.push(`Se va a crear la tarjeta "${tarjetaNueva.nombre}" (cierre día ${tarjetaNueva.diaCierre}, vence día ${tarjetaNueva.diaVenc}).`);

  const items = doc.consumos.map((c) => {
    const k = clave(c.desc);
    const r = reglaPara(k);
    const N = c.cuota?.N || 1, n = c.cuota?.n || 1;
    let id = `imp_${tid}_${c.comp || k.replace(/ /g, '')}_${c.fecha}_${N}`;
    const clase = r?.clase || (c.seccion === 'debito' ? 'fijo' : 'variable');
    // Débitos automáticos y gastos fijos sin cuotas: se asocian a (o crean) un fijo mensual con la tarjeta,
    // así el mes siguiente ya aparece como estimado
    const puedeFijo = !c.cuota && (c.seccion === 'debito' || clase === 'fijo');
    const rec = puedeFijo ? fijoDeTarjeta(tid, k, r) : null;
    const ymC = D.ym(c.fecha);
    const estimado = rec && state.movs.find((m) => m.id === `${rec.id}_${ymC}` && !m.deleted && !m.importado);
    if (estimado) id = estimado.id; // el consumo real reemplaza al estimado del fijo
    const existente = state.movs.find((m) => m.id === id && (!estimado || m.importado));
    const manual = !existente && !estimado && live('movs').find((m) => m.medio === 'tarjeta' && m.tarjetaId === tid && (m.moneda || 'ARS') === c.moneda && Math.abs(num(m.monto) - c.monto * N) <= Math.max(1, Math.abs(c.monto * N) * 0.01) && Math.abs(D.daysBetween(m.fecha, c.fecha)) <= 5);
    const deQuien = c.adicional ? 'april' : r?.deQuien || tit;
    const soloFijo = !!existente && puedeFijo && !rec && clase === 'fijo'; // importado antes de que existiera el fijo
    return {
      tipo: 'consumo', incluir: (!existente && !manual) || soloFijo,
      estado: soloFijo ? 'crea fijo mensual' : existente ? 'ya importado' : manual ? 'ya cargado a mano' : estimado ? 'completa fijo' : puedeFijo && !rec && clase === 'fijo' ? 'nuevo + crea fijo' : 'nuevo',
      k, regla: r, puedeFijo, rec, soloFijo, existenteId: existente?.id,
      dudoso: r?.dudoso || null,
      titulo: r?.nombre || bonito(c.desc), detalle: `${D.fmt(c.fecha)}${c.cuota ? ` · cuota ${n}/${N}` : ''}${c.adicional ? ' · adicional ' + (c.titularNombre || '') : ''}${c.seccion === 'debito' ? ' · débito automático' : ''}`,
      monto: c.monto, moneda: c.moneda,
      clase,
      categoriaId: r?.categoriaId || (c.seccion === 'debito' ? 'cat_fijo_otros_fijos' : 'cat_variable_otros_variables'),
      deQuien,
      mov: {
        id, fecha: c.fecha, ...(rec ? { recurrenteId: rec.id } : {}), desc: r?.nombre || bonito(c.desc), monto: Math.round(c.monto * N * 100) / 100, moneda: c.moneda, medio: 'tarjeta', tarjetaId: tid, cuotas: N,
        primerResumen: D.addMonths(ymV, -(n - 1)), tipoConsumo: c.moneda === 'USD' ? 'servDigital' : 'local', pago: tit, estado: 'pagado', ref: c.comp, importado: doc.archivo,
      },
    };
  });
  // Totales reales y pagos del resumen anterior
  const rid = `${tid}_${ymV}`;
  const rActual = state.resumenes.find((r) => r.id === rid && !r.deleted);
  items.push({
    tipo: 'resumen', incluir: true, estado: rActual?.realARS != null && rActual?.realARS !== '' ? 'actualiza' : 'nuevo', titulo: `Total del resumen (vence ${D.fmt(doc.venc)})`,
    detalle: `Cierre ${D.fmt(doc.cierre)} · próximo cierre ${D.fmt(doc.cierreProx)}`, monto: doc.totalARS, moneda: 'ARS', montoUSD: doc.totalUSD,
    resumen: { id: rid, tarjetaId: tid, ym: ymV, realARS: doc.totalARS, realUSD: doc.totalUSD || '', impReal: { ars: r2(doc.impuestos.reduce((a, i) => a + i.ars, 0)), usd: r2(doc.impuestos.reduce((a, i) => a + i.usd, 0)) }, notas: doc.impuestos.map((i) => `${i.desc}: ${fmtN(i.ars)}${i.usd ? ' / US$ ' + fmtN(i.usd) : ''}`).join('\n') },
  });
  if (doc.pagos.length && doc.vencAnt) {
    const ridAnt = `${tid}_${D.ym(doc.vencAnt)}`;
    const ant = state.resumenes.find((r) => r.id === ridAnt && !r.deleted);
    const pagos = doc.pagos.map((p) => ({ id: `imp_${p.fecha}_${p.ars}_${p.usd}`, fecha: p.fecha, ars: p.ars, usd: p.usd, tcCompra: 0 }));
    const nuevos = pagos.filter((p) => !pagoDuplicado(ant?.pagos, p));
    items.push({
      tipo: 'pagos', incluir: nuevos.length > 0, estado: nuevos.length ? 'nuevo' : 'ya importado', titulo: `Pagos del resumen anterior (vencía ${D.fmt(doc.vencAnt)})`,
      detalle: doc.pagos.map((p) => (p.usd ? `US$ ${fmtN(p.usd)}` : `$ ${fmtN(p.ars)}`)).join(' + '), monto: doc.pagos.reduce((a, p) => a + p.ars, 0), moneda: 'ARS', montoUSD: doc.pagos.reduce((a, p) => a + p.usd, 0),
      pagos: { id: ridAnt, tarjetaId: tid, ym: D.ym(doc.vencAnt), nuevos },
    });
  }
  return { doc, titulo: `${doc.marca === 'MASTERCARD' ? 'Mastercard' : 'Visa'} · resumen ${D.monthLabel(ymV)}`, tarjetaNueva, items, avisos };
}

/** Fijo mensual con tarjeta asociado a una clave: por la regla aprendida o por descripción parecida. */
function fijoDeTarjeta(tid, k, r) {
  const recs = live('recurrentes').filter((x) => x.medio === 'tarjeta' && x.tarjetaId === tid);
  return (r?.recurrenteId && recs.find((x) => x.id === r.recurrenteId)) || recs.find((x) => clave(x.desc) && (clave(x.desc) === k || clave(x.desc) === clave(r?.nombre || ''))) || null;
}

/* ---------- Pago de tarjeta (captura "Detalle" de Galicia) ---------- */
/** Mes de vencimiento del resumen que se está pagando: el anterior al que tomaría una compra hecha ese día. */
export function mesQuePaga(t, fecha) {
  const ci = num(t.diaCierre) || 25, ve = num(t.diaVenc) || 5;
  const mc = D.addMonths(D.ym(fecha), D.day(fecha) <= ci ? 0 : 1);
  return D.addMonths(mc, ve <= ci ? 0 : -1);
}
function planPagoTarjeta(doc) {
  const t = tarjetaDe(doc, lote?.tarjetas);
  const usd = doc.tc ? r2(doc.monto / doc.tc) : 0;
  const pago = { id: `imp_${doc.fecha}_${doc.tc ? 0 : doc.monto}_${usd}`, fecha: doc.fecha, ars: doc.tc ? 0 : doc.monto, usd, tcCompra: doc.tc || 0, ref: doc.ref, importado: doc.archivo };
  const marca = doc.marca === 'MASTERCARD' ? 'Mastercard' : doc.marca === 'AMEX' ? 'Amex' : 'Visa';
  if (!t) return { doc, titulo: `Pago ${marca}`, items: [], avisos: [`No encuentro la tarjeta ${marca}${doc.cuenta ? ' (cuenta ' + doc.cuenta + ')' : ''}. Importá primero un resumen de esa tarjeta, o creala en Tarjetas.`] };
  const ym = mesQuePaga(t, doc.fecha);
  const dup = pagoDuplicado(pagosDe(`${t.id}_${ym}`), pago) || pagoDuplicado(pagosDe(`${t.id}_${D.addMonths(ym, -1)}`), pago);
  const avisos = [];
  if (doc.monto == null) avisos.push('No pude leer el importe.');
  // Control de lectura: un pago no debería superar el total del resumen (si el OCR agregó un dígito, salta acá)
  const res = state.resumenes.find((r) => r.id === `${t.id}_${ym}` && !r.deleted);
  const tope = res && res.realARS !== '' && res.realARS != null ? num(res.realARS) + num(res.realUSD) * (doc.tc || 1600) : null;
  if (tope && doc.monto > tope * 1.05) avisos.push(`El importe leído (${fmtN(doc.monto)}) es mayor que el total del resumen (${fmtN(tope)}). Revisalo antes de guardar.`);
  return {
    doc, titulo: `Pago ${t.nombre}`, avisos,
    items: [{
      tipo: 'pagoTarjeta', incluir: !dup && doc.monto != null, estado: dup ? 'ya importado' : 'nuevo', titulo: `Pago ${t.nombre}`,
      detalle: `${D.fmt(doc.fecha)} · ${doc.automatico ? 'débito automático' : doc.ref ? 'operación ' + doc.ref : 'pago'}${doc.tc ? ` · saldo en dólares a $ ${fmtN(doc.tc)}` : ''}`,
      monto: doc.tc ? usd : doc.monto, moneda: doc.tc ? 'USD' : 'ARS', tarjetaId: t.id, ym, meses: [D.addMonths(ym, -1), ym, D.addMonths(ym, 1)], pago,
    }],
  };
}

/* ---------- Transferencia recibida (captura "Detalle" de Galicia) ---------- */
function planRecibida(doc) {
  const yo = whoAmI(), otro = yo === 'fede' ? 'april' : 'fede';
  const k = doc.cuit ? `recibida ${doc.cuit}` : clave('recibida ' + doc.nombre);
  const r = live('reglas').find((x) => x.id === 'r_' + k);
  const dup = live('transf').find((x) => (doc.ref && x.ref === doc.ref) || (x.importado && x.fecha === doc.fecha && Math.abs(num(x.monto) - num(doc.monto)) < 0.01))
    || live('movs').find((m) => m.clase === 'ingreso' && ((doc.ref && m.ref === doc.ref) || (m.importado && m.fecha === doc.fecha && Math.abs(num(m.monto) - num(doc.monto)) < 0.01)));
  return {
    doc, titulo: `Transferencia recibida de ${bonito(doc.nombre)}`, avisos: [],
    items: [{
      tipo: 'recibida', incluir: !dup, estado: dup ? 'ya importado' : 'nuevo', k, titulo: bonito(doc.nombre) || 'Transferencia recibida',
      detalle: `${D.fmt(doc.fecha)}${doc.cuit ? ' · CUIT ' + doc.cuit : ''}`, monto: doc.monto, moneda: 'ARS',
      destino: r?.destino || 'pareja', dudoso: r ? null : `¿Es ${P(otro)} pagándote su parte? Si no, elegí "Ingreso".`,
      de: otro, para: yo, fecha: doc.fecha, ref: doc.ref, archivo: doc.archivo,
    }],
  };
}

/* ---------- Compra o venta de dólares ---------- */
function planDolares(doc) {
  const dup = live('ahorros').find((a) => doc.ref && a.ref === doc.ref);
  const compra = doc.operacion === 'compra';
  return {
    doc, titulo: `${compra ? 'Compra' : 'Venta'} de dólares`, avisos: [],
    items: [{
      tipo: 'dolares', incluir: !dup, estado: dup ? 'ya importado' : 'nuevo', titulo: `${compra ? 'Compra' : 'Venta'} de US$ ${fmtN(doc.usd)}`,
      detalle: `${D.fmt(doc.fecha)} · cotización $ ${fmtN(doc.tc)} · ${compra ? 'debitado' : 'acreditado'} $ ${fmtN(doc.ars)}`,
      monto: doc.usd, moneda: 'USD', destino: 'ahorro', deQuien: whoAmI(), operacion: doc.operacion, fecha: doc.fecha, tc: doc.tc, ars: doc.ars, ref: doc.ref, archivo: doc.archivo,
    }],
  };
}

/* ---------- Mercado Crédito (Mercado Pago): cuenta propia, separada de las tarjetas ---------- */
function cuentaMC() {
  const t = [...live('tarjetas'), ...(lote?.tarjetas || [])].find((x) => x.tipo === 'credito');
  if (t) return { t, nueva: false };
  const n = { id: uid(), nombre: 'Mercado Crédito', banco: 'Mercado Pago', tipo: 'credito', titular: whoAmI(), diaCierre: 31, diaVenc: 11, ivaServDig: 0, iibbServDig: 0, percepcion: 0, sellos: 0, ivaIntereses: 0, tolerancia: 100 };
  lote?.tarjetas.push(n);
  return { t: n, nueva: true };
}
/** Compra de Mercado Crédito ya cargada (o en este lote): misma fecha de solicitud (±2 días) y misma cuota. */
function compraMC(tid, fecha, cuota) {
  if (!fecha || !cuota) return null;
  const parecida = (f, c) => Math.abs(D.daysBetween(f, fecha)) <= 2 && Math.abs(c - cuota) < 1;
  return live('movs').find((m) => m.tarjetaId === tid && parecida(m.fecha, num(m.monto) / Math.max(1, num(m.cuotas)))) || (lote?.mc || []).find((x) => parecida(x.fecha, x.cuota)) || null;
}
const nombreGenerico = (d) => /^Compra (de \d+ productos?|con Mercado Cr[eé]dito)$/i.test(String(d || '').trim());
function emparejarMp(compras, cuotas) {
  const pares = new Map(), usadas = new Set();
  for (const c of compras) {
    const q = cuotas.find((x) => !usadas.has(x) && x.cuota && x.N && ((c.total && Math.abs(x.cuota * x.N - c.total.valor) < 2) || (c.pagado && c.pagado.valor > 0 && Math.abs(x.cuota - c.pagado.valor) < 1.5)));
    if (q) { usadas.add(q); pares.set(c, q); }
  }
  return pares;
}
function planMpCompra(doc, cq) {
  const { t, nueva } = cuentaMC();
  const avisos = nueva ? ['Se va a crear la cuenta "Mercado Crédito" (aparte de las tarjetas Galicia; vence el día 11).'] : [];
  const pagado = doc?.pagado, total = doc?.total;
  let N = cq?.N || (pagado?.valor > 0 && total?.valor ? Math.round(total.valor / pagado.valor) : null);
  const cuota = cq?.cuota ?? (pagado?.exacto && N && Math.abs(pagado.valor * N - total.valor) < 2 ? pagado.valor : null);
  const montoTotal = cuota && N ? r2(cuota * N) : total?.valor ?? null;
  if (!cq && N) avisos.push(`Supuse ${N} cuotas (lo pagado entra ${N} veces en el total). Si no es así, corregilo o subí también la captura "Detalle de las cuotas".`);
  if (!N) avisos.push('No sé en cuántas cuotas es: completalo, o subí también la captura "Detalle de las cuotas".');
  if (montoTotal != null && !(cuota && N)) avisos.push('Los centavos del total no se leen bien en la captura: subí también "Detalle de las cuotas" para el importe exacto.');
  // Mes de la primera cuota: de la lista de cuotas; si no está, el mes siguiente a la compra
  const pend = cq?.cuotas.find((x) => x.venc);
  const primer = pend ? D.addMonths(D.ym(pend.venc), -(pend.n - 1)) : doc?.fecha ? D.addMonths(D.ym(doc.fecha), 1) : null;
  if (!pend) avisos.push('Supuse que la primera cuota vence el mes siguiente a la compra.');
  const fecha = doc?.fecha || (primer ? `${D.addMonths(primer, -1)}-15` : D.today());
  const id = `imp_mc_${fecha}_${Math.round(doc?.solicitado || montoTotal || 0)}`;
  const dup = state.movs.find((m) => m.id === id && !m.deleted) || compraMC(t.id, fecha, cuota);
  const interes = doc?.solicitado && montoTotal ? montoTotal - doc.solicitado : null;
  const titulo = doc?.titulo || 'Compra con Mercado Crédito';
  if (!dup && N && primer) lote?.mc.push({ primerResumen: primer, cuotas: N, fecha, cuota });
  return {
    doc: doc || cq, titulo: `Mercado Crédito · ${titulo}`, avisos, tarjetaNueva: nueva ? t : null,
    items: [{
      tipo: 'mcCompra', incluir: !dup && !!N && montoTotal != null, estado: dup ? 'ya importado' : 'nuevo', titulo, desc: titulo,
      detalle: `${D.fmt(fecha)}${doc?.solicitado ? ` · pediste ${fmtN(doc.solicitado)}` : ''}${interes ? ` · interés + IVA ${fmtN(interes)}` : ''}${primer ? ` · 1ª cuota ${D.monthLabel(primer, true)}` : ''}`,
      monto: montoTotal, moneda: 'ARS', cuotas: N, cuota, clase: 'variable', categoriaId: 'cat_variable_otros_variables', deQuien: whoAmI(),
      mov: { id, fecha, monto: montoTotal, moneda: 'ARS', medio: 'tarjeta', tarjetaId: t.id, primerResumen: primer, tipoConsumo: 'local', pago: t.titular || whoAmI(), estado: 'pagado', solicitado: doc?.solicitado || null, importado: (doc || cq).archivo },
    }],
  };
}
/** "Detalle del pago": cada compra que vence ese mes, con su nombre, cuota y "Cuota n de N". Es la captura más completa. */
function planMpDetallePago(doc) {
  const { t, nueva } = cuentaMC();
  const avisos = nueva ? ['Se va a crear la cuenta "Mercado Crédito" (aparte de las tarjetas Galicia; vence el día 11).'] : [];
  if (!doc.items.length) avisos.push('No pude leer las compras de la captura.');
  const ymV = D.ym(doc.venc || D.today());
  const items = doc.items.map((x) => {
    const ya = compraMC(t.id, x.fecha, x.cuota);
    const renombrar = ya?.id && nombreGenerico(ya.desc) && x.nombre ? ya.id : null;
    const primer = D.addMonths(ymV, -(x.n - 1));
    if (!ya) lote?.mc.push({ primerResumen: primer, cuotas: x.N, fecha: x.fecha, cuota: x.cuota });
    return {
      tipo: 'mcCompra', incluir: !ya || !!renombrar, estado: renombrar ? 'pone el nombre' : ya ? 'ya cargado' : 'nuevo', titulo: x.nombre || 'Compra con Mercado Crédito', desc: x.nombre || 'Compra con Mercado Crédito', renombrarId: renombrar,
      detalle: `solicitada ${D.fmt(x.fecha)} · cuota ${x.n} de ${x.N} · 1ª cuota ${D.monthLabel(primer, true)}`,
      monto: r2(x.cuota * x.N), moneda: 'ARS', cuotas: x.N, cuota: x.cuota, clase: 'variable', categoriaId: 'cat_variable_otros_variables', deQuien: whoAmI(),
      mov: { id: `imp_mc_${x.fecha}_${Math.round(x.cuota * 100)}`, fecha: x.fecha, monto: r2(x.cuota * x.N), moneda: 'ARS', medio: 'tarjeta', tarjetaId: t.id, primerResumen: primer, tipoConsumo: 'local', pago: t.titular || whoAmI(), estado: 'pagado', importado: doc.archivo },
    };
  });
  return { doc, titulo: `Mercado Crédito · cuotas que vencen en ${D.monthLabel(ymV)}`, avisos, tarjetaNueva: nueva ? t : null, items };
}
function planMpPago(doc) {
  const { t, nueva } = cuentaMC();
  const ym = D.day(doc.fecha) <= num(t.diaVenc || 11) ? D.ym(doc.fecha) : D.addMonths(D.ym(doc.fecha), 1);
  const pago = { id: `imp_mp_${doc.ref || doc.fecha + '_' + doc.total}`, fecha: doc.fecha, ars: doc.total, usd: 0, tcCompra: 0, ref: doc.ref, importado: doc.archivo,
    notas: `Capital ${fmtN(doc.capital)} · interés ${fmtN(doc.interes)} · IVA ${fmtN(doc.iva)}` };
  const dup = [-1, 0, 1].some((d) => pagoDuplicado(pagosDe(`${t.id}_${D.addMonths(ym, d)}`), pago));
  const avisos = nueva ? ['Se va a crear la cuenta "Mercado Crédito" (aparte de las tarjetas Galicia; vence el día 11).'] : [];
  if (!doc.fecha) avisos.push('No pude leer la fecha del pago.');
  if (doc.prestamos) {
    const vigente = (m) => m.primerResumen && D.diffMonths(m.primerResumen, ym) >= 0 && D.diffMonths(m.primerResumen, ym) < num(m.cuotas);
    const cargadas = live('movs').filter((m) => m.tarjetaId === t.id && vigente(m)).length + (lote?.mc || []).filter(vigente).length;
    if (cargadas < doc.prestamos) avisos.push(`El pago cubre ${doc.prestamos} préstamo${doc.prestamos === 1 ? '' : 's'}${cargadas ? ` y hay ${cargadas} cargado${cargadas === 1 ? '' : 's'}` : ''}. Subí la captura de cada compra que falte, así el gasto se reparte bien por categoría (si no, todo va a las compras que estén cargadas).`);
  }
  return {
    doc, titulo: 'Mercado Crédito · pago de cuotas', avisos, tarjetaNueva: nueva ? t : null,
    items: [{
      tipo: 'pagoTarjeta', incluir: !dup && doc.total != null && !!doc.fecha, estado: dup ? 'ya importado' : 'nuevo', titulo: `Pago ${t.nombre}`,
      detalle: `${D.fmt(doc.fecha)}${doc.cuotasPagas ? ` · ${doc.cuotasPagas} cuota${doc.cuotasPagas === 1 ? '' : 's'}` : ''} · interés + IVA ${fmtN(num(doc.interes) + num(doc.iva))}`,
      monto: doc.total, moneda: 'ARS', tarjetaId: t.id, ym, meses: [D.addMonths(ym, -1), ym, D.addMonths(ym, 1)], pago,
    }],
  };
}

function claveComprobante(doc) {
  if (doc.tipo === 'pago') return clave('pago ' + doc.empresa);
  if (doc.tipo === 'transferencia') return clave('transf ' + (doc.concepto || doc.destinatario));
  return clave('tasa ' + (doc.cuenta || ''));
}
function planComprobante(doc) {
  const avisos = [];
  const k = claveComprobante(doc);
  const r = reglaPara(k);
  const ym = D.ym(doc.fecha);
  const nombre = r?.nombre || (doc.tipo === 'pago' ? doc.empresa : doc.tipo === 'transferencia' ? bonito(doc.concepto || doc.destinatario) : 'Tasa municipal');
  // Fijo mensual asociado: por id guardado en la regla, o por nombre parecido
  const recs = live('recurrentes');
  const rec = (r?.recurrenteId && recs.find((x) => x.id === r.recurrenteId)) || recs.find((x) => clave(x.desc) && (k.includes(clave(x.desc)) || clave(x.desc).includes(clave(nombre)) || clave(nombre).includes(clave(x.desc))));
  const yaRef = doc.ref && live('movs').find((m) => m.ref === doc.ref);
  const movFijo = rec && live('movs').find((m) => m.id === `${rec.id}_${ym}` || (m.recurrenteId === rec.id && D.ym(m.fecha) === ym));
  if (doc.monto == null) avisos.push('No pude leer el importe: completalo a mano.');
  const item = {
    tipo: 'comprobante', incluir: !yaRef, estado: yaRef ? 'ya importado' : movFijo ? 'completa fijo' : rec ? 'nuevo (fijo existente)' : 'nuevo + crea fijo', k, regla: r,
    titulo: nombre, detalle: `${D.fmt(doc.fecha)}${doc.detalle ? ' · ' + doc.detalle : ''}${doc.destinatario ? ' · ' + doc.destinatario : ''}${doc.periodo ? ' · período ' + doc.periodo : ''}`,
    monto: doc.monto, moneda: 'ARS', clase: r?.clase || 'fijo', categoriaId: r?.categoriaId || 'cat_fijo_otros_fijos', deQuien: r?.deQuien || 'compartido', pago: r?.pago || 'fede',
    rec, movFijo, fecha: doc.fecha, ref: doc.ref, archivo: doc.archivo, nombre,
  };
  return { doc, titulo: nombre, items: [item], avisos };
}
const fmtN = (x) => new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(num(x));

/* ======================= Aplicar ======================= */
export function aplicarPlan(grupos) {
  let n = 0;
  // Primera importación: el seguimiento arranca en el mes más temprano importado (vencimiento del resumen o fecha del comprobante)
  if (!state.config.inicio) {
    const meses = grupos.filter((g) => g.items.some((i) => i.incluir)).map((g) => D.ym(g.doc.tipo === 'resumen' ? g.doc.venc : g.items.find((i) => i.incluir)?.mov?.primerResumen || g.doc.fecha)).filter(Boolean).sort();
    if (meses.length) setConfig({ inicio: meses[0] });
  }
  const recordar = (it, extra = {}) => {
    if (!it.k) return;
    const prev = live('reglas').find((x) => x.id === 'r_' + it.k);
    const r = { id: 'r_' + it.k, clave: it.k, nombre: it.titulo, clase: it.clase, categoriaId: it.categoriaId, deQuien: it.deQuien, ...(it.pago ? { pago: it.pago } : {}), ...extra };
    if (!prev || ['nombre', 'clase', 'categoriaId', 'deQuien', 'pago', 'recurrenteId'].some((f) => r[f] !== undefined && r[f] !== prev[f])) upsert('reglas', { ...prev, ...r });
  };
  const creadas = new Set();
  const asegurarTarjeta = (tid) => { const n = (lote?.tarjetas || []).find((x) => x.id === tid); if (n && !creadas.has(tid) && !byId('tarjetas', tid)) { upsert('tarjetas', n); creadas.add(tid); } };
  for (const g of grupos) {
    if (g.tarjetaNueva && g.items.some((i) => i.incluir)) asegurarTarjeta(g.tarjetaNueva.id);
    else if (g.doc.tipo === 'resumen') { const t = byId('tarjetas', g.items[0]?.mov?.tarjetaId || g.items.find((i) => i.resumen)?.resumen.tarjetaId); if (t && !t.cuenta) upsert('tarjetas', { ...t, marca: g.doc.marca, cuenta: g.doc.cuenta }); }
    for (const it of g.items) {
      if (!it.incluir) continue;
      if (it.tipo === 'consumo') {
        let recId = it.rec?.id;
        if (it.puedeFijo && it.clase === 'fijo' && !recId) {
          recId = upsert('recurrentes', { clase: 'fijo', desc: it.titulo, monto: num(it.monto), moneda: it.moneda, categoriaId: it.categoriaId, dia: D.day(it.mov.fecha), deQuien: it.deQuien, medio: 'tarjeta', tarjetaId: it.mov.tarjetaId, tipoConsumo: it.mov.tipoConsumo, pago: it.mov.pago, activo: true, desde: D.ym(it.mov.fecha) }).id;
        } else if (recId && it.clase === 'fijo') upsert('recurrentes', { ...byId('recurrentes', recId), monto: num(it.monto), categoriaId: it.categoriaId, deQuien: it.deQuien });
        if (it.soloFijo) { const m = byId('movs', it.existenteId); if (m) upsert('movs', { ...m, recurrenteId: recId }); }
        else upsert('movs', { ...it.mov, clase: it.clase, categoriaId: it.categoriaId, deQuien: it.deQuien, ...(recId && it.clase === 'fijo' ? { recurrenteId: recId } : {}) });
        recordar(it, recId ? { recurrenteId: recId } : {}); n++;
      } else if (it.tipo === 'pagoTarjeta') {
        asegurarTarjeta(it.tarjetaId);
        const rid = `${it.tarjetaId}_${it.ym}`;
        const prev = state.resumenes.find((r) => r.id === rid && !r.deleted) || { id: rid, tarjetaId: it.tarjetaId, ym: it.ym };
        if (pagoDuplicado(prev.pagos, it.pago)) continue; // vino dos veces en el mismo lote (captura + resumen)
        const pago = { ...it.pago, ...(it.moneda === 'USD' ? { usd: num(it.monto) } : { ars: num(it.monto) }) }; // el importe se puede corregir en la revisión
        upsert('resumenes', { ...prev, pagos: [...(prev.pagos || []), { ...pago, updatedAt: Date.now() }] }); n++;
      } else if (it.tipo === 'recibida') {
        if (it.destino === 'pareja') upsert('transf', { id: `imp_tr_${it.fecha}_${num(it.monto)}`, de: it.de, monto: num(it.monto), moneda: 'ARS', fecha: it.fecha, concepto: 'Transferencia recibida', ref: it.ref, importado: it.archivo });
        else upsert('movs', { id: `imp_in_${it.fecha}_${num(it.monto)}`, clase: 'ingreso', desc: `Transferencia de ${it.titulo}`, monto: num(it.monto), moneda: 'ARS', categoriaId: 'cat_ingreso_otros', fecha: it.fecha, deQuien: it.para, pago: it.para, medio: 'transferencia', estado: 'pagado', ref: it.ref, importado: it.archivo });
        const prev = live('reglas').find((x) => x.id === 'r_' + it.k);
        if (prev?.destino !== it.destino) upsert('reglas', { ...prev, id: 'r_' + it.k, clave: it.k, nombre: it.titulo, destino: it.destino });
        n++;
      } else if (it.tipo === 'dolares') {
        const compra = it.operacion === 'compra';
        if (it.destino === 'ahorro') {
          upsert('ahorros', { id: `imp_usd_${it.ref || it.fecha + '_' + it.monto}`, tipo: compra ? 'deposito' : 'retiro', monto: num(it.monto), moneda: 'USD', fecha: it.fecha, deQuien: it.deQuien, instrumento: 'Cuenta en USD', tcOp: it.tc, ref: it.ref, importado: it.archivo, notas: `${compra ? 'Compra' : 'Venta'} de dólares a $ ${fmtN(it.tc)} ($ ${fmtN(it.ars)})` });
        } else if (it.destino === 'tarjeta') {
          // Dólares comprados para pagar el saldo en USD de una tarjeta: se anota el TC en ese pago (no suma al ahorro)
          for (const r of live('resumenes')) {
            const pagos = (r.pagos || []).map((p) => (!p.deleted && num(p.usd) > 0 && !num(p.tcCompra) && Math.abs(D.daysBetween(p.fecha, it.fecha)) <= 15 ? { ...p, tcCompra: it.tc, updatedAt: Date.now() } : p));
            if (pagos.some((p, i) => p !== r.pagos[i])) upsert('resumenes', { ...r, pagos });
          }
        }
        n++;
      } else if (it.tipo === 'mcCompra' && it.renombrarId) {
        const m = byId('movs', it.renombrarId); if (m) upsert('movs', { ...m, desc: it.desc, categoriaId: it.categoriaId, deQuien: it.deQuien }); n++;
      } else if (it.tipo === 'mcCompra') {
        asegurarTarjeta(it.mov.tarjetaId);
        const N = Math.max(1, Math.round(num(it.cuotas)) || 1);
        const monto = it.cuota ? r2(it.cuota * N) : num(it.monto);
        upsert('movs', { ...it.mov, desc: it.desc || it.titulo, cuotas: N, monto, clase: 'variable', categoriaId: it.categoriaId, deQuien: it.deQuien });
        n++;
      } else if (it.tipo === 'resumen') {
        const prev = state.resumenes.find((r) => r.id === it.resumen.id && !r.deleted) || {};
        upsert('resumenes', { ...prev, ...it.resumen, pagos: prev.pagos || [] }); n++;
      } else if (it.tipo === 'pagos') {
        const prev = state.resumenes.find((r) => r.id === it.pagos.id && !r.deleted) || { id: it.pagos.id, tarjetaId: it.pagos.tarjetaId, ym: it.pagos.ym };
        upsert('resumenes', { ...prev, pagos: [...(prev.pagos || []), ...it.pagos.nuevos.map((p) => ({ ...p, updatedAt: Date.now() }))] }); n++;
      } else if (it.tipo === 'comprobante') {
        const ym = D.ym(it.fecha);
        let rec = it.rec;
        if (!rec) rec = upsert('recurrentes', { clase: 'fijo', desc: it.nombre, monto: num(it.monto), moneda: 'ARS', categoriaId: it.categoriaId, dia: D.day(it.fecha), deQuien: it.deQuien, pago: it.pago, medio: 'transferencia', activo: true, desde: ym });
        else upsert('recurrentes', { ...rec, monto: num(it.monto), categoriaId: it.categoriaId, deQuien: it.deQuien, pago: it.pago }); // el monto real pasa a ser la estimación del mes siguiente
        const base = it.movFijo || { id: `${rec.id}_${ym}`, recurrenteId: rec.id, clase: 'fijo', moneda: 'ARS', medio: 'transferencia' };
        upsert('movs', { ...base, desc: it.nombre, monto: num(it.monto), fecha: it.fecha, categoriaId: it.categoriaId, deQuien: it.deQuien, pago: it.pago, estado: 'pagado', ref: it.ref, importado: it.archivo, clase: 'fijo' });
        recordar(it, { recurrenteId: rec.id }); n++;
      }
    }
  }
  lote = null;
  return n;
}

/* ======================= Comprobantes que faltan en el mes ======================= */
/** Fijos del mes sin pago registrado y tarjetas con saldo sin pagar (para la lista de "faltan"). */
export function faltantesMes(ym) {
  const out = [];
  for (const r of live('recurrentes')) {
    if (r.activo === false || r.clase !== 'fijo' || r.medio === 'tarjeta' || (r.desde && r.desde > ym) || (r.hasta && r.hasta < ym)) continue;
    const m = live('movs').find((x) => (x.recurrenteId === r.id || x.id === `${r.id}_${ym}`) && D.ym(x.fecha) === ym);
    if (!m || m.estado === 'pendiente') out.push({ tipo: 'fijo', titulo: r.desc, detalle: `vence día ${r.dia || '—'}${r.pago === 'april' ? ' · lo paga ' + P('april') : ''}`, monto: num(m?.monto ?? r.monto), moneda: r.moneda || 'ARS', id: r.id });
  }
  for (const t of live('tarjetas')) {
    const rs = resumenTarjeta(t, ym);
    if (rs.gastoMes > 0 && rs.saldoSinPagar > Math.max(1, num(t.tolerancia))) out.push({ tipo: 'tarjeta', titulo: `Pago ${t.nombre}`, detalle: `vence ${D.fmt(D.dateIn(ym, t.diaVenc))}${rs.pagos.length ? ' · pago parcial' : ''}`, monto: rs.saldoSinPagar, moneda: 'ARS', id: t.id });
  }
  return out;
}
