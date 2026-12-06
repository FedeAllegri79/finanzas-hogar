# Cambios

## 1.1.0 — 2026-12-05
- Sincronización en el repositorio **privado** `finanzas-datos` (antes: gist), con **cifrado AES-256-GCM** y contraseña compartida.
- Control de concurrencia por `sha`: dos teléfonos subiendo a la vez ya no pueden pisarse.
- La app no sincroniza si el repositorio de datos es público.
- Proyecto reorganizado: `app/`, `docs/`, `tests/`, publicación automática en GitHub Pages con pruebas previas.

## 1.0.0 — 2026-12-05
- Primera versión: todo el Excel (ingresos, fijos, variables, tarjetas, resúmenes, división, ahorros, auto, inflación, viajes, metas), préstamos e inversiones.
- Correcciones tras revisión independiente: TC de meses cerrados solo con historial real; consumos de tarjetas borradas cuentan como gasto normal; fijos sin duplicados al sincronizar; préstamo en USD usa su TC; pagos de tarjeta y ajustes se fusionan por elemento/clave; reloj híbrido; inflación con meses contiguos; control del resumen por moneda; reparto propio acotado.
