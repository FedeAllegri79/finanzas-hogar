// Lectores de comprobantes de transferencias RECIBIDAS (cobros de pacientes).
// Formatos: Cuenta DNI (Banco Provincia), Mercado Pago ("Comprobante de transferencia") y la captura de
// "Detalle" de la app Galicia. Funciones puras: se prueban en Node.
import { parseMonto, parseFecha, parseMovimiento } from '../importar/parse.js';

const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const limpiar = (s) => String(s || '').replace(/^[^A-Za-zÁÉÍÓÚÑáéíóúñ]+/, '').replace(/^[A-Z]{1,2}\s+(?=[A-Z][a-z])/, '').replace(/\s+/g, ' ').trim(); // ruido del OCR antes del nombre ("GS Abril…")
const MONTO = /^[$S5]\s?(\d{1,3}(?:\.\d{3})*(?:,\d{2})?)$/; // OCR lee "$" como "S" o "5"

export function detectarCobro(lineas) {
  const t = norm(lineas.join('\n'));
  if (/comprobante de transferencia/.test(t) && /origen y destino/.test(t)) return 'mp';
  if (/comprobante de transferencia/.test(t) && /\norigen\n/.test(t) && /\npara\n/.test(t)) return 'cuentadni';
  if ((/^movimiento$/m.test(t) || /^(credito transferencia|transferencia de terceros)/m.test(t)) && /transferencia/.test(t)) return 'galicia';
  return null;
}

/** Devuelve { banco, fecha, monto, pagador, pagadorDoc, destino, destinoDoc, referencia, ref } o null. */
export function leerCobro(paginas) {
  const L = paginas.flat().map((l) => l.trim()).filter(Boolean);
  const tipo = detectarCobro(L);
  if (tipo === 'cuentadni') {
    const tras = (re) => { const i = L.findIndex((l) => re.test(l)); return i >= 0 ? L[i + 1] || '' : ''; };
    const iO = L.findIndex((l) => /^Origen$/i.test(l)), iP = L.findIndex((l) => /^Para$/i.test(l));
    const montoL = L.find((l) => MONTO.test(l)) || tras(/^Importe$/i);
    return {
      banco: 'Cuenta DNI', fecha: parseFecha(L.find((l) => /\d{2}\/\d{2}\/\d{4}/.test(l)) || ''), monto: parseMonto((montoL.match(/[\d.,]+/) || [])[0]),
      pagador: limpiar(L[iO + 1]), pagadorDoc: (L[iO + 2] || '').replace(/\D/g, ''),
      destino: limpiar(L[iP + 1]), destinoDoc: ((L.slice(iP).find((l) => /CUI[LT]/i.test(l)) || '').match(/[\d-]{11,13}/) || [''])[0].replace(/\D/g, ''),
      referencia: tras(/^Referencia$/i), ref: tras(/^C[oó]digo de referencia$/i).replace(/\D/g, ''),
    };
  }
  if (tipo === 'mp') {
    const iOD = L.findIndex((l) => /^Origen y destino/i.test(l));
    const cuits = [];
    L.forEach((l, i) => { const m = l.match(/CUI[TL]\/?C?U?I?[TL]?:?\s*([\d-]{11,13})/i); if (m && i > iOD) cuits.push({ i, doc: m[1].replace(/\D/g, '') }); });
    const nombreAntes = (i) => { for (let k = i - 1; k > iOD; k--) if (!/^(CVU|CBU|CUI|Mercado Pago$|Banco|Cuenta)/i.test(L[k]) && /[a-z]{3}/i.test(L[k])) return limpiar(L[k]); return ''; };
    const montoL = L.find((l) => /^\$\s?[\d.]+(,\d{2})?$/.test(l)) || '';
    const iOp = L.findIndex((l) => /operaci[oó]n/i.test(l));
    return {
      banco: 'Mercado Pago', fecha: parseFecha(L.find((l) => /\d{1,2}\/[a-zé]+\/\d{4}/i.test(l)) || ''), monto: parseMonto(montoL.replace(/^\$\s?/, '')),
      pagador: cuits[0] ? nombreAntes(cuits[0].i) : '', pagadorDoc: cuits[0]?.doc || '',
      destino: cuits[1] ? nombreAntes(cuits[1].i) : '', destinoDoc: cuits[1]?.doc || '',
      referencia: ((L.find((l) => /^Motivo/i.test(l)) || '').replace(/^Motivo:?\s*/i, '')), ref: ((L[iOp + 1] || '').match(/\d{8,}/) || [''])[0],
    };
  }
  if (tipo === 'galicia') {
    const m = parseMovimiento(paginas);
    if (m.tipo !== 'recibida') return null;
    return { banco: 'Galicia', fecha: m.fecha, monto: m.monto, pagador: m.nombre, pagadorDoc: m.cuit, destino: '', destinoDoc: '', referencia: '', ref: m.ref };
  }
  return null;
}
