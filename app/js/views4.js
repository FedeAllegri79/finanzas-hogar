// Vista: Importar resúmenes y comprobantes (PDF o foto). Todo se procesa en el teléfono.
import { ctx } from './ctx.js';
import { P } from './store.js';
import { esc, fmt, D } from './util.js';
import { toast } from './ui.js';
import { O, catName } from './forms.js';
import { textoPDF, textoImagen } from './importar/extraer.js';
import { parsear } from './importar/parse.js';
import { construirPlan, aplicarPlan, faltantesMes } from './importar/plan.js';
import { descargarCalendario } from './calendario.js';

let plan = null, procesando = null;

async function leerArchivos(files) {
  const docs = [];
  for (const [i, f] of [...files].entries()) {
    procesando = `Leyendo ${i + 1} de ${files.length}: ${f.name}`;
    ctx.render();
    try {
      const esPDF = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
      const paginas = esPDF
        ? await textoPDF(new Uint8Array(await f.arrayBuffer()))
        : await textoImagen(f, { progreso: (m) => { if (m.status === 'recognizing text') { procesando = `Leyendo imagen ${i + 1} de ${files.length}… ${Math.round(m.progress * 100)} %`; ctx.render(); } else if (/loading/.test(m.status)) { procesando = 'Preparando el lector de imágenes (solo la primera vez)…'; ctx.render(); } } });
      docs.push(parsear(paginas, f.name, D.today()));
    } catch (e) {
      console.error(e);
      docs.push({ tipo: 'desconocido', archivo: f.name, error: e.message });
    }
  }
  procesando = null;
  plan = construirPlan(docs);
  ctx.render();
}

const ESTADO_CLASE = { nuevo: 'ok', 'nuevo + crea fijo': 'ok', 'nuevo (fijo existente)': 'ok', 'completa fijo': 'ok', 'crea fijo mensual': 'ok', actualiza: 'w', 'ya importado': '', 'ya cargado a mano': 'w' };
let ultimo = null; // resultado de la última importación (para mostrarlo al volver)
const sel = (data, f, opts, val, w = '') => `<select ${data} data-f="${f}" style="${w}max-width:100%;min-width:0;border:1px solid var(--line);border-radius:8px;padding:6px;background:var(--card2)">${opts.map(([v, l]) => `<option value="${v}" ${String(val) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
const inp = (data, f, val, w, mode = 'decimal') => `<input ${data} data-f="${f}" inputmode="${mode}" value="${esc(String(val ?? ''))}" style="width:${w};border:1px solid var(--line);border-radius:8px;padding:6px;background:var(--card2)${mode === 'decimal' || mode === 'numeric' ? ';text-align:right' : ''}">`;
function faltantesHtml() {
  const ym = D.thisMonth();
  const f = faltantesMes(ym);
  if (!f.length) return `<div class="card"><h3>${esc(D.monthLabel(ym))}</h3><div class="small">✓ No falta ningún comprobante de fijos ni pago de tarjeta.</div></div>`;
  return `<div class="card"><h3>Faltan en ${esc(D.monthLabel(ym))} (${f.length})</h3><ul class="list">${f.map((x) => `<li class="li"><div class="grow"><div class="t">${esc(x.titulo)}</div><div class="d">${esc(x.detalle)}</div></div><div class="amt money">${fmt.money(x.monto, x.moneda)}</div></li>`).join('')}</ul>
    <div class="note">Fijos sin comprobante y tarjetas con saldo sin pagar. Subí el comprobante o la captura y se tachan solos.</div></div>`;
}
const catOpts = (clase, sel) => ['fijo', 'variable'].map((t) => `<optgroup label="${t === 'fijo' ? 'Fijos' : 'Variables'}">${O.cats(t).map((o) => `<option value="${o.v}" ${o.v === sel ? 'selected' : ''}>${esc(o.l)}</option>`).join('')}</optgroup>`).join('');

export function vImportar(el) {
  if (procesando) { el.innerHTML = `<div class="card center" style="padding:30px"><div class="sync-dot syncing" style="width:14px;height:14px"></div><div style="margin-top:12px">${esc(procesando)}</div><div class="small mut" style="margin-top:6px">Se procesa en el teléfono. No se envía a ningún lado.</div></div>`; return; }
  if (!plan) {
    el.innerHTML = `<div class="row" style="margin:4px 0"><button class="linkbtn" data-back>‹ Volver</button></div>
      <div class="card"><h3>Importar resúmenes y comprobantes</h3>
        <div class="small">Elegí uno o varios archivos <b>PDF</b> o <b>fotos/capturas</b>:</div>
        <ul class="small mut" style="margin:8px 0 10px;padding-left:18px">
          <li>Resúmenes de tarjeta Visa y Mastercard (Galicia)</li>
          <li>Capturas de <b>Detalle</b> de la app Galicia: pagos de tarjeta (varios por resumen) y transferencias que te hacen</li>
          <li>Comprobantes de servicios, transferencias y compra/venta de dólares (Galicia)</li>
          <li>Mercado Pago › Créditos: el <b>Detalle del pago</b> (todas las cuotas del mes) y el comprobante de pago</li>
          <li>Tasas municipales pagadas</li></ul>
        <label class="btn" style="text-align:center">Elegir archivos<input type="file" id="files" accept="application/pdf,image/*" multiple hidden></label>
        <div class="note">Antes de guardar vas a ver todo lo detectado para revisarlo. Lo que corrijas (categoría, de quién) se recuerda para la próxima vez.</div></div>
      ${ultimo ? `<div class="callout">✓ ${esc(ultimo)} <button class="linkbtn" data-act="movs">Ver movimientos</button></div>` : ''}
      ${faltantesHtml()}
      <button class="btn ghost" data-act="ics">Vencimientos al calendario del iPhone</button>`;
    el.querySelector('[data-back]').onclick = () => { ultimo = null; ctx.back(); };
    el.querySelector('[data-act="ics"]').onclick = () => descargarCalendario();
    const vm = el.querySelector('[data-act="movs"]'); if (vm) vm.onclick = () => { ultimo = null; ctx.go('movimientos'); };
    el.querySelector('#files').onchange = (e) => e.target.files.length && leerArchivos(e.target.files);
    return;
  }
  const total = plan.reduce((a, g) => a + g.items.filter((i) => i.incluir).length, 0);
  el.innerHTML = `<div class="row" style="margin:4px 0"><button class="linkbtn" data-act="cancel">‹ Cancelar</button></div>
    ${plan.map((g, gi) => `<div class="card"><h3>${esc(g.titulo)}</h3>
      ${g.avisos.map((a) => `<div class="callout">⚠ ${esc(a)}</div>`).join('')}
      ${g.items.map((it, ii) => itemHtml(it, gi, ii)).join('') || `<div class="small mut">${esc(g.doc.error || '')}</div>`}
    </div>`).join('')}
    <button class="btn" data-act="ok" ${total ? '' : 'disabled'}>Guardar ${total} cambio${total === 1 ? '' : 's'}</button>
    <div class="note">“Ya importado” y “ya cargado a mano” vienen destildados para no duplicar.</div>`;
  el.onchange = (e) => {
    const t = e.target, it = t.dataset.g != null ? plan[t.dataset.g].items[t.dataset.i] : null;
    if (!it) return;
    if (t.dataset.f === 'incluir') it.incluir = t.checked;
    else if (t.dataset.f === 'monto') it.monto = Number(String(t.value).replace(/\./g, '').replace(',', '.')) || it.monto;
    else if (t.dataset.f === 'cuotas') { it.cuotas = Math.max(1, Math.round(Number(t.value)) || 1); if (it.cuota) it.monto = Math.round(it.cuota * it.cuotas * 100) / 100; it.incluir = it.estado !== 'ya importado' && it.monto != null; }
    else it[t.dataset.f] = t.value;
    if (t.dataset.f === 'categoriaId') it.clase = t.value.startsWith('cat_fijo') ? 'fijo' : 'variable';
    ctx.render();
  };
  el.onclick = (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'cancel') { plan = null; return ctx.render(); }
    if (a === 'ok') { const n = aplicarPlan(plan); plan = null; ultimo = `${n} cambio${n === 1 ? '' : 's'} guardado${n === 1 ? '' : 's'}.`; toast(ultimo); return ctx.render(); }
  };
}
function itemHtml(it, gi, ii) {
  const data = `data-g="${gi}" data-i="${ii}"`;
  const editable = it.tipo === 'consumo' || it.tipo === 'comprobante';
  const monto = it.moneda === 'USD' ? fmt.usd(it.monto) : fmt.ars(it.monto, true);
  return `<div style="border-top:1px solid var(--line);padding:10px 0">
    <label class="row"><input type="checkbox" ${data} data-f="incluir" ${it.incluir ? 'checked' : ''} style="width:20px;height:20px">
      <div class="grow"><div style="font-weight:600">${esc(it.titulo)} <span class="badge ${ESTADO_CLASE[it.estado] ?? ''}">${esc(it.estado)}</span></div>
      <div class="small mut">${esc(it.detalle || '')}</div></div>
      <div class="right money" style="font-weight:650">${monto}${it.montoUSD ? `<div class="small">+ ${fmt.usd(it.montoUSD)}</div>` : ''}</div></label>
    ${it.dudoso ? `<div class="small warn" style="margin:4px 0 0 30px">${esc(it.dudoso)}</div>` : ''}
    ${it.incluir ? extrasHtml(it, data) : ''}
    ${editable && it.incluir ? `<div class="row" style="gap:6px;margin:8px 0 0 30px;flex-wrap:wrap">
      <select ${data} data-f="categoriaId" style="flex:1;min-width:150px;border:1px solid var(--line);border-radius:8px;padding:6px;background:var(--card2)">${catOpts(it.clase, it.categoriaId)}</select>
      <select ${data} data-f="deQuien" style="border:1px solid var(--line);border-radius:8px;padding:6px;background:var(--card2)">${['fede', 'april', 'compartido'].map((q) => `<option value="${q}" ${it.deQuien === q ? 'selected' : ''}>${esc(P(q))}</option>`).join('')}</select>
      ${it.tipo === 'comprobante' ? `<select ${data} data-f="pago" style="border:1px solid var(--line);border-radius:8px;padding:6px;background:var(--card2)">${['fede', 'april', 'comun'].map((q) => `<option value="${q}" ${it.pago === q ? 'selected' : ''}>pagó ${esc(P(q))}</option>`).join('')}</select>
        <input ${data} data-f="monto" inputmode="decimal" value="${esc(String(it.monto ?? '').replace('.', ','))}" style="width:110px;border:1px solid var(--line);border-radius:8px;padding:6px;background:var(--card2);text-align:right">` : ''}
    </div>` : ''}
  </div>`;
}

/** Controles propios de cada tipo de documento nuevo. */
function extrasHtml(it, data) {
  const fila = (html) => `<div class="row" style="gap:6px;margin:8px 0 0 30px;flex-wrap:wrap">${html}</div>`;
  if (it.tipo === 'pagoTarjeta') return fila(`<span class="small mut">Importe</span>${inp(data, 'monto', String(it.monto ?? '').replace('.', ','), '120px')}`) + fila(`<span class="small mut">Resumen que vence</span>${sel(data, 'ym', it.meses.map((m) => [m, D.monthLabel(m)]), it.ym)}`);
  if (it.tipo === 'recibida') return fila(sel(data, 'destino', [['pareja', `${P(it.de)} me paga su parte`], ['ingreso', 'Ingreso']], it.destino, 'flex:1;'));
  if (it.tipo === 'dolares') return fila(sel(data, 'destino', it.operacion === 'compra' ? [['ahorro', 'Es ahorro'], ['tarjeta', 'No es ahorro: para pagar la tarjeta en USD']] : [['ahorro', 'Sale del ahorro'], ['nada', 'No es ahorro']], it.destino, 'flex:1;')
    + (it.destino === 'ahorro' ? sel(data, 'deQuien', ['fede', 'april', 'compartido'].map((q) => [q, P(q)]), it.deQuien) : ''));
  if (it.tipo === 'mcCompra') return fila(`${inp(data, 'desc', it.desc, '100%', 'text')}`)
    + fila(`<span class="small mut">Cuotas</span>${inp(data, 'cuotas', it.cuotas || '', '56px', 'numeric')}
      <select ${data} data-f="categoriaId" style="flex:1;min-width:150px;border:1px solid var(--line);border-radius:8px;padding:6px;background:var(--card2)">${catOpts('variable', it.categoriaId)}</select>
      ${sel(data, 'deQuien', ['fede', 'april', 'compartido'].map((q) => [q, P(q)]), it.deQuien)}`);
  return '';
}
