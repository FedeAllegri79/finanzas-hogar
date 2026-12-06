// Reporte del mes para facturar: PDF (resumen por paciente + todos los comprobantes) y CSV.
import { D, num } from '../util.js';
import { cs, resumenMes, datosFactura, imagen } from './datos.js';

const ars = (x) => '$ ' + new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(num(x));
const fecha = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

async function jsPDF() {
  if (!window.jspdf) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/jspdf/jspdf.umd.min.js'; s.onload = res; s.onerror = () => rej(new Error('No se pudo cargar el generador de PDF')); document.head.appendChild(s); });
  return window.jspdf.jsPDF;
}
const tamano = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => res(null); i.src = src; });

/** Arma el PDF del mes. Devuelve un File listo para compartir o descargar. */
export async function pdfMes(ym) {
  const Pdf = await jsPDF();
  const doc = new Pdf({ unit: 'mm', format: 'a4' });
  const R = resumenMes(ym), W = 210, M = 14;
  let y = M;
  const linea = (txt, size = 10, bold = false, x = M) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.text(String(txt), x, y); };
  const salto = (h) => { y += h; if (y > 282) { doc.addPage(); y = M; } };

  linea(`Consultorio · ${D.monthLabel(ym)}`, 16, true); salto(7);
  linea(`${R.filas.length} pacientes · total cobrado ${ars(R.total)} · facturadas ${R.facturadas} de ${R.filas.length}`, 10); salto(5);
  linea(`Generado el ${fecha(D.today())}`, 8); salto(8);
  for (const f of R.filas) {
    const d = datosFactura(f, ym);
    doc.setDrawColor(200); doc.line(M, y - 4, W - M, y - 4);
    linea(f.p?.nombre || 'Sin paciente asignado', 12, true); linea(ars(f.total), 12, true, W - M - 32); salto(5.5);
    linea(`Factura: ${d.tipoDoc} ${d.nroDoc || '(falta)'} · ${d.detalle} · período ${fecha(d.desde)} al ${fecha(d.hasta)}${f.fac ? ` · FACTURADA ${f.fac.numero || ''}` : ''}`, 8.5); salto(5);
    for (const c of f.cobros) { linea(`${fecha(c.fecha)}   ${ars(c.monto)}   ${c.banco || ''}   ${c.pagador || ''}${c.ref ? '   op. ' + c.ref : ''}`, 9, false, M + 4); salto(4.6); }
    salto(4);
  }
  // Comprobantes: dos por página
  const conComp = R.filas.flatMap((f) => f.cobros.filter((c) => c.tieneComp).map((c) => ({ c, f })));
  let i = 0;
  for (const { c, f } of conComp) {
    const src = await imagen(c.id);
    if (!src) continue;
    if (i % 2 === 0) { doc.addPage(); y = M; }
    const t = await tamano(src);
    const maxW = W - 2 * M, maxH = 125;
    const k = t ? Math.min(maxW / t.w, maxH / t.h) : 1;
    const w = t ? t.w * k : maxW, h = t ? t.h * k : maxH;
    linea(`${f.p?.nombre || 'Sin paciente'} · ${fecha(c.fecha)} · ${ars(c.monto)} · ${c.banco || ''}`, 9, true); y += 2;
    doc.addImage(src, 'JPEG', M, y, w, h);
    y += maxH + 8; i++;
  }
  const blob = doc.output('blob');
  return new File([blob], `Consultorio ${ym}.pdf`, { type: 'application/pdf' });
}

/** CSV (separado por ";" para que Excel en español lo abra en columnas). */
export function csvMes(ym) {
  const R = resumenMes(ym);
  const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const n = (x) => num(x).toFixed(2).replace('.', ',');
  const filas = [['Paciente', 'Doc. factura', 'Fecha cobro', 'Monto', 'Banco', 'Pagó', 'Doc. pagador', 'Operación', 'Total paciente', 'Factura'].map(q).join(';')];
  for (const f of R.filas) for (const c of f.cobros) filas.push([f.p?.nombre || '', f.p?.cuitFactura || '', fecha(c.fecha), n(c.monto), c.banco || '', c.pagador || '', c.pagadorDoc || '', c.ref || '', n(f.total), f.fac?.numero || ''].map((x, i) => ([3, 8].includes(i) ? x : q(x))).join(';'));
  return new File(['﻿' + filas.join('\r\n')], `Consultorio ${ym}.csv`, { type: 'text/csv' });
}

/** Comparte el archivo (hoja de compartir del iPhone) o lo descarga si no se puede. */
export async function entregar(file) {
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: file.name }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a'); a.href = url; a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export { cs };
