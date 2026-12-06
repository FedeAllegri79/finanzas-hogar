// Convierte documentos leídos (parse.js) en una propuesta de cambios revisable, y la aplica.
// Reglas de clasificación: primero las aprendidas (colección "reglas", lo que el usuario confirmó en la
// pantalla de revisión), después las reglas por defecto de abajo (acordadas el 05/12/2026).
import { state, live, byId, upsert, setConfig } from '../store.js';
import { D, num, uid } from '../util.js';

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
function tarjetaDe(doc) {
  const ts = live('tarjetas');
  return ts.find((t) => t.cuenta && t.cuenta === doc.cuenta) || ts.find((t) => !t.cuenta && new RegExp(doc.marca === 'MASTERCARD' ? 'master' : 'visa', 'i').test(t.nombre)) || null;
}

/* ======================= Construir la propuesta ======================= */
/** Devuelve [{doc, titulo, items:[...], avisos:[]}] — cada item es editable antes de aplicar. */
export function construirPlan(docs) {
  const grupos = [];
  for (const doc of docs) {
    if (doc.tipo === 'resumen') grupos.push(planResumen(doc));
    else if (['pago', 'transferencia', 'tasa'].includes(doc.tipo)) grupos.push(planComprobante(doc));
    else grupos.push({ doc, titulo: doc.archivo, items: [], avisos: ['No reconozco este documento. Por ahora leo resúmenes de tarjeta y comprobantes de Banco Galicia y tasas municipales.'] });
  }
  return grupos;
}

function planResumen(doc) {
  const avisos = [];
  const t = tarjetaDe(doc);
  const tarjetaNueva = t ? null : { id: uid(), nombre: `${doc.marca === 'MASTERCARD' ? 'Mastercard' : 'Visa'} Galicia`, banco: 'Galicia', marca: doc.marca, cuenta: doc.cuenta, titular: 'fede', diaCierre: D.day(doc.cierre), diaVenc: D.day(doc.venc), ivaServDig: 0.21, iibbServDig: 0.02, percepcion: 0.3, sellos: 0.012, ivaIntereses: 0.21, tolerancia: 500 };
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
    const id = `imp_${tid}_${c.comp || k.replace(/ /g, '')}_${c.fecha}_${N}`;
    const existente = state.movs.find((m) => m.id === id);
    const manual = !existente && live('movs').find((m) => m.medio === 'tarjeta' && m.tarjetaId === tid && (m.moneda || 'ARS') === c.moneda && Math.abs(num(m.monto) - c.monto * N) <= Math.max(1, Math.abs(c.monto * N) * 0.01) && Math.abs(D.daysBetween(m.fecha, c.fecha)) <= 5);
    const deQuien = c.adicional ? 'april' : r?.deQuien || tit;
    return {
      tipo: 'consumo', incluir: !existente && !manual, estado: existente ? 'ya importado' : manual ? 'ya cargado a mano' : 'nuevo', k, regla: r,
      dudoso: r?.dudoso || null,
      titulo: r?.nombre || bonito(c.desc), detalle: `${D.fmt(c.fecha)}${c.cuota ? ` · cuota ${n}/${N}` : ''}${c.adicional ? ' · adicional ' + (c.titularNombre || '') : ''}${c.seccion === 'debito' ? ' · débito automático' : ''}`,
      monto: c.monto, moneda: c.moneda,
      clase: r?.clase || (c.seccion === 'debito' ? 'fijo' : 'variable'),
      categoriaId: r?.categoriaId || (c.seccion === 'debito' ? 'cat_fijo_otros_fijos' : 'cat_variable_otros_variables'),
      deQuien,
      mov: {
        id, fecha: c.fecha, desc: r?.nombre || bonito(c.desc), monto: Math.round(c.monto * N * 100) / 100, moneda: c.moneda, medio: 'tarjeta', tarjetaId: tid, cuotas: N,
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
    resumen: { id: rid, tarjetaId: tid, ym: ymV, realARS: doc.totalARS, realUSD: doc.totalUSD || '', notas: doc.impuestos.map((i) => `${i.desc}: ${fmtN(i.ars)}${i.usd ? ' / US$ ' + fmtN(i.usd) : ''}`).join('\n') },
  });
  if (doc.pagos.length && doc.vencAnt) {
    const ridAnt = `${tid}_${D.ym(doc.vencAnt)}`;
    const ant = state.resumenes.find((r) => r.id === ridAnt && !r.deleted);
    const pagos = doc.pagos.map((p) => ({ id: `imp_${p.fecha}_${p.ars}_${p.usd}`, fecha: p.fecha, ars: p.ars, usd: p.usd, tcCompra: 0 }));
    const nuevos = pagos.filter((p) => !(ant?.pagos || []).some((x) => x.id === p.id));
    items.push({
      tipo: 'pagos', incluir: nuevos.length > 0, estado: nuevos.length ? 'nuevo' : 'ya importado', titulo: `Pagos del resumen anterior (vencía ${D.fmt(doc.vencAnt)})`,
      detalle: doc.pagos.map((p) => (p.usd ? `US$ ${fmtN(p.usd)}` : `$ ${fmtN(p.ars)}`)).join(' + '), monto: doc.pagos.reduce((a, p) => a + p.ars, 0), moneda: 'ARS', montoUSD: doc.pagos.reduce((a, p) => a + p.usd, 0),
      pagos: { id: ridAnt, tarjetaId: tid, ym: D.ym(doc.vencAnt), nuevos },
    });
  }
  return { doc, titulo: `${doc.marca === 'MASTERCARD' ? 'Mastercard' : 'Visa'} · resumen ${D.monthLabel(ymV)}`, tarjetaNueva, items, avisos };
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
    const meses = grupos.filter((g) => g.items.some((i) => i.incluir)).map((g) => D.ym(g.doc.tipo === 'resumen' ? g.doc.venc : g.doc.fecha)).filter(Boolean).sort();
    if (meses.length) setConfig({ inicio: meses[0] });
  }
  const recordar = (it, extra = {}) => {
    if (!it.k) return;
    const prev = live('reglas').find((x) => x.id === 'r_' + it.k);
    const r = { id: 'r_' + it.k, clave: it.k, nombre: it.titulo, clase: it.clase, categoriaId: it.categoriaId, deQuien: it.deQuien, ...(it.pago ? { pago: it.pago } : {}), ...extra };
    if (!prev || ['nombre', 'clase', 'categoriaId', 'deQuien', 'pago', 'recurrenteId'].some((f) => r[f] !== undefined && r[f] !== prev[f])) upsert('reglas', { ...prev, ...r });
  };
  for (const g of grupos) {
    if (g.tarjetaNueva && g.items.some((i) => i.incluir)) upsert('tarjetas', g.tarjetaNueva);
    else if (g.doc.tipo === 'resumen') { const t = byId('tarjetas', g.items[0]?.mov?.tarjetaId || g.items.find((i) => i.resumen)?.resumen.tarjetaId); if (t && !t.cuenta) upsert('tarjetas', { ...t, marca: g.doc.marca, cuenta: g.doc.cuenta }); }
    for (const it of g.items) {
      if (!it.incluir) continue;
      if (it.tipo === 'consumo') {
        upsert('movs', { ...it.mov, clase: it.clase, categoriaId: it.categoriaId, deQuien: it.deQuien });
        recordar(it); n++;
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
  return n;
}
