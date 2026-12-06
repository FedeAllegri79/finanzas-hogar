// Pruebas de importación con documentos INVENTADOS (mismo formato que los de Banco Galicia, datos ficticios).
// Las pruebas con documentos reales están en tests/privado/ y no se suben.
// Ejecutar: node tests/import.test.mjs
globalThis.localStorage = { _: {}, getItem(k) { return this._[k] ?? null; }, setItem(k, v) { this._[k] = String(v); }, removeItem(k) { delete this._[k]; } };
const S = await import('../app/js/store.js');
const C = await import('../app/js/calc.js');
const { parsear, parseMonto, detectar } = await import('../app/js/importar/parse.js');
const { construirPlan, aplicarPlan, clave, faltantesMes, cuentaCoincide } = await import('../app/js/importar/plan.js');
const { generarICS } = await import('../app/js/calendario.js');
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
eq('control con impuestos reales: sin diferencia', Math.abs(C.resumenTarjeta(master, '2026-12').control.difARS) + Math.abs(C.resumenTarjeta(master, '2026-12').control.difUSD) < 0.01, true);
eq('Visa dic: gasto = total real', C.resumenTarjeta(visa, '2026-12').gastoMes, 10550);
eq('Master dic: gasto = total ARS + USD × TC', C.resumenTarjeta(master, '2026-12').gastoMes, 5660 + 20.2 * 1000);
const movs = S.live('movs');
eq('cuota 7/9: total y primer resumen', `${movs.find((x) => /Tiendaejemplo/i.test(x.desc)).monto} ${movs.find((x) => /Tiendaejemplo/i.test(x.desc)).primerResumen}`, '27000 2026-06');
eq('adicional → de April', movs.find((x) => /Ropaejemplo/i.test(x.desc)).deQuien, 'april');
eq('OSDE: fijo de Fede', `${movs.find((x) => x.desc === 'OSDE').clase}/${movs.find((x) => x.desc === 'OSDE').deQuien}`, 'fijo/fede');
eq('peajes de Fede', movs.filter((x) => x.categoriaId === 'cat_variable_peajes_estacionamiento' && x.deQuien === 'fede').length, 2);
eq('expensas → fijo compartido', `${movs.find((x) => x.desc === 'Expensas').deQuien}/${movs.find((x) => x.desc === 'Expensas').estado}`, 'compartido/pagado');
eq('fijos mensuales creados (3 comprobantes + 3 débitos de tarjeta)', S.live('recurrentes').length, 6);
eq('débito OSDE → fijo con tarjeta', S.live('recurrentes').filter((r) => r.medio === 'tarjeta').map((r) => r.desc).sort().join(', '), 'Anthropic  Claud, OSDE, Seguro del auto (SMG)');
eq('el consumo queda asociado a su fijo', !!movs.find((x) => x.desc === 'OSDE').recurrenteId, true);
eq('seguimiento desde', S.state.config.inicio, '2026-12');
const antes = S.live('movs').length;
plan = construirPlan([v, m, parsear(TRANSF, 't'), parsear(PAGO, 'p'), parsear(TASA, 'x')]);
eq('reimportar: nada nuevo', plan.flatMap((g) => g.items).filter((i) => i.incluir && i.tipo !== 'resumen').length, 0);
aplicarPlan(plan);
eq('reimportar: sin duplicados', S.live('movs').length, antes);


/* ---------- 1.3.0: capturas de pago, transferencias recibidas, dólares, Mercado Crédito ---------- */
const CAP = (t) => pag(`12:20 4 al 7\n< Detalle\nMovimiento\n${t}\nInicio Tarjetas Transferencias Más`);
const PV1 = CAP('PAGO TARJETA VISA\nDEBITO AUTOMATICO AL VENCIMIENTO\n1111111111VISA\nFecha\n04/12/26\nDébito\n-$2.000,00');
const PV2 = CAP('PAGO TARJETA VISA\nOPERACION 5200000001\n09/12/26\nébito\n-$8.550,00'); // OCR sin "Fecha" ni la D
const PM1 = CAP('PAGO TARJETA MASTER\nDEBITO AUTOMATICO AL VENCIMIENTO\nSALDO EN USD COTIZACION — 1000,00\n0001234567MASTER\nFecha\n04/12/26\nDébito\n-$20.200,00');
const PM2 = CAP('PAGO TARJETA MASTER\nOPERACION 5200000002\n09/12/26\nébito\n-$5.660,00');
const REC = CAP('TRANSFERENCIA DE TERCEROS\nGOMEZ, MARIA\n27000000001\n0000000000000000000001\nVARIOS\n000000000099\nFecha\n09/12/26\nCrédito\n$50.000,00');
const USD = pag(`Online Banking\nDetalle de la operación\nFecha  Nro de boleto\n04/12/2026  10000000000000000001\nOperación:\nCompra de Dólares\nCotización dólar:\n$1.050,00\nMonto debitado:\n$105.000,00\nMonto acreditado:\nUSD100,00`);
const MPC = pag(`Compra de 2 productos\nSolicitaste $ 9.000,00 el 12 de noviembre\nIrala actividad >\nPagaste\n$ 3.333*' de $ 9.999%*\nConsultar detalle de las cuotas >\nFalta pagar\n$ 6.666%`);
const MPQ = pag(`Detalle de las cuotas\nA pagar Pagadas\n2de3 $3.333,33\nVence el 11/ene/2027\n3de3 $3.333,33\nVence el 11/feb/2027`);
const MPP = pag(`Créditos de Mercado Pago\nPrincipal -$3.333,33\nCapital $3.000,00\nInterés $ 275,48\nIVA $57,85\n5/dic - 20:30\nAprobado\nMedio de pago\nBanco Ejemplo **** 0000\nN.* de operación\n100000000001\nDescripción del pago\n1 cuotas pagas de 1 préstamos`);
eq('detecta capturas', [PV1, PV2, PM1, REC, USD, MPC, MPQ, MPP].map((d) => detectar(d)).join(' '), 'movimiento movimiento movimiento movimiento dolares mpCompra mpCuotas mpPago');
const pm1 = parsear(PM1, 'pm1');
eq('pago Master en USD: cuenta y TC', `${pm1.tipo} ${pm1.cuenta} ${pm1.tc} ${pm1.monto}`, 'pagoTarjeta 0001234567 1000 20200');
eq('pago sin "Fecha" (OCR)', `${parsear(PV2).fecha} ${parsear(PV2).monto} ${parsear(PV2).ref}`, '2026-12-09 8550 5200000001');
eq('sin el rótulo "Movimiento" (OCR)', parsear(pag('PAGO TARJETA VISA\nOPERACION 5200000009\n09/12/26\n-$1.234,56')).monto, 1234.56);
eq('misma cuenta en otro formato', cuentaCoincide('0001234567', '123456701'), true);
const rc = parsear(REC); eq('transferencia recibida', `${rc.tipo} ${rc.nombre} ${rc.cuit} ${rc.monto}`, 'recibida GOMEZ, MARIA 27000000001 50000');
const ud = parsear(USD); eq('compra de dólares', `${ud.operacion} ${ud.fecha} ${ud.tc} ${ud.ars} ${ud.usd}`, 'compra 2026-12-04 1050 105000 100');
const mc = parsear(MPC, 'mpc', '2026-12-06'); eq('compra MP: centavos perdidos en el OCR', `${mc.solicitado} ${mc.fecha} ${mc.total.valor} ${mc.total.exacto}`, '9000 2026-11-12 9999 false');
const mq = parsear(MPQ); eq('cuotas MP', `${mq.N} ${mq.cuota} ${mq.cuotas[0].venc}`, '3 3333.33 2027-01-11');
const mp = parsear(MPP, 'mpp', '2026-12-06'); eq('pago MP', `${mp.total} ${mp.fecha} ${mp.ref} ${mp.prestamos}`, '3333.33 2026-12-05 100000000001 1');
eq('fecha sin año en enero → diciembre anterior', parsear(MPP, '', '2027-01-03').fecha, '2026-12-05');

plan = construirPlan([parsear(PV1, 'pv1'), parsear(PV2, 'pv2'), pm1, parsear(PM2, 'pm2'), parsear(REC, 'rec'), ud, mc, mq, mp]);
const its = plan.flatMap((g) => g.items);
eq('pagos de tarjeta al resumen de diciembre', its.filter((i) => i.tipo === 'pagoTarjeta' && i.tarjetaId !== undefined).map((i) => i.ym).join(' '), '2026-12 2026-12 2026-12 2026-12 2026-12');
eq('compra MP: total exacto con la lista de cuotas', its.find((i) => i.tipo === 'mcCompra').monto, 9999.99);
eq('transferencia recibida → pago de April (con aviso)', `${its.find((i) => i.tipo === 'recibida').destino} ${!!its.find((i) => i.tipo === 'recibida').dudoso}`, 'pareja true');
aplicarPlan(plan);
eq('Visa: dos pagos → pagado', C.resumenTarjeta(visa, '2026-12').estado, 'Pagado');
eq('Master: saldo USD debitado a 1000 + pesos → pagado', `${C.resumenTarjeta(master, '2026-12').estado} ${C.resumenTarjeta(master, '2026-12').pagadoUSD}`, 'Pagado 20.2');
const mcT = S.live('tarjetas').find((t) => t.tipo === 'credito');
eq('Mercado Crédito: cuenta aparte', `${mcT?.nombre} ${S.live('tarjetas').length}`, 'Mercado Crédito 3');
eq('Mercado Crédito: cuota de diciembre', C.resumenTarjeta(mcT, '2026-12').cuotasARS, 3333.33);
eq('Mercado Crédito: pagado', C.resumenTarjeta(mcT, '2026-12').estado, 'Pagado');
eq('Mercado Crédito: sin impuestos de tarjeta', C.resumenTarjeta(mcT, '2026-12').impARS + C.resumenTarjeta(mcT, '2026-12').sellos, 0);
eq('transferencia de April registrada', S.live('transf').filter((x) => x.de === 'april').map((x) => x.monto).join(), '50000');
eq('dólares → ahorro en USD al TC del boleto', S.live('ahorros').map((a) => `${a.tipo} ${a.moneda} ${a.monto} ${a.tcOp}`).join(), 'deposito USD 100 1050');
// Volver a subir las mismas capturas no duplica nada
plan = construirPlan([parsear(PV1, 'pv1'), parsear(PV2, 'pv2'), pm1, parsear(REC, 'rec'), ud, mc, mq, mp]);
eq('recapturas: nada nuevo', plan.flatMap((g) => g.items).filter((i) => i.incluir).length, 0);
// El "SU PAGO" del resumen siguiente reconoce el pago cargado por captura (fecha ±3 días)
const prox = parsear(pag(VISA[0].join('\n').replace('29-Oct-26  11-Nov-26  26-Nov-26  04-Dic-26  30-Dic-26  08-Ene-27', '26-Nov-26  04-Dic-26  30-Dic-26  08-Ene-27  28-Ene-27  05-Feb-27').replace('11-11-26  SU PAGO EN PESOS  -8.000,00', '05-12-26  SU PAGO EN PESOS  -2.000,00')), 'visa-ene');
eq('SU PAGO ya cargado por captura', construirPlan([prox])[0].items.find((i) => i.tipo === 'pagos').incluir, false);
// "Detalle del pago" de Mercado Pago: crea las compras que no estaban y no duplica las cargadas
const DET = pag(`Detalle del pago\nVence el 11 de enero\ne» Juego De Ollas Ac... $3.333,33\n== +2 Solicitado el 12 de noviembre Cuota 2 de 3\nUy == Lampara De Pie Mo... $1.000,00\nES Solicitado el 20 de octubre Cuota 3 de 6\nTotal a pagar $ 4.333%*`);
const dp = parsear(DET, 'det', '2026-12-06');
eq('Detalle del pago: vencimiento del año que viene', `${dp.tipo} ${dp.venc}`, 'mpDetallePago 2027-01-11');
eq('Detalle del pago: compras', dp.items.map((x) => `${x.nombre}|${x.fecha}|${x.cuota}|${x.n}/${x.N}`).join(' ; '), 'Juego De Ollas Ac|2026-11-12|3333.33|2/3 ; Lampara De Pie Mo|2026-10-20|1000|3/6');
const pdp = construirPlan([dp]).flatMap((g) => g.items);
eq('Detalle del pago: la ya cargada (nombre genérico) recibe el nombre; la otra es nueva', pdp.map((i) => i.estado).join(' / '), 'pone el nombre / nuevo');
aplicarPlan(construirPlan([dp]));
const lam = S.live('movs').find((m) => /Lampara/.test(m.desc));
eq('compra nueva: total, cuotas y primer vencimiento', `${lam.monto} ${lam.cuotas} ${lam.primerResumen}`, '6000 6 2026-11');
eq('sin duplicar la compra que ya estaba', S.live('movs').filter((m) => m.tarjetaId === mcT.id).length, 2);
// Pago mayor que las cuotas cargadas: la diferencia va aparte, no infla las compras
S.upsert('resumenes', { ...S.live('resumenes').find((r) => r.id === `${mcT.id}_2026-12`), pagos: [{ id: 'x', fecha: '2026-12-05', ars: 10000, usd: 0 }] });
const rmc = C.resumenTarjeta(mcT, '2026-12');
eq('pago con cuotas de compras no cargadas', `${Math.round(rmc.noCargadas * 100) / 100} ${Math.round(rmc.items.filter((i) => !i.virtual).reduce((a, i) => a + i.ars, 0) * 100) / 100}`, `${Math.round((10000 - 3333.33 - 1000) * 100) / 100} 4333.33`);
// Faltantes y calendario
S.upsert('recurrentes', { id: 'r_gim', clase: 'fijo', desc: 'Gimnasio', monto: 1000, dia: 15, medio: 'transferencia', activo: true, desde: '2026-12', pago: 'fede', deQuien: 'fede' });
eq('faltantes de diciembre: solo el gimnasio', faltantesMes('2026-12').map((f) => f.titulo).join(), 'Gimnasio');
const ics = generarICS('2026-12-06');
eq('calendario: 3 vencimientos de tarjeta + 4 fijos', (ics.match(/BEGIN:VEVENT/g) || []).length, 7);
eq('calendario: se repite cada mes con aviso', /RRULE:FREQ=MONTHLY;BYMONTHDAY=4[\s\S]*TRIGGER:-P2D/.test(ics), true);

console.log(`\n${ok} OK, ${bad} fallas`);
process.exit(bad ? 1 : 0);
