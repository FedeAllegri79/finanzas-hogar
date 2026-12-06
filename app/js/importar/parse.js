// Lectores de documentos: convierten las líneas de texto de un PDF o imagen en datos estructurados.
// Formatos soportados (Banco Galicia):
//   - Resumen de tarjeta VISA y MASTERCARD
//   - Comprobante de pago de servicios ("Pago de EDESUR", "Pago de Metrogas", "Pago de ARBA Automotor", …)
//   - Comprobante de transferencia a terceros ("Transferencia enviada")
//   - Liquidación de tasas municipales (comprobante de pago)
// Todas las funciones son puras (sin acceso al estado de la app) para poder probarlas en Node.

const MESES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12 };
const pad = (n) => String(n).padStart(2, '0');
const anio = (y) => (String(y).length === 2 ? 2000 + Number(y) : Number(y));

/** Fecha en formatos "05/12/2026", "05-12-26", "04-Dic-26" → "2026-12-05". */
export function parseFecha(s) {
  if (!s) return null;
  let m = String(s).match(/(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (m) return `${anio(m[3])}-${pad(m[2])}-${pad(m[1])}`;
  m = String(s).match(/(\d{1,2})-([A-Za-zé]{3})-(\d{2,4})/);
  if (m && MESES[m[2].toLowerCase()]) return `${anio(m[3])}-${pad(MESES[m[2].toLowerCase()])}-${pad(m[1])}`;
  return null;
}

/** Importe en formato argentino ("1.234,56"), con punto decimal ("1234.56") o EE.UU. ("1,234.56"). */
export function parseMonto(raw) {
  if (raw == null) return null;
  let s = String(raw).replace(/[$\sUSD]/g, '').replace(/[−–]/g, '-');
  const neg = s.startsWith('-') || /^\(.*\)$/.test(s);
  s = s.replace(/[-()]/g, '');
  if (!/^\d[\d.,]*$/.test(s)) return null;
  let v;
  const lastC = s.lastIndexOf(','), lastD = s.lastIndexOf('.');
  if (lastC >= 0 && lastD >= 0) {
    v = lastC > lastD ? Number(s.replace(/\./g, '').replace(',', '.')) : Number(s.replace(/,/g, ''));
  } else if (lastC >= 0) {
    v = /,\d{1,2}$/.test(s) ? Number(s.replace(',', '.')) : Number(s.replace(/,/g, ''));
  } else if (lastD >= 0) {
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) v = Number(s.replace(/\./g, '')); // 456.700 = miles
    else if (/^\d{1,3}(\.\d{3})*\.\d{3}\d{2}$/.test(s)) { // OCR de "123.456⁷⁸" → "123.45678"
      const ent = s.slice(0, -2).replace(/\./g, ''), cent = s.slice(-2);
      v = Number(`${ent}.${cent}`);
    } else v = Number(s); // 1234.56
  } else v = Number(s);
  return isFinite(v) ? (neg ? -v : v) : null;
}
const NUM = /^-?\$?\d[\d.]*,\d{2}$/; // importe en formato argentino (siempre con centavos)

const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const texto = (paginas) => paginas.map((p) => p.join('\n')).join('\n');

/* ====================== Detección ====================== */
export function detectar(paginas) {
  const t = norm(texto(paginas));
  if (/resumen de tarjeta de credito|tarjeta credito\s+(visa|mastercard)/.test(t) && /total a pagar/.test(t)) return 'resumen';
  if (/transferencia enviada/.test(t)) return 'transferencia';
  if (/pago de .+/.test(t) && /(nro.? trans|importe de)/.test(t)) return 'pago';
  if (/liquidacion de tasas/.test(t)) return 'tasa';
  return null;
}
export function parsear(paginas, nombre = '') {
  const tipo = detectar(paginas);
  const doc = tipo === 'resumen' ? parseResumen(paginas) : tipo === 'pago' ? parsePago(paginas) : tipo === 'transferencia' ? parseTransferencia(paginas) : tipo === 'tasa' ? parseTasa(paginas) : null;
  return doc ? { ...doc, archivo: nombre } : { tipo: 'desconocido', archivo: nombre, texto: texto(paginas).slice(0, 400) };
}

/* ====================== Resumen de tarjeta (Galicia) ====================== */
export function parseResumen(paginas) {
  const lineas = paginas.flat();
  const T = texto(paginas);
  const marca = /MASTERCARD/i.test(T) ? 'MASTERCARD' : /VISA/i.test(T) ? 'VISA' : 'TARJETA';
  const cuenta = (T.match(/N° Cuenta:\s*(\d+)/) || T.match(/N° de Socio:\s*([\d-]+)/) || [])[1]?.replace(/-/g, '') || '';
  // Fila de 6 fechas: cierre ant., venc. ant., cierre actual, venc. actual, próximo cierre, próximo venc.
  const filaFechas = lineas.find((l) => (l.match(/\d{1,2}-[A-Za-z]{3}-\d{2}/g) || []).length >= 6);
  const f = filaFechas ? filaFechas.match(/\d{1,2}-[A-Za-z]{3}-\d{2}/g).map(parseFecha) : [];
  const [cierreAnt, vencAnt, cierre, venc, cierreProx, vencProx] = f;
  const montosLinea = (l) => l.split(/\s+/).filter((t) => NUM.test(t)).map(parseMonto);
  const totalL = lineas.find((l) => /^TOTAL A PAGAR/i.test(l));
  const tot = totalL ? montosLinea(totalL) : [];
  const out = { tipo: 'resumen', marca, cuenta, cierreAnt, vencAnt, cierre, venc, cierreProx, vencProx, totalARS: tot[0] ?? null, totalUSD: tot[1] ?? 0, pagos: [], consumos: [], impuestos: [] };

  let seccion = null, enDetalle = false, pendientes = [];
  for (const l of lineas) {
    const L = l.toUpperCase();
    if (/^DETALLE DEL CONSUMO/.test(L)) { enDetalle = true; continue; }
    if (/^COMPRAS DEL MES/.test(L)) { seccion = 'compra'; continue; }
    if (/^DEBITOS AUTOMATICOS/.test(L)) { seccion = 'debito'; continue; }
    if (/^CUOTA DEL MES/.test(L)) { seccion = 'cuota'; continue; }
    if (/^(CUOTAS A VENCER|OPCIONES DE FINANCIACION|PLAN V)/.test(L)) { enDetalle = false; continue; }
    // Pagos del resumen anterior (bloque CONSOLIDADO)
    if (/SU PAGO/.test(L)) {
      const fecha = parseFecha(l);
      const m = montosLinea(l.replace(/^\S+/, ''));
      const usd = /U\$S|USD|DOLAR/.test(L);
      if (m.length) out.pagos.push({ fecha, ars: usd ? 0 : Math.abs(m[0]), usd: usd ? Math.abs(m[0]) : 0 });
      continue;
    }
    if (/^DEV PER/.test(L)) continue; // devolución de percepción: ya está dentro del saldo anterior
    if (/^(IMPUESTO DE SELLOS|PERCEPCION|PERCEP|PERC |IVA |DB IVA|INTERESES|COMISION)/.test(L.replace(/^\d{2}-\d{2}-\d{2}\s+/, ''))) {
      const m = montosLinea(l);
      if (m.length) out.impuestos.push({ desc: l.replace(/\s+[$\d.,\s-]+$/, '').replace(/^\d{2}-\d{2}-\d{2}\s+/, '').trim(), ars: m[0] || 0, usd: m[1] || 0 });
      continue;
    }
    if (!enDetalle) continue;
    // Cierre de bloque de una tarjeta (VISA): "TARJETA 1234 Total Consumos de NOMBRE APELLIDO"
    const bloque = l.match(/^TARJETA\s+(\d{4})\s+Total Consumos de\s+(.+?)\s{2,}/i);
    if (bloque) { pendientes.forEach((c) => { c.tarjeta = bloque[1]; c.titularNombre = bloque[2].trim(); }); pendientes = []; continue; }
    const fecha = l.match(/^(\d{1,2}-(?:\d{2}|[A-Za-z]{3})-\d{2})\s+/);
    if (!fecha) continue;
    let resto = l.slice(fecha[0].length);
    // Compras en el exterior: "(USA,USD,  100,00)" → el importe del renglón está en dólares
    const ext = resto.match(/\(([A-Z]{3}),\s*([A-Z]{3}),\s*([\d.,]+)\)/);
    resto = resto.replace(/\([A-Z]{3},\s*[A-Z]{3},\s*[\d.,]+\)/, ' ');
    const toks = resto.split(/\s+/).filter(Boolean);
    let marcaCuota = false;
    if (toks[0] === '*' || toks[0] === 'K') { marcaCuota = toks[0] === '*'; toks.shift(); }
    // Importes al final (pesos y/o dólares, siempre con centavos); el comprobante es el número de 4-6 dígitos anterior
    const nums = [];
    while (toks.length && NUM.test(toks[toks.length - 1])) nums.unshift(toks.pop());
    if (!nums.length) continue;
    let comp = '';
    if (/^\d{4,6}$/.test(toks[toks.length - 1] || '')) comp = toks.pop();
    let cuota = null;
    const c = (toks[toks.length - 1] || '').match(/^(\d{2})\/(\d{2})$/);
    if (c && (seccion === 'cuota' || (marca === 'VISA' && marcaCuota)) && Number(c[1]) >= 1 && Number(c[1]) <= Number(c[2])) {
      cuota = { n: Number(c[1]), N: Number(c[2]) };
      toks.pop();
    }
    const monto = parseMonto(nums[0]);
    if (monto == null) continue;
    const item = {
      fecha: parseFecha(fecha[1]), desc: toks.join(' ').trim(), cuota, comp, monto, moneda: ext ? 'USD' : 'ARS',
      seccion: seccion || 'compra', exterior: ext ? { pais: ext[1], moneda: ext[2], original: parseMonto(ext[3]) } : null,
    };
    out.consumos.push(item);
    if (marca === 'VISA') pendientes.push(item);
  }
  // Tarjeta adicional: en VISA, los bloques que no son del titular
  const titular = (lineas[2] || '').split(/\s{2,}/)[0];
  for (const c of out.consumos) c.adicional = !!(c.titularNombre && !sameName(c.titularNombre, titular));
  return out;
}
function sameName(a, b) {
  const w = (s) => norm(s).split(/[\s,]+/).filter((x) => x.length > 2);
  const A = w(a), B = w(b);
  return A.some((x) => B.some((y) => y.startsWith(x) || x.startsWith(y))) && A.filter((x) => B.includes(x)).length >= 1;
}

/* ====================== Pago de servicios (Galicia) ====================== */
export function parsePago(paginas) {
  const L = paginas.flat();
  const T = L.join('\n');
  const empresa = (T.match(/Pago de\s+(.+)/i) || [])[1]?.trim() || '';
  const iTrans = L.findIndex((l) => /Nro.?\s*Trans/i.test(l));
  const filaTrans = iTrans >= 0 ? L[iTrans + 1] || '' : '';
  const ref = (filaTrans.match(/\b(\d{8,})\b/) || T.match(/\b(\d{12})\b/) || [])[1] || '';
  const fecha = parseFecha(filaTrans) || parseFecha(T);
  const iImp = L.findIndex((l) => /importe de/i.test(l));
  const monto = parseMonto((L.slice(iImp, iImp + 3).join(' ').match(/\$\s?([\d.,]+)/) || [])[1]);
  const iId = L.findIndex((l) => /^Identificador/i.test(l));
  const identificador = iId >= 0 ? (L[iId + 1] || '').trim() : '';
  const iCtl = L.findIndex((l) => /Nro\.? de control/i.test(l));
  const detalle = iCtl >= 0 ? (L[iCtl + 2] || '').replace(/COMPROBANTE VALIDO.*/i, '').trim() : '';
  const medio = (T.match(/Medio de pago\s*\n?\s*(.+)/i) || [])[1]?.trim() || '';
  return { tipo: 'pago', empresa, fecha, monto, ref, identificador, detalle, medio };
}

/* ====================== Transferencia (Galicia) ====================== */
export function parseTransferencia(paginas) {
  const L = paginas.flat();
  const T = L.join('\n');
  const iM = L.findIndex((l) => /^\$\s?[\d.,]+/.test(l));
  const montoL = iM >= 0 ? L[iM] : '';
  let mtxt = montoL.replace(/^\$\s?/, '').trim();
  // OCR: los centavos en superíndice pueden quedar en otra línea ("74" arriba) o separados ("123.456 78")
  const sep = mtxt.match(/^([\d.]+)\s+(\d{2})$/);
  if (sep) mtxt = `${sep[1]},${sep[2]}`;
  else if (!/,\d{2}$/.test(mtxt) && /^\d{1,3}(\.\d{3})+$/.test(mtxt)) {
    const cerca = [L[iM - 1], L[iM + 1]].find((x) => /^\d{2}$/.test((x || '').trim()));
    if (cerca) mtxt = `${mtxt},${cerca.trim()}`;
  }
  const monto = parseMonto(mtxt.split(/\s/)[0]);
  const fecha = parseFecha(T);
  const iPara = L.findIndex((l) => /^Para:?$/i.test(l));
  let destinatario = '';
  if (iPara >= 0) for (let i = iPara + 1; i < L.length && !/^(CUIT|CBU|CVU|Cuenta)/i.test(L[i]); i++) destinatario += (destinatario ? ' ' : '') + L[i];
  const cuitPara = iPara >= 0 ? (L.slice(iPara).join('\n').match(/CUIT\s*([\d-]+)/) || [])[1] : '';
  const iConc = L.findIndex((l) => /^Concepto/i.test(l));
  const concepto = iConc >= 0 ? (L[iConc].replace(/^Concepto:?\s*/i, '') || L[iConc + 1] || '').trim() : '';
  const ref = (T.match(/N\W{0,2}\s*de operaci[oó]n\s*\n?\s*(\d+)/i) || [])[1] || '';
  return { tipo: 'transferencia', fecha, monto, destinatario: destinatario.trim(), cuit: cuitPara || '', concepto, ref };
}

/* ====================== Tasa municipal ====================== */
export function parseTasa(paginas) {
  const L = paginas.flat();
  const T = L.join('\n');
  const totalL = L.find((l) => /^\W?T?OTAL\s/i.test(l)) || '';
  const montos = totalL.match(/\$?[\d.,]+\.\d{2}|\$?[\d.,]+,\d{2}/g) || [];
  const monto = parseMonto(montos[montos.length - 1]);
  const vencimiento = parseFecha((T.match(/Vencimiento\s+([\d/]+)/i) || [])[1]);
  const fecha = parseFecha((T.match(/echa de Pago:?\s*([\d/]+)/i) || [])[1]) || vencimiento || parseFecha(T);
  const cuenta = (T.match(/Cuenta\s+(\d+)/) || [])[1] || '';
  const liq = (T.match(/N° Liq\.?\s*([\d\s-]+?)\s{2,}/) || [])[1]?.replace(/\s/g, '') || '';
  const entidad = (T.match(/Entidad:?\s*([A-Z]+)/i) || [])[1] || '';
  const periodo = (L.find((l) => /TASA POR SERVICIOS/i.test(l)) || '').match(/(\d{4})\s+(\d{4})/);
  return { tipo: 'tasa', empresa: 'Tasa municipal', fecha, vencimiento, monto, ref: liq, cuenta, entidad, periodo: periodo ? `${periodo[1]}/${Number(periodo[2])}` : '' };
}
