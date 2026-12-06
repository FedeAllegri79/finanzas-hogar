// Ejecutar: node tests/calc.test.mjs  (desde la raíz del repositorio)
// Pruebas de cálculo con valores resueltos a mano.
globalThis.localStorage = { _: {}, getItem(k) { return this._[k] ?? null; }, setItem(k, v) { this._[k] = String(v); }, removeItem(k) { delete this._[k]; } };
const S = await import('../app/js/store.js');
const C = await import('../app/js/calc.js');
let ok = 0, bad = 0;
const eq = (name, got, exp, tol = 1e-6) => { const pass = Math.abs(got - exp) <= tol; pass ? ok++ : bad++; console.log(`${pass ? '✓' : '✗'} ${name}: ${got} (esperado ${exp})`); };
const reset = () => S.replaceState(S.emptyState());

// 1-2. División proporcional y saldo entre ustedes
reset();
const ym = '2026-11';
S.upsert('movs', { clase: 'ingreso', monto: 1000, moneda: 'ARS', fecha: '2026-11-05', deQuien: 'fede' });
S.upsert('movs', { clase: 'ingreso', monto: 500, moneda: 'ARS', fecha: '2026-11-05', deQuien: 'april' });
const g1 = S.upsert('movs', { clase: 'fijo', monto: 300, moneda: 'ARS', fecha: '2026-11-10', deQuien: 'compartido', pago: 'fede', medio: 'transferencia' });
S.upsert('movs', { clase: 'variable', monto: 150, moneda: 'ARS', fecha: '2026-11-11', deQuien: 'compartido', pago: 'april', medio: 'debito' });
S.upsert('movs', { clase: 'variable', monto: 90, moneda: 'ARS', fecha: '2026-11-12', deQuien: 'compartido', pago: 'comun', medio: 'debito' });
S.upsert('movs', { clase: 'variable', monto: 60, moneda: 'ARS', fecha: '2026-11-13', deQuien: 'april', pago: 'fede', medio: 'debito' });
S.upsert('transf', { de: 'april', monto: 50, moneda: 'ARS', fecha: '2026-11-20' });
eq('s Fede proporcional', C.shareFede(ym), 2 / 3);
let d = C.divisionMes(ym);
eq('C compartidos', d.C, 540); eq('le toca Fede', d.leTocaF, 300); eq('le toca April', d.leTocaA, 150); eq('Fede pagó de April', d.fPagoA, 60);
eq('saldo (April debe)', d.saldo, 10);
S.upsert('movs', { ...g1, split: { modo: 'pct', fede: 50 } });
d = C.divisionMes(ym);
eq('le toca Fede con reparto 50% en G1', d.leTocaF, 250); eq('saldo con reparto propio', d.saldo, 60);
// Resumen por vista
let r = C.resumenMes(ym, 'hogar');
eq('ingresos hogar', r.ingresos, 1500); eq('gastos hogar', r.gastos, 600); eq('balance hogar', r.balance, 900);
r = C.resumenMes(ym, 'april');
// April: ingreso 500; gastos: G1 300*0.5=150, G2 150/3=50, G3 90/3=30, G4 60 → 290
eq('gastos vista April', r.gastos, 290); eq('balance April', r.balance, 210);

// 3. Tarjeta: USD servicio digital + cuotas ARS, sellos, pago con TC
reset();
const t = S.upsert('tarjetas', { nombre: 'T', titular: 'fede', diaCierre: 25, diaVenc: 5, ivaServDig: 0.21, iibbServDig: 0.02, percepcion: 0.3, sellos: 0.012, ivaIntereses: 0.21, tolerancia: 1 });
S.upsert('tcMes', { id: '2026-12', valor: 1000 });
S.upsert('movs', { clase: 'variable', monto: 20, moneda: 'USD', fecha: '2026-11-10', deQuien: 'fede', medio: 'tarjeta', tarjetaId: t.id, cuotas: 1, tipoConsumo: 'servDigital' });
const c2 = S.upsert('movs', { clase: 'variable', monto: 1000, moneda: 'ARS', fecha: '2026-11-30', deQuien: 'compartido', medio: 'tarjeta', tarjetaId: t.id, cuotas: 2, tipoConsumo: 'local' });
eq('1er resumen compra 10/11 (mes num)', C.primerResumen({ fecha: '2026-11-10', tarjetaId: t.id }) === '2026-12' ? 1 : 0, 1);
eq('1er resumen compra 30/11 → enero', C.primerResumen(c2) === '2027-01' ? 1 : 0, 1);
let rs = C.resumenTarjeta(t, '2026-12');
eq('cuotas USD dic', rs.cuotasUSD, 20); eq('cuotas ARS dic', rs.cuotasARS, 0); eq('impuestos ARS', rs.impARS, 4600); eq('sellos', rs.sellos, 295.2, 1e-9);
eq('estimado ARS', rs.estimadoARS, 4895.2, 1e-9); eq('gasto del mes (sin pagar)', rs.gastoMes, 24895.2, 1e-9);
S.upsert('resumenes', { id: `${t.id}_2026-12`, pagos: [{ fecha: '2026-12-05', ars: 4895.2, usd: 20, tcCompra: 1100 }] });
rs = C.resumenTarjeta(t, '2026-12');
eq('costo del pago', rs.costoPago, 26895.2, 1e-9); eq('saldo sin pagar', rs.saldoSinPagar, 0, 1e-9); eq('estado pagado', rs.estado === 'Pagado' ? 1 : 0, 1);
rs = C.resumenTarjeta(t, '2027-01');
eq('cuota ARS enero', rs.cuotasARS, 500);

// 4. Préstamo con TNA: interés primero, después capital
reset();
const L = S.upsert('prestamos', { acreedor: 'Viejos', deudor: 'fede', moneda: 'ARS', capital: 1000, fecha: '2026-01-01', interesTipo: 'tna', interesValor: 36.5 });
S.upsert('movPrest', { prestamoId: L.id, tipo: 'devolucion', fecha: '2026-01-11', moneda: 'ARS', monto: 500 });
const pd = C.prestamoDetalle(L, '2026-01-21');
eq('interés pagado en devolución', pd.filas[1].interes, 10, 1e-9); eq('capital devuelto', pd.filas[1].capital, 490, 1e-9);
eq('deuda al 21/01', pd.deuda, 515.1, 1e-9);
const pm = C.prestamosMes('2026-01', 'fede');
eq('recibido ene (Fede)', pm.recibido, 1000); eq('dev. capital ene', pm.devCapital, 490, 1e-9); eq('dev. interés ene', pm.devInteres, 10, 1e-9);
const rm = C.resumenMes('2026-01', 'fede');
eq('gasto = solo interés', rm.gastos, 10, 1e-9); eq('balance (préstamo no es ingreso)', rm.balance, -10, 1e-9);
eq('disponible = balance + recibido − capital devuelto', rm.disponible, 500, 1e-9);
eq('% ahorro sin ingresos = null', rm.pctAhorro === null ? 1 : 0, 1);

// 5. Inversiones
reset();
S.setCache({ fx: { casas: { contadoconliqui: { compra: 1000, venta: 1000 }, oficial: { compra: 1000, venta: 1000 } } } });
const A = S.upsert('activos', { tipo: 'cedear', ticker: 'XYZ', usTicker: 'XYZ', ratio: [20, 1], titular: 'fede', nombre: 'XYZ' });
S.upsert('operaciones', { activoId: A.id, tipo: 'compra', fecha: '2026-11-01', cantidad: 10, precio: 20000, moneda: 'ARS', comision: 0, tc: 1000, ahorro: true });
S.setCache({ precios: { XYZ: { c: 500, d: '2026-12-05', at: Date.now() } } });
const ps = C.posicion(A);
eq('costo USD', ps.costo, 200); eq('precio CEDEAR USD', ps.px.usd, 25); eq('valor USD', ps.valorUSD, 250); eq('ganancia USD', ps.gan, 50);
eq('ahorro del mes por compra', C.ahorroNetoMes('2026-11', 'hogar'), 200000);
S.upsert('operaciones', { activoId: A.id, tipo: 'venta', fecha: '2026-11-15', cantidad: 4, precio: 30000, moneda: 'ARS', comision: 0, tc: 1000 });
const ps2 = C.posicion(A);
eq('qty tras venta', ps2.qty, 6); eq('realizado USD', ps2.realizado, 40); eq('costo restante', ps2.costo, 120);
const PF = S.upsert('activos', { tipo: 'plazoFijo', nombre: 'PF', titular: 'hogar', pfCapital: 1000000, pfTna: 36.5, pfAlta: '2026-11-01', pfDias: 30 });
eq('plazo fijo interés a 10 días', C.plazoFijoValor(PF, '2026-11-11').interes, 10000, 1e-6);
eq('plazo fijo tope al vencimiento', C.plazoFijoValor(PF, '2027-01-01').interes, 30000, 1e-6);

// 6. Fusión para sync
const a = { config: { updatedAt: 1 }, movs: [{ id: 'x', monto: 1, updatedAt: 10 }, { id: 'y', monto: 2, updatedAt: 10 }] };
const b = { config: { updatedAt: 2, tcRef: 9 }, movs: [{ id: 'x', monto: 5, updatedAt: 20 }, { id: 'y', deleted: true, updatedAt: 15 }, { id: 'z', monto: 3, updatedAt: 5 }] };
const m = S.mergeStates(a, b);
eq('gana el más nuevo', m.movs.find((r) => r.id === 'x').monto, 5); eq('baja se propaga', m.movs.find((r) => r.id === 'y').deleted ? 1 : 0, 1); eq('registro nuevo del otro teléfono', m.movs.length, 3); eq('config más nueva', m.config.tcRef, 9);
const m2 = S.mergeStates(b, a);
eq('fusión simétrica (x)', m2.movs.find((r) => r.id === 'x').monto, 5);

// 7. Correcciones de la revisión
reset();
const t2 = S.upsert('tarjetas', { nombre: 'T2', titular: 'fede', diaCierre: 25, diaVenc: 5, tolerancia: 1 });
const cm = S.upsert('movs', { clase: 'variable', monto: 100, moneda: 'ARS', fecha: '2026-11-10', deQuien: 'fede', medio: 'tarjeta', tarjetaId: t2.id, cuotas: 1 });
eq('consumo con tarjeta no cuenta en noviembre', C.resumenMes('2026-11').gastos, 0);
S.remove('tarjetas', t2.id);
eq('tarjeta borrada: el consumo cuenta como gasto normal', C.resumenMes('2026-11').gastos, 100);
// control con solo USD real
reset();
const t3 = S.upsert('tarjetas', { nombre: 'T3', titular: 'fede', diaCierre: 25, diaVenc: 5, tolerancia: 1 });
S.upsert('tcMes', { id: '2026-12', valor: 1000 });
S.upsert('movs', { clase: 'variable', monto: 20, moneda: 'USD', fecha: '2026-11-10', deQuien: 'fede', medio: 'tarjeta', tarjetaId: t3.id, cuotas: 1 });
S.upsert('resumenes', { id: `${t3.id}_2026-12`, realUSD: 20, realARS: '' });
eq('control OK con solo USD real', C.resumenTarjeta(t3, '2026-12').control.ok ? 1 : 0, 1);
// pagos de tarjeta: se unen al sincronizar
const ra = { config: {}, resumenes: [{ id: 'r1', updatedAt: 10, pagos: [{ id: 'p1', ars: 1, updatedAt: 10 }] }] };
const rb = { config: {}, resumenes: [{ id: 'r1', updatedAt: 11, pagos: [{ id: 'p2', ars: 2, updatedAt: 11 }] }] };
eq('pagos de los dos teléfonos se conservan', S.mergeStates(ra, rb).resumenes[0].pagos.length, 2);
// config por clave
const ca = { config: { tcRef: 1, finnhubKey: 'k', _ts: { tcRef: 5, finnhubKey: 20 }, updatedAt: 20 } };
const cb = { config: { tcRef: 2, finnhubKey: '', _ts: { tcRef: 30, finnhubKey: 1 }, updatedAt: 30 } };
const mc = S.mergeStates(ca, cb).config;
eq('config: tcRef más nuevo', mc.tcRef, 2); eq('config: finnhubKey no se pisa', mc.finnhubKey === 'k' ? 1 : 0, 1);
// split acotado
eq('reparto propio acotado a 100 %', C.fracDe({ deQuien: 'compartido', monto: 100, split: { modo: 'monto', fede: 150 } }, 'fede', '2026-11'), 1);
// préstamo USD usa su TC
reset();
const LU = S.upsert('prestamos', { acreedor: 'X', deudor: 'fede', moneda: 'USD', capital: 100, fecha: '2026-03-02', tcOp: 1200, interesTipo: 'ninguno' });
eq('préstamo USD recibido usa su TC', C.prestamosMes('2026-03', 'fede').recibido, 120000);
// préstamo del hogar devuelto por Fede genera deuda de April
reset();
S.upsert('movs', { clase: 'ingreso', monto: 100, moneda: 'ARS', fecha: '2026-04-01', deQuien: 'fede' });
S.upsert('movs', { clase: 'ingreso', monto: 100, moneda: 'ARS', fecha: '2026-04-01', deQuien: 'april' });
const LH = S.upsert('prestamos', { acreedor: 'Y', deudor: 'hogar', moneda: 'ARS', capital: 1000, fecha: '2026-04-02', interesTipo: 'ninguno' });
S.upsert('movPrest', { prestamoId: LH.id, tipo: 'devolucion', fecha: '2026-04-20', monto: 1000, pago: 'fede' });
eq('April debe la mitad del capital que devolvió Fede', C.divisionMes('2026-04').saldo, 500);
eq('el capital no es gasto en el balance', C.resumenMes('2026-04').gastos, 0);
// plazo fijo sin fecha no rompe
eq('plazo fijo sin fecha de alta', C.plazoFijoValor({ pfCapital: 100, pfTna: 10, pfDias: 30 }).interes, 0);
// pago de tarjeta borrado no cuenta
reset();
const t4 = S.upsert('tarjetas', { nombre: 'T4', titular: 'fede', diaCierre: 25, diaVenc: 5, tolerancia: 1 });
S.upsert('movs', { clase: 'variable', monto: 100, moneda: 'ARS', fecha: '2026-11-10', deQuien: 'fede', medio: 'tarjeta', tarjetaId: t4.id, cuotas: 1 });
S.upsert('resumenes', { id: `${t4.id}_2026-12`, pagos: [{ id: 'a', ars: 100, deleted: true }] });
eq('pago borrado no cuenta', C.resumenTarjeta(t4, '2026-12').saldoSinPagar, 100);

console.log(`\n${ok} OK, ${bad} fallas`);
process.exit(bad ? 1 : 0);
