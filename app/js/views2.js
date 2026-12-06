// Vista: Inversiones (cartera).
import { state, live, byId, P } from './store.js';
import { ctx } from './ctx.js';
import { D, esc, fmt, num } from './util.js';
import { stackBar, lineChart, toast, svg } from './ui.js';
import { cclHoy } from './fx.js';
import * as C from './calc.js';
import { refreshPrecios, refreshFundamentals, spyHist } from './prices.js';
import { formActivo, formOperacion } from './forms.js';

const TCOL = { cedear: '#b9dcd0', accionUS: '#bcd7f0', accionAR: '#c9bfe8', bono: '#f5e3a3', on: '#f7cdb8', fci: '#bfe3d0', plazoFijo: '#f0d3a8', dolar: '#cfe6bf', cripto: '#f2bfcf', otro: '#d5dae1' };
let SPY = null, cargando = false;
const pedidosF = new Set();

export function vInversiones(el) {
  if (ctx.params.id) return vActivo(el, byId('activos', ctx.params.id));
  const filtro = ctx.params.titular || 'todos';
  const cart = C.cartera(filtro);
  const ccl = cclHoy();
  if (!SPY) spyHist().then((s) => { SPY = s; if (ctx.view === 'inversiones') ctx.render(); });
  const spy = SPY ? C.vsSPY(SPY.spy, filtro) : null;
  const snaps = live('snapshots').sort((a, b) => (a.id < b.id ? -1 : 1)).slice(-90);
  // Guarda una foto diaria del total (para el gráfico de evolución)
  if (filtro === 'todos' && cart.valorUSD > 0 && !cart.sinPrecio.length) {
    const hoy = D.today(), s = live('snapshots').find((x) => x.id === hoy);
    if (!s || Math.abs(s.usd - cart.valorUSD) > 1) import('./store.js').then(({ upsert }) => upsert('snapshots', { id: hoy, usd: Math.round(cart.valorUSD * 100) / 100, costo: Math.round(cart.costo * 100) / 100 }));
  }
  const pos = cart.pos.filter((p) => p.qty > 1e-9).sort((a, b) => (b.valorUSD || 0) - (a.valorUSD || 0));
  const cerradas = cart.pos.filter((p) => p.qty <= 1e-9);
  el.innerHTML = `
    <div class="filters">${[['todos', 'Todos'], ['fede', P('fede')], ['april', P('april')], ['hogar', 'Hogar']].map(([k, l]) => `<button data-tit="${k}" class="${filtro === k ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>
    <div class="card hero">
      <div class="lbl">Valor de la cartera</div>
      <div class="big money">${fmt.usd(cart.valorUSD, false)}</div>
      <div class="lbl">${fmt.ars(cart.valorARS)} · CCL ${fmt.ars(ccl)}</div>
      <div class="gap"></div>
      <div class="kpis">
        <div class="kpi"><div class="l">Ganancia no realizada</div><div class="v money ${cart.gan >= 0 ? 'pos' : 'neg'}">${fmt.usd(cart.gan, false)}</div><div class="s">${fmt.pct(cart.ganPct)}</div></div>
        <div class="kpi"><div class="l">Invertido (costo)</div><div class="v money">${fmt.usd(cart.costo, false)}</div></div>
        <div class="kpi"><div class="l">Realizado</div><div class="v money ${cart.realizado >= 0 ? 'pos' : 'neg'}">${fmt.usd(cart.realizado, false)}</div></div>
        <div class="kpi"><div class="l">Dividendos / rentas</div><div class="v money">${fmt.usd(cart.cobrado, false)}</div></div>
      </div>
      ${cart.sinPrecio.length ? `<div class="callout">⚠ Sin precio: ${cart.sinPrecio.map((p) => esc(p.A.ticker || p.A.nombre)).join(', ')}. ${state.config.finnhubKey ? 'Tocá "Actualizar precios" o cargá un precio manual.' : 'Cargá tu API key de Finnhub en Ajustes.'}</div>` : ''}
      <button class="btn sm ghost" data-act="refresh" style="margin-top:10px">${cargando ? 'Actualizando…' : 'Actualizar precios'}</button>
    </div>
    ${spy ? `<div class="card"><h3>Contra el S&P 500 (SPY)</h3>
      <div class="kpis"><div class="kpi"><div class="l">Tu cartera de mercado</div><div class="v money">${fmt.usd(spy.valorReal, false)}</div></div><div class="kpi"><div class="l">Si hubieras comprado SPY</div><div class="v money">${fmt.usd(spy.valorSPY, false)}</div></div></div>
      <div class="small" style="margin-top:8px">${spy.dif >= 0 ? `<b class="pos">Le ganás al SPY por ${fmt.usd(spy.dif, false)}</b>` : `<b class="neg">El SPY te gana por ${fmt.usd(-spy.dif, false)}</b>`}</div>
      <div class="tiny mut">Mismas compras y ventas, mismas fechas, en USD. Historial SPY hasta ${D.fmt(spy.histHasta)}${spy.usaHoy ? ' + precio de hoy' : ''}. Excluye plazo fijo, FCI, bonos y dólares.</div></div>` : ''}
    ${Object.keys(cart.porTipo).length ? `<div class="card"><h3>Composición</h3>${stackBar(Object.entries(cart.porTipo).sort((a, b) => b[1] - a[1]).map(([t, v]) => ({ l: C.TIPOS_ACTIVO[t], v, color: TCOL[t], txt: fmt.pct(v / cart.valorUSD, 0) })))}</div>` : ''}
    ${snaps.length > 1 ? `<div class="card"><h3>Evolución (USD)</h3>${lineChart({ labels: snaps.map((s) => D.fmt(s.id).slice(0, 5)), series: [{ color: 'var(--acc)', values: snaps.map((s) => s.usd) }, { color: 'var(--faint)', values: snaps.map((s) => s.costo) }], fmtY: (x) => fmt.compact(x).replace('$', 'US$'), zero: false })}<div class="legend"><span><i style="background:var(--acc)"></i>Valor</span><span><i style="background:var(--faint)"></i>Costo</span></div></div>` : ''}
    <div class="card"><h3>Posiciones<span class="sp"></span><a data-act="new">+ Activo</a></h3>
      <ul class="list">${pos.map((p) => posRow(p)).join('') || '<div class="empty small"><b>Sin inversiones</b>Agregá un activo y después sus compras.</div>'}</ul></div>
    ${cerradas.length ? `<div class="card"><h3>Posiciones cerradas</h3><ul class="list">${cerradas.map((p) => `<li class="li" data-a="${p.A.id}"><div class="grow"><div class="t">${esc(p.A.ticker || p.A.nombre)}</div><div class="d">${esc(C.TIPOS_ACTIVO[p.A.tipo])}</div></div><div class="amt money ${p.realizado >= 0 ? 'pos' : 'neg'}">${fmt.usd(p.realizado + p.cobrado)}</div></li>`).join('')}</ul></div>` : ''}
    <div class="note">Valuación en USD. CEDEARs: precio del subyacente en EE.UU. × ratio (S-05); en pesos × CCL. Las compras marcadas "cuenta como ahorro" suman al ahorro del mes.</div>`;
  el.onclick = async (e) => {
    const t = e.target.closest('[data-tit]'); if (t) { ctx.params.titular = t.dataset.tit; return ctx.render(); }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'new') return formActivo();
    if (a === 'refresh') return actualizar(true);
    const r = e.target.closest('[data-a]'); if (r) ctx.go('inversiones', { id: r.dataset.a });
  };
  if (!cargando && C.cartera().pos.some((p) => C.usaPrecioMercado(p.A) && !p.px) && state.config.finnhubKey) actualizar(false);
}
async function actualizar(force) {
  if (cargando) return;
  cargando = true; ctx.render();
  const r = await refreshPrecios({ force });
  cargando = false;
  if (r.err) toast(r.err, 3500); else if (force) toast(`${r.ok} precios actualizados`);
  ctx.render();
}
function posRow(p) {
  const A = p.A;
  const sub = A.tipo === 'plazoFijo' ? `TNA ${fmt.n(A.pfTna)} % · vence ${D.fmt(p.pf.vence)}${p.pf.vencido ? ' ✓' : ''}` : A.tipo === 'dolar' ? `${esc(P(A.titular))}` : `${fmt.n(p.qty, 4)} u.${p.px ? ` · ${fmt.usd(p.px.usd)}` : ' · sin precio'}${p.px?.dp != null ? ` <span class="${p.px.dp >= 0 ? 'pos' : 'neg'}">${p.px.dp >= 0 ? '+' : ''}${fmt.n(p.px.dp, 1)} %</span>` : ''}`;
  return `<li class="li" data-a="${A.id}"><span class="ic" style="background:${TCOL[A.tipo]}">${esc((A.ticker || A.nombre || '?').slice(0, 4))}</span>
    <div class="grow"><div class="t">${esc(A.nombre || A.ticker)}</div><div class="d">${sub}</div></div>
    <div class="amt money">${p.valorUSD != null ? fmt.usd(p.valorUSD, false) : '—'}${p.gan != null ? `<div class="d ${p.gan >= 0 ? 'pos' : 'neg'}">${p.gan >= 0 ? '+' : ''}${fmt.pct(p.ganPct)}</div>` : ''}</div></li>`;
}
function vActivo(el, A) {
  if (!A) { ctx.params = {}; return vInversiones(el); }
  const p = C.posicion(A);
  const fundT = ['cedear', 'accionUS'].includes(A.tipo) ? (A.usTicker || A.ticker || '').toUpperCase() : null;
  const f = fundT ? state.cache.metricas[fundT] : null;
  if (fundT && !f && state.config.finnhubKey && !pedidosF.has(fundT)) { pedidosF.add(fundT); refreshFundamentals(fundT).then(() => ctx.view === 'inversiones' && ctx.render()).catch(() => {}); }
  const L = { compra: 'Compra', venta: 'Venta', dividendo: 'Dividendo', suscripcion: 'Suscripción', rescate: 'Rescate', renta: 'Renta', amortizacion: 'Amortización' };
  const reco = f?.reco;
  el.innerHTML = `
    <div class="row" style="margin:4px 0"><button class="linkbtn" data-act="back">‹ Cartera</button><span class="grow"></span><button class="linkbtn" data-act="edit">Editar</button></div>
    <div class="card hero">
      <div class="lbl">${esc(C.TIPOS_ACTIVO[A.tipo])}${A.ticker ? ' · ' + esc(A.ticker) : ''} · ${esc(P(A.titular))}</div>
      <div style="font-size:20px;font-weight:700">${esc(A.nombre)}</div>
      <div class="big money">${p.valorUSD != null ? fmt.usd(p.valorUSD) : '—'}</div>
      <div class="lbl">${p.valorARS != null ? fmt.ars(p.valorARS) : ''}${p.px ? ` · precio ${fmt.usd(p.px.usd)} (${esc(p.px.fuente)}${p.px.fecha ? ' ' + D.fmt(p.px.fecha) : ''})` : ''}</div>
      ${A.tipo === 'cedear' && p.px?.subyacente ? `<div class="tiny mut">Subyacente ${esc(A.usTicker || A.ticker)} ${fmt.usd(p.px.subyacente)} · ratio ${A.ratio?.join(':')} · ≈ ${fmt.ars(p.px.usd * cclHoy(), true)} por CEDEAR</div>` : ''}
      <div class="gap"></div>
      <div class="kpis">
        ${A.tipo === 'plazoFijo' ? `<div class="kpi"><div class="l">Capital</div><div class="v money">${fmt.ars(p.pf.capital)}</div></div><div class="kpi"><div class="l">Interés devengado</div><div class="v money pos">${fmt.ars(p.pf.interes)}</div><div class="s">al vencimiento ${fmt.ars(p.pf.interesFinal)}</div></div>`
        : `<div class="kpi"><div class="l">Cantidad</div><div class="v">${fmt.n(p.qty, 6)}</div></div><div class="kpi"><div class="l">Precio promedio</div><div class="v money">${p.ppc != null ? fmt.usd(p.ppc) : '—'}</div></div>`}
        <div class="kpi"><div class="l">Ganancia</div><div class="v money ${p.gan >= 0 ? 'pos' : 'neg'}">${p.gan != null ? fmt.usd(p.gan) : '—'}</div><div class="s">${fmt.pct(p.ganPct)}</div></div>
        <div class="kpi"><div class="l">Realizado + cobrado</div><div class="v money">${fmt.usd(p.realizado + p.cobrado)}</div></div>
      </div>
      ${A.tipo !== 'plazoFijo' ? '<button class="btn" data-act="op">Nueva operación</button>' : ''}
    </div>
    ${f ? `<div class="card"><h3>Datos de la empresa ${f.sector ? '· ' + esc(f.sector) : ''}<span class="sp"></span><a data-act="fund">Actualizar</a></h3>
      <table class="tbl">
        ${row('P/E (últ. 12 m)', f.pe, (x) => fmt.n(x, 1))}${row('P/Valor libros', f.pb, (x) => fmt.n(x, 1))}${row('EPS (12 m)', f.eps, (x) => fmt.usd(x))}
        ${row('Crec. EPS interanual', f.epsGrowth, (x) => fmt.n(x, 1) + ' %')}${row('Crec. ventas interanual', f.revGrowth, (x) => fmt.n(x, 1) + ' %')}
        ${row('Margen neto', f.margenNeto, (x) => fmt.n(x, 1) + ' %')}${row('ROE', f.roe, (x) => fmt.n(x, 1) + ' %')}${row('Deuda / patrimonio', f.deudaPatrimonio, (x) => fmt.n(x, 2))}
        ${row('Dividendo (rinde)', f.divYield, (x) => fmt.n(x, 2) + ' %')}${row('Beta', f.beta, (x) => fmt.n(x, 2))}
        ${row('Rango 52 semanas', f.lo52 != null ? 1 : null, () => `${fmt.usd(f.lo52)} – ${fmt.usd(f.hi52)}`)}${row('Capitalización', f.mktCap, (x) => fmt.usd(x / 1000, false) + ' MM')}
      </table>
      ${reco ? `<div class="gap"></div><div class="small mut">Analistas (${esc(reco.period)})</div>${stackBar([{ l: 'Compra fuerte', v: reco.strongBuy, color: '#2f7a55', txt: reco.strongBuy }, { l: 'Compra', v: reco.buy, color: '#9fd0b0', txt: reco.buy }, { l: 'Mantener', v: reco.hold, color: '#e9cf73', txt: reco.hold }, { l: 'Venta', v: reco.sell, color: '#f2a6a0', txt: reco.sell }, { l: 'Venta fuerte', v: reco.strongSell, color: '#b4475f', txt: reco.strongSell }])}` : ''}
      <div class="tiny mut" style="margin-top:6px">Fuente: Finnhub (datos básicos gratuitos). No es una recomendación.</div></div>` : fundT ? `<div class="card small mut">${state.config.finnhubKey ? 'Cargando datos de la empresa…' : 'Con una API key de Finnhub (Ajustes) se muestran balances y opinión de analistas.'}</div>` : ''}
    ${p.ops.length ? `<div class="card"><h3>Operaciones</h3><ul class="list">${p.ops.slice().reverse().map((o) => `<li class="li" data-op="${o.id}"><div class="grow"><div class="t">${L[o.tipo]}${o.ahorro ? ' <span class="badge">ahorro</span>' : ''}</div><div class="d">${D.fmt(o.fecha)}${['dividendo', 'renta', 'amortizacion'].includes(o.tipo) ? '' : ` · ${fmt.n(o.cantidad, 6)} × ${fmt.money(o.precio, o.moneda)}`}</div></div><div class="amt money ${['venta', 'rescate', 'dividendo', 'renta', 'amortizacion'].includes(o.tipo) ? 'pos' : ''}">${fmt.money(num(o.cantidad) * num(o.precio), o.moneda)}</div></li>`).join('')}</ul></div>` : ''}`;
  el.onclick = (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'back') return ctx.go('inversiones', {}, false);
    if (a === 'edit') return formActivo(A);
    if (a === 'op') return formOperacion(A);
    if (a === 'fund') return refreshFundamentals(fundT, { force: true }).then(() => ctx.render()).catch((err) => toast(err.message));
    const o = e.target.closest('[data-op]'); if (o) formOperacion(A, byId('operaciones', o.dataset.op));
  };
}
const row = (l, v, f) => (v == null || !isFinite(v) ? '' : `<tr><td>${l}</td><td class="r">${f(v)}</td></tr>`);
