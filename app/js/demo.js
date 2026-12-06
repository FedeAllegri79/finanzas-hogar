// Datos de ejemplo (ficticios) para probar la app. Se borran desde Ajustes → Borrar todo.
import { upsert } from './store.js';
import { D } from './util.js';

export function cargarDemo() {
  const m0 = D.thisMonth(), m1 = D.addMonths(m0, -1), m2 = D.addMonths(m0, -2);
  const visa = upsert('tarjetas', { nombre: 'Visa (ejemplo)', banco: 'Banco', titular: 'fede', diaCierre: 26, diaVenc: 4, ivaServDig: 0.21, iibbServDig: 0.02, percepcion: 0.3, sellos: 0.012, ivaIntereses: 0.21, tolerancia: 500, limite: 2300000 });
  const master = upsert('tarjetas', { nombre: 'Master (ejemplo)', banco: 'Banco', titular: 'april', diaCierre: 26, diaVenc: 4, ivaServDig: 0.21, iibbServDig: 0.02, percepcion: 0.3, sellos: 0.012, ivaIntereses: 0.21, tolerancia: 500, limite: 2300000 });
  for (const ym of [m2, m1, m0]) {
    upsert('movs', { clase: 'ingreso', desc: 'Sueldo', categoriaId: 'cat_ingreso_sueldo', monto: 1800000, moneda: 'ARS', fecha: D.dateIn(ym, 5), deQuien: 'fede' });
    upsert('movs', { clase: 'ingreso', desc: 'Sueldo', categoriaId: 'cat_ingreso_sueldo', monto: 1200000, moneda: 'ARS', fecha: D.dateIn(ym, 5), deQuien: 'april' });
    upsert('movs', { clase: 'fijo', desc: 'Alquiler', categoriaId: 'cat_fijo_alquiler_hipoteca', monto: 650000, moneda: 'ARS', fecha: D.dateIn(ym, 10), deQuien: 'compartido', pago: 'fede', medio: 'transferencia', estado: 'pagado' });
    upsert('movs', { clase: 'fijo', desc: 'Expensas', categoriaId: 'cat_fijo_expensas', monto: 120000, moneda: 'ARS', fecha: D.dateIn(ym, 10), deQuien: 'compartido', pago: 'april', medio: 'transferencia', estado: 'pagado' });
    upsert('movs', { clase: 'variable', desc: 'Supermercado', categoriaId: 'cat_variable_supermercado', monto: 180000, moneda: 'ARS', fecha: D.dateIn(ym, 12), deQuien: 'compartido', pago: 'comun', medio: 'debito' });
    upsert('movs', { clase: 'variable', desc: 'Cena', categoriaId: 'cat_variable_comida_afuera_delivery', monto: 60000, moneda: 'ARS', fecha: D.dateIn(ym, 18), deQuien: 'compartido', medio: 'tarjeta', tarjetaId: visa.id, cuotas: 1, tipoConsumo: 'local', pago: 'fede' });
    upsert('auto', { fecha: D.dateIn(ym, 8), importe: 55000, litros: 40, estacion: 'YPF', combustible: 'Nafta Súper', deQuien: 'compartido', pago: 'fede' });
    upsert('ahorros', { tipo: 'deposito', fecha: D.dateIn(ym, 6), moneda: 'USD', monto: 300, tcOp: 1450, deQuien: 'compartido', instrumento: 'Dólares billete' });
  }
  upsert('movs', { clase: 'variable', desc: 'Heladera', categoriaId: 'cat_variable_hogar', monto: 900000, moneda: 'ARS', fecha: D.dateIn(m2, 20), deQuien: 'compartido', medio: 'tarjeta', tarjetaId: master.id, cuotas: 6, tipoConsumo: 'local', pago: 'april' });
  upsert('movs', { clase: 'variable', desc: 'Claude', categoriaId: 'cat_variable_tecnologia', monto: 20, moneda: 'USD', fecha: D.dateIn(m1, 11), deQuien: 'fede', medio: 'tarjeta', tarjetaId: visa.id, cuotas: 1, tipoConsumo: 'servDigital', pago: 'fede' });
  const p = upsert('prestamos', { acreedor: 'Mis viejos', deudor: 'fede', moneda: 'ARS', capital: 500000, fecha: D.dateIn(m1, 2), interesTipo: 'ninguno', motivo: 'Fijos hasta cobrar' });
  upsert('movPrest', { prestamoId: p.id, tipo: 'devolucion', fecha: D.dateIn(m1, 6), moneda: 'ARS', monto: 300000, pago: 'fede' });
  const meta = upsert('metas', { nombre: 'Fondo de emergencia', moneda: 'USD', objetivo: 5000, fechaObjetivo: D.dateIn(D.addMonths(m0, 10), 1) });
  upsert('ahorros', { tipo: 'deposito', fecha: D.dateIn(m0, 7), moneda: 'USD', monto: 200, tcOp: 1460, deQuien: 'compartido', instrumento: 'Cuenta en USD', destino: meta.id });
  const v = upsert('viajes', { nombre: 'Viaje (ejemplo)', destino: 'Miami', ida: D.dateIn(D.addMonths(m0, 4), 10), vuelta: D.dateIn(D.addMonths(m0, 4), 17), viajeros: 2 });
  upsert('viajeItems', { viajeId: v.id, rubro: 'Transporte', detalle: 'Pasajes', moneda: 'USD', presupuestado: 1600, estado: 'pendiente' });
  upsert('viajeItems', { viajeId: v.id, rubro: 'Alojamiento', detalle: 'Hotel 7 noches', moneda: 'USD', presupuestado: 1400, estado: 'pendiente' });
  const a = upsert('activos', { tipo: 'cedear', ticker: 'SPY', usTicker: 'SPY', nombre: 'SPDR S&P 500 ETF', ratio: [20, 1], titular: 'fede' });
  upsert('operaciones', { activoId: a.id, tipo: 'compra', fecha: D.dateIn(m2, 15), cantidad: 30, precio: 40000, moneda: 'ARS', comision: 1200, tc: 1480, ahorro: true });
  upsert('activos', { tipo: 'plazoFijo', nombre: 'Plazo fijo (ejemplo)', titular: 'hogar', pfCapital: 1000000, pfTna: 32, pfAlta: D.dateIn(m0, 1), pfDias: 30, ahorroPF: false });
  upsert('recurrentes', { clase: 'fijo', desc: 'Internet', categoriaId: 'cat_fijo_internet', monto: 35000, moneda: 'ARS', dia: 15, deQuien: 'compartido', pago: 'comun', medio: 'debitoAuto', activo: true, desde: m0 });
}
