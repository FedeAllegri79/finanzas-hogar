# Cambios

## 1.6.2 — 2026-12-06
- **Cuotas pagadas:** una cuota cuenta como pagada si ya venció **o si el pago del mes la cubre**. Antes, un pago de Mercado Pago hecho antes del vencimiento (el 5 para el 11) dejaba la cuota como pendiente.

## 1.6.1 — 2026-12-06
- **Mercado Pago "Detalle del pago":** una sola captura carga todas las compras del vencimiento con su nombre real, cuota y "Cuota n de N"; reconoce las ya cargadas (y les pone el nombre si tenían uno genérico).
- **Mercado Crédito:** si un pago incluye cuotas de compras que no están en la app (por ejemplo, las últimas cuotas de compras viejas), la diferencia se muestra aparte como "Cuotas de compras no cargadas" en vez de inflar las compras cargadas.

## 1.6.0 — 2026-12-06
- **Inflación y economía** (antes "Inflación"): indicadores de argentinadatos.com (inflación mensual, interanual y acumulada del año, riesgo país, brecha MEP/oficial, plazos fijos por banco con su tasa real) y **aumentos vs. inflación** de cada fijo mensual y de cada ingreso en los últimos 12 meses. El IPC oficial completa solo la tabla (lo cargado a mano no se pisa).
- Tabla de inflación: un mes sin gastos cargados ya no figura como baja del 100 %, y el aviso de IPC faltante no cuenta los meses que el INDEC todavía no publicó.
- **Actualizaciones:** el código se revalida siempre contra GitHub Pages y la app se recarga sola cuando llega una versión nueva.
- **Zoom:** bloqueo reforzado del pellizco en iPhone.

## 1.5.0 — 2026-12-06
- **Lectura de capturas:** las capturas en resolución completa del iPhone se achican a 800 px antes del OCR (leía un dígito de más en los importes); si un importe sale mal formado se relee. Los pagos detectan el movimiento aunque falte el rótulo "Movimiento", el importe se puede corregir en la revisión y avisa si supera el total del resumen.
- **Control del resumen sin diferencias falsas:** al importar el resumen se guardan los impuestos reales (IVA, percepciones, sellos) y se usan en lugar de los estimados.
- Categoría de ingreso **Honorarios profesionales** (la usa el consultorio).
- **Sin zoom:** no se puede pellizcar ni hacer doble toque, y los campos ya no agrandan la pantalla al tocarlos.
- **Gráficos:** anillo de gastos por categoría y % de ahorro de 12 meses (Resumen), cuotas ya comprometidas por tarjeta (Tarjetas), cobrado por mes y total de 12 meses (Consultorio).

## 1.4.0 — 2026-12-06
- **Consultorio** (Más → Consultorio), para los cobros de pacientes de April:
  - Espacio aparte con **contraseña propia**, cifrado en `datos/consultorio.enc.json`; cada comprobante va en su propio archivo cifrado. Desde el otro teléfono no se puede leer.
  - Lee comprobantes de transferencias recibidas de **Cuenta DNI**, **Mercado Pago** y **Galicia** (foto o PDF). Reconoce a quien paga por DNI/CUIT y asigna el cobro a su paciente (sirve para menores que pagan los padres).
  - Por mes y paciente: total cobrado y **datos para Comprobantes en línea** (Factura C, Servicios, período del mes, consumidor final con CUIT, detalle "Sesiones de psicoterapia individual - Mes Año") con botones para copiar. Marcar como facturada.
  - **Reporte del mes** en PDF (resumen + todos los comprobantes) y CSV.
  - Al hogar pasa solo el total cobrado de cada mes como ingreso de April (se puede desactivar).

## 1.3.0 — 2026-12-06
- **Pagos de tarjeta por captura:** la captura de *Detalle* de la app Galicia (débito automático u operación) se suma como pago del resumen que corresponde; acepta varios pagos por resumen. Si se debitó el saldo en dólares ("SALDO EN USD COTIZACION"), se registra en USD con ese TC. El "SU PAGO" del resumen siguiente reconoce el pago ya cargado (mismo importe, fecha ±3 días). En la tarjeta, **Registrar pago** ofrece subir capturas o cargar a mano.
- **Mercado Crédito:** cuenta propia de compras en cuotas, aparte de las tarjetas Galicia. Lee la captura de la compra, su "Detalle de las cuotas" y el comprobante de pago (capital, interés e IVA). Cada compra se puede asignar a Fede, April o compartida.
- **Transferencias recibidas:** la captura de una transferencia que te hace April se registra como pago de su parte (baja el saldo entre ustedes) o, si elegís, como ingreso. Se recuerda por CUIT.
- **Compra y venta de dólares** (PDF "Detalle de la operación"): ahorro en USD al TC del boleto, o "no es ahorro: para pagar la tarjeta en USD" (anota el TC en ese pago).
- **Débitos automáticos de la tarjeta → fijos mensuales** con la tarjeta: el mes siguiente ya aparecen como estimado y el resumen los completa.
- **Faltan en el mes:** en Importar, lista de fijos sin comprobante y tarjetas con saldo sin pagar.
- **Vencimientos al calendario:** archivo .ics con el vencimiento de cada tarjeta y fijo, repetido cada mes y con aviso.

## 1.2.0 — 2026-12-05
- **Importar** resúmenes de tarjeta (Visa y Mastercard de Galicia) y comprobantes (pagos de servicios, transferencias, tasas municipales), en **PDF o foto**. Todo se lee en el teléfono (pdf.js + OCR con tesseract.js, sin internet).
- Del resumen: crea la tarjeta si no existe, carga cada consumo con sus cuotas, los débitos automáticos como fijos, el total real y los pagos del resumen anterior. Avisa si la suma no cuadra con el total.
- De los comprobantes: completa el fijo mensual del mes (o lo crea), lo marca pagado y actualiza el monto estimado.
- Pantalla de revisión antes de guardar; lo que se corrige se aprende. No duplica al reimportar ni si ya estaba cargado a mano.
- Reglas iniciales de clasificación (prepaga, seguros, patente, peajes, servicios, alquiler, expensas, internet) y consumos de la tarjeta adicional como gasto de quien la usa.
- "Seguimiento desde" (Ajustes): antes de ese mes no cuentan los resúmenes de tarjeta ni el saldo entre ustedes.

## 1.1.0 — 2026-12-05
- Sincronización en el repositorio **privado** `finanzas-datos` (antes: gist), con **cifrado AES-256-GCM** y contraseña compartida.
- Control de concurrencia por `sha`: dos teléfonos subiendo a la vez ya no pueden pisarse.
- La app no sincroniza si el repositorio de datos es público.
- Proyecto reorganizado: `app/`, `docs/`, `tests/`, publicación automática en GitHub Pages con pruebas previas.

## 1.0.0 — 2026-12-05
- Primera versión: todo el Excel (ingresos, fijos, variables, tarjetas, resúmenes, división, ahorros, auto, inflación, viajes, metas), préstamos e inversiones.
- Correcciones tras revisión independiente: TC de meses cerrados solo con historial real; consumos de tarjetas borradas cuentan como gasto normal; fijos sin duplicados al sincronizar; préstamo en USD usa su TC; pagos de tarjeta y ajustes se fusionan por elemento/clave; reloj híbrido; inflación con meses contiguos; control del resumen por moneda; reparto propio acotado.
