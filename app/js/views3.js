// Vistas del menú "Más": División, Préstamos, Ahorros, Metas, Viajes, Auto, Inflación, Fijos, Categorías, Ajustes.
import { state, live, byId, P, upsert, setConfig, syncPayload, replaceState, emptyState, whoAmI, remove } from './store.js';
import { ctx } from './ctx.js';
import { D, esc, fmt, num, sum } from './util.js';
import { svg, progress, lineChart, barChart, toast, openForm, stackBar } from './ui.js';
import { tcMes, tcHoy, CASAS, refreshFx, fetchIPC, quoteOn } from './fx.js';
import * as C from './calc.js';
import { syncCfg, syncNow, syncStatus, link, unlink } from './sync.js';
import { formTransf, formPrestamo, formMovPrest, formAhorro, formMeta, formViaje, formViajeItem, formAuto, formRecurrente, formCategoria, catName, O } from './forms.js';
import { movRow } from './views1.js';
import * as E from './economia.js';

const back = (label = 'Más') => `<div class="row" style="margin:4px 0"><button class="linkbtn" data-back>‹ ${esc(label)}</button></div>`;
const bindBack = (el) => el.querySelector('[data-back]')?.addEventListener('click', () => ctx.back());

/* ======================= MÁS ======================= */
export const MAS = [
  ['division', 'División', 'Quién le debe a quién', 'var(--c-division)', 'division'],
  ['prestamos', 'Préstamos', 'Plata que te prestaron', 'var(--c-prestamos)', 'prestamos'],
  ['ahorros', 'Ahorros', 'Depósitos y retiros', 'var(--c-ahorros)', 'ahorros'],
  ['metas', 'Metas', 'Objetivos de ahorro', 'var(--c-metas)', 'metas'],
  ['viajes', 'Viajes', 'Presupuesto y ahorro', 'var(--c-viajes)', 'viajes'],
  ['auto', 'Auto', 'Combustible y consumo', 'var(--c-auto)', 'auto'],
  ['inflacion', 'Inflación y economía', 'Aumentos vs. IPC, tasas', 'var(--c-inflacion)', 'inflacion'],
  ['recurrentes', 'Fijos mensuales', 'Alquiler, servicios…', 'var(--c-fijos)', 'fijos'],
  ['categorias', 'Categorías', 'Y presupuestos', 'var(--c-variables)', 'cat'],
  ['consultorio', 'Consultorio', 'Cobros y facturación', 'var(--c-consultorio)', 'consultorio'],
  ['importar', 'Importar', 'Resúmenes y comprobantes', 'var(--c-tarjetas)', 'movs'],
  ['ajustes', 'Ajustes', 'Sync, TC, nombres', 'var(--c-config)', 'config'],
];
export function vMas(el) {
  el.innerHTML = `<div class="grid-menu">${MAS.map(([id, t, s, c, ic]) => `<button data-go="${id}"><span class="ico" style="background:${c}">${svg(ic)}</span><b>${t}</b><span>${s}</span></button>`).join('')}</div>`;
  el.onclick = (e) => { const g = e.target.closest('[data-go]'); if (g) ctx.go(g.dataset.go); };
}

/* ======================= DIVISIÓN ======================= */
const METODOS = { '5050': '50/50', proporcional: 'Proporcional a ingresos', personalizado: 'Personalizado' };
export function vDivision(el) {
  const ym = ctx.mes, d = C.divisionMes(ym), acum = C.saldoAcumulado(ym);
  const o = live('divMes').find((r) => r.id === ym);
  const quien = (x) => esc(P(x > 0 ? 'april' : 'fede')), aquien = (x) => esc(P(x > 0 ? 'fede' : 'april'));
  const tr = live('transf').filter((x) => D.ym(x.fecha) === ym);
  el.innerHTML = `${back()}
    <div class="card hero">
      <div class="lbl">Saldo acumulado hasta ${D.monthLabel(ym)}</div>
      ${Math.abs(acum) < 1 ? '<div class="big">A mano ✓</div>' : `<div class="big money">${fmt.ars(Math.abs(acum))}</div><div class="lbl"><b>${quien(acum)}</b> le debe a <b>${aquien(acum)}</b></div>`}
      <div class="gap"></div>
      <div class="small">Este mes: ${Math.abs(d.saldo) < 1 ? 'a mano' : `<b>${quien(d.saldo)}</b> debe ${fmt.ars(Math.abs(d.saldo))}`}</div>
      ${Math.abs(acum) >= 1 ? `<button class="btn" data-act="saldar">Registrar transferencia de ${quien(acum)} → ${aquien(acum)}</button>` : ''}
    </div>
    <div class="card"><h3>Método de división</h3>
      <div class="seg">${Object.entries(METODOS).map(([k, l]) => `<button data-met="${k}" class="${d.metodo === k ? 'on' : ''}">${k === 'proporcional' ? 'Proporcional' : l}</button>`).join('')}</div>
      ${d.metodo === 'personalizado' ? `<div class="row small" style="margin-top:8px"><div class="grow">% que pone ${esc(P('fede'))}</div><input id="pct" inputmode="decimal" value="${fmt.n((o?.pct ?? state.config.divPct) * 100, 1)}" style="width:70px;text-align:right;border:1px solid var(--line);border-radius:8px;padding:4px 6px;background:var(--card2)"> %</div>` : ''}
      <label class="row small" style="margin-top:10px"><input type="checkbox" id="soloMes" ${o ? 'checked' : ''}> <span>Usar este método solo en ${D.monthLabel(ym)}</span></label>
      <div class="note">Con "proporcional", cada uno aporta el mismo % de su ingreso. Cada gasto puede tener su propio reparto (en el gasto, "Reparto propio").</div>
      <table class="tbl"><tr><th>Método</th><th class="r">${esc(P('fede'))}</th><th class="r">${esc(P('april'))}</th></tr>
      ${d.metodos.map((m) => `<tr class="${m.met === d.metodo ? 'on' : ''}"><td>${METODOS[m.met]}<div class="tiny mut">${fmt.pct(m.f, 0)} / ${fmt.pct(1 - m.f, 0)}</div></td><td class="r money">${fmt.ars(m.aporteF)}<div class="tiny mut">${fmt.pct(m.pctIngF, 0)} del ingreso</div></td><td class="r money">${fmt.ars(m.aporteA)}<div class="tiny mut">${fmt.pct(m.pctIngA, 0)} del ingreso</div></td></tr>`).join('')}</table>
    </div>
    <div class="card"><h3>Detalle de ${D.monthLabel(ym)}</h3><table class="tbl">
      <tr><td>Ingresos ${esc(P('fede'))} / ${esc(P('april'))}</td><td class="r money">${fmt.ars(d.ing.fede)} / ${fmt.ars(d.ing.april)}</td></tr>
      <tr><td>Gastos compartidos</td><td class="r money">${fmt.ars(d.C)}</td></tr>
      <tr><td>· pagó ${esc(P('fede'))}</td><td class="r money">${fmt.ars(d.pagoF)}</td></tr>
      <tr><td>· pagó ${esc(P('april'))}</td><td class="r money">${fmt.ars(d.pagoA)}</td></tr>
      <tr><td>· desde cuenta común</td><td class="r money">${fmt.ars(d.comun)}</td></tr>
      <tr><td>Le toca a ${esc(P('fede'))} / ${esc(P('april'))}</td><td class="r money">${fmt.ars(d.leTocaF)} / ${fmt.ars(d.leTocaA)}</td></tr>
      <tr><td>${esc(P('fede'))} pagó gastos de ${esc(P('april'))}</td><td class="r money">${fmt.ars(d.fPagoA)}</td></tr>
      <tr><td>${esc(P('april'))} pagó gastos de ${esc(P('fede'))}</td><td class="r money">${fmt.ars(d.aPagoF)}</td></tr>
      <tr><td>Transferencias ${esc(P('april'))} → ${esc(P('fede'))}</td><td class="r money">${fmt.ars(d.tAF)}</td></tr>
      <tr><td>Transferencias ${esc(P('fede'))} → ${esc(P('april'))}</td><td class="r money">${fmt.ars(d.tFA)}</td></tr>
      <tr><td><b>Saldo del mes</b> (+ = ${esc(P('april'))} debe)</td><td class="r money"><b>${fmt.ars(d.saldo)}</b></td></tr></table>
      <div class="note">Los gastos con tarjeta los paga el titular de la tarjeta y cuentan en el mes de vencimiento. Lo pagado desde la cuenta común no genera deuda entre ustedes.</div></div>
    <div class="card"><h3>Transferencias del mes<span class="sp"></span><a data-act="tr">+ Agregar</a></h3>
      <ul class="list">${tr.map((x) => `<li class="li" data-tr="${x.id}"><div class="grow"><div class="t">${esc(P(x.de))} → ${esc(P(x.de === 'fede' ? 'april' : 'fede'))}</div><div class="d">${D.fmt(x.fecha)} · ${esc(x.concepto || '')}</div></div><div class="amt money">${fmt.money(x.monto, x.moneda)}</div></li>`).join('') || '<div class="empty small">Sin transferencias</div>'}</ul></div>`;
  bindBack(el);
  const saveMet = (patch) => {
    if (el.querySelector('#soloMes')?.checked) upsert('divMes', { id: ym, metodo: d.metodo, pct: o?.pct ?? state.config.divPct, ...patch });
    else setConfig({ divMetodo: patch.metodo ?? state.config.divMetodo, divPct: patch.pct ?? state.config.divPct });
  };
  el.onclick = (e) => {
    const m = e.target.closest('[data-met]'); if (m) return saveMet({ metodo: m.dataset.met });
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'saldar') return formTransf({}, { de: acum > 0 ? 'april' : 'fede', monto: Math.round(Math.abs(acum)), concepto: 'Saldo' });
    if (a === 'tr') return formTransf();
    const t = e.target.closest('[data-tr]'); if (t) formTransf(byId('transf', t.dataset.tr));
  };
  el.querySelector('#soloMes').onchange = (e) => { if (e.target.checked) upsert('divMes', { id: ym, metodo: d.metodo, pct: state.config.divPct }); else if (o) remove('divMes', ym); };
  const pct = el.querySelector('#pct'); if (pct) pct.onchange = () => saveMet({ pct: num(String(pct.value).replace(',', '.')) / 100 });
}

/* ======================= PRÉSTAMOS ======================= */
export function vPrestamos(el) {
  if (ctx.params.id) return vPrestamo(el, byId('prestamos', ctx.params.id));
  const ps = live('prestamos').map((L) => C.prestamoDetalle(L)).sort((a, b) => (a.cancelado - b.cancelado) || (a.L.fecha < b.L.fecha ? 1 : -1));
  const vivos = ps.filter((p) => !p.cancelado);
  const totARS = sum(vivos, (p) => C.toARS(p.deuda, p.L.moneda, D.thisMonth()));
  el.innerHTML = `${back()}
    <div class="card hero"><div class="lbl">Deuda total en préstamos</div><div class="big money ${totARS > 0 ? 'neg' : ''}">${fmt.ars(totARS)}</div><div class="lbl">${vivos.length} abierto${vivos.length === 1 ? '' : 's'}</div></div>
    <div class="callout">Un préstamo suma a la <b>plata disponible</b> del mes pero <b>no</b> es ingreso: no infla tu % de ahorro. Al devolverlo baja el disponible; solo el interés cuenta como gasto.</div>
    ${ps.map((p) => `<div class="card" data-p="${p.L.id}" style="cursor:pointer"><div class="row"><div class="grow"><b>${esc(p.L.acreedor)}</b><div class="small mut">${D.fmt(p.L.fecha)} · debe ${esc(P(p.L.deudor))}${p.L.motivo ? ' · ' + esc(p.L.motivo) : ''}</div></div>${p.cancelado ? '<span class="badge ok">Cancelado</span>' : `<div class="right"><b class="money">${fmt.money(p.deuda, p.L.moneda)}</b><div class="tiny mut">de ${fmt.money(p.recibido + p.intTotal, p.L.moneda)}</div></div>`}</div>
      <div style="margin-top:8px">${progress(p.recibido + p.intTotal > 0 ? 1 - p.deuda / (p.recibido + p.intTotal) : 0, 'var(--c-prestamos)')}</div></div>`).join('') || '<div class="empty"><b>Sin préstamos</b>Cuando te presten plata, cargala acá.</div>'}
    <button class="btn" data-act="new">Nuevo préstamo recibido</button>`;
  bindBack(el);
  el.onclick = (e) => { if (e.target.closest('[data-act="new"]')) return formPrestamo(); const p = e.target.closest('[data-p]'); if (p) ctx.go('prestamos', { id: p.dataset.p }); };
}
function vPrestamo(el, L) {
  if (!L) { ctx.params = {}; return vPrestamos(el); }
  const p = C.prestamoDetalle(L);
  el.innerHTML = `${back('Préstamos')}
    <div class="card hero"><div class="lbl">${esc(L.acreedor)} → ${esc(P(L.deudor))}</div>
      <div class="big money">${fmt.money(p.deuda, L.moneda)}</div><div class="lbl">${p.cancelado ? '✓ Cancelado' : 'Deuda actual'}</div>
      <div class="gap"></div>
      <div class="kpis"><div class="kpi"><div class="l">Recibido</div><div class="v money">${fmt.money(p.recibido, L.moneda)}</div></div><div class="kpi"><div class="l">Devuelto</div><div class="v money">${fmt.money(p.devuelto, L.moneda)}</div></div>
      ${L.interesTipo !== 'ninguno' ? `<div class="kpi"><div class="l">Interés generado</div><div class="v money">${fmt.money(p.intTotal, L.moneda)}</div><div class="s">${L.interesTipo === 'tna' ? `TNA ${fmt.n(L.interesValor)} %` : 'monto fijo'}</div></div><div class="kpi"><div class="l">Interés pendiente</div><div class="v money">${fmt.money(p.intPend, L.moneda)}</div></div>` : ''}</div>
      <div class="row" style="gap:8px;margin-top:10px"><button class="btn" data-act="dev" style="margin:0">Registrar devolución</button><button class="btn ghost" data-act="mas" style="margin:0">Recibí más</button></div>
    </div>
    <div class="card"><h3>Movimientos</h3><table class="tbl"><tr><th>Fecha</th><th>Tipo</th><th class="r">Monto</th><th class="r">Capital</th><th class="r">Interés</th><th class="r">Saldo</th></tr>
      ${p.filas.map((f) => `<tr ${f.id && !String(f.id).endsWith('_ini') ? `data-m="${f.id}"` : 'data-edit'}><td>${D.fmt(f.fecha)}</td><td>${f.tipo === 'recibido' ? 'Recibido' : 'Devolución'}</td><td class="r money">${fmt.money(f.monto, L.moneda)}</td><td class="r money">${fmt.money(f.capital, L.moneda)}</td><td class="r money">${f.interes ? fmt.money(f.interes, L.moneda) : '—'}</td><td class="r money">${fmt.money(f.saldo, L.moneda)}</td></tr>`).join('')}</table>
      ${p.filas.some((f) => f.exceso > 0.5) ? '<div class="callout">⚠ Hay una devolución mayor que la deuda.</div>' : ''}</div>
    <button class="btn ghost" data-edit>Editar préstamo</button>`;
  bindBack(el);
  el.onclick = (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'dev') return formMovPrest(L, {}, 'devolucion');
    if (a === 'mas') return formMovPrest(L, {}, 'recibido');
    const m = e.target.closest('[data-m]'); if (m) return formMovPrest(L, byId('movPrest', m.dataset.m));
    if (e.target.closest('[data-edit]')) formPrestamo(L);
  };
}

/* ======================= AHORROS ======================= */
export function vAhorros(el) {
  const s = C.ahorrosSaldos(), tc = tcHoy();
  const list = live('ahorros').sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
  const nombreDest = (id) => byId('metas', id)?.nombre || byId('viajes', id)?.nombre || '';
  el.innerHTML = `${back()}
    <div class="card hero"><div class="lbl">Ahorros acumulados del hogar</div><div class="big money">${fmt.usd(s.totalUSD, false)}</div><div class="lbl">≈ ${fmt.ars(s.totalARS)} · TC ${fmt.ars(tc)}</div>
      <div class="gap"></div><div class="kpis">
        <div class="kpi"><div class="l">En pesos</div><div class="v money">${fmt.ars(s.ARS)}</div></div>
        <div class="kpi"><div class="l">En dólares</div><div class="v money">${fmt.usd(s.USD)}</div></div>
        <div class="kpi"><div class="l">Pesos puestos en tus USD</div><div class="v money">${fmt.ars(s.costoUSDenARS)}</div></div>
        <div class="kpi"><div class="l">Resultado por TC</div><div class="v money ${s.resultadoTC >= 0 ? 'pos' : 'neg'}">${fmt.ars(s.resultadoTC)}</div><div class="s">valor hoy − lo pagado</div></div></div></div>
    ${Object.keys(s.porInstr).length ? `<div class="card"><h3>Por instrumento</h3><table class="tbl">${Object.entries(s.porInstr).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r money">${v.ARS ? fmt.ars(v.ARS) : ''}</td><td class="r money">${v.USD ? fmt.usd(v.USD) : ''}</td></tr>`).join('')}</table></div>` : ''}
    <div class="card"><h3>Movimientos<span class="sp"></span><a data-act="new">+ Agregar</a></h3><ul class="list">
      ${list.map((a) => `<li class="li" data-id="${a.id}"><div class="grow"><div class="t">${a.tipo === 'retiro' ? 'Retiro' : 'Depósito'} · ${esc(a.instrumento || '')}</div><div class="d">${D.fmt(a.fecha)} · ${esc(P(a.deQuien))}${a.destino ? ' · ' + esc(nombreDest(a.destino)) : ''}</div></div><div class="amt money ${a.tipo === 'retiro' ? 'neg' : 'pos'}">${a.tipo === 'retiro' ? '−' : '+'}${fmt.money(a.monto, a.moneda)}</div></li>`).join('') || '<div class="empty small">Sin movimientos de ahorro</div>'}</ul></div>
    <div class="note">Las compras de inversiones marcadas "cuenta como ahorro" se suman al ahorro del mes en el Resumen, pero se ven en Inversiones.</div>`;
  bindBack(el);
  el.onclick = (e) => { if (e.target.closest('[data-act="new"]')) return formAhorro(); const r = e.target.closest('[data-id]'); if (r) formAhorro(byId('ahorros', r.dataset.id)); };
}
/* ======================= METAS ======================= */
export function vMetas(el) {
  const ms = live('metas');
  el.innerHTML = `${back()}${ms.map((m) => { const a = C.metaAvance(m); return `<div class="card" data-id="${m.id}" style="cursor:pointer">
      <div class="row"><div class="grow"><b>${esc(m.nombre)}</b><div class="small mut">${m.fechaObjetivo ? 'para el ' + D.fmt(m.fechaObjetivo) : 'sin fecha'}</div></div><span class="badge ${a.estado === 'Cumplida' ? 'ok' : a.estado === 'Vencida' ? 'bad' : ''}">${a.estado}</span></div>
      <div class="row" style="margin:8px 0 4px"><b class="money grow">${fmt.money(a.ahorrado, m.moneda, false)}</b><span class="mut money">de ${fmt.money(m.objetivo, m.moneda, false)}</span></div>
      ${progress(a.avance, 'var(--pos)')}
      <div class="small mut" style="margin-top:6px">${a.falta > 0 ? `Faltan ${fmt.money(a.falta, m.moneda, false)}${a.mensual ? ` · ${fmt.money(a.mensual, m.moneda, false)}/mes durante ${a.meses} meses` : ''}` : '¡Listo!'}</div>
      <button class="btn sm ghost" data-dep="${m.id}" style="margin-top:8px">+ Ahorrar para esta meta</button></div>`; }).join('') || '<div class="empty"><b>Sin metas</b>Definí un objetivo y asigná ahorros a la meta.</div>'}
    <button class="btn" data-act="new">Nueva meta</button>`;
  bindBack(el);
  el.onclick = (e) => {
    if (e.target.closest('[data-act="new"]')) return formMeta();
    const d = e.target.closest('[data-dep]'); if (d) { const m = byId('metas', d.dataset.dep); return formAhorro({}, { destino: m.id, moneda: m.moneda }); }
    const r = e.target.closest('[data-id]'); if (r) formMeta(byId('metas', r.dataset.id));
  };
}
/* ======================= VIAJES ======================= */
export function vViajes(el) {
  if (ctx.params.id) return vViaje(el, byId('viajes', ctx.params.id));
  const vs = live('viajes').sort((a, b) => ((a.ida || '9') < (b.ida || '9') ? -1 : 1));
  el.innerHTML = `${back()}${vs.map((v) => { const r = C.viajeResumen(v); return `<div class="card" data-id="${v.id}" style="cursor:pointer">
      <div class="row"><div class="grow"><b>${esc(v.nombre)}</b><div class="small mut">${esc(v.destino || '')}${v.ida ? ` · ${D.fmt(v.ida)}${r.dias ? ` · ${r.dias} días` : ''}` : ''}</div></div>${r.faltan != null && r.faltan >= 0 ? `<span class="badge">faltan ${r.faltan} d</span>` : ''}</div>
      <div class="kpis" style="margin-top:8px"><div class="kpi"><div class="l">Presupuesto</div><div class="v money">${fmt.ars(r.presupuesto)}</div><div class="s">${fmt.usd(r.presupuesto / tcHoy(), false)}</div></div><div class="kpi"><div class="l">Ahorrado</div><div class="v money">${fmt.ars(r.ahorrado)}</div><div class="s">${fmt.pct(r.cobertura, 0)} cubierto</div></div></div>
      <div style="margin-top:8px">${progress(r.cobertura || 0, 'var(--c-viajes)')}</div></div>`; }).join('') || '<div class="empty"><b>Sin viajes</b>Armá el presupuesto y asigná ahorros al viaje.</div>'}
    <button class="btn" data-act="new">Nuevo viaje</button>`;
  bindBack(el);
  el.onclick = (e) => { if (e.target.closest('[data-act="new"]')) return formViaje(); const r = e.target.closest('[data-id]'); if (r) ctx.go('viajes', { id: r.dataset.id }); };
}
function vViaje(el, v) {
  if (!v) { ctx.params = {}; return vViajes(el); }
  const r = C.viajeResumen(v), tc = tcHoy();
  el.innerHTML = `${back('Viajes')}
    <div class="card hero"><div class="lbl">${esc(v.destino || '')}${v.ida ? ` · ${D.fmt(v.ida)} → ${D.fmt(v.vuelta)}` : ''}</div><div style="font-size:22px;font-weight:750">${esc(v.nombre)}</div>
      <div class="gap"></div><div class="kpis">
        <div class="kpi"><div class="l">Presupuesto</div><div class="v money">${fmt.usd(r.presupuesto / tc, false)}</div><div class="s">${fmt.ars(r.presupuesto)}</div></div>
        <div class="kpi"><div class="l">Gastado</div><div class="v money">${fmt.usd(r.gastado / tc, false)}</div><div class="s">${fmt.ars(r.gastado)}</div></div>
        <div class="kpi"><div class="l">Ahorrado</div><div class="v money">${fmt.ars(r.ahorrado)}</div><div class="s">${fmt.pct(r.cobertura, 0)} del presupuesto</div></div>
        <div class="kpi"><div class="l">Falta ahorrar</div><div class="v money">${fmt.ars(r.falta)}</div>${r.faltan > 0 ? `<div class="s">${fmt.ars(r.falta / Math.max(1, Math.ceil(r.faltan / 30)))}/mes</div>` : ''}</div>
        ${r.porPersona ? `<div class="kpi"><div class="l">Por persona</div><div class="v money">${fmt.usd(r.porPersona / tc, false)}</div></div>` : ''}
        ${r.dias ? `<div class="kpi"><div class="l">Por día</div><div class="v money">${fmt.usd(r.presupuesto / tc / r.dias, false)}</div></div>` : ''}
      </div>
      <div class="row" style="gap:8px;margin-top:10px"><button class="btn" data-act="item" style="margin:0">+ Ítem</button><button class="btn ghost" data-act="ahorro" style="margin:0">+ Ahorro</button></div></div>
    ${Object.keys(r.porRubro).length ? `<div class="card"><h3>Por rubro</h3>${stackBar(Object.entries(r.porRubro).map(([k, x], i) => ({ l: k, v: x, color: ['#bde6e6', '#c9bfe8', '#f5e3a3', '#f2bfcf', '#bfe3d0', '#f7cdb8', '#bcd7f0', '#d5dae1'][i % 8], txt: fmt.pct(x / r.presupuesto, 0) })))}</div>` : ''}
    <div class="card"><h3>Ítems</h3><ul class="list">${r.items.map((i) => `<li class="li" data-i="${i.id}"><div class="grow"><div class="t">${esc(i.rubro)}${i.detalle ? ' · ' + esc(i.detalle) : ''}</div><div class="d">${i.estado === 'pagado' ? '✓ pagado' : 'pendiente'}${i.real !== '' && i.real != null ? ` · real ${fmt.money(i.real, i.moneda)}` : ''}</div></div><div class="amt money">${fmt.money(i.presupuestado, i.moneda)}</div></li>`).join('') || '<div class="empty small">Agregá pasajes, alojamiento, comidas…</div>'}</ul></div>
    <button class="btn ghost" data-act="edit">Editar viaje</button>`;
  bindBack(el);
  el.onclick = (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'item') return formViajeItem(v);
    if (a === 'ahorro') return formAhorro({}, { destino: v.id });
    if (a === 'edit') return formViaje(v);
    const i = e.target.closest('[data-i]'); if (i) formViajeItem(v, byId('viajeItems', i.dataset.i));
  };
}
/* ======================= AUTO ======================= */
export function vAuto(el) {
  const filas = C.autoFilas().reverse();
  const ym = ctx.mes, mes = filas.filter((f) => D.ym(f.r.fecha) === ym);
  const ult = filas.filter((f) => f.kml).slice(0, 5);
  el.innerHTML = `${back()}
    <div class="card hero"><div class="lbl">Combustible en ${D.monthLabel(ym)}</div><div class="big money">${fmt.ars(sum(mes, (f) => f.r.importe))}</div><div class="lbl">${fmt.n(sum(mes, (f) => f.r.litros), 1)} litros · ${mes.length} cargas</div>
      <div class="gap"></div><div class="kpis"><div class="kpi"><div class="l">Consumo promedio</div><div class="v">${ult.length ? fmt.n(sum(ult, (f) => f.l100) / ult.length, 1) + ' l/100 km' : '—'}</div></div><div class="kpi"><div class="l">Costo por km</div><div class="v money">${ult.length ? fmt.ars(sum(ult, (f) => f.costoKm) / ult.length, true) : '—'}</div></div></div></div>
    <div class="card"><h3>Cargas<span class="sp"></span><a data-act="new">+ Agregar</a></h3><ul class="list">
      ${filas.map((f) => `<li class="li" data-id="${f.r.id}"><div class="grow"><div class="t">${esc(f.r.estacion || f.r.combustible)}</div><div class="d">${D.fmt(f.r.fecha)} · ${fmt.n(f.r.litros, 1)} l${f.ppl ? ` · ${fmt.ars(f.ppl)}/l` : ''}${f.km ? ` · ${fmt.n(f.km, 0)} km · ${fmt.n(f.kml, 1)} km/l` : ''}</div></div><div class="amt money">${fmt.ars(f.r.importe)}</div></li>`).join('') || '<div class="empty small">Sin cargas</div>'}</ul></div>`;
  bindBack(el);
  el.onclick = (e) => { if (e.target.closest('[data-act="new"]')) return formAuto(); const r = e.target.closest('[data-id]'); if (r) formAuto(byId('auto', r.dataset.id)); };
}
/* ======================= INFLACIÓN ======================= */
let ecoPidiendo = false;
function indicadoresHtml() {
  const eco = state.cache.eco;
  if (!eco) return `<div class="card"><h3>Indicadores</h3><div class="small mut">${ecoPidiendo ? 'Trayendo datos…' : 'Sin datos todavía (necesita internet).'}</div></div>`;
  const ipcM = Object.entries(eco.ipc || {}).sort().pop();
  const inter = (eco.interanual || []).slice(-1)[0];
  const ym0 = `${D.thisMonth().slice(0, 4)}-01`;
  const anio = ipcM ? E.ipcAcumulado(D.addMonths(ym0, -1), ipcM[0], eco.ipc || {}) : null;
  const fx = state.cache.fx?.casas || {};
  const brecha = fx.oficial?.venta && fx.bolsa?.venta ? fx.bolsa.venta / fx.oficial.venta - 1 : null;
  const pf = (eco.pf || []).slice(0, 5);
  const real = pf[0] && ipcM ? E.tasaReal(pf[0].tna, ipcM[1]) : null;
  const serie = (eco.interanual || []).slice(-12);
  return `<div class="card"><h3>Indicadores</h3><div class="kpis">
      <div class="kpi"><div class="l">Inflación ${ipcM ? D.monthLabel(ipcM[0], true) : ''}</div><div class="v">${ipcM ? fmt.pct(ipcM[1], 1) : '—'}</div><div class="s">mensual (INDEC)</div></div>
      <div class="kpi"><div class="l">Interanual</div><div class="v">${inter ? fmt.pct(inter.valor, 1) : '—'}</div><div class="s">últimos 12 meses</div></div>
      <div class="kpi"><div class="l">Acumulada ${D.thisMonth().slice(0, 4)}</div><div class="v">${anio?.hasta ? fmt.pct(anio.valor, 1) : '—'}</div><div class="s">${anio?.hasta ? 'hasta ' + D.monthLabel(anio.hasta, true) : ''}</div></div>
      <div class="kpi"><div class="l">Riesgo país</div><div class="v">${eco.riesgo ? fmt.n(eco.riesgo.valor, 0) : '—'}</div><div class="s">${eco.riesgo ? D.fmt(String(eco.riesgo.fecha).slice(0, 10)) : ''}</div></div>
      <div class="kpi"><div class="l">Dólar MEP / oficial</div><div class="v money">${fx.bolsa ? fmt.ars(fx.bolsa.venta) : '—'}</div><div class="s">${brecha != null ? 'brecha ' + fmt.pct(brecha, 1) : ''}</div></div>
      <div class="kpi"><div class="l">Mejor plazo fijo</div><div class="v">${pf[0] ? fmt.pct(pf[0].tna, 1) : '—'}</div><div class="s">${real ? `TNA · ${real.real >= 0 ? 'le gana' : 'pierde'} ${fmt.pct(Math.abs(real.real), 2)} real/mes` : ''}</div></div></div>
    ${serie.length > 1 ? `<div class="gap"></div><div class="small mut">Inflación interanual</div>${lineChart({ labels: serie.map((x) => D.monthLabel(x.ym, true)), series: [{ color: 'var(--neg)', values: serie.map((x) => x.valor) }], zero: false })}` : ''}
    ${pf.length ? `<div class="gap"></div><div class="small mut">Plazo fijo a 30 días (TNA para clientes)</div><table class="tbl">${pf.map((b) => { const r = ipcM ? E.tasaReal(b.tna, ipcM[1]) : null; return `<tr><td>${esc(b.entidad)}</td><td class="r">${fmt.pct(b.tna, 1)}</td><td class="r small ${r ? (r.real >= 0 ? 'pos' : 'neg') : ''}">${r ? (r.real >= 0 ? '+' : '') + fmt.pct(r.real, 2) + ' real' : ''}</td></tr>`; }).join('')}</table>
      <div class="note">"Real" = lo que rinde en un mes descontando la última inflación mensual publicada.</div>` : ''}
    <div class="tiny mut" style="margin-top:6px">Fuente: argentinadatos.com (INDEC, BCRA). Actualizado ${new Date(eco.at).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}${eco.error ? ' · ' + esc(eco.error) : ''}</div></div>`;
}
function aumentosHtml() {
  const a = E.aumentosVsInflacion(12);
  if (!a.length) return `<div class="card"><h3>Aumentos vs. inflación</h3><div class="small mut">Aparece cuando un fijo mensual o un ingreso tenga al menos dos meses cargados.</div></div>`;
  const fila = (x) => {
    const nombre = x.tipo === 'gasto' ? x.nombre : `${P(x.persona)} · ${catName(x.cat)}`;
    const bien = x.tipo === 'ingreso' ? x.pp >= 0 : x.pp <= 0; // un ingreso conviene que suba más; un gasto, menos
    const txt = x.tipo === 'ingreso' ? (x.pp >= 0 ? 'le ganó' : 'perdió contra') : (x.pp > 0 ? 'subió más que' : 'subió menos que');
    return `<li class="li" style="display:block"><div class="row"><div class="grow"><div class="t">${esc(nombre)}</div><div class="d">${D.monthLabel(x.m0, true)} → ${D.monthLabel(x.m1, true)} · ${fmt.compact(x.v0)} → ${fmt.compact(x.v1)}</div></div>
      <div class="amt"><b class="${bien ? 'pos' : 'neg'}">${x.pp >= 0 ? '+' : ''}${fmt.n(x.pp, 1)} p.p.</b><div class="d">${txt} la inflación</div></div></div>
      <div class="row tiny mut" style="gap:10px;margin-top:4px"><span>Aumento <b>${fmt.pct(x.aumento, 1)}</b></span><span>Inflación <b>${fmt.pct(x.inflacion, 1)}</b>${x.ipcHasta < x.m1 ? ` (IPC hasta ${D.monthLabel(x.ipcHasta, true)})` : ''}</span></div>
      ${progress(Math.min(1, Math.max(0, (1 + x.aumento) / (1 + Math.max(x.inflacion, x.aumento)))), bien ? 'var(--pos)' : 'var(--neg)')}</li>`;
  };
  const ing = a.filter((x) => x.tipo === 'ingreso'), gas = a.filter((x) => x.tipo === 'gasto');
  return `<div class="card"><h3>Aumentos vs. inflación (12 meses)</h3>
    ${ing.length ? `<div class="small mut">Ingresos</div><ul class="list">${ing.map(fila).join('')}</ul>` : ''}
    ${gas.length ? `<div class="small mut" style="margin-top:8px">Fijos mensuales</div><ul class="list">${gas.map(fila).join('')}</ul>` : ''}
    <div class="note">Compara el primer y el último mes cargado de cada concepto con la inflación del mismo período. p.p. = puntos porcentuales de diferencia.</div></div>`;
}
export function vInflacion(el) {
  if (!state.cache.eco || Date.now() - state.cache.eco.at > 864e5) { if (!ecoPidiendo) { ecoPidiendo = true; E.refrescarIndicadores().catch(() => {}).finally(() => { ecoPidiendo = false; if (ctx.view === 'inflacion') ctx.render(); }); } }
  const t = C.inflacionTabla();
  const last = [...t].reverse().find((r) => r.ipc != null);
  const conG = t.filter((r) => r.gastos > 0);
  const varTot = conG.length > 1 ? conG[conG.length - 1].gastos / conG[0].gastos - 1 : null;
  const varReal = conG.length > 1 && conG[0].realG && conG[conG.length - 1].realG ? conG[conG.length - 1].realG / conG[0].realG - 1 : null;
  el.innerHTML = `${back()}
    ${indicadoresHtml()}
    ${aumentosHtml()}
    <div class="card"><h3>Tus gastos vs. inflación</h3><div class="kpis">
      <div class="kpi"><div class="l">Inflación acumulada</div><div class="v">${fmt.pct(t.length ? t[t.length - 1].acum : null)}</div>${t.length && t[t.length - 1].incompleto ? '<div class="s warn">faltan meses de IPC</div>' : ''}</div>
      <div class="kpi"><div class="l">Último IPC cargado</div><div class="v">${last ? fmt.pct(last.ipc) : '—'}</div><div class="s">${last ? D.monthLabel(last.ym, true) : ''}</div></div>
      <div class="kpi"><div class="l">Var. de tus gastos</div><div class="v">${fmt.pct(varTot)}</div><div class="s">primer → último mes</div></div>
      <div class="kpi"><div class="l">Var. real (sin inflación)</div><div class="v ${varReal == null ? '' : varReal > 0 ? 'neg' : 'pos'}">${fmt.pct(varReal)}</div></div></div>
      <button class="btn sm ghost" data-act="traer" style="margin-top:10px">Actualizar datos</button></div>
    <div class="card"><h3>Gastos e ingresos vs. IPC (mensual)</h3>${lineChart({ labels: t.map((r) => D.monthLabel(r.ym, true)), series: [{ color: 'var(--neg)', values: t.map((r) => r.ipc) }, { color: '#d79ad3', values: t.map((r) => r.varG) }, { color: 'var(--pos)', values: t.map((r) => r.varI) }] })}
      <div class="legend"><span><i style="background:var(--neg)"></i>IPC</span><span><i style="background:#d79ad3"></i>Gastos</span><span><i style="background:var(--pos)"></i>Ingresos</span></div></div>
    <div class="card scrollx"><table class="tbl"><tr><th>Mes</th><th class="r">IPC</th><th class="r">Gastos</th><th class="r">Var.</th><th class="r">p.p.</th><th class="r">Ingresos</th></tr>
      ${t.slice().reverse().map((r) => `<tr data-ipc="${r.ym}"><td>${D.monthLabel(r.ym, true)}</td><td class="r">${r.ipc != null ? fmt.pct(r.ipc) : '<span class="mut">cargar</span>'}</td><td class="r money">${fmt.compact(r.gastos)}</td><td class="r">${fmt.pct(r.varG)}</td><td class="r ${r.ppG == null ? '' : r.ppG > 0 ? 'neg' : 'pos'}">${r.ppG == null ? '—' : fmt.n(r.ppG, 1)}</td><td class="r">${r.ganaron == null ? '' : r.ganaron ? '<span class="pos">✔</span>' : '<span class="neg">✖</span>'}</td></tr>`).join('')}</table>
      <div class="note">p.p. positivos = tus gastos subieron más que la inflación ese mes. ✔ = tus ingresos le ganaron a la inflación. Tocá un mes para cargar o corregir el IPC.</div></div>`;
  bindBack(el);
  el.onclick = async (e) => {
    if (e.target.closest('[data-act="traer"]')) {
      try { await E.refrescarIndicadores(true); toast('Datos actualizados'); ctx.render(); } catch (err) { toast(err.message, 3500); }
      return;
    }
    const r = e.target.closest('[data-ipc]');
    if (r) { const ym = r.dataset.ipc, cur = live('ipc').find((x) => x.id === ym); openForm({ title: `IPC ${D.monthLabel(ym, true)}`, rec: { v: cur ? Math.round(cur.valor * 10000) / 100 : '' }, groups: [{ fields: [{ k: 'v', label: 'Variación mensual', type: 'num', unit: '%', hint: 'IPC nivel general, total nacional (INDEC).' }] }], onSave: (v) => { if (v.v === '') { if (cur) remove('ipc', ym); } else upsert('ipc', { id: ym, valor: num(v.v) / 100, manual: true }); } }); }
  };
}
/* ======================= FIJOS MENSUALES ======================= */
export function vRecurrentes(el) {
  const rs = live('recurrentes').sort((a, b) => num(a.dia) - num(b.dia));
  el.innerHTML = `${back()}
    <div class="callout">Cargá una vez el alquiler, servicios, sueldo, suscripciones… Cada mes los generás con un toque y corregís el monto real.</div>
    <div class="card"><ul class="list">${rs.map((r) => `<li class="li" data-id="${r.id}"><div class="grow"><div class="t">${esc(r.desc)}${r.activo === false ? ' <span class="badge">pausado</span>' : ''}</div><div class="d">día ${r.dia || 1} · ${esc(catName(r.categoriaId))} · ${esc(P(r.deQuien))}</div></div><div class="amt money ${r.clase === 'ingreso' ? 'pos' : ''}">${fmt.money(r.monto, r.moneda)}</div></li>`).join('') || '<div class="empty small">Sin fijos todavía</div>'}</ul></div>
    <button class="btn" data-act="new">Nuevo fijo mensual</button>`;
  bindBack(el);
  el.onclick = (e) => { if (e.target.closest('[data-act="new"]')) return formRecurrente(); const r = e.target.closest('[data-id]'); if (r) formRecurrente(byId('recurrentes', r.dataset.id)); };
}
/* ======================= CATEGORÍAS ======================= */
export function vCategorias(el) {
  const tipo = ctx.params.tipo || 'variable';
  const cs = live('categorias').filter((c) => c.tipo === tipo).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const g = Object.fromEntries(C.gastosPorCategoria(ctx.mes, 'hogar'));
  el.innerHTML = `${back()}
    <div class="seg">${[['variable', 'Variables'], ['fijo', 'Fijos'], ['ingreso', 'Ingresos']].map(([k, l]) => `<button data-tipo="${k}" class="${tipo === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="card"><ul class="list">${cs.map((c) => `<li class="li" data-id="${c.id}"><span class="ic" style="background:${c.color};width:28px;height:28px;border-radius:8px"></span><div class="grow"><div class="t">${esc(c.nombre)}</div>${num(c.presupuesto) > 0 ? `<div class="d">${fmt.ars(g[c.id] || 0)} de ${fmt.ars(c.presupuesto)} en ${D.monthLabel(ctx.mes, true)}</div>${progress((g[c.id] || 0) / num(c.presupuesto), (g[c.id] || 0) > num(c.presupuesto) ? 'var(--neg)' : c.color)}` : ''}</div></li>`).join('')}</ul></div>
    <button class="btn" data-act="new">Nueva categoría</button>`;
  bindBack(el);
  el.onclick = (e) => {
    const t = e.target.closest('[data-tipo]'); if (t) { ctx.params.tipo = t.dataset.tipo; return ctx.render(); }
    if (e.target.closest('[data-act="new"]')) return formCategoria({ tipo });
    const r = e.target.closest('[data-id]'); if (r) formCategoria(byId('categorias', r.dataset.id));
  };
}

/* ======================= AJUSTES ======================= */
export function vAjustes(el) {
  const c = state.config, fx = state.cache.fx?.casas || {};
  const st = syncStatus;
  const tcRecs = live('tcMes').sort((a, b) => (a.id < b.id ? 1 : -1)).slice(0, 8);
  el.innerHTML = `${back()}
    <div class="card"><h3>Este teléfono es de</h3>
      <div class="seg">${['fede', 'april'].map((p) => `<button data-yo="${p}" class="${whoAmI() === p ? 'on' : ''}">${esc(P(p))}</button>`).join('')}</div>
      <div class="note">Se usa como valor por defecto en "Pagó" y para saber quién cargó cada cosa.</div></div>

    <div class="card"><h3><span class="sync-dot ${st.state}"></span> Sincronización cifrada</h3>
      ${syncCfg.ok ? `<div class="small">Estado: <b>${{ ok: 'sincronizado', syncing: 'sincronizando…', error: 'error', offline: 'sin conexión', off: 'apagada' }[st.state] || st.state}</b>${st.at ? ` · ${new Date(st.at).toLocaleString('es-AR')}` : ''}</div>${st.error ? `<div class="small neg">${esc(st.error)}</div>` : ''}
        <div class="small mut" style="margin-top:4px">Repositorio privado: <code>${esc(syncCfg.repo)}</code> · datos cifrados con tu contraseña (AES-256)</div>
        <div class="row" style="gap:8px;margin-top:8px"><button class="btn sm" data-act="sync">Sincronizar ahora</button><button class="btn sm ghost" data-act="unsync">Desconectar</button></div>`
      : `<div class="note">Comparte los datos entre los dos teléfonos a través de un repositorio <b>privado</b> de GitHub. Se cifran en el teléfono con una contraseña: GitHub solo guarda texto ilegible.</div>
        <div class="field"><label>Repositorio</label><div class="ctl"><input id="repo" autocomplete="off" value="${esc(syncCfg.repo)}"></div></div>
        <div class="field"><label>Token</label><div class="ctl"><input id="tok" type="password" autocomplete="off" placeholder="github_pat_…" value="${esc(syncCfg.token)}"></div></div>
        <div class="field"><label>Contraseña de datos</label><div class="ctl"><input id="pass" type="password" autocomplete="new-password" placeholder="mín. 10 caracteres"></div></div>
        <div class="note">La contraseña no se puede recuperar: si la olvidan, los datos de GitHub no se pueden leer (los de cada teléfono, sí). Mínimo 10 caracteres.</div>
        <button class="btn" data-act="connect">Conectar</button>`}
    </div>

    <div class="card"><h3>Seguimiento desde</h3>
      <div class="field"><label>Primer mes</label><div class="ctl"><input id="inicio" type="month" value="${esc(c.inicio || '')}"></div></div>
      <div class="note">Antes de este mes no se cuentan resúmenes de tarjeta ni el saldo entre ustedes (las cuotas viejas de compras importadas no inflan meses ya cerrados). Se completa solo con la primera importación.</div></div>

    <div class="card"><h3>Nombres</h3>
      <div class="field"><label>Persona 1</label><div class="ctl"><input data-pn="fede" value="${esc(c.personas.fede)}"></div></div>
      <div class="field"><label>Persona 2</label><div class="ctl"><input data-pn="april" value="${esc(c.personas.april)}"></div></div></div>

    <div class="card"><h3>Tipo de cambio</h3>
      <div class="small">${Object.entries(CASAS).filter(([k]) => fx[k]).map(([k, l]) => `${l}: <b>${fmt.ars(fx[k].compra)} / ${fmt.ars(fx[k].venta)}</b>`).join(' · ') || 'Sin datos (¿offline?)'}</div>
      <div class="field"><label>Dólar a usar</label><div class="ctl"><select id="tcTipo">${['oficial', 'bolsa', 'contadoconliqui', 'blue', 'tarjeta', 'mayorista'].map((k) => `<option value="${k}" ${c.tcTipo === k ? 'selected' : ''}>${CASAS[k]}</option>`).join('')}</select></div></div>
      <div class="field"><label>Lado</label><div class="ctl"><select id="tcLado"><option value="venta" ${c.tcLado === 'venta' ? 'selected' : ''}>Venta (vendedor)</option><option value="compra" ${c.tcLado === 'compra' ? 'selected' : ''}>Compra (comprador)</option></select></div></div>
      <div class="field"><label>TC de respaldo</label><div class="ctl"><input id="tcRef" inputmode="decimal" value="${esc(c.tcRef)}"></div></div>
      <div class="note">Mes en curso: cotización del día. Meses cerrados: cierre del último día hábil, que queda fijo para los dos teléfonos (S-03). Tocá un mes para corregirlo.</div>
      <table class="tbl">${tcRecs.map((r) => `<tr data-tc="${r.id}"><td>${D.monthLabel(r.id, true)}</td><td class="r money">${fmt.ars(r.valor, true)}</td><td class="tiny mut">${esc(r.fuente || 'manual')}</td></tr>`).join('')}<tr data-tc="${ctx.mes}"><td>${D.monthLabel(ctx.mes, true)} (ver/cambiar)</td><td class="r money">${fmt.ars(tcMes(ctx.mes), true)}</td><td></td></tr></table>
      <button class="btn sm ghost" data-act="fx" style="margin-top:8px">Actualizar cotizaciones</button></div>

    <div class="card"><h3>Inversiones</h3>
      <div class="field"><label>API key Finnhub</label><div class="ctl"><input id="fh" autocomplete="off" placeholder="gratis en finnhub.io" value="${esc(c.finnhubKey)}"></div></div>
      <div class="note">Precios de CEDEARs (vía la acción en EE.UU.), acciones y SPY, y datos de las empresas. Se sincroniza (cifrada) entre teléfonos.</div></div>

    <div class="card"><h3>Apariencia</h3><div class="seg">${[['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Oscuro']].map(([k, l]) => `<button data-theme="${k}" class="${(localStorage.getItem('fin.theme') || 'auto') === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>

    <div class="card"><h3>Datos</h3>
      <button class="btn ghost" data-act="export">Descargar backup (JSON)</button>
      <button class="btn ghost" data-act="csv">Exportar movimientos (CSV)</button>
      <label class="btn ghost" style="text-align:center">Restaurar backup<input type="file" id="imp" accept=".json,application/json" hidden></label>
      <button class="btn ghost" data-act="demo">Cargar datos de ejemplo</button>
      <button class="btn danger" data-act="wipe">Borrar todo en este teléfono</button>
      <div class="note">Versión ${window.APP_VERSION || ''}. Los datos viven en este teléfono y, cifrados, en tu repositorio privado.</div></div>`;
  bindBack(el);
  const save = (patch) => setConfig(patch);
  el.querySelectorAll('[data-pn]').forEach((i) => (i.onchange = () => save({ personas: { ...state.config.personas, [i.dataset.pn]: i.value.trim() || i.dataset.pn } })));
  el.querySelector('#tcTipo').onchange = async (e) => { save({ tcTipo: e.target.value }); await refreshFx(); ctx.render(); };
  el.querySelector('#tcLado').onchange = (e) => save({ tcLado: e.target.value });
  el.querySelector('#tcRef').onchange = (e) => save({ tcRef: num(String(e.target.value).replace(',', '.')) || 1500 });
  el.querySelector('#fh').onchange = (e) => save({ finnhubKey: e.target.value.trim() });
  el.querySelector('#inicio').onchange = (e) => save({ inicio: e.target.value });
  el.querySelector('#imp').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { const j = JSON.parse(await f.text()); if (!confirm('¿Reemplazar los datos de este teléfono por el backup? (Si sincronizás, se fusionará con el repositorio)')) return; replaceState(j); toast('Backup restaurado'); } catch { toast('Archivo inválido'); }
  };
  el.onclick = async (e) => {
    const yo = e.target.closest('[data-yo]'); if (yo) { localStorage.setItem('fin.yo', yo.dataset.yo); return ctx.render(); }
    const th = e.target.closest('[data-theme]'); if (th) { localStorage.setItem('fin.theme', th.dataset.theme); window.applyTheme(); return ctx.render(); }
    const tcr = e.target.closest('[data-tc]');
    if (tcr) { const ym = tcr.dataset.tc, cur = live('tcMes').find((x) => x.id === ym); return openForm({ title: `TC ${D.monthLabel(ym, true)}`, rec: { v: cur?.valor ?? '' }, groups: [{ fields: [{ k: 'v', label: 'ARS por USD', type: 'num', hint: `Automático: ${fmt.ars(ym >= D.thisMonth() ? quoteOn(D.today()) : quoteOn(D.lastBusinessDay(ym)), true)}. Vacío = automático.` }] }], onSave: (v) => { if (v.v === '') { if (cur) remove('tcMes', ym); } else upsert('tcMes', { id: ym, valor: num(v.v), fuente: 'manual' }); } }); }
    const a = e.target.closest('[data-act]')?.dataset.act; if (!a) return;
    if (a === 'connect') {
      const pass = el.querySelector('#pass').value;
      syncCfg.repo = el.querySelector('#repo').value.trim(); syncCfg.token = el.querySelector('#tok').value.trim();
      if (!syncCfg.token) return toast('Pegá el token');
      if (pass.length < 10) return toast('La contraseña debe tener al menos 10 caracteres');
      syncCfg.pass = pass;
      try {
        let r = await link({ crearSiFalta: false });
        if (r === 'falta') {
          if (!confirm('Todavía no hay datos en el repositorio. ¿Crear el archivo cifrado con ESTA contraseña? (Hacelo solo en el PRIMER teléfono)')) { syncCfg.pass = ''; return; }
          if (prompt('Repetí la contraseña para confirmar') !== pass) { syncCfg.pass = ''; return toast('Las contraseñas no coinciden'); }
          r = await link({ crearSiFalta: true });
        }
        toast(r === 'creado' ? 'Listo: datos cifrados creados' : 'Conectado y sincronizado');
        ctx.render();
      } catch (err) { syncCfg.pass = ''; toast(err.message, 4500); }
    }
    if (a === 'sync') { await syncNow(); ctx.render(); toast(syncStatus.state === 'ok' ? 'Sincronizado' : syncStatus.error || 'Error'); }
    if (a === 'unsync' && confirm('¿Desconectar este teléfono? Los datos locales se mantienen.')) { unlink(); ctx.render(); }
    if (a === 'fx') { await refreshFx(); ctx.render(); toast('Cotizaciones actualizadas'); }
    if (a === 'export') download(`finanzas-backup-${D.today()}.json`, JSON.stringify(syncPayload()), 'application/json');
    if (a === 'csv') download(`movimientos-${D.today()}.csv`, csv(), 'text/csv');
    if (a === 'demo') { if (live('movs').length && !confirm('Ya tenés datos. ¿Agregar los de ejemplo igual?')) return; (await import('./demo.js')).cargarDemo(); toast('Datos de ejemplo cargados'); ctx.go('resumen'); }
    if (a === 'wipe' && confirm('¿Borrar TODOS los datos de este teléfono? (El repositorio no se toca)') && confirm('¿Seguro?')) { unlink(); replaceState(emptyState()); toast('Datos borrados'); }
  };
}
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function csv() {
  const q = (x) => `"${String(x ?? '').replace(/"/g, '""')}"`;
  const rows = [['Fecha', 'Tipo', 'Descripción', 'Categoría', 'De quién', 'Pagó', 'Medio', 'Tarjeta', 'Cuotas', 'Moneda', 'Monto', 'Monto ARS', 'Notas']];
  for (const m of live('movs').sort((a, b) => (a.fecha < b.fecha ? -1 : 1))) rows.push([m.fecha, m.clase, m.desc, catName(m.categoriaId), P(m.deQuien), m.pago ? P(m.pago) : '', m.medio || '', byId('tarjetas', m.tarjetaId)?.nombre || '', m.cuotas || '', m.moneda, String(m.monto).replace('.', ','), String(Math.round(C.movARS(m) * 100) / 100).replace('.', ','), m.notas || '']);
  return '﻿' + rows.map((r) => r.map(q).join(';')).join('\n');
}
