// Exporta los vencimientos (tarjetas, Mercado Crédito y fijos mensuales) como archivo .ics,
// que el iPhone abre con "Agregar todo" al Calendario. Cada evento se repite todos los meses y avisa antes.
import { live, P } from './store.js';
import { D, num } from './util.js';
import * as C from './calc.js';

const ESC = (s) => String(s || '').replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n');
const fechaICS = (iso) => iso.replace(/-/g, '');

function evento({ uid, fecha, dia, titulo, nota, avisoDias }) {
  return [
    'BEGIN:VEVENT',
    `UID:${uid}@finanzas-hogar`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${fechaICS(fecha)}`,
    `RRULE:FREQ=MONTHLY;BYMONTHDAY=${dia}`,
    `SUMMARY:${ESC(titulo)}`,
    nota ? `DESCRIPTION:${ESC(nota)}` : null,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${ESC(titulo)}`, `TRIGGER:-P${avisoDias}DT0H`, 'END:VALARM',
    'END:VEVENT',
  ].filter(Boolean).join('\r\n');
}

/** Texto .ics con un evento mensual por tarjeta y por fijo activo (sin los que se pagan con tarjeta). */
export function generarICS(hoy = D.today()) {
  const ev = [];
  for (const t of live('tarjetas')) {
    const pv = C.proximoVenc(t, hoy), dia = Math.min(28, num(t.diaVenc) || 5);
    ev.push(evento({ uid: `tarjeta-${t.id}`, fecha: D.dateIn(pv.ym, dia), dia, titulo: `Vence ${t.nombre}`, nota: 'Si cae fin de semana o feriado, el banco lo corre al día hábil siguiente. Revisá el resumen en la app.', avisoDias: 2 }));
  }
  for (const r of live('recurrentes')) {
    if (r.activo === false || r.clase !== 'fijo' || r.medio === 'tarjeta' || (r.hasta && r.hasta < D.ym(hoy))) continue;
    const dia = Math.min(28, num(r.dia) || 10);
    let ym = D.ym(hoy);
    if (D.dateIn(ym, dia) < hoy) ym = D.addMonths(ym, 1);
    if (r.desde && r.desde > ym) ym = r.desde;
    ev.push(evento({ uid: `fijo-${r.id}`, fecha: D.dateIn(ym, dia), dia, titulo: `Pagar ${r.desc}`, nota: r.pago === 'april' ? `Lo paga ${P('april')}` : '', avisoDias: 1 }));
  }
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//finanzas-hogar//vencimientos//ES', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Vencimientos del hogar', ...ev, 'END:VCALENDAR'].join('\r\n') + '\r\n';
}

export function descargarCalendario() {
  const blob = new Blob([generarICS()], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'vencimientos.ics';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
