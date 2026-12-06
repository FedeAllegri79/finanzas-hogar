// Pruebas de importación con documentos INVENTADOS (mismo formato que los de Banco Galicia, datos ficticios).
// Las pruebas con documentos reales están en tests/privado/ y no se suben.
// Ejecutar: node tests/import.test.mjs
globalThis.localStorage = { _: {}, getItem(k) { return this._[k] ?? null; }, setItem(k, v) { this._[k] = String(v); }, removeItem(k) { delete this._[k]; } };
const S = await import('../app/js/store.js');
const C = await import('../app/js/calc.js');
const { parsear, parseMonto, detectar } = await import('../app/js/importar/parse.js');
const { construirPlan, aplicarPlan, clave } = await import('../app/js/importar/plan.js');
const { itemsALineas } = await import('../app/js/importar/extraer.js');

let ok = 0, bad = 0;
const eq = (name, got, exp, tol = 0.005) => { const pass = typeof exp === 'number' ? Math.abs(got - exp) <= tol : got === exp; pass ? ok++ : bad++; console.log(`${pass ? '✓' : '✗'} ${name}: ${got} (esperado ${exp})`); };
const pag = (s) => [s.trim().split('\n').map((l) => l.trim())];

/* ---------- Documentos ficticios ---------- */
const VISA = pag(`
Resumen N°  VI00000000099999999
Tarjeta Crédito  VISA
JUAN PEREZ  Consumidor Final  CUIT Banco: 30-00000000-0
CALLE FALSA 123,  CIUDAD,  B0000AAA  N° Cuenta: 1111111111  Sucursal: 001
10.550,00
29-Oct-26  11-Nov-26  26-Nov-26  04-Dic-26  30-Dic-26  08-Ene-27
0,00
SALDO ANTERIOR  8.000,00  0,00
11-11-26  SU PAGO EN PESOS  -8.000,00
DETALLE DEL CONSUMO
FECHA  REFERENCIA  CUOTA  COMPROBANTE  PESOS  DÓLARES
22-05-26  *  MERPAGO*TIENDAEJEMPLO  07/09  047000  3.000,00
08-11-26  K  SUPERMERCADO EJEMPLO  897000  5.000,00
TARJETA 1111 Total Consumos de JUAN PEREZ  8.000,00  0,00
11-10-26  *  MERPAGO*ROPAEJEMPLO  02/06  017000  2.500,00
TARJETA 2222 Total Consumos de MARIA GOMEZ  2.500,00  0,00
26-11-26  IMPUESTO DE SELLOS  $  50,00
TOTAL A PAGAR  10.550,00  0,00`);
const MASTER = pag(`
Resumen N° 000000000001
Tarjeta Crédito  MASTERCARD INTERNACIONAL
PEREZ,JUAN  CONSUMIDOR FINAL  CUIT Banco: 30-00000000-0
CALLE FALSA 123, CIUDAD, 00000  N° de Socio: 1234567-0-1  Sucursal: 001
29-Oct-26  11-Nov-26  26-Nov-26  04-Dic-26  31-Dic-26  08-Ene-27
SALDO ANTERIOR  1.000,00  10,00
11-Nov-26  SU PAGO U$S  -10,00  0,00  -10,00
11-Nov-26  SU PAGO  -1.000,00  -1.000,00
DEV PER RG 4815 30%  -300,00
IMPUESTO DE SELLOS  60,00  0,20
PERCEP.AFIP RG 4815 30%  600,00
TOTAL A PAGAR  5.660,00  20,20
DETALLE DEL CONSUMO
COMPRAS DEL MES
11-Nov-26  ANTHROPIC* CLAUD(USA,USD,  20,00)  00135  20,00
05-Nov-26  AUTOPISTA DEL O 10/18  01488  1.000,00
DEBITOS AUTOMATICOS
03-Nov-26  O.S.D.E.12345678 26/11  02281  3.000,00
13-Nov-26  SMG  04/1111111111111  00120  500,00
16-Nov-26  AUT.URBA00000001 11 26  01581  500,00
CUOTA DEL MES
18-May-26  MERPAGO*COMERCIO  07/12  08134  1.000,00
19-Jun-26  MERPAGO*COMERCIO  06/12  01769  -1.000,00
SUBTOTAL  5.000,00  20,00
TOTAL A PAGAR  5.660,00  20,20
Cuotas a vencer`);
const TRANSF = pag(`
Transferencia enviada
$ 12.345,67
05/12/2026 · 20:25 h
De:
Juan Perez
Para:
Consorcio De Propietarios Ejemplo
CUIT 30-00000000-1
Concepto
Expensas
N° de operación
600001`);
const PAGO = pag(`
Online Banking
Pago de EDESUR
Nro° Trans  Fecha  Hora
900000000001  05/12/2026  20:26
Por un importe de
$9876.5
Medio de pago
CA $ 000000000000
Identificador
0000000001
Nro. de control
0001
EDESUR2026/11
COMPROBANTE VALIDO DE PAGO - CONSERVELO`);
const TASA = pag(`
LIQUIDACIÓN DE TASAS Y DERECHOS MUNICIPALES
N° Liq.  90 - 0000000 - 0       Cuenta  1000000
1 - TASA POR SERVICIOS GENERALES  2026  0012  $1000.00  $0.00  $1000.00
TOTAL  $1,999.50  $0.50  $2,000.00
Vencimiento  09/12/2026  Importe a pagar
Fecha de Pago:  05/12/2026 08:27:21 p. m.
Entidad:  MERCADOPAGO`);

/* ---------- Importes, fechas y claves ---------- */
eq('monto AR', parseMonto('123.456,78'), 123456.78); eq('monto punto decimal', parseMonto('12345.67'), 12345.67);
eq('monto miles con punto', parseMonto('456.700'), 456700); eq('monto EE.UU.', parseMonto('$3,210.00'), 3210);
eq('monto OCR centavos pegados', parseMonto('123.45678'), 123456.78); eq('monto negativo', parseMonto('-11.111,11'), -11111.11);
eq('clave con período', clave('O.S.D.E.12345678 26/11'), 'o s d e'); eq('clave con póliza', clave('SMG 04/1111111111111'), 'smg 04');
eq('clave con referencia mixta', clave('C PQUE B06314618 10/26'), 'c pque b'); eq('clave AUT.URBA', clave('AUT.URBA00000001 11 26'), 'aut urba');
// Centavos en superíndice en el PDF
const lin = itemsALineas([{ str: '$ 123.456', x: 100, y: 50, h: 20, w: 90 }, { str: '78', x: 191, y: 48, h: 10, w: 10 }]);
eq('PDF: centavos en superíndice', lin[0], '$ 123.456,78');

/* ---------- Detección y lectura ---------- */
eq('detecta resumen', detectar(VISA), 'resumen'); eq('detecta transferencia', detectar(TRANSF), 'transferencia');
eq('detecta pago', detectar(PAGO), 'pago'); eq('detecta tasa', detectar(TASA), 'tasa');
const v = parsear(VISA, 'visa'), m = parsear(MASTER, 'master');
eq('Visa: vence', v.venc, '2026-12-04'); eq('Visa: total', v.totalARS, 10550); eq('Visa: 3 consumos', v.consumos.length, 3);
eq('Visa: cuota 7/9', `${v.consumos[0].cuota.n}/${v.consumos[0].cuota.N}`, '7/9');
eq('Visa: adicional', v.consumos[2].adicional, true); eq('Visa: titular no es adicional', v.consumos[1].adicional, false);
eq('Master: compra en USD', `${m.consumos[0].moneda} ${m.consumos[0].monto}`, 'USD 20');
eq('Master: débito automático', m.consumos.find((c) => /S\.D\.E/.test(c.desc)).seccion, 'debito');
eq('Master: AUT.URBA importe', m.consumos.find((c) => /URBA/.test(c.desc)).monto, 500);
eq('Master: cuota negativa', m.consumos.filter((c) => c.cuota).map((c) => c.monto).join(' '), '1000 -1000');
eq('Master: pagos anteriores', m.pagos.length, 2); eq('Master: impuestos sin la devolución', m.impuestos.length, 2);
eq('Transferencia: monto', parsear(TRANSF).monto, 12345.67); eq('Transferencia: concepto', parsear(TRANSF).concepto, 'Expensas');
eq('Pago: monto', parsear(PAGO).monto, 9876.5); eq('Pago: período', parsear(PAGO).detalle, 'EDESUR2026/11');
eq('Tasa: total', parsear(TASA).monto, 2000); eq('Tasa: fecha de pago', parsear(TASA).fecha, '2026-12-05');
// OCR: centavos en otra línea
eq('OCR: centavos en línea aparte', parsear(pag(`Transferencia enviada\n78\n$ 123.456\n05/12/2026\nPara:\nX\nConcepto\nAlquileres`)).monto, 123456.78);

/* ---------- Plan y aplicación ---------- */
S.replaceState(S.emptyState());
S.upsert('tcMes', { id: '2026-12', valor: 1000 });
let plan = construirPlan([v, m, parsear(TRANSF, 't'), parsear(PAGO, 'p'), parsear(TASA, 'x')]);
eq('totales cuadran (sin avisos)', plan.flatMap((g) => g.avisos).filter((a) => /no coincide/.test(a)).length, 0);
aplicarPlan(plan);
const visa = S.live('tarjetas').find((t) => t.marca === 'VISA'), master = S.live('tarjetas').find((t) => t.marca === 'MASTERCARD');
eq('Visa dic: gasto = total real', C.resumenTarjeta(visa, '2026-12').gastoMes, 10550);
eq('Master dic: gasto = total ARS + USD × TC', C.resumenTarjeta(master, '2026-12').gastoMes, 5660 + 20.2 * 1000);
const movs = S.live('movs');
eq('cuota 7/9: total y primer resumen', `${movs.find((x) => /Tiendaejemplo/i.test(x.desc)).monto} ${movs.find((x) => /Tiendaejemplo/i.test(x.desc)).primerResumen}`, '27000 2026-06');
eq('adicional → de April', movs.find((x) => /Ropaejemplo/i.test(x.desc)).deQuien, 'april');
eq('OSDE: fijo de Fede', `${movs.find((x) => x.desc === 'OSDE').clase}/${movs.find((x) => x.desc === 'OSDE').deQuien}`, 'fijo/fede');
eq('peajes de Fede', movs.filter((x) => x.categoriaId === 'cat_variable_peajes_estacionamiento' && x.deQuien === 'fede').length, 2);
eq('expensas → fijo compartido', `${movs.find((x) => x.desc === 'Expensas').deQuien}/${movs.find((x) => x.desc === 'Expensas').estado}`, 'compartido/pagado');
eq('fijos mensuales creados', S.live('recurrentes').length, 3);
eq('seguimiento desde', S.state.config.inicio, '2026-12');
const antes = S.live('movs').length;
plan = construirPlan([v, m, parsear(TRANSF, 't'), parsear(PAGO, 'p'), parsear(TASA, 'x')]);
eq('reimportar: nada nuevo', plan.flatMap((g) => g.items).filter((i) => i.incluir && i.tipo !== 'resumen').length, 0);
aplicarPlan(plan);
eq('reimportar: sin duplicados', S.live('movs').length, antes);

console.log(`\n${ok} OK, ${bad} fallas`);
process.exit(bad ? 1 : 0);
