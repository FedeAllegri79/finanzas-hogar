// Vistas: Resumen, Movimientos, Tarjetas.
import { state, live, byId, P } from './store.js';
import { ctx } from './ctx.js';
import { D, esc, fmt, num, sum, groupBy } from './util.js';
import { barChart, stackBar, progress, svg, openSheet, donut, lineChart, stackedBars, PALETA } from './ui.js';
import { descargarCalendario } from './calendario.js';
import { tcMes, tcHoy, CASAS } from './fx.js';
import * as C from './calc.js';
import { formMov, formTarjeta, formResumenReal, formPagoTarjeta, fijosPendientes, generarFijos, catName, catColor, O } from './forms.js';

const vistaSeg = () => `<div class="seg" style="margin:4px 0 2px">${[['hogar', 'Hogar'], ['fede', P('fede')], ['april', P('april')]].map(([v, l]) => `<button data-vista="${v}" class="${ctx.vista === v ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>`;
const sign = (x) => (x >= 0 ? 'pos' : 'neg');
export const medioLabel = (m) => (m.medio === 'tarjeta' ? byId('tarjetas', m.tarjetaId)?.nombre || 'Tarjeta' : (O.medios.find((x) => x.v === m.medio)?.l || ''));
const inicial = (s) => esc((s || '?').trim().slice(0, 2));

/* ======================= RESUMEN ======================= */
export function vResumen(el) {
  const ym = ctx.mes, v = ctx.vista;
  const r = C.resumenMes(ym, v);
  const tc = tcMes(ym);
  const cats = C.gastosPorCategoria(ym, v);
  const presu = C.presupuestoMes(ym, v).filter((x) => x.pct >= 0.8).sort((a, b) => b.pct - a.pct);
  const div = C.divisionMes(ym);
  const acum = C.saldoAcumulado(ym);
  const meses = D.range(D.addMonths(ym, -5), ym);
  const hist = meses.map((m) => C.resumenMes(m, v));
  const meses12 = D.range(D.addMonths(ym, -11), ym).filter((m) => !C.antesDeInicio(m));
  const hist12 = meses12.map((m) => C.resumenMes(m, v));
  const sav = C.ahorrosSaldos();
  const pend = fijosPendientes(D.thisMonth());
  const fx = state.cache.fx?.casas || {};
  const tarj = live('tarjetas').map((t) => ({ t, pv: C.proximoVenc(t) })).sort((a, b) => a.pv.dias - b.pv.dias);

  el.innerHTML = `
    ${vistaSeg()}
    <div class="card hero">
      <div class="lbl">Balance disponible ${v === 'hogar' ? 'del hogar' : 'de ' + esc(P(v))}</div>
      <div class="big money ${sign(r.balance)}">${fmt.ars(r.balance)}</div>
      <div class="lbl">≈ ${fmt.usd(r.balance / tc, false)} · TC ${fmt.ars(tc)}</div>
      <div class="gap"></div>
      <div class="kpis">
        <div class="kpi"><div class="l">Ingresos</div><div class="v money">${fmt.ars(r.ingresos)}</div></div>
        <div class="kpi"><div class="l">Gastos</div><div class="v money">${fmt.ars(r.gastos)}</div><div class="s">${fmt.usd(r.gastosUSD, false)}</div></div>
        <div class="kpi"><div class="l">Ahorro neto</div><div class="v money">${fmt.ars(r.ahorro)}</div></div>
        <div class="kpi"><div class="l">% de ahorro</div><div class="v ${r.pctAhorro == null ? '' : r.pctAhorro >= 0.1 ? 'pos' : 'warn'}">${fmt.pct(r.pctAhorro)}</div><div class="s">del ingreso</div></div>
      </div>
    </div>

    ${r.prestamos.recibido || r.prestamos.devCapital || r.prestamos.deudaViva > 0.5 ? `
    <div class="card" data-go="prestamos">
      <h3><i class="sect-dot" style="background:var(--c-prestamos)"></i>Préstamos (aparte del ahorro)<span class="sp"></span><a>Ver</a></h3>
      <div class="kpis">
        <div class="kpi"><div class="l">Recibido este mes</div><div class="v money">${fmt.ars(r.prestamos.recibido)}</div></div>
        <div class="kpi"><div class="l">Devuelto este mes</div><div class="v money">${fmt.ars(r.prestamos.devCapital + r.prestamos.devInteres)}</div>${r.prestamos.devInteres ? `<div class="s">${fmt.ars(r.prestamos.devInteres)} de interés</div>` : ''}</div>
        <div class="kpi"><div class="l">Plata disponible</div><div class="v money ${sign(r.disponible)}">${fmt.ars(r.disponible)}</div><div class="s">balance + préstamos</div></div>
        <div class="kpi"><div class="l">Deuda viva</div><div class="v money neg">${fmt.ars(r.prestamos.deudaViva)}</div></div>
      </div>
    </div>` : ''}

    ${pend.length && ym === D.thisMonth() ? `<div class="card"><div class="row"><div class="grow"><b>${pend.length} fijo${pend.length > 1 ? 's' : ''} sin cargar este mes</b><div class="small mut">${esc(pend.slice(0, 3).map((p) => p.desc).join(', '))}${pend.length > 3 ? '…' : ''}</div></div><button class="btn sm" data-act="genfijos">Cargar</button></div></div>` : ''}

    <div class="card">
      <h3>En qué se fue</h3>
      ${r.gastos > 0 ? stackBar([
        { l: 'Fijos', v: r.fijos, color: 'var(--c-fijos)', txt: fmt.compact(r.fijos) },
        { l: 'Variables', v: r.variables, color: 'var(--c-variables)', txt: fmt.compact(r.variables) },
        { l: 'Tarjetas', v: r.tarjetas, color: 'var(--c-tarjetas)', txt: fmt.compact(r.tarjetas) },
        { l: 'Auto', v: r.auto, color: 'var(--c-auto)', txt: fmt.compact(r.auto) },
        ...(r.interesesPrest ? [{ l: 'Intereses', v: r.interesesPrest, color: 'var(--c-prestamos)', txt: fmt.compact(r.interesesPrest) }] : []),
      ]) : '<div class="empty small">Todavía no hay gastos este mes</div>'}
      ${cats.length ? `<div class="gap"></div>${donut([...cats.slice(0, 5).map(([id, val], i) => ({ l: catName(id), v: val, color: PALETA[i] })), ...(cats.length > 5 ? [{ l: 'Otras', v: cats.slice(5).reduce((a, c) => a + c[1], 0), color: '#c9ccd6' }] : [])], { centro: fmt.compact(r.gastos), sub: 'gastado' })}` : ''}
      ${cats.length ? `<div class="gap"></div><ul class="list">${cats.slice(0, 6).map(([id, val]) => `
        <li class="li" data-go="movimientos" data-cat="${id}" style="padding:8px 2px"><span class="ic" style="background:${catColor(id)};width:28px;height:28px;border-radius:8px"></span>
        <div class="grow"><div class="t small">${esc(catName(id))}</div>${progress(val / cats[0][1], catColor(id))}</div>
        <div class="amt small money">${fmt.ars(val)}<div class="d">${fmt.pct(val / r.gastos, 0)}</div></div></li>`).join('')}</ul>` : ''}
    </div>

    ${presu.length ? `<div class="card"><h3><i class="sect-dot" style="background:var(--c-variables)"></i>Presupuesto</h3>${presu.map((x) => `<div class="row small" style="margin:6px 0"><div class="grow">${esc(x.c.nombre)}${progress(x.pct, x.pct >= 1 ? 'var(--neg)' : 'var(--warn)')}</div><div class="right money">${fmt.ars(x.gasto)} / ${fmt.ars(x.presu)}</div></div>`).join('')}</div>` : ''}

    ${v === 'hogar' ? `<div class="card" data-go="division">
      <h3><i class="sect-dot" style="background:var(--c-division)"></i>Entre ustedes<span class="sp"></span><a>Detalle</a></h3>
      ${Math.abs(acum) < 1 ? '<div><b>Están a mano</b> ✓</div>' : `<div><b>${esc(P(acum > 0 ? 'april' : 'fede'))}</b> le debe a <b>${esc(P(acum > 0 ? 'fede' : 'april'))}</b> <b class="money">${fmt.ars(Math.abs(acum))}</b> <span class="small mut">(acumulado)</span></div>`}
      <div class="small mut">Este mes: ${Math.abs(div.saldo) < 1 ? 'a mano' : `${esc(P(div.saldo > 0 ? 'april' : 'fede'))} debe ${fmt.ars(Math.abs(div.saldo))}`} · método ${({ '5050': '50/50', proporcional: 'proporcional', personalizado: 'personalizado' })[div.metodo]} (${fmt.pct(div.s, 0)} ${esc(P('fede'))})</div>
    </div>` : ''}

    ${tarj.length ? `<div class="card" data-go="tarjetas"><h3><i class="sect-dot" style="background:var(--c-tarjetas)"></i>Próximos vencimientos<span class="sp"></span><a>Tarjetas</a></h3>
      ${tarj.map(({ t, pv }) => { const rs = C.resumenTarjeta(t, pv.ym); return `<div class="row small" style="margin:6px 0"><div class="grow"><b>${esc(t.nombre)}</b> <span class="mut">vence ${D.fmt(pv.fecha)} · ${pv.dias === 0 ? 'hoy' : `en ${pv.dias} d`}</span></div><div class="money">${fmt.ars(rs.saldoSinPagar)}</div></div>`; }).join('')}
    </div>` : ''}

    <div class="card">
      <h3>Últimos 6 meses</h3>
      ${barChart({ labels: meses.map((m) => D.monthLabel(m, true)), series: [{ name: 'Ingresos', color: 'var(--c-ingresos)', values: hist.map((h) => h.ingresos) }, { name: 'Gastos', color: 'var(--c-variables)', values: hist.map((h) => h.gastos) }, { name: 'Ahorro', color: 'var(--c-ahorros)', values: hist.map((h) => Math.max(0, h.ahorro)) }] })}
      <div class="legend"><span><i style="background:var(--c-ingresos)"></i>Ingresos</span><span><i style="background:var(--c-variables)"></i>Gastos</span><span><i style="background:var(--c-ahorros)"></i>Ahorro</span></div>
      <div class="scrollx"><table class="tbl" style="margin-top:8px"><tr><th>Mes</th><th class="r">Ingresos</th><th class="r">Gastos</th><th class="r">Ahorro</th><th class="r">%</th></tr>
      ${hist.slice().reverse().map((h) => `<tr class="${h.ym === ym ? 'on' : ''}"><td>${D.monthLabel(h.ym, true)}</td><td class="r money">${fmt.compact(h.ingresos)}</td><td class="r money">${fmt.compact(h.gastos)}</td><td class="r money">${fmt.compact(h.ahorro)}</td><td class="r">${fmt.pct(h.pctAhorro, 0)}</td></tr>`).join('')}</table></div>
    </div>

    ${hist12.filter((h) => h.ingresos > 0).length >= 2 ? `<div class="card"><h3>% de ahorro (12 meses)</h3>
      ${lineChart({ labels: meses12.map((m) => D.monthLabel(m, true)), series: [{ color: 'var(--pos)', values: hist12.map((h) => (h.ingresos > 0 ? h.pctAhorro : null)) }] })}
      <div class="note">Qué parte del ingreso quedó como ahorro cada mes.</div></div>` : ''}

    <div class="card" data-go="ahorros">
      <h3><i class="sect-dot" style="background:var(--c-ahorros)"></i>Ahorros acumulados<span class="sp"></span><a>Ver</a></h3>
      <div class="kpis"><div class="kpi"><div class="l">En dólares</div><div class="v money">${fmt.usd(sav.USD, false)}</div></div><div class="kpi"><div class="l">En pesos</div><div class="v money">${fmt.ars(sav.ARS)}</div></div></div>
      <div class="small mut" style="margin-top:6px">Total ≈ ${fmt.usd(sav.totalUSD, false)} (TC ${fmt.ars(tcHoy())})</div>
    </div>
    <div class="note center">${Object.entries(CASAS).filter(([k]) => fx[k]).map(([k, l]) => `${l} ${fmt.ars(fx[k].venta)}`).join(' · ') || 'Sin cotizaciones (offline)'}</div>`;

  el.onclick = (e) => {
    const vb = e.target.closest('[data-vista]');
    if (vb) { ctx.vista = vb.dataset.vista; localStorage.setItem('fin.vista', ctx.vista); ctx.render(); return; }
    if (e.target.closest('[data-act="genfijos"]')) { const n = generarFijos(D.thisMonth()); ctx.go('movimientos', { filtro: 'fijo' }); return; }
    const g = e.target.closest('[data-go]');
    if (g) ctx.go(g.dataset.go, g.dataset.cat ? { cat: g.dataset.cat } : {});
  };
}

/* ======================= MOVIMIENTOS ======================= */
export function movRow(m) {
  const ars = C.movARS(m);
  const ing = m.clase === 'ingreso';
  const cuotas = C.esTarjeta(m) && num(m.cuotas) > 1 ? ` · ${m.cuotas} cuotas` : '';
  const pend = m.clase === 'fijo' && m.estado === 'pendiente' && !C.esTarjeta(m);
  return `<li class="li" data-mov="${m.id}">
    <span class="ic" style="background:${catColor(m.categoriaId)}">${inicial(catName(m.categoriaId))}</span>
    <div class="grow"><div class="t">${esc(m.desc || catName(m.categoriaId))}</div>
      <div class="d">${esc(catName(m.categoriaId))} · ${esc(P(m.deQuien))}${ing ? '' : ' · ' + esc(medioLabel(m))}${cuotas}${m.split ? ' · reparto propio' : ''}</div></div>
    <div class="amt money ${ing ? 'pos' : ''}">${ing ? '+' : ''}${fmt.money(m.monto, m.moneda, m.moneda === 'USD')}
      ${m.moneda === 'USD' ? `<div class="d">${fmt.ars(ars)}</div>` : ''}${pend ? '<div class="d"><span class="badge w">pendiente</span></div>' : ''}</div></li>`;
}
export function vMovimientos(el) {
  const ym = ctx.mes;
  const f = ctx.params.filtro || 'todos';
  const cat = ctx.params.cat || '';
  const q = (ctx.params.q || '').toLowerCase();
  let list = live('movs').filter((m) => D.ym(m.fecha) === ym);
  if (f === 'ingreso') list = list.filter((m) => m.clase === 'ingreso');
  if (f === 'fijo') list = list.filter((m) => m.clase === 'fijo');
  if (f === 'variable') list = list.filter((m) => m.clase === 'variable' && !C.esTarjeta(m));
  if (f === 'tarjeta') list = list.filter((m) => C.esTarjeta(m));
  if (['fede', 'april', 'compartido'].includes(ctx.params.quien)) list = list.filter((m) => m.deQuien === ctx.params.quien);
  if (cat) list = list.filter((m) => m.categoriaId === cat);
  if (q) list = list.filter((m) => `${m.desc} ${catName(m.categoriaId)} ${m.notas}`.toLowerCase().includes(q));
  list.sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : b.updatedAt - a.updatedAt));
  const byDay = groupBy(list, (m) => m.fecha);
  const pend = fijosPendientes(ym);
  const totIng = sum(list.filter((m) => m.clase === 'ingreso'), C.movARS), totG = sum(list.filter((m) => m.clase !== 'ingreso'), C.movARS);
  const F = [['todos', 'Todos'], ['variable', 'Gastos'], ['fijo', 'Fijos'], ['tarjeta', 'Con tarjeta'], ['ingreso', 'Ingresos']];
  el.innerHTML = `
    <div class="filters">${F.map(([k, l]) => `<button data-f="${k}" class="${f === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="filters">${[['', 'Todos'], ['fede', P('fede')], ['april', P('april')], ['compartido', 'Compartido']].map(([k, l]) => `<button data-q="${k}" class="${(ctx.params.quien || '') === k ? 'on' : ''}">${esc(l)}</button>`).join('')}
      ${cat ? `<button class="on" data-clearcat>${esc(catName(cat))} ✕</button>` : ''}</div>
    <button class="btn ghost" data-go="importar" style="margin:4px 0 0">Importar resumen o comprobante (PDF / foto)</button>
    <div class="card" style="padding:8px 12px"><input id="buscar" placeholder="Buscar…" value="${esc(ctx.params.q || '')}" style="width:100%;border:0;background:none;outline:none;font-size:15px;padding:4px 0"></div>
    ${pend.length ? `<div class="card"><div class="row"><div class="grow"><b>${pend.length} fijo${pend.length > 1 ? 's' : ''} de ${D.monthLabel(ym)} sin cargar</b><div class="small mut">${esc(pend.map((p) => p.desc).join(', '))}</div></div><button class="btn sm" data-act="gen">Cargar</button></div></div>` : ''}
    <div class="row small mut" style="padding:4px 4px 0"><div class="grow">${list.length} movimientos</div><div>Ingresos <b class="pos">${fmt.ars(totIng)}</b> · Gastos <b>${fmt.ars(totG)}</b></div></div>
    ${list.length ? Object.entries(byDay).map(([d, ms]) => `<div class="day-h">${dayLabel(d)}</div><div class="card" style="padding:2px 12px;margin-top:4px"><ul class="list">${ms.map(movRow).join('')}</ul></div>`).join('') : `<div class="empty"><b>Nada por acá</b>Tocá + para cargar un gasto o ingreso.</div>`}
    <div class="row" style="gap:8px;margin-top:14px"><button class="btn ghost" data-go="recurrentes">Fijos mensuales</button><button class="btn ghost" data-go="categorias">Categorías</button></div>
    <div class="note">Los consumos con tarjeta aparecen acá en la fecha de compra; en el Resumen se cuentan en el mes en que vence la tarjeta.</div>`;
  const inp = el.querySelector('#buscar');
  inp.oninput = () => { ctx.params.q = inp.value; clearTimeout(inp._t); inp._t = setTimeout(() => { const pos = inp.selectionStart; ctx.render(); const n = el.querySelector('#buscar'); n.focus(); n.setSelectionRange(pos, pos); }, 300); };
  el.onclick = (e) => {
    const t = e.target;
    if (t.closest('[data-f]')) { ctx.params.filtro = t.closest('[data-f]').dataset.f; ctx.render(); return; }
    if (t.closest('[data-q]')) { ctx.params.quien = t.closest('[data-q]').dataset.q; ctx.render(); return; }
    if (t.closest('[data-clearcat]')) { ctx.params.cat = ''; ctx.render(); return; }
    if (t.closest('[data-act="gen"]')) { generarFijos(ym); return; }
    const g = t.closest('[data-go]'); if (g) { ctx.go(g.dataset.go); return; }
    const m = t.closest('[data-mov]'); if (m) formMov(byId('movs', m.dataset.mov));
  };
}
function dayLabel(d) {
  if (d === D.today()) return 'Hoy';
  if (d === D.addDays(D.today(), -1)) return 'Ayer';
  const t = D.toDate(d).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/* ======================= TARJETAS ======================= */
export function vTarjetas(el) {
  if (ctx.params.id) return vTarjetaDetalle(el, byId('tarjetas', ctx.params.id));
  const ts = live('tarjetas');
  el.innerHTML = ts.length ? ts.map((t) => {
    const pv = C.proximoVenc(t), pc = C.proximoCierre(t);
    const rs = C.resumenTarjeta(t, pv.ym);
    const enCuotas = C.saldoCuotasPendiente(t);
    const usado = num(t.limite) > 0 ? (enCuotas + rs.saldoSinPagar) / num(t.limite) : null;
    return `<div class="card" data-t="${t.id}" style="cursor:pointer">
      <div class="row"><span class="ic" style="width:42px;height:30px;border-radius:7px;background:var(--c-tarjetas);display:grid;place-items:center">${svg('tarjetas')}</span>
        <div class="grow"><b>${esc(t.nombre)}</b><div class="small mut">${esc(t.banco || '')} · ${esc(P(t.titular))}</div></div>
        <span class="badge ${rs.estado === 'Pagado' ? 'ok' : rs.estado === 'Pago parcial' ? 'w' : ''}">${esc(rs.estado || '—')}</span></div>
      <div class="kpis" style="margin-top:10px">
        <div class="kpi"><div class="l">Vence ${D.fmt(pv.fecha)} (${pv.dias} d)</div><div class="v money">${fmt.ars(rs.saldoSinPagar)}</div>${rs.cuotasUSD ? `<div class="s">incl. ${fmt.usd(rs.cuotasUSD)}</div>` : ''}</div>
        <div class="kpi"><div class="l">${t.tipo === 'credito' ? 'Cuotas a futuro' : `Cierra ${D.fmt(pc.fecha)}`}</div><div class="v money">${fmt.ars(enCuotas)}</div><div class="s">en cuotas a futuro</div></div>
      </div>
      ${usado != null ? `<div class="small mut" style="margin-top:8px">Límite usado ${fmt.pct(usado, 0)}</div>${progress(usado, usado > num(state.config.alertaCuotasPct) / 100 ? 'var(--neg)' : 'var(--c-tarjetas)')}` : ''}
    </div>`;
  }).join('') + compromisoHtml(ts) + '<button class="btn" data-act="imp">Importar resumen o capturas de pago</button><button class="btn ghost" data-act="new">Agregar tarjeta</button><button class="btn ghost" data-act="ics">Vencimientos al calendario</button>'
    : `<div class="empty"><b>Sin tarjetas</b>Importá un resumen en PDF y la tarjeta se crea sola, o agregala a mano.</div><button class="btn" data-act="imp">Importar resumen (PDF)</button><button class="btn ghost" data-act="new">Agregar tarjeta</button>`;
  el.onclick = (e) => {
    if (e.target.closest('[data-act="new"]')) return formTarjeta();
    if (e.target.closest('[data-act="imp"]')) return ctx.go('importar');
    if (e.target.closest('[data-act="ics"]')) return descargarCalendario();
    const c = e.target.closest('[data-t]'); if (c) ctx.go('tarjetas', { id: c.dataset.t }, true);
  };
}
/** Cuotas ya comprometidas en los próximos 6 meses, por tarjeta (en pesos equivalentes). */
const COLORES_T = PALETA;
function compromisoHtml(ts) {
  const meses = D.range(D.addMonths(D.thisMonth(), 1), D.addMonths(D.thisMonth(), 6));
  const series = ts.map((t, i) => ({ name: t.nombre, color: COLORES_T[i % COLORES_T.length], values: meses.map((m) => { const r = C.resumenTarjeta(t, m); return r.cuotasARS + r.cuotasUSD * r.tc; }) }));
  if (!series.some((s) => s.values.some((v) => v > 0))) return '';
  return `<div class="card"><h3>Cuotas ya comprometidas</h3>${stackedBars({ labels: meses.map((m) => D.monthLabel(m, true)), series })}<div class="note">Lo que ya está comprado en cuotas y vence en cada mes, sin contar compras nuevas.</div></div>`;
}
/** Registrar pago: con la captura del pago (recomendado, acepta varias) o a mano. */
function elegirPago(t, ym, r) {
  const sh = openSheet({ title: 'Registrar pago', body: `<div class="small" style="margin-bottom:12px">Subí la captura del <b>Detalle</b> del pago (app Galicia${t.tipo === 'credito' ? ' o comprobante de Mercado Pago' : ''}). Si pagaste en partes, elegí todas las capturas juntas: cada una se suma al resumen que corresponde.</div>
    <button class="btn" data-x="cap">Subir capturas</button><button class="btn ghost" data-x="mano">Cargar a mano</button>` });
  sh.bd.onclick = (e) => {
    const x = e.target.closest('[data-x]')?.dataset.x;
    if (x === 'cap') { sh.close(); ctx.go('importar'); }
    if (x === 'mano') { sh.close(); formPagoTarjeta(t, ym, r); }
  };
}
function vTarjetaDetalle(el, t) {
  if (!t) { ctx.params = {}; return vTarjetas(el); }
  const ym = ctx.params.ym || C.proximoVenc(t).ym;
  const rs = C.resumenTarjeta(t, ym);
  const cuotas = live('movs').filter((m) => C.esTarjeta(m) && m.tarjetaId === t.id && num(m.cuotas) > 1).map((m) => ({ m, e: C.estadoCuotas(m) })).filter((x) => x.e.restantes > 0);
  const prox = D.range(D.addMonths(ym, 1), D.addMonths(ym, 6)).map((m) => ({ ym: m, r: C.resumenTarjeta(t, m) }));
  el.innerHTML = `
    <div class="row" style="margin:4px 0"><button class="linkbtn" data-act="back">‹ Tarjetas</button><span class="grow"></span><button class="linkbtn" data-act="edit">Editar tarjeta</button></div>
    <div class="monthbar"><button class="iconbtn" data-ym="${D.addMonths(ym, -1)}">${svg('left')}</button><div class="m">Vence ${D.monthLabel(ym)}</div><button class="iconbtn" data-ym="${D.addMonths(ym, 1)}">${svg('right')}</button></div>
    <div class="card hero">
      <div class="lbl">${esc(t.nombre)} · vence ${D.fmt(D.dateIn(ym, t.diaVenc))}</div>
      <div class="big money">${fmt.ars(rs.saldoSinPagar)}</div>
      <div class="lbl">${rs.estado === 'Pagado' ? '✓ Pagado' : 'Falta pagar'} · gasto del mes ${fmt.ars(rs.gastoMes)}</div>
      <div class="gap"></div>
      <table class="tbl">
        <tr><td>Cuotas en pesos</td><td class="r money">${fmt.ars(rs.cuotasARS, true)}</td></tr>
        <tr><td>Cuotas en dólares</td><td class="r money">${fmt.usd(rs.cuotasUSD)}</td></tr>
        ${t.tipo === 'credito' ? '' : `<tr><td>${rs.impReal ? 'Impuestos (del resumen)' : 'Impuestos estimados'}</td><td class="r money">${fmt.ars(rs.impARS, true)}${rs.impUSD ? ' + ' + fmt.usd(rs.impUSD) : ''}</td></tr>`}
        ${rs.sellos ? `<tr><td>Sellos</td><td class="r money">${fmt.ars(rs.sellos, true)}</td></tr>` : ''}
        ${rs.intereses ? `<tr><td>Intereses / cargos + IVA</td><td class="r money">${fmt.ars(rs.intereses, true)}</td></tr>` : ''}
        ${rs.noCargadas ? `<tr><td>Cuotas de compras no cargadas<div class="tiny mut">el pago incluyó cuotas de compras que no están en la app</div></td><td class="r money">${fmt.ars(rs.noCargadas, true)}</td></tr>` : ''}
        <tr><td><b>Estimado ARS</b></td><td class="r money"><b>${fmt.ars(rs.estimadoARS, true)}</b></td></tr>
        ${rs.hayReal ? `<tr><td><b>Resumen real</b></td><td class="r money"><b>${fmt.ars(rs.r.realARS, true)}${num(rs.r.realUSD) ? ' + ' + fmt.usd(rs.r.realUSD) : ''}</b></td></tr>
        <tr><td>Control</td><td class="r">${rs.control.ok ? '<span class="badge ok">✓ Coincide</span>' : `<span class="badge bad">⚠ Revisar</span><div class="tiny mut">Dif. ${fmt.ars(rs.control.difARS, true)}${rs.control.difUSD ? ' / ' + fmt.usd(rs.control.difUSD) : ''}</div>`}</td></tr>` : ''}
      </table>
      <div class="row" style="gap:8px;margin-top:10px">${t.tipo === 'credito' ? '' : `<button class="btn sm ghost" data-act="real">${rs.hayReal ? 'Editar resumen real' : 'Cargar resumen real'}</button>`}<button class="btn sm" data-act="pago">Registrar pago</button></div>
      ${rs.pagos.length ? `<div class="gap"></div><div class="small mut">Pagos</div>${(rs.r.pagos || []).map((p, i) => p.deleted ? '' : `<div class="li" data-pago="${i}" style="padding:8px 2px"><div class="grow small">${D.fmt(p.fecha)}</div><div class="money small">${num(p.ars) ? fmt.ars(p.ars, true) : ''}${num(p.usd) ? ' ' + fmt.usd(p.usd) + (num(p.tcCompra) ? ` @${fmt.n(p.tcCompra)}` : '') : ''}</div></div>`).join('')}` : ''}
    </div>
    <div class="card"><h3>Consumos que entran (${rs.items.filter((i) => !i.virtual).length})</h3>
      <ul class="list">${rs.items.filter((i) => !i.virtual).map((i) => `<li class="li" data-mov="${i.m.id}"><span class="ic" style="background:${catColor(i.m.categoriaId)}">${inicial(catName(i.m.categoriaId))}</span>
        <div class="grow"><div class="t">${esc(i.m.desc || catName(i.m.categoriaId))}</div><div class="d">${D.fmt(i.m.fecha)} · ${esc(P(i.m.deQuien))}${i.n > 1 ? ` · cuota ${i.idx}/${i.n}` : ''}${i.imp ? ' · +imp.' : ''}</div></div>
        <div class="amt money">${fmt.money(i.cuota, i.moneda, i.moneda === 'USD')}</div></li>`).join('') || '<div class="empty small">Sin consumos para este resumen</div>'}</ul></div>
    <div class="card"><h3>Próximos resúmenes (lo ya comprometido)</h3>
      <table class="tbl">${prox.map((p) => `<tr data-ym="${p.ym}"><td>${D.monthLabel(p.ym, true)}</td><td class="r money">${fmt.ars(p.r.cuotasARS + p.r.impARS + p.r.sellos)}</td><td class="r money">${p.r.cuotasUSD ? fmt.usd(p.r.cuotasUSD) : ''}</td></tr>`).join('')}</table></div>
    ${cuotas.length ? `<div class="card"><h3>Compras en cuotas en curso</h3><ul class="list">${cuotas.map(({ m, e }) => `<li class="li" data-mov="${m.id}"><div class="grow"><div class="t">${esc(m.desc)}</div><div class="d">${e.pagadas}/${e.n} pagadas · termina ${D.monthLabel(e.ultimo, true)}</div>${progress(e.pagadas / e.n, 'var(--c-tarjetas)')}</div><div class="amt money">${fmt.money(e.saldo, m.moneda)}<div class="d">restan</div></div></li>`).join('')}</ul></div>` : ''}`;
  el.onclick = (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'back') return ctx.go('tarjetas', {}, false);
    if (a === 'edit') return formTarjeta(t);
    if (a === 'real') return formResumenReal(t, ym, rs.r);
    if (a === 'pago') return elegirPago(t, ym, rs.r);
    const y = e.target.closest('[data-ym]'); if (y) { ctx.params.ym = y.dataset.ym; return ctx.render(); }
    const p = e.target.closest('[data-pago]'); if (p) return formPagoTarjeta(t, ym, rs.r, Number(p.dataset.pago));
    const m = e.target.closest('[data-mov]'); if (m) formMov(byId('movs', m.dataset.mov));
  };
}
