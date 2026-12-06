// Arranque, navegación y estructura general.
import { load, onChange, state, live } from './store.js';
import { ctx } from './ctx.js';
import { D, esc } from './util.js';
import { svg } from './ui.js';
import { refreshFx } from './fx.js';
import { startAutoSync, onSyncStatus, syncStatus } from './sync.js';
import { vResumen, vMovimientos, vTarjetas } from './views1.js';
import { vInversiones } from './views2.js';
import * as V3 from './views3.js';
import { vImportar } from './views4.js';
import { vConsultorio } from './consultorio/vista.js';
import { formMov, formTarjeta, formPrestamo, formAhorro, formMeta, formViaje, formAuto, formRecurrente, formCategoria, formActivo, formTransf } from './forms.js';

window.APP_VERSION = '1.6.1';

const VIEWS = {
  resumen: { t: 'Resumen', f: vResumen, mes: true, tab: 'resumen' },
  movimientos: { t: 'Movimientos', f: vMovimientos, mes: true, tab: 'movimientos' },
  tarjetas: { t: 'Tarjetas', f: vTarjetas, tab: 'tarjetas' },
  inversiones: { t: 'Inversiones', f: vInversiones, tab: 'inversiones' },
  mas: { t: 'Más', f: V3.vMas, tab: 'mas' },
  division: { t: 'División', f: V3.vDivision, mes: true, tab: 'mas' },
  prestamos: { t: 'Préstamos', f: V3.vPrestamos, tab: 'mas' },
  ahorros: { t: 'Ahorros', f: V3.vAhorros, tab: 'mas' },
  metas: { t: 'Metas', f: V3.vMetas, tab: 'mas' },
  viajes: { t: 'Viajes', f: V3.vViajes, tab: 'mas' },
  auto: { t: 'Auto', f: V3.vAuto, mes: true, tab: 'mas' },
  inflacion: { t: 'Inflación y economía', f: V3.vInflacion, tab: 'mas' },
  recurrentes: { t: 'Fijos mensuales', f: V3.vRecurrentes, tab: 'mas' },
  categorias: { t: 'Categorías', f: V3.vCategorias, mes: true, tab: 'mas' },
  ajustes: { t: 'Ajustes', f: V3.vAjustes, tab: 'mas' },
  importar: { t: 'Importar', f: vImportar, tab: 'movimientos' },
  consultorio: { t: 'Consultorio', f: vConsultorio, mes: true, tab: 'mas' },
};
const TABS = [['resumen', 'Resumen', 'resumen'], ['movimientos', 'Movimientos', 'movs'], ['tarjetas', 'Tarjetas', 'tarjetas'], ['inversiones', 'Inversiones', 'inversiones'], ['mas', 'Más', 'mas']];

// Qué crea el botón "+" según la pantalla
function fab() {
  const v = ctx.view, p = ctx.params;
  if (v === 'tarjetas') return p.id ? formMov({}, { medio: 'tarjeta', tarjetaId: p.id }) : live('tarjetas').length ? formMov({}, { medio: 'tarjeta', tarjetaId: live('tarjetas')[0].id }) : formTarjeta();
  if (v === 'inversiones') return formActivo();
  if (v === 'prestamos') return formPrestamo();
  if (v === 'ahorros') return formAhorro();
  if (v === 'metas') return formMeta();
  if (v === 'viajes') return p.id ? import('./forms.js').then((f) => f.formViajeItem(state.viajes.find((x) => x.id === p.id))) : formViaje();
  if (v === 'auto') return formAuto();
  if (v === 'recurrentes') return formRecurrente();
  if (v === 'categorias') return formCategoria({ tipo: p.tipo || 'variable' });
  if (v === 'division') return formTransf();
  const hoy = ctx.mes === D.thisMonth() ? D.today() : D.dateIn(ctx.mes, 1);
  return formMov({}, { fecha: hoy });
}

function shell() {
  document.body.innerHTML = `
    <header class="top"><div class="row1"><h1 id="title"></h1><span class="sync-dot" id="sdot" title="Sincronización"></span></div>
      <div class="monthbar" id="mbar"><button class="iconbtn" data-m="-1" aria-label="Mes anterior">${svg('left')}</button><div class="m" id="mlabel"></div><button class="iconbtn" data-m="1" aria-label="Mes siguiente">${svg('right')}</button></div></header>
    <main id="main"></main>
    <button class="fab" id="fab" aria-label="Agregar">${svg('plus')}</button>
    <nav class="tabs">${TABS.map(([id, l, ic]) => `<button data-tab="${id}">${svg(ic)}<span>${l}</span></button>`).join('')}</nav>`;
  document.querySelector('nav.tabs').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) { ctx.stack = []; ctx.go(b.dataset.tab, {}, false); } };
  document.getElementById('mbar').onclick = (e) => { const b = e.target.closest('[data-m]'); if (b) { ctx.mes = D.addMonths(ctx.mes, Number(b.dataset.m)); render(); } };
  document.getElementById('mlabel').onclick = () => { ctx.mes = D.thisMonth(); render(); };
  document.getElementById('fab').onclick = fab;
  onSyncStatus(paintSync);
}
function paintSync() { const d = document.getElementById('sdot'); if (d) d.className = 'sync-dot ' + (syncStatus.state || ''); }

function render() {
  const V = VIEWS[ctx.view] || VIEWS.resumen;
  document.getElementById('title').textContent = V.t;
  document.getElementById('mbar').style.display = V.mes ? '' : 'none';
  document.getElementById('mlabel').innerHTML = `${esc(D.monthLabel(ctx.mes))}${ctx.mes !== D.thisMonth() ? ' <span class="tiny mut">· volver a hoy</span>' : ''}`;
  document.querySelectorAll('nav.tabs [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === V.tab));
  document.getElementById('fab').style.display = ['mas', 'ajustes', 'inflacion', 'importar', 'consultorio'].includes(ctx.view) ? 'none' : '';
  const main = document.getElementById('main');
  try { V.f(main); } catch (e) { console.error(e); main.innerHTML = `<div class="card"><b>Algo falló al mostrar esta pantalla.</b><div class="small mut">${esc(e.message)}</div></div>`; }
  paintSync();
}
ctx.render = render;

window.applyTheme = () => {
  const t = localStorage.getItem('fin.theme') || 'auto';
  if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t);
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0d0e12' : '#f4f5f8');
};

// iOS ignora user-scalable=no: se bloquea el pellizco y el doble toque a mano
function sinZoom() {
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) { document.addEventListener(ev, (e) => e.preventDefault(), { passive: false }); window.addEventListener(ev, (e) => e.preventDefault(), { passive: false }); }
  document.addEventListener('touchstart', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  let ultimo = 0;
  document.addEventListener('touchend', (e) => { const t = Date.now(); if (t - ultimo < 300 && !e.target.closest('input,select,textarea')) e.preventDefault(); ultimo = t; }, { passive: false });
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
}

async function init() {
  sinZoom();
  window.applyTheme();
  shell();
  await load();
  render();
  let t; onChange(() => { clearTimeout(t); t = setTimeout(render, 60); });
  refreshFx().then(render);
  startAutoSync();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    // Si llega una versión nueva mientras la app está abierta, se recarga sola una vez
    const habia = !!navigator.serviceWorker.controller;
    let recargado = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (habia && !recargado) { recargado = true; location.reload(); } });
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {});
  }
  import('./economia.js').then((E) => E.refrescarIndicadores()).catch(() => {});
}
init();
