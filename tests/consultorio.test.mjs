// Pruebas del Consultorio con comprobantes INVENTADOS (mismo formato que Cuenta DNI, Mercado Pago y Galicia).
// Ejecutar: node tests/consultorio.test.mjs
globalThis.localStorage = { _: {}, getItem(k) { return this._[k] ?? null; }, setItem(k, v) { this._[k] = String(v); }, removeItem(k) { delete this._[k]; } };
const S = await import('../app/js/store.js');
const K = await import('../app/js/consultorio/datos.js');
const { leerCobro, detectarCobro } = await import('../app/js/consultorio/leer.js');

let ok = 0, bad = 0;
const eq = (name, got, exp, tol = 0.005) => { const pass = typeof exp === 'number' ? Math.abs(got - exp) <= tol : got === exp; pass ? ok++ : bad++; console.log(`${pass ? '✓' : '✗'} ${name}: ${got} (esperado ${exp})`); };
const pag = (s) => [s.trim().split('\n').map((l) => l.trim())];

const DNI = pag(`a TA cuenta
x- DNI
S Comprobante de transferencia
Importe
S 20.000,00
Origen
Laura Gomez
30.111.222
Para
JUANA,PEREZ
CBU: 0000000000000000000001
CUIL: 27300000001
Motivo
Varios
Referencia
psico
Código de referencia
00000001
01/12/2026 - 17:36:30hs`);
const MP = pag(`mercado
pago
Comprobante de transferencia
5/diciembre/2026 alas 17:21.
$ 25.000
Motivo: Varios
Origen y destino
Pedro Ruiz
Mercado Pago
CVU: 0000000000000000000002
CUIT/CUIL: 20-30333444-5
GS Juana Perez
Mercado Pago
CVU: 0000000000000000000003
CUIT/CUIL: 27-30000000-1
N.* de operación de Mercado Pago
100000000002`);
const GAL = pag(`< Detalle
Movimiento
CREDITO TRANSFERENCIA COELSA
Laura Gomez
27301112229
Fecha
09/12/26
Crédito
$20.000,00`);

eq('detecta Cuenta DNI / MP / Galicia', [DNI, MP, GAL].map((d) => detectarCobro(d[0])).join(' '), 'cuentadni mp galicia');
const a = leerCobro(DNI), b = leerCobro(MP), c = leerCobro(GAL);
eq('Cuenta DNI: "$" leído como "S"', `${a.monto} ${a.fecha} ${a.pagador} ${a.pagadorDoc} ${a.ref}`, '20000 2026-12-01 Laura Gomez 30111222 00000001');
eq('Mercado Pago: monto sin centavos y fecha en letras', `${b.monto} ${b.fecha} ${b.pagador} ${b.pagadorDoc} ${b.ref}`, '25000 2026-12-05 Pedro Ruiz 20303334445 100000000002');
eq('Mercado Pago: destino sin ruido del OCR', b.destino, 'Juana Perez');
eq('Galicia: transferencia recibida', `${c.monto} ${c.pagador} ${c.pagadorDoc}`, '20000 Laura Gomez 27301112229');
eq('mismo pagador con DNI y con CUIL', K.docKey(a.pagadorDoc) === K.docKey(c.pagadorDoc), true);

S.replaceState(S.emptyState());
const p1 = K.guardar('pacientes', { nombre: 'Tomás Gomez', cuitFactura: '27301112229', honorario: 20000, pagadores: [{ nombre: 'Laura Gomez', doc: '30111222' }] });
const p2 = K.guardar('pacientes', { nombre: 'Pedro Ruiz', cuitFactura: '20303334445', honorario: 25000, pagadores: [{ nombre: 'Pedro Ruiz', doc: '20303334445' }] });
K.guardar('cobros', { fecha: '2026-12-01', monto: 20000, pacienteId: p1.id, banco: 'Cuenta DNI', pagador: 'Laura Gomez' });
K.guardar('cobros', { fecha: '2026-12-09', monto: 20000, pacienteId: p1.id, banco: 'Galicia' });
K.guardar('cobros', { fecha: '2026-12-05', monto: 25000, pacienteId: p2.id, banco: 'Mercado Pago' });
K.guardar('cobros', { fecha: '2027-01-03', mes: '2026-12', monto: 25000, pacienteId: p2.id, banco: 'Mercado Pago' }); // pagó en enero sesiones de diciembre
const R = K.resumenMes('2026-12');
eq('diciembre: 2 pacientes, total', `${R.filas.length} ${R.total}`, '2 90000');
const d = K.datosFactura(R.filas.find((f) => f.pid === p1.id), '2026-12', '2026-12-30');
eq('factura: período del mes', `${d.desde} ${d.hasta}`, '2026-12-01 2026-12-31');
eq('factura: CUIT del padre/madre del menor', `${d.tipoDoc} ${d.nroDoc}`, 'CUIT 27301112229');
eq('factura: 2 sesiones × honorario', `${d.cantidad} ${d.precio} ${d.total}`, '2 20000 40000');
eq('factura: detalle con mes', d.detalle, 'Sesiones de psicoterapia individual - Diciembre 2026');
K.guardar('facturas', { id: `2026-12_${p1.id}`, ym: '2026-12', pacienteId: p1.id, numero: '00002-00000010' });
eq('facturadas 1 de 2', K.resumenMes('2026-12').facturadas, 1);
// Al hogar pasa solo el total por mes de cobro, como ingreso de April
K.sumarAlHogar();
const ing = S.live('movs').filter((m) => m.consultorio).map((m) => `${m.id}:${m.monto}:${m.deQuien}`).sort().join(' ');
eq('hogar: ingreso de April por mes', ing, 'cons_2026-12:65000:april cons_2027-01:25000:april');
eq('hogar: sin nombres de pacientes', JSON.stringify(S.live('movs')).includes('Gomez'), false);
// Fusión entre teléfonos: gana lo más nuevo por registro, las bajas no reviven
const otro = JSON.parse(JSON.stringify(K.cs));
K.borrar('cobros', K.vivos('cobros')[0].id);
const f = K.fusionar(otro, K.cs);
eq('fusión: la baja se mantiene', f.cobros.filter((x) => !x.deleted).length, 3);

console.log(`\n${ok} OK, ${bad} fallas`);
process.exit(bad ? 1 : 0);
