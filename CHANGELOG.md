# Cambios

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
