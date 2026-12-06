// Formularios de alta/edición de cada tipo de registro.
import { state, live, byId, upsert, remove, P, whoAmI } from './store.js';
import { openForm, toast, parseNum } from './ui.js';
import { D, esc, fmt, num, uid } from './util.js';
import { tcMes, tcHoy, cclHoy } from './fx.js';
import { primerResumen, TIPOS_ACTIVO, prestamoDetalle } from './calc.js';
import { cedears, buscarCripto } from './prices.js';

/* ---------- Opciones comunes ---------- */
export const O = {
  quien: () => [{ v: 'fede', l: P('fede') }, { v: 'april', l: P('april') }, { v: 'compartido', l: 'Compartido' }],
  pago: () => [{ v: 'fede', l: P('fede') }, { v: 'april', l: P('april') }, { v: 'comun', l: 'Cuenta común' }],
  persona: () => [{ v: 'fede', l: P('fede') }, { v: 'april', l: P('april') }],
  titular: () => [{ v: 'fede', l: P('fede') }, { v: 'april', l: P('april') }, { v: 'hogar', l: 'Hogar' }],
  medios: [{ v: 'efectivo', l: 'Efectivo' }, { v: 'debito', l: 'Débito' }, { v: 'transferencia', l: 'Transferencia' }, { v: 'billetera', l: 'Billetera virtual' }, { v: 'debitoAuto', l: 'Débito automático' }, { v: 'tarjeta', l: 'Tarjeta de crédito' }],
  tipoConsumo: [{ v: 'local', l: 'Local' }, { v: 'servDigital', l: 'Servicio digital exterior' }, { v: 'exterior', l: 'Compra en el exterior' }, { v: 'turismo', l: 'Turismo pagado en pesos' }],
  cats: (tipo) => live('categorias').filter((c) => c.tipo === tipo).sort((a, b) => a.nombre.localeCompare(b.nombre)).map((c) => ({ v: c.id, l: c.nombre })),
  tarjetas: () => live('tarjetas').map((t) => ({ v: t.id, l: t.nombre })),
  instrumentos: ['Cuenta en pesos', 'Plazo fijo', 'FCI / Money market', 'Dólares billete', 'Cuenta en USD', 'Acciones / CEDEARs', 'Bonos', 'Cripto', 'Efectivo', 'Otros'].map((x) => ({ v: x, l: x })),
  destinos: () => [...live('metas').map((m) => ({ v: m.id, l: '🎯 ' + m.nombre })), ...live('viajes').map((v) => ({ v: v.id, l: '✈️ ' + v.nombre }))],
  combustibles: ['Nafta Súper', 'Nafta Premium', 'Diésel', 'Diésel Premium', 'GNC'].map((x) => ({ v: x, l: x })),
  rubros: ['Transporte', 'Alojamiento', 'Comidas', 'Excursiones', 'Traslados locales', 'Seguro de viaje', 'Compras', 'Otros'].map((x) => ({ v: x, l: x })),
  mon: [{ v: 'ARS', l: 'ARS' }, { v: 'USD', l: 'USD' }],
};
export const catName = (id) => byId('categorias', id)?.nombre || (id === 'cat_auto_combustible' ? 'Combustible' : id === 'cat_prestamo_intereses' ? 'Intereses de préstamos' : id === 'cat_tarjeta_cargos' ? 'Cargos de tarjeta' : 'Sin categoría');
export const catColor = (id) => byId('categorias', id)?.color || (id === 'cat_auto_combustible' ? 'var(--c-auto)' : id === 'cat_prestamo_intereses' ? 'var(--c-prestamos)' : 'var(--c-config)');
const tcHint = (v, fechaK = 'fecha') => (v.moneda === 'USD' ? `Vacío = TC del mes (${fmt.ars(tcMes(D.ym(v[fechaK] || D.today())), true)}). Cargalo si el pago se hizo a otro TC.` : '');
const isUSD = (v) => v.moneda === 'USD';

/* ---------- Aprendizaje simple: misma descripción → misma categoría ---------- */
function ultimoPorDesc(desc, clase) {
  const d = (desc || '').trim().toLowerCase();
  if (!d) return null;
  return live('movs').filter((m) => m.clase === clase && (m.desc || '').trim().toLowerCase() === d).sort((a, b) => b.updatedAt - a.updatedAt)[0] || null;
}
function sugerencias(v) {
  const d = (v.desc || '').trim().toLowerCase();
  if (d.length < 2) return '';
  const seen = new Set(), out = [];
  for (const m of live('movs').sort((a, b) => b.updatedAt - a.updatedAt)) {
    const x = (m.desc || '').trim();
    if (m.clase !== v.clase || !x.toLowerCase().includes(d) || x.toLowerCase() === d || seen.has(x.toLowerCase())) continue;
    seen.add(x.toLowerCase()); out.push(x);
    if (out.length >= 5) break;
  }
  return out.length ? `<div class="suggest">${out.map((x) => `<button type="button" data-k="desc" data-sug="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : '';
}

/* ======================= Movimiento ======================= */
export function formMov(rec = {}, defaults = {}) {
  const nuevo = !rec.id;
  const base = nuevo ? { clase: 'variable', moneda: 'ARS', fecha: D.today(), deQuien: 'compartido', pago: whoAmI(), medio: 'debito', cuotas: 1, tipoConsumo: 'local', estado: 'pagado', ...defaults } : { ...rec };
  if (base.split) { base.splitOn = true; base.splitModo = base.split.modo; base.splitFede = base.split.fede; }
  const gasto = (v) => v.clase !== 'ingreso';
  const tarj = (v) => gasto(v) && v.medio === 'tarjeta';
  return openForm({
    title: nuevo ? 'Nuevo movimiento' : 'Editar movimiento',
    rec: base,
    groups: [
      { fields: [
        { k: 'clase', type: 'seg', opts: [{ v: 'variable', l: 'Gasto' }, { v: 'fijo', l: 'Gasto fijo' }, { v: 'ingreso', l: 'Ingreso' }], onChange: (v) => { v.categoriaId = ''; } },
        { k: 'monto', type: 'money', big: true, required: true, label: 'Monto' },
        { k: 'desc', label: 'Descripción', placeholder: 'Ej: Coto, alquiler…', suggest: sugerencias, live: () => {}, rerender: true,
          onChange: (v) => { const u = ultimoPorDesc(v.desc, v.clase); if (u && !v.categoriaId) { v.categoriaId = u.categoriaId; if (nuevo) { v.medio = u.medio; v.tarjetaId = u.tarjetaId; v.deQuien = u.deQuien; } } },
          onPick: (v, s) => { v.desc = s; const u = ultimoPorDesc(s, v.clase); if (u) { v.categoriaId = u.categoriaId; if (nuevo) { v.medio = u.medio; v.tarjetaId = u.tarjetaId; v.deQuien = u.deQuien; v.tipoConsumo = u.tipoConsumo; } } } },
        { k: 'categoriaId', label: 'Categoría', type: 'select', opts: (v) => O.cats(v.clase), required: true },
        { k: 'fecha', label: 'Fecha', type: 'date', required: true },
      ] },
      { title: 'Personas', fields: [
        { k: 'deQuien', label: 'De quién', type: 'seg', opts: O.quien },
        { k: 'pago', label: 'Pagó', type: 'seg', opts: O.pago, show: (v) => gasto(v) && !tarj(v) },
        { k: 'splitOn', label: 'Reparto propio', type: 'switch', show: (v) => v.deQuien === 'compartido', hint: 'Si no, usa el método de división del mes.' },
        { k: 'splitModo', type: 'seg', opts: [{ v: 'pct', l: '%' }, { v: 'monto', l: 'Monto' }], def: 'pct', show: (v) => v.deQuien === 'compartido' && v.splitOn },
        { k: 'splitFede', label: `Parte de ${P('fede')}`, type: 'num', show: (v) => v.deQuien === 'compartido' && v.splitOn, hint: (v) => {
          const f = num(v.splitFede);
          return v.splitModo === 'monto' ? `${P('april')}: ${fmt.money(num(v.monto) - f, v.moneda)}` : `${P('april')}: ${fmt.n(100 - f, 1)} %`;
        } },
      ] },
      { title: 'Medio de pago', show: gasto, fields: [
        { k: 'medio', label: 'Medio', type: 'select', opts: O.medios, empty: false },
        { k: 'tarjetaId', label: 'Tarjeta', type: 'select', opts: O.tarjetas, show: tarj, required: true },
        { k: 'cuotas', label: 'Cuotas', type: 'num', show: tarj },
        { k: 'tipoConsumo', label: 'Tipo de consumo', type: 'select', opts: O.tipoConsumo, empty: false, show: tarj },
        { k: 'primerResumen', label: '1er resumen (opcional)', type: 'month', show: tarj, hint: (v) => (v.tarjetaId && v.fecha ? `Automático: ${D.monthLabel(primerResumen({ ...v, primerResumen: '' }))}` : '') },
        { k: 'estado', label: 'Estado', type: 'seg', opts: [{ v: 'pagado', l: 'Pagado' }, { v: 'pendiente', l: 'Pendiente' }], show: (v) => v.clase === 'fijo' && !tarj(v) },
      ] },
      { title: 'Más', fields: [
        { k: 'tcOp', label: 'TC de la operación', type: 'num', show: isUSD, hint: tcHint },
        { k: 'notas', label: 'Notas', type: 'textarea' },
      ] },
    ],
    onSave: (v) => {
      if (!(num(v.monto) > 0)) { toast('El monto tiene que ser mayor a 0'); return false; }
      if (v.clase !== 'ingreso' && v.medio === 'tarjeta' && !v.tarjetaId) { toast('Elegí la tarjeta (o creala en Tarjetas)'); return false; }
      if (v.deQuien === 'compartido' && v.splitOn && v.splitFede !== '' && (num(v.splitFede) < 0 || num(v.splitFede) > (v.splitModo === 'monto' ? num(v.monto) : 100))) { toast('El reparto propio no puede ser negativo ni mayor al total'); return false; }
      const r = pickMov(v);
      upsert('movs', r);
      toast(nuevo ? 'Guardado' : 'Actualizado');
    },
    onDelete: (r) => remove('movs', r.id),
  });
}
function pickMov(v) {
  const r = { id: v.id, clase: v.clase, monto: num(v.monto), moneda: v.moneda || 'ARS', desc: (v.desc || '').trim(), categoriaId: v.categoriaId, fecha: v.fecha, deQuien: v.deQuien || 'compartido', notas: v.notas || '', recurrenteId: v.recurrenteId || null, tcOp: v.moneda === 'USD' ? v.tcOp || '' : '' };
  if (v.clase !== 'ingreso') {
    r.medio = v.medio; r.estado = v.estado || 'pagado';
    if (v.medio === 'tarjeta') {
      r.tarjetaId = v.tarjetaId; r.cuotas = Math.max(1, Math.round(num(v.cuotas) || 1)); r.tipoConsumo = v.tipoConsumo || 'local'; r.primerResumen = v.primerResumen || '';
      r.pago = byId('tarjetas', v.tarjetaId)?.titular || 'comun';
    } else r.pago = v.pago || 'comun';
  }
  if (r.deQuien === 'compartido' && v.splitOn && v.splitFede !== '' && v.splitFede != null) r.split = { modo: v.splitModo || 'pct', fede: num(v.splitFede) };
  return r;
}

/* ======================= Gasto/ingreso fijo (plantilla recurrente) ======================= */
export function formRecurrente(rec = {}) {
  const nuevo = !rec.id;
  return openForm({
    title: nuevo ? 'Nuevo fijo mensual' : 'Editar fijo mensual',
    rec: nuevo ? { clase: 'fijo', moneda: 'ARS', deQuien: 'compartido', pago: 'comun', medio: 'debitoAuto', dia: 10, activo: true, desde: D.thisMonth(), tipoConsumo: 'local' } : rec,
    groups: [
      { fields: [
        { k: 'clase', type: 'seg', opts: [{ v: 'fijo', l: 'Gasto fijo' }, { v: 'ingreso', l: 'Ingreso fijo' }], onChange: (v) => { v.categoriaId = ''; } },
        { k: 'desc', label: 'Descripción', required: true },
        { k: 'monto', type: 'money', label: 'Monto estimado', hint: 'Al generar el mes podés corregir el monto real.' },
        { k: 'categoriaId', label: 'Categoría', type: 'select', opts: (v) => O.cats(v.clase), required: true },
        { k: 'dia', label: 'Día del mes', type: 'num' },
        { k: 'deQuien', label: 'De quién', type: 'seg', opts: O.quien },
        { k: 'pago', label: 'Pagó', type: 'seg', opts: O.pago, show: (v) => v.clase !== 'ingreso' && v.medio !== 'tarjeta' },
        { k: 'medio', label: 'Medio', type: 'select', opts: O.medios, empty: false, show: (v) => v.clase !== 'ingreso' },
        { k: 'tarjetaId', label: 'Tarjeta', type: 'select', opts: O.tarjetas, show: (v) => v.clase !== 'ingreso' && v.medio === 'tarjeta' },
        { k: 'tipoConsumo', label: 'Tipo de consumo', type: 'select', opts: O.tipoConsumo, empty: false, show: (v) => v.clase !== 'ingreso' && v.medio === 'tarjeta' },
        { k: 'desde', label: 'Desde', type: 'month' },
        { k: 'hasta', label: 'Hasta (opcional)', type: 'month' },
        { k: 'activo', label: 'Activo', type: 'switch' },
      ] },
    ],
    onSave: (v) => { upsert('recurrentes', { ...v, monto: num(v.monto) }); toast('Guardado'); },
    onDelete: (r) => remove('recurrentes', r.id),
  });
}
/** Fijos del mes que todavía no se generaron. */
export function fijosPendientes(ym) {
  return live('recurrentes').filter((r) => r.activo !== false && (!r.desde || r.desde <= ym) && (!r.hasta || r.hasta >= ym)
    && !state.movs.some((m) => m.id === `${r.id}_${ym}`) // ya generado (o generado y borrado a propósito)
    && !live('movs').some((m) => m.recurrenteId === r.id && D.ym(m.fecha) === ym));
}
export function generarFijos(ym) {
  const pend = fijosPendientes(ym);
  for (const r of pend) {
    // id fijo por plantilla y mes: si los dos teléfonos generan el mes, al sincronizar no se duplica
    const m = { id: `${r.id}_${ym}`, clase: r.clase, desc: r.desc, monto: num(r.monto), moneda: r.moneda || 'ARS', categoriaId: r.categoriaId, fecha: D.dateIn(ym, r.dia || 1), deQuien: r.deQuien, pago: r.pago, medio: r.medio, recurrenteId: r.id, estado: 'pendiente' };
    if (r.medio === 'tarjeta') Object.assign(m, { tarjetaId: r.tarjetaId, cuotas: 1, tipoConsumo: r.tipoConsumo || 'local', pago: byId('tarjetas', r.tarjetaId)?.titular || 'comun', estado: 'pagado' });
    upsert('movs', m);
  }
  return pend.length;
}

/* ======================= Tarjeta ======================= */
export function formTarjeta(rec = {}) {
  const nuevo = !rec.id;
  return openForm({
    title: nuevo ? 'Nueva tarjeta' : 'Editar tarjeta',
    rec: nuevo ? { tipo: 'tarjeta', titular: whoAmI(), diaCierre: 25, diaVenc: 5, ivaServDig: 0.21, iibbServDig: 0.02, sellos: 0, ivaIntereses: 0.21, percepcion: 0.3, tolerancia: 500 } : rec,
    groups: [
      { fields: [
        { k: 'tipo', type: 'seg', opts: [{ v: 'tarjeta', l: 'Tarjeta de crédito' }, { v: 'credito', l: 'Crédito en cuotas (Mercado Pago)' }], onChange: (v) => { if (v.tipo === 'credito') Object.assign(v, { ivaServDig: 0, iibbServDig: 0, percepcion: 0, sellos: 0, ivaIntereses: 0, diaCierre: 31, diaVenc: v.diaVenc || 11 }); } },
        { k: 'nombre', label: 'Nombre', placeholder: 'Visa Galicia', required: true },
        { k: 'banco', label: 'Banco / emisor' },
        { k: 'titular', label: 'Titular (quien paga)', type: 'seg', opts: O.persona },
        { k: 'diaCierre', label: 'Día de cierre', type: 'num', show: (v) => v.tipo !== 'credito' },
        { k: 'diaVenc', label: 'Día de vencimiento', type: 'num' },
        { k: 'limite', label: 'Límite', type: 'money', fixedCur: 'ARS' },
      ] },
      { title: 'Impuestos y cargos (fracción: 0,21 = 21 %)', show: (v) => v.tipo !== 'credito', fields: [
        { k: 'ivaServDig', label: 'IVA serv. digitales', type: 'num' },
        { k: 'iibbServDig', label: 'IIBB serv. digitales', type: 'num' },
        { k: 'percepcion', label: 'Percepción turismo', type: 'num' },
        { k: 'sellos', label: 'Sellos', type: 'num' },
        { k: 'ivaIntereses', label: 'IVA s/ intereses', type: 'num' },
        { k: 'tolerancia', label: 'Tolerancia del control ($)', type: 'num' },
      ], note: 'El día de cierre/vencimiento se usa para calcular en qué resumen entra cada compra. Si un mes cierra otro día, en la compra podés indicar el "1er resumen" a mano.' },
    ],
    onSave: (v) => { upsert('tarjetas', v); toast('Tarjeta guardada'); },
    onDelete: (r) => { const n = live('movs').filter((m) => m.tarjetaId === r.id).length; if (n) { toast(`Tiene ${n} consumos: no se puede borrar`, 3000); return; } remove('tarjetas', r.id); },
  });
}
export function formResumenReal(t, ym, r = {}) {
  return openForm({
    title: `Resumen ${D.monthLabel(ym, true)}`,
    rec: { id: `${t.id}_${ym}`, tarjetaId: t.id, ym, ...r },
    groups: [{ title: 'Lo que dice el resumen del banco', fields: [
      { k: 'realARS', label: 'Total a pagar ARS', type: 'money', fixedCur: 'ARS' },
      { k: 'realUSD', label: 'Total a pagar USD', type: 'money', fixedCur: 'USD' },
      { k: 'interesesCargos', label: 'Intereses / cargos (sin IVA)', type: 'money', fixedCur: 'ARS', hint: 'Intereses, punitorios, comisiones. Se les suma el IVA.' },
      { k: 'notas', label: 'Notas', type: 'textarea' },
    ] }],
    onSave: (v) => { upsert('resumenes', { ...r, ...v, pagos: r.pagos || [] }); toast('Resumen guardado'); },
  });
}
export function formPagoTarjeta(t, ym, r = {}, idx = null) {
  const p = idx != null ? r.pagos[idx] : { fecha: D.today() };
  return openForm({
    title: idx != null ? 'Editar pago' : 'Registrar pago',
    rec: p,
    groups: [{ fields: [
      { k: 'fecha', label: 'Fecha', type: 'date' },
      { k: 'ars', label: 'Pagado en pesos', type: 'money', fixedCur: 'ARS' },
      { k: 'usd', label: 'Pagado en dólares', type: 'money', fixedCur: 'USD' },
      { k: 'tcCompra', label: 'TC (si compraste USD o se debitó en pesos)', type: 'num', show: (v) => num(v.usd) > 0, hint: 'Ej: débito automático "Saldo en USD cotización 1640" → 1640' },
    ] }],
    onSave: (v) => {
      const pagos = [...(r.pagos || [])];
      const x = { id: p.id || uid(), fecha: v.fecha, ars: num(v.ars), usd: num(v.usd), tcCompra: num(v.tcCompra), updatedAt: Date.now() };
      if (idx != null) pagos[idx] = x; else pagos.push(x);
      upsert('resumenes', { id: `${t.id}_${ym}`, tarjetaId: t.id, ym, ...r, pagos });
      toast('Pago registrado');
    },
    onDelete: idx != null ? () => { const pagos = [...r.pagos]; pagos[idx] = { ...pagos[idx], id: pagos[idx].id || uid(), deleted: true, updatedAt: Date.now() }; upsert('resumenes', { ...r, pagos }); } : null,
  });
}

/* ======================= Transferencia entre ustedes ======================= */
export function formTransf(rec = {}, defaults = {}) {
  return openForm({
    title: rec.id ? 'Editar transferencia' : 'Transferencia entre ustedes',
    rec: rec.id ? rec : { fecha: D.today(), moneda: 'ARS', de: 'april', ...defaults },
    groups: [{ fields: [
      { k: 'de', label: 'De', type: 'seg', opts: O.persona },
      { k: 'info', type: 'info', html: (v) => `Para: <b>${esc(P(v.de === 'fede' ? 'april' : 'fede'))}</b>` },
      { k: 'monto', label: 'Monto', type: 'money', required: true },
      { k: 'fecha', label: 'Fecha', type: 'date' },
      { k: 'tcOp', label: 'TC', type: 'num', show: isUSD },
      { k: 'concepto', label: 'Concepto', placeholder: 'Saldo del mes' },
    ] }],
    onSave: (v) => { upsert('transf', { ...v, monto: num(v.monto) }); toast('Transferencia guardada'); },
    onDelete: (r) => remove('transf', r.id),
  });
}

/* ======================= Préstamos ======================= */
export function formPrestamo(rec = {}) {
  const nuevo = !rec.id;
  return openForm({
    title: nuevo ? 'Nuevo préstamo recibido' : 'Editar préstamo',
    rec: nuevo ? { fecha: D.today(), moneda: 'ARS', deudor: whoAmI(), interesTipo: 'ninguno' } : rec,
    groups: [
      { fields: [
        { k: 'acreedor', label: 'Quién presta', placeholder: 'Mis viejos', required: true },
        { k: 'deudor', label: 'Quién debe', type: 'seg', opts: O.titular },
        { k: 'capital', label: 'Monto recibido', type: 'money', required: true },
        { k: 'fecha', label: 'Fecha', type: 'date' },
        { k: 'tcOp', label: 'TC', type: 'num', show: isUSD },
        { k: 'motivo', label: 'Para qué', placeholder: 'Gastos fijos hasta cobrar' },
      ] },
      { title: 'Interés', fields: [
        { k: 'interesTipo', type: 'seg', opts: [{ v: 'ninguno', l: 'Sin interés' }, { v: 'tna', l: 'Tasa anual' }, { v: 'fijo', l: 'Monto fijo' }] },
        { k: 'interesValor', label: (/* dinámico */ 'Valor'), type: 'num', show: (v) => v.interesTipo !== 'ninguno', hint: (v) => (v.interesTipo === 'tna' ? 'TNA en %. Interés simple diario sobre el capital pendiente.' : 'Interés total acordado, en la moneda del préstamo.') },
      ], note: 'Las devoluciones se aplican primero al interés y después al capital. El interés pagado cuenta como gasto del mes; el capital no (S-01).' },
      { fields: [{ k: 'notas', label: 'Notas', type: 'textarea' }] },
    ],
    onSave: (v) => { upsert('prestamos', { ...v, capital: num(v.capital), interesValor: num(v.interesValor) }); toast('Préstamo guardado'); },
    onDelete: (r) => { remove('prestamos', r.id); live('movPrest').filter((x) => x.prestamoId === r.id).forEach((x) => remove('movPrest', x.id)); },
  });
}
export function formMovPrest(L, rec = {}, tipo = 'devolucion') {
  const det = prestamoDetalle(L);
  return openForm({
    title: rec.id ? 'Editar movimiento' : tipo === 'devolucion' ? 'Registrar devolución' : 'Recibí más plata',
    rec: rec.id ? rec : { tipo, prestamoId: L.id, fecha: D.today(), moneda: L.moneda, monto: tipo === 'devolucion' ? Math.round(det.deuda * 100) / 100 : '', pago: L.deudor === 'hogar' ? 'comun' : L.deudor },
    groups: [{ fields: [
      { k: 'tipo', type: 'seg', opts: [{ v: 'devolucion', l: 'Devolución' }, { v: 'recibido', l: 'Recibido' }] },
      { k: 'monto', label: 'Monto', type: 'money', fixedCur: L.moneda, required: true, hint: (v) => (v.tipo === 'devolucion' ? `Deuda actual: ${fmt.money(det.deuda, L.moneda)}` : '') },
      { k: 'fecha', label: 'Fecha', type: 'date' },
      { k: 'pago', label: 'Pagó', type: 'seg', opts: O.pago, show: (v) => v.tipo === 'devolucion' },
      { k: 'tcOp', label: 'TC', type: 'num', show: () => L.moneda === 'USD' },
      { k: 'notas', label: 'Notas', type: 'textarea' },
    ] }],
    onSave: (v) => { upsert('movPrest', { ...v, moneda: L.moneda, monto: num(v.monto) }); toast('Guardado'); },
    onDelete: (r) => remove('movPrest', r.id),
  });
}

/* ======================= Ahorros, metas, viajes ======================= */
export function formAhorro(rec = {}, defaults = {}) {
  return openForm({
    title: rec.id ? 'Editar ahorro' : 'Movimiento de ahorro',
    rec: rec.id ? rec : { tipo: 'deposito', fecha: D.today(), moneda: 'ARS', deQuien: 'compartido', instrumento: 'Cuenta en pesos', ...defaults },
    groups: [{ fields: [
      { k: 'tipo', type: 'seg', opts: [{ v: 'deposito', l: 'Depósito' }, { v: 'retiro', l: 'Retiro' }] },
      { k: 'monto', type: 'money', big: true, required: true },
      { k: 'fecha', label: 'Fecha', type: 'date' },
      { k: 'deQuien', label: 'De quién', type: 'seg', opts: O.quien },
      { k: 'instrumento', label: 'Dónde', type: 'select', opts: O.instrumentos },
      { k: 'destino', label: 'Meta / viaje', type: 'select', opts: O.destinos, empty: 'Sin asignar' },
      { k: 'tcOp', label: 'TC de compra', type: 'num', show: isUSD, hint: 'Si compraste dólares, el TC que pagaste.' },
      { k: 'notas', label: 'Notas', type: 'textarea' },
    ] }],
    onSave: (v) => { upsert('ahorros', { ...v, monto: num(v.monto) }); toast('Guardado'); },
    onDelete: (r) => remove('ahorros', r.id),
  });
}
export function formMeta(rec = {}) {
  return openForm({
    title: rec.id ? 'Editar meta' : 'Nueva meta',
    rec: rec.id ? rec : { moneda: 'USD' },
    groups: [{ fields: [
      { k: 'nombre', label: 'Meta', required: true, placeholder: 'Fondo de emergencia' },
      { k: 'objetivo', label: 'Objetivo', type: 'money', required: true },
      { k: 'fechaObjetivo', label: 'Fecha objetivo', type: 'date' },
      { k: 'notas', label: 'Notas', type: 'textarea' },
    ], note: 'El avance se toma de los movimientos de Ahorros asignados a esta meta.' }],
    onSave: (v) => { upsert('metas', { ...v, objetivo: num(v.objetivo) }); toast('Meta guardada'); },
    onDelete: (r) => remove('metas', r.id),
  });
}
export function formViaje(rec = {}) {
  return openForm({
    title: rec.id ? 'Editar viaje' : 'Nuevo viaje',
    rec: rec.id ? rec : { viajeros: 2 },
    groups: [{ fields: [
      { k: 'nombre', label: 'Viaje', required: true, placeholder: 'Miami 2027' },
      { k: 'destino', label: 'Destino' },
      { k: 'ida', label: 'Ida', type: 'date' },
      { k: 'vuelta', label: 'Vuelta', type: 'date' },
      { k: 'viajeros', label: 'Viajeros', type: 'num' },
      { k: 'notas', label: 'Notas', type: 'textarea' },
    ] }],
    onSave: (v) => { upsert('viajes', v); toast('Viaje guardado'); },
    onDelete: (r) => { remove('viajes', r.id); live('viajeItems').filter((i) => i.viajeId === r.id).forEach((i) => remove('viajeItems', i.id)); },
  });
}
export function formViajeItem(viaje, rec = {}) {
  return openForm({
    title: rec.id ? 'Editar ítem' : 'Nuevo ítem',
    rec: rec.id ? rec : { viajeId: viaje.id, moneda: 'USD', estado: 'pendiente', rubro: 'Alojamiento' },
    groups: [{ fields: [
      { k: 'rubro', label: 'Rubro', type: 'select', opts: O.rubros, empty: false },
      { k: 'detalle', label: 'Detalle' },
      { k: 'presupuestado', label: 'Presupuestado', type: 'money' },
      { k: 'real', label: 'Real', type: 'money', cur: 'moneda' },
      { k: 'estado', label: 'Estado', type: 'seg', opts: [{ v: 'pendiente', l: 'Pendiente' }, { v: 'pagado', l: 'Pagado' }] },
      { k: 'tc', label: 'TC', type: 'num', show: isUSD, hint: () => `Vacío = TC de hoy (${fmt.ars(tcHoy())})` },
      { k: 'notas', label: 'Notas', type: 'textarea' },
    ] }],
    onSave: (v) => { upsert('viajeItems', { ...v, presupuestado: num(v.presupuestado), real: v.real === '' ? '' : num(v.real) }); toast('Guardado'); },
    onDelete: (r) => remove('viajeItems', r.id),
  });
}

/* ======================= Auto ======================= */
export function formAuto(rec = {}) {
  const ult = live('auto').sort((a, b) => (a.fecha < b.fecha ? 1 : -1))[0];
  return openForm({
    title: rec.id ? 'Editar carga' : 'Carga de combustible',
    rec: rec.id ? rec : { fecha: D.today(), deQuien: 'compartido', pago: whoAmI(), combustible: ult?.combustible || 'Nafta Súper', estacion: ult?.estacion || '', kmAnterior: ult?.kmActual || '' },
    groups: [{ fields: [
      { k: 'importe', label: 'Importe', type: 'money', fixedCur: 'ARS', big: true, required: true },
      { k: 'litros', label: 'Litros', type: 'num' },
      { k: 'fecha', label: 'Fecha', type: 'date' },
      { k: 'estacion', label: 'Estación' },
      { k: 'combustible', label: 'Combustible', type: 'select', opts: O.combustibles, empty: false },
      { k: 'kmAnterior', label: 'Km anterior', type: 'num' },
      { k: 'kmActual', label: 'Km actual', type: 'num' },
      { k: 'deQuien', label: 'De quién', type: 'seg', opts: O.quien },
      { k: 'pago', label: 'Pagó', type: 'seg', opts: O.pago },
      { k: 'notas', label: 'Notas', type: 'textarea' },
    ] }],
    onSave: (v) => { upsert('auto', { ...v, importe: num(v.importe), litros: num(v.litros), kmAnterior: num(v.kmAnterior) || '', kmActual: num(v.kmActual) || '' }); toast('Carga guardada'); },
    onDelete: (r) => remove('auto', r.id),
  });
}

/* ======================= Categorías ======================= */
export function formCategoria(rec = {}) {
  return openForm({
    title: rec.id ? 'Editar categoría' : 'Nueva categoría',
    rec: rec.id ? rec : { tipo: 'variable', color: '#c9bfe8' },
    groups: [{ fields: [
      { k: 'tipo', type: 'seg', opts: [{ v: 'variable', l: 'Variable' }, { v: 'fijo', l: 'Fijo' }, { v: 'ingreso', l: 'Ingreso' }] },
      { k: 'nombre', label: 'Nombre', required: true },
      { k: 'presupuesto', label: 'Presupuesto mensual', type: 'money', fixedCur: 'ARS', show: (v) => v.tipo !== 'ingreso', hint: 'Opcional. Te avisa cuando te acercás.' },
      { k: 'color', label: 'Color', type: 'custom', html: (v) => `<div class="field"><label>Color</label><div class="ctl"><input type="color" data-k="color" value="${esc(v.color || '#c9bfe8')}" style="width:60px;height:32px;border:0;background:none"></div></div>` },
    ] }],
    onSave: (v) => { upsert('categorias', { ...v, presupuesto: num(v.presupuesto) }); toast('Categoría guardada'); },
    onDelete: (r) => { if (live('movs').some((m) => m.categoriaId === r.id)) { toast('Tiene movimientos: no se puede borrar'); return; } remove('categorias', r.id); },
  });
}

/* ======================= Inversiones ======================= */
export async function formActivo(rec = {}) {
  const lista = (await cedears()).cedears;
  const nuevo = !rec.id;
  return openForm({
    title: nuevo ? 'Nuevo activo' : 'Editar activo',
    rec: nuevo ? { tipo: 'cedear', titular: whoAmI(), monedaPrecio: 'ARS' } : { ...rec, ratioTxt: rec.ratio ? rec.ratio.join(':') : '' },
    groups: [
      { fields: [
        { k: 'tipo', label: 'Tipo', type: 'select', empty: false, opts: Object.entries(TIPOS_ACTIVO).map(([v, l]) => ({ v, l })) },
        { k: 'ticker', label: (/**/ 'Ticker'), placeholder: 'AAPL', show: (v) => !['plazoFijo', 'dolar'].includes(v.tipo), rerender: true,
          onChange: (v) => {
            const t = (v.ticker || '').toUpperCase().trim(); v.ticker = t;
            if (v.tipo === 'cedear') { const c = lista.find((x) => x.code === t); if (c) { v.nombre = c.nombre; v.ratioTxt = c.ratio.join(':'); v.usTicker = c.us || c.code; v.sinUS = !!c.sinUS; } }
          },
          hint: (v) => (v.tipo === 'cedear' ? (lista.find((x) => x.code === (v.ticker || '').toUpperCase()) ? '✓ Encontrado en la lista de BYMA' : 'Código del CEDEAR en BYMA (ej: AAPL, MELI, SPY)') : v.tipo === 'accionUS' ? 'Ticker de EE.UU.' : '') },
        { k: 'nombre', label: 'Nombre', placeholder: 'Plazo fijo Galicia', required: true },
        { k: 'ratioTxt', label: 'Ratio CEDEAR (N:M)', show: (v) => v.tipo === 'cedear', hint: 'N CEDEARs = M acciones. Ej: AAPL 20:1' },
        { k: 'cgId', label: 'ID CoinGecko', show: (v) => v.tipo === 'cripto', hint: 'Ej: bitcoin, ethereum, tether. Buscá abajo.', rerender: true },
        { k: 'cgBuscar', type: 'custom', show: (v) => v.tipo === 'cripto', html: () => `<div class="field"><label>Buscar</label><div class="ctl"><input id="cgq" placeholder="btc"><button class="btn sm ghost" type="button" id="cgbtn">Buscar</button></div></div><div class="suggest" id="cgres"></div>` },
        { k: 'titular', label: 'Titular', type: 'seg', opts: O.titular },
      ] },
      { title: 'Plazo fijo', show: (v) => v.tipo === 'plazoFijo', fields: [
        { k: 'pfCapital', label: 'Capital', type: 'money', fixedCur: 'ARS' },
        { k: 'pfTna', label: 'TNA', type: 'num', unit: '%' },
        { k: 'pfAlta', label: 'Fecha de alta', type: 'date' },
        { k: 'pfDias', label: 'Plazo', type: 'num', unit: 'días' },
        { k: 'ahorroPF', label: 'Cuenta como ahorro del mes', type: 'switch', hint: 'Si ya lo cargaste en Ahorros, dejalo apagado.' },
      ] },
      { title: 'Precio manual', show: (v) => !['plazoFijo', 'dolar'].includes(v.tipo), fields: [
        { k: 'usarManual', label: 'Usar precio manual', type: 'switch', show: (v) => ['cedear', 'accionUS', 'cripto'].includes(v.tipo), hint: 'Para CEDEARs sin cotización en EE.UU. o si preferís el precio de BYMA.' },
        { k: 'precioManual', label: 'Precio por unidad', type: 'money', cur: 'monedaPrecio', show: (v) => !['cedear', 'accionUS', 'cripto'].includes(v.tipo) || v.usarManual, hint: (v) => (['bono', 'on'].includes(v.tipo) ? 'Precio por 1 unidad de valor nominal (si cotiza c/100 VN, dividí por 100).' : 'FCI: valor de la cuotaparte.') },
        { k: 'precioManualFecha', label: 'Fecha del precio', type: 'date', show: (v) => !['cedear', 'accionUS', 'cripto'].includes(v.tipo) || v.usarManual },
      ] },
    ],
    afterRender: (wrap, v, render) => {
      const b = wrap.querySelector('#cgbtn');
      if (b) b.onclick = async () => {
        const q = wrap.querySelector('#cgq').value;
        const res = await buscarCripto(q).catch(() => []);
        wrap.querySelector('#cgres').innerHTML = res.map((c) => `<button type="button" data-cg="${esc(c.id)}" data-n="${esc(c.nombre)}">${esc(c.nombre)} (${esc(c.symbol)})</button>`).join('') || '<span class="small mut">Sin resultados</span>';
        wrap.querySelectorAll('[data-cg]').forEach((x) => (x.onclick = () => { v.cgId = x.dataset.cg; v.nombre ||= x.dataset.n; v.ticker ||= x.dataset.n; render(); }));
      };
    },
    onSave: (v) => {
      const r = { ...v };
      if (v.tipo === 'cedear') { const [N, M] = String(v.ratioTxt || '1:1').split(/[:/]/).map((x) => num(parseNum(x)) || 1); r.ratio = [N, M]; r.usTicker ||= (v.ticker || '').toUpperCase(); }
      delete r.ratioTxt; delete r.cgBuscar;
      if (r.tipo === 'plazoFijo') { r.pfCapital = num(r.pfCapital); r.pfTna = num(r.pfTna); r.pfDias = num(r.pfDias); }
      if (r.precioManual !== undefined && r.precioManual !== '') r.precioManual = num(r.precioManual);
      upsert('activos', r);
      toast('Activo guardado');
    },
    onDelete: (r) => { remove('activos', r.id); live('operaciones').filter((o) => o.activoId === r.id).forEach((o) => remove('operaciones', o.id)); },
  });
}
export function formOperacion(A, rec = {}) {
  const tiposPorActivo = A.tipo === 'fci' ? ['suscripcion', 'rescate', 'renta'] : ['bono', 'on'].includes(A.tipo) ? ['compra', 'venta', 'renta', 'amortizacion'] : ['compra', 'venta', 'dividendo'];
  const L = { compra: 'Compra', venta: 'Venta', dividendo: 'Dividendo', suscripcion: 'Suscripción', rescate: 'Rescate', renta: 'Renta / interés', amortizacion: 'Amortización' };
  const monDef = ['cedear', 'accionAR', 'fci'].includes(A.tipo) ? 'ARS' : 'USD';
  return openForm({
    title: `${A.ticker || A.nombre}: ${rec.id ? 'editar' : 'nueva'} operación`,
    rec: rec.id ? rec : { activoId: A.id, tipo: tiposPorActivo[0], fecha: D.today(), moneda: monDef, ahorro: true },
    groups: [{ fields: [
      { k: 'tipo', type: 'seg', opts: tiposPorActivo.map((t) => ({ v: t, l: L[t] })) },
      { k: 'cantidad', label: (/**/ 'Cantidad'), type: 'num', show: (v) => !['dividendo', 'renta', 'amortizacion'].includes(v.tipo), required: true, hint: (v) => (A.tipo === 'cedear' ? 'Cantidad de CEDEARs' : A.tipo === 'fci' ? 'Cuotapartes' : '') },
      { k: 'precio', label: 'Precio por unidad', type: 'money', show: (v) => !['dividendo', 'renta', 'amortizacion'].includes(v.tipo), required: true },
      { k: 'monto', label: 'Monto cobrado', type: 'money', show: (v) => ['dividendo', 'renta', 'amortizacion'].includes(v.tipo) },
      { k: 'comision', label: 'Comisión + derechos', type: 'num', show: (v) => !['dividendo', 'renta', 'amortizacion'].includes(v.tipo) },
      { k: 'fecha', label: 'Fecha', type: 'date' },
      { k: 'tc', label: 'TC (CCL/MEP) del día', type: 'num', show: (v) => v.moneda === 'ARS', hint: () => `Para pasar a USD. Vacío = CCL de hoy (${fmt.ars(cclHoy())}).` },
      { k: 'ahorro', label: 'Cuenta como ahorro del mes', type: 'switch', show: (v) => ['compra', 'venta', 'suscripcion', 'rescate'].includes(v.tipo), hint: 'Comprar suma al ahorro del mes; vender resta. Apagalo si la plata ya la cargaste en Ahorros.' },
      { k: 'notas', label: 'Notas', type: 'textarea' },
    ] }],
    onSave: (v) => {
      const r = { ...v, cantidad: num(v.cantidad), precio: num(v.precio), comision: num(v.comision), monto: num(v.monto), tc: num(v.tc) || '' };
      if (['dividendo', 'renta', 'amortizacion'].includes(v.tipo)) { r.cantidad = 1; r.precio = num(v.monto); r.ahorro = false; }
      upsert('operaciones', r);
      toast('Operación guardada');
    },
    onDelete: (r) => remove('operaciones', r.id),
  });
}
