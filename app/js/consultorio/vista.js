// Pantalla "Consultorio" (April): cobros de pacientes con su comprobante, datos para facturar y reporte del mes.
import { ctx } from '../ctx.js';
import { D, esc, fmt, num, uid } from '../util.js';
import { toast, openForm, openSheet, barChart } from '../ui.js';
import { syncCfg } from '../sync.js';
import { P } from '../store.js';
import { textoPDF, textoImagen, canvasPDF } from '../importar/extraer.js';
import * as K from './datos.js';
import { leerCobro } from './leer.js';
import { pdfMes, csvMes, entregar } from './reporte.js';

let cargado = false, propuesta = null, procesando = null;
K.alCambiar(() => { if (ctx.view === 'consultorio') ctx.render(); });
const largo = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const fechaC = (iso) => (iso ? D.fmt(iso) : '—');
const inputCss = 'border:1px solid var(--line);border-radius:8px;padding:6px;background:var(--card2)';

export function vConsultorio(el) {
  if (!K.consCfg.activo) return vActivar(el);
  if (!cargado) { cargado = true; K.cargar().then(() => { K.sumarAlHogar(); ctx.render(); K.sincronizar().then(() => ctx.render()); }); }
  if (procesando) { el.innerHTML = `<div class="card center" style="padding:30px"><div class="sync-dot syncing" style="width:14px;height:14px"></div><div style="margin-top:12px">${esc(procesando)}</div></div>`; return; }
  if (propuesta) return vRevisar(el);
  const sub = ctx.params.sub;
  if (sub === 'pacientes') return vPacientes(el);
  if (sub === 'factura') return vFactura(el, ctx.params.pid);
  return vMes(el);
}

/* ---------- Activar (primera vez en el teléfono de April) ---------- */
function vActivar(el) {
  el.innerHTML = `<div class="card"><h3>Consultorio</h3>
    <div class="small">Para registrar los cobros de pacientes con su comprobante y armar a fin de mes todo lo necesario para facturar.</div>
    <ul class="small mut" style="padding-left:18px;margin:8px 0">
      <li>Es un espacio <b>aparte</b>, con contraseña propia: desde el otro teléfono no se ve.</li>
      <li>Al hogar solo pasa el total cobrado de cada mes, como ingreso de ${esc(ctxNombre())}.</li>
      <li>No se guarda nada clínico: nombre, documento para la factura, cobros y comprobantes.</li></ul>
    ${syncCfg.token ? '' : '<div class="callout">Este teléfono todavía no sincroniza (Ajustes). El consultorio va a quedar solo acá hasta que lo conectes.</div>'}
    <div class="fgroup"><label class="small mut">Contraseña del consultorio (mínimo 10 caracteres)</label><input id="p1" type="password" autocomplete="new-password" style="${inputCss};width:100%">
    <label class="small mut" style="margin-top:8px;display:block">Repetila</label><input id="p2" type="password" autocomplete="new-password" style="${inputCss};width:100%"></div>
    <div class="note">Si ya lo activaste en otro teléfono, poné la misma contraseña y se bajan tus datos. Si la perdés, los datos del consultorio no se pueden recuperar.</div>
    <button class="btn" id="act">Activar consultorio</button></div>`;
  el.querySelector('#act').onclick = async () => {
    const a = el.querySelector('#p1').value, b = el.querySelector('#p2').value;
    if (a.length < 10) return toast('Mínimo 10 caracteres');
    if (a !== b) return toast('Las contraseñas no coinciden');
    try {
      const r = await K.probarPass(a);
      K.activar(a); cargado = false;
      toast(r === 'existe' ? 'Contraseña correcta: bajando tus datos…' : 'Consultorio activado');
      ctx.render();
    } catch (e) { toast(e.message, 3500); }
  };
}
const ctxNombre = () => P('april');

/* ---------- Mes ---------- */
function vMes(el) {
  const ym = ctx.mes, R = K.resumenMes(ym);
  const sinPac = R.filas.find((f) => !f.p);
  el.innerHTML = `
    <div class="card hero"><div class="lbl">Cobrado para facturar · ${esc(D.monthLabel(ym))}</div>
      <div class="big money">${fmt.ars(R.total)}</div>
      <div class="lbl">${R.filas.length} paciente${R.filas.length === 1 ? '' : 's'} · facturadas ${R.facturadas} de ${R.filas.length}</div>
      <label class="btn" style="text-align:center;margin-top:12px">Cargar comprobantes<input type="file" id="files" accept="application/pdf,image/*" multiple hidden></label>
      <div class="row" style="gap:8px"><button class="btn ghost sm" data-act="mano">Cobro a mano</button><button class="btn ghost sm" data-act="pac">Pacientes</button></div></div>
    ${sinPac ? '<div class="callout">Hay cobros sin paciente asignado: tocá la fila para asignarlos.</div>' : ''}
    <div class="card"><h3>Para facturar</h3><ul class="list">${R.filas.map((f) => `<li class="li" data-pid="${f.pid}"><div class="grow"><div class="t">${esc(f.p?.nombre || 'Sin paciente')}</div>
      <div class="d">${f.cobros.length} cobro${f.cobros.length === 1 ? '' : 's'} · ${f.p?.cuitFactura ? 'doc. ' + esc(f.p.cuitFactura) : '<span class="warn">falta documento</span>'}</div></div>
      <div class="amt money">${fmt.ars(f.total)}<div class="d">${f.fac ? `<span class="badge ok">facturada</span>` : '<span class="badge">pendiente</span>'}</div></div></li>`).join('') || '<div class="empty small">Todavía no hay cobros este mes.</div>'}</ul></div>
    ${graficoAnual(ym)}
    ${R.filas.length ? `<div class="card"><h3>Reporte del mes</h3><div class="small">Resumen por paciente y todos los comprobantes, para facturar o guardar.</div>
      <div class="row" style="gap:8px;margin-top:10px"><button class="btn sm" data-act="pdf">PDF con comprobantes</button><button class="btn ghost sm" data-act="csv">Planilla (CSV)</button></div></div>` : ''}
    <div class="card"><h3>Ajustes del consultorio</h3>
      <div class="row small" style="gap:6px;flex-wrap:wrap"><span class="grow">Punto de venta</span><input id="pv" inputmode="numeric" value="${esc(K.cs.config.puntoVenta || '')}" style="${inputCss};width:90px;text-align:right"></div>
      <div class="small mut" style="margin-top:8px">Detalle de la factura</div><input id="desc" value="${esc(K.cs.config.descripcion || '')}" style="${inputCss};width:100%">
      <label class="row small" style="margin-top:10px"><input type="checkbox" id="hogar" ${K.cs.config.sumarAlHogar ? 'checked' : ''}> <span>Sumar el total del mes como ingreso de ${esc(ctxNombre())} en el hogar</span></label>
      <div class="tiny mut" style="margin-top:8px">${K.estadoSync.estado === 'error' ? 'Sincronización: ' + esc(K.estadoSync.error) : K.estadoSync.estado === 'ok' ? 'Sincronizado y cifrado ✓' : syncCfg.token ? 'Sincronizando…' : 'Solo en este teléfono'}</div>
      <button class="linkbtn small" data-act="salir" style="margin-top:6px">Cerrar el consultorio en este teléfono</button></div>`;
  el.querySelector('#files').onchange = (e) => e.target.files.length && leer([...e.target.files]);
  el.querySelector('#pv').onchange = (e) => K.setCfg({ puntoVenta: e.target.value.replace(/\D/g, '') });
  el.querySelector('#desc').onchange = (e) => K.setCfg({ descripcion: e.target.value.trim() });
  el.querySelector('#hogar').onchange = (e) => K.setCfg({ sumarAlHogar: e.target.checked });
  el.onclick = async (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'mano') return formCobro({ fecha: D.today(), mes: ym });
    if (a === 'pac') return ctx.go('consultorio', { sub: 'pacientes' });
    if (a === 'csv') return entregar(csvMes(ym));
    if (a === 'pdf') { toast('Armando el PDF…'); try { await entregar(await pdfMes(ym)); } catch (err) { toast(err.message, 3500); } return; }
    if (a === 'salir') { if (confirm('¿Cerrar el consultorio en este teléfono? Los datos quedan en la nube cifrados; para volver a verlos hace falta la contraseña.')) { K.desactivar(); cargado = false; ctx.render(); } return; }
    const li = e.target.closest('[data-pid]'); if (li) ctx.go('consultorio', { sub: 'factura', pid: li.dataset.pid });
  };
}

/** Cobrado por mes (12 meses) y total de los últimos 12, que es lo que mira la recategorización del monotributo. */
function graficoAnual(ym) {
  const meses = D.range(D.addMonths(ym, -11), ym);
  const tot = meses.map((m) => K.vivos('cobros').filter((c) => D.ym(c.fecha) === m).reduce((a, c) => a + num(c.monto), 0));
  if (tot.filter((x) => x > 0).length < 1) return '';
  const pac = meses.map((m) => new Set(K.vivos('cobros').filter((c) => D.ym(c.fecha) === m).map((c) => c.pacienteId)).size);
  return `<div class="card"><h3>Cobrado por mes</h3>${barChart({ labels: meses.map((m) => D.monthLabel(m, true).slice(0, 3)), series: [{ color: 'var(--c-consultorio)', values: tot }] })}
    <div class="kpis" style="margin-top:8px"><div class="kpi"><div class="l">Últimos 12 meses</div><div class="v money">${fmt.ars(tot.reduce((a, x) => a + x, 0))}</div><div class="s">ingresos brutos</div></div>
    <div class="kpi"><div class="l">Pacientes este mes</div><div class="v">${pac[pac.length - 1]}</div><div class="s">promedio ${fmt.n(pac.reduce((a, x) => a + x, 0) / Math.max(1, pac.filter((x) => x).length), 0)}</div></div></div>
    <div class="note">Para la recategorización del monotributo se miran los ingresos de los últimos 12 meses.</div></div>`;
}

/* ---------- Leer comprobantes ---------- */
async function leer(files) {
  const items = [];
  for (const [i, f] of files.entries()) {
    procesando = `Leyendo ${i + 1} de ${files.length}…`; ctx.render();
    try {
      const esPDF = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
      let paginas, img;
      if (esPDF) {
        const buf = new Uint8Array(await f.arrayBuffer());
        paginas = await textoPDF(buf.slice());
        img = await K.aJpeg(await canvasPDF(buf.slice()));
      } else {
        paginas = await textoImagen(f, { progreso: (m) => { if (m.status === 'recognizing text') { procesando = `Leyendo imagen ${i + 1} de ${files.length}… ${Math.round(m.progress * 100)} %`; ctx.render(); } } });
        img = await K.aJpeg(f);
      }
      const c = leerCobro(paginas) || { banco: '', fecha: D.today(), monto: null, pagador: '', pagadorDoc: '' };
      items.push(proponer(c, img, f.name));
    } catch (e) { console.error(e); items.push({ ...proponer({ fecha: D.today() }, null, f.name), error: e.message }); }
  }
  procesando = null; propuesta = items; ctx.render();
}
function proponer(c, img, archivo) {
  const dk = K.docKey(c.pagadorDoc);
  const pac = dk && K.vivos('pacientes').find((p) => (p.pagadores || []).some((x) => K.docKey(x.doc) === dk));
  const dup = K.vivos('cobros').find((x) => (c.ref && x.ref === c.ref) || (x.fecha === c.fecha && num(x.monto) === num(c.monto) && dk && K.docKey(x.pagadorDoc) === dk));
  return { ...c, id: uid(), img, archivo, incluir: !dup && c.monto != null, dup: !!dup, pacienteId: pac?.id || (dk ? 'nuevo' : ''), mes: D.ym(c.fecha || D.today()), leido: c.monto != null };
}
function vRevisar(el) {
  const pacs = K.vivos('pacientes').sort((a, b) => a.nombre.localeCompare(b.nombre));
  const n = propuesta.filter((x) => x.incluir).length;
  el.innerHTML = `<div class="row" style="margin:4px 0"><button class="linkbtn" data-act="cancel">‹ Cancelar</button></div>
    ${propuesta.map((x, i) => `<div class="card">
      <label class="row"><input type="checkbox" data-i="${i}" data-f="incluir" ${x.incluir ? 'checked' : ''} style="width:20px;height:20px">
        <div class="grow"><b>${esc(x.pagador || 'No pude leer el comprobante')}</b> ${x.dup ? '<span class="badge">ya cargado</span>' : ''}
        <div class="small mut">${esc(x.banco || x.archivo)}${x.pagadorDoc ? ' · doc. ' + esc(x.pagadorDoc) : ''}${x.referencia && !/^varios$/i.test(x.referencia) ? ' · “' + esc(x.referencia) + '”' : ''}</div></div>
        ${x.img ? `<img src="${x.img}" style="width:44px;height:60px;object-fit:cover;border-radius:6px">` : ''}</label>
      ${x.incluir ? `<div class="row" style="gap:6px;margin:8px 0 0 30px;flex-wrap:wrap">
        <input data-i="${i}" data-f="fecha" type="date" value="${esc(x.fecha || '')}" style="${inputCss}">
        <input data-i="${i}" data-f="monto" inputmode="decimal" value="${esc(String(x.monto ?? '').replace('.', ','))}" placeholder="Monto" style="${inputCss};width:110px;text-align:right">
        <select data-i="${i}" data-f="pacienteId" style="${inputCss};flex:1;min-width:160px">
          <option value="">Elegir paciente…</option>${x.pagador ? `<option value="nuevo" ${x.pacienteId === 'nuevo' ? 'selected' : ''}>+ Nuevo: ${esc(x.pagador)}</option>` : ''}
          ${pacs.map((p) => `<option value="${p.id}" ${x.pacienteId === p.id ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}</select>
        <select data-i="${i}" data-f="mes" style="${inputCss}">${[-1, 0, 1].map((d) => D.addMonths(D.ym(x.fecha || D.today()), d)).map((m) => `<option value="${m}" ${x.mes === m ? 'selected' : ''}>factura ${esc(D.monthLabel(m, true))}</option>`).join('')}</select>
      </div>${x.pacienteId === 'nuevo' ? `<div class="tiny mut" style="margin:6px 0 0 30px">Se crea la paciente/el paciente con este nombre; si es un menor, después cambiá el nombre y dejá a ${esc(x.pagador)} como quien paga.</div>` : ''}` : ''}
    </div>`).join('')}
    <button class="btn" data-act="ok" ${n ? '' : 'disabled'}>Guardar ${n} cobro${n === 1 ? '' : 's'}</button>
    <div class="note">La próxima vez que pague la misma persona, se asigna sola a su paciente.</div>`;
  el.onchange = (e) => {
    const t = e.target, x = propuesta[t.dataset.i]; if (!x) return;
    if (t.dataset.f === 'incluir') x.incluir = t.checked;
    else if (t.dataset.f === 'monto') x.monto = Number(t.value.replace(/\./g, '').replace(',', '.')) || null;
    else if (t.dataset.f === 'fecha') { x.fecha = t.value; x.mes = D.ym(t.value); }
    else x[t.dataset.f] = t.value;
    ctx.render();
  };
  el.onclick = async (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'cancel') { propuesta = null; return ctx.render(); }
    if (a !== 'ok') return;
    const lista = propuesta.filter((x) => x.incluir);
    if (lista.some((x) => !x.monto || !x.fecha)) return toast('Falta fecha o monto en algún cobro');
    for (const x of lista) {
      let pid = x.pacienteId;
      if (pid === 'nuevo') {
        const ya = K.vivos('pacientes').find((p) => (p.pagadores || []).some((q) => K.docKey(q.doc) === K.docKey(x.pagadorDoc)));
        pid = ya?.id || K.guardar('pacientes', { nombre: x.pagador, cuitFactura: String(x.pagadorDoc || '').replace(/\D/g, '').length === 11 ? x.pagadorDoc : '', pagadores: [{ nombre: x.pagador, doc: x.pagadorDoc }], activo: true }).id;
      } else if (pid && x.pagadorDoc) {
        const p = K.porId('pacientes', pid);
        if (p && !(p.pagadores || []).some((q) => K.docKey(q.doc) === K.docKey(x.pagadorDoc))) K.guardar('pacientes', { ...p, pagadores: [...(p.pagadores || []), { nombre: x.pagador, doc: x.pagadorDoc }] });
      }
      if (x.img) await K.guardarImagen(x.id, x.img);
      K.guardar('cobros', { id: x.id, fecha: x.fecha, mes: x.mes, monto: num(x.monto), pacienteId: pid || '', banco: x.banco, pagador: x.pagador, pagadorDoc: x.pagadorDoc, ref: x.ref || '', referencia: x.referencia || '', tieneComp: !!x.img, archivo: x.archivo });
    }
    toast(`${lista.length} cobro${lista.length === 1 ? '' : 's'} guardado${lista.length === 1 ? '' : 's'}`);
    propuesta = null; ctx.render();
  };
}

/* ---------- Un paciente en el mes: datos para facturar ---------- */
function vFactura(el, pid) {
  const ym = ctx.mes, R = K.resumenMes(ym), f = R.filas.find((x) => x.pid === pid);
  if (!f) { ctx.params = {}; return vMes(el); }
  const d = K.datosFactura(f, ym);
  const campo = (l, v, copiar = true) => `<div class="row" style="gap:8px;padding:7px 0;border-top:1px solid var(--line)"><div class="grow" style="min-width:0"><div class="tiny mut">${esc(l)}</div><div style="word-break:break-word">${esc(v)}</div></div>${copiar && v ? `<button class="btn ghost sm" style="width:auto;margin:0;padding:6px 10px" data-copy="${esc(v)}">Copiar</button>` : ''}</div>`;
  const num2 = (x) => new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x);
  el.innerHTML = `<div class="row" style="margin:4px 0"><button class="linkbtn" data-act="back">‹ ${esc(D.monthLabel(ym))}</button><span class="grow"></span>${f.p ? '<button class="linkbtn" data-act="editp">Editar paciente</button>' : ''}</div>
    <div class="card hero"><div class="lbl">${esc(f.p?.nombre || 'Cobros sin paciente')}</div><div class="big money">${fmt.ars(f.total)}</div>
      <div class="lbl">${f.fac ? `✓ Facturada ${esc(f.fac.numero || '')} el ${fechaC(f.fac.fecha)}` : 'Pendiente de facturar'}</div></div>
    ${f.p ? `<div class="card"><h3>Para Comprobantes en línea</h3><div>
      ${campo('Punto de venta', d.puntoVenta || '(cargalo en Ajustes)', !!d.puntoVenta)}${campo('Comprobante', d.tipo, false)}
      ${campo('Concepto', d.concepto, false)}${campo('Período desde', largo(d.desde))}${campo('Período hasta', largo(d.hasta))}
      ${campo('Condición frente al IVA', d.condicionIVA, false)}${campo('Tipo de documento', d.tipoDoc, false)}${campo('Número', d.nroDoc || 'falta: editá el paciente', !!d.nroDoc)}
      ${campo('Producto / servicio', d.detalle)}${campo('Cantidad', String(d.cantidad))}${campo('Precio unitario', num2(d.precio))}${campo('Total', num2(d.total))}</div>
      <div class="note">Verificá contra la pantalla de ARCA: el orden de los pasos puede variar.</div>
      ${f.fac ? '<button class="btn ghost" data-act="desfac">Desmarcar facturada</button>' : `<div class="row" style="gap:6px;margin-top:8px"><input id="nro" placeholder="N° de factura (opcional)" style="${inputCss};flex:1"><button class="btn sm" data-act="fac">Marcar facturada</button></div>`}</div>` : '<div class="callout">Asigná estos cobros a un paciente tocándolos.</div>'}
    <div class="card"><h3>Cobros</h3><ul class="list">${f.cobros.map((c) => `<li class="li" data-cob="${c.id}"><div class="grow"><div class="t">${fechaC(c.fecha)} · ${esc(c.banco || 'a mano')}</div><div class="d">${esc(c.pagador || '')}${c.ref ? ' · op. ' + esc(c.ref) : ''}</div></div>
      <div class="amt money">${fmt.ars(c.monto)}${c.tieneComp ? `<div class="d"><button class="linkbtn small" data-ver="${c.id}">ver comprobante</button></div>` : ''}</div></li>`).join('')}</ul></div>`;
  el.onclick = async (e) => {
    const cp = e.target.closest('[data-copy]'); if (cp) { await navigator.clipboard?.writeText(cp.dataset.copy).catch(() => {}); return toast('Copiado'); }
    const v = e.target.closest('[data-ver]'); if (v) { const src = await K.imagen(v.dataset.ver); return src ? openSheet({ title: 'Comprobante', body: `<img src="${src}" style="width:100%;border-radius:8px">` }) : toast('No encuentro la imagen'); }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'back') return ctx.go('consultorio', {}, false);
    if (a === 'editp') return formPaciente(f.p);
    if (a === 'fac') { K.guardar('facturas', { id: `${ym}_${pid}`, ym, pacienteId: pid, numero: el.querySelector('#nro').value.trim(), fecha: D.today(), monto: f.total }); return toast('Marcada como facturada'); }
    if (a === 'desfac') return K.borrar('facturas', f.fac.id);
    const c = e.target.closest('[data-cob]'); if (c) formCobro(K.porId('cobros', c.dataset.cob));
  };
}

/* ---------- Pacientes ---------- */
function vPacientes(el) {
  const ps = K.vivos('pacientes').sort((a, b) => a.nombre.localeCompare(b.nombre));
  el.innerHTML = `<div class="row" style="margin:4px 0"><button class="linkbtn" data-act="back">‹ Consultorio</button></div>
    <button class="btn" data-act="new">Nuevo paciente</button>
    <div class="card"><ul class="list">${ps.map((p) => `<li class="li" data-p="${p.id}"><div class="grow"><div class="t">${esc(p.nombre)}${p.activo === false ? ' <span class="badge">inactivo</span>' : ''}</div>
      <div class="d">${p.cuitFactura ? 'factura a ' + esc(p.cuitFactura) : '<span class="warn">sin documento para facturar</span>'} · paga ${esc((p.pagadores || []).map((x) => x.nombre).join(', ') || '—')}</div></div>
      <div class="amt money">${p.honorario ? fmt.ars(p.honorario) : ''}</div></li>`).join('') || '<div class="empty small">Se crean solos al cargar comprobantes.</div>'}</ul></div>`;
  el.onclick = (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'back') return ctx.go('consultorio', {}, false);
    if (a === 'new') return formPaciente({});
    const p = e.target.closest('[data-p]'); if (p) formPaciente(K.porId('pacientes', p.dataset.p));
  };
}
function formPaciente(p = {}) {
  return openForm({
    title: p.id ? 'Editar paciente' : 'Nuevo paciente',
    rec: p.id ? { ...p, pagTxt: (p.pagadores || []).map((x) => `${x.nombre} ${x.doc || ''}`.trim()).join('\n') } : { activo: true },
    groups: [{ fields: [
      { k: 'nombre', label: 'Nombre del paciente', required: true },
      { k: 'cuitFactura', label: 'CUIT/CUIL/DNI para la factura', hint: 'Si es menor: el del padre o la madre a quien se factura.' },
      { k: 'honorario', label: 'Honorario por sesión', type: 'money', fixedCur: 'ARS', hint: 'Opcional: sirve para calcular la cantidad de sesiones del mes.' },
      { k: 'pagTxt', label: 'Quién paga (uno por renglón: nombre y DNI/CUIT)', type: 'textarea', hint: 'Se completa solo con los comprobantes. Así se reconoce al pagador la próxima vez.' },
      { k: 'activo', label: 'Activo', type: 'switch' },
    ] }],
    onSave: (v) => {
      const pagadores = String(v.pagTxt || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const m = l.match(/^(.*?)\s*([\d.-]{7,13})$/); return m ? { nombre: m[1].trim(), doc: m[2].replace(/\D/g, '') } : { nombre: l, doc: '' }; });
      const { pagTxt, ...resto } = v;
      K.guardar('pacientes', { ...resto, honorario: num(v.honorario), cuitFactura: String(v.cuitFactura || '').replace(/[^\d]/g, ''), pagadores });
      toast('Paciente guardado');
    },
    onDelete: (r) => { if (K.vivos('cobros').some((c) => c.pacienteId === r.id)) return toast('Tiene cobros: marcalo inactivo', 3000); K.borrar('pacientes', r.id); },
  });
}
function formCobro(c = {}) {
  const pacs = K.vivos('pacientes').sort((a, b) => a.nombre.localeCompare(b.nombre));
  return openForm({
    title: c.id ? 'Editar cobro' : 'Cobro a mano',
    rec: { banco: 'Efectivo', ...c },
    groups: [{ fields: [
      { k: 'pacienteId', label: 'Paciente', type: 'select', opts: pacs.map((p) => ({ v: p.id, l: p.nombre })), required: true },
      { k: 'monto', label: 'Monto', type: 'money', fixedCur: 'ARS', required: true },
      { k: 'fecha', label: 'Fecha', type: 'date' },
      { k: 'mes', label: 'Se factura en', type: 'month' },
      { k: 'banco', label: 'Medio', type: 'select', opts: ['Efectivo', 'Cuenta DNI', 'Mercado Pago', 'Galicia', 'Otro'].map((x) => ({ v: x, l: x })), empty: false },
      { k: 'pagador', label: 'Quién pagó' },
    ] }],
    onSave: (v) => { K.guardar('cobros', { ...v, monto: num(v.monto), mes: v.mes || D.ym(v.fecha) }); toast('Cobro guardado'); },
    onDelete: (r) => K.borrar('cobros', r.id),
  });
}
