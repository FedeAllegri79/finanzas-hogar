# Finanzas del hogar

App para llevar las finanzas de **Fede y April** desde el celular: ingresos, gastos, tarjetas en cuotas, división de gastos entre los dos, préstamos, ahorros, metas, viajes, auto, inflación e inversiones.

Reemplaza la planilla `Finanzas.xlsx` y suma la cartera de inversiones. Es una **PWA**: se abre en Safari, se agrega a la pantalla de inicio y funciona como una app, también sin internet.

**App:** https://fedeallegri79.github.io/finanzas-hogar/

## Qué hace

| Sección | Para qué |
|---|---|
| Resumen | Balance del mes, % de ahorro, en qué se fue la plata, vencimientos, quién le debe a quién. Vista Hogar / Fede / April |
| Movimientos | Ingresos, gastos fijos y variables; fijos mensuales que se cargan con un toque |
| Tarjetas | Cuotas, impuestos (IVA/IIBB servicios digitales, percepción), sellos, resumen estimado vs. real, pagos en pesos y dólares |
| División | 50/50, proporcional a ingresos o % propio; reparto propio por gasto; saldo acumulado y transferencias |
| Préstamos | Plata prestada (por ej. de los padres): suma al disponible sin contar como ingreso; devoluciones parciales e interés |
| Ahorros · Metas · Viajes | Depósitos/retiros en ARS y USD, objetivos con fecha, presupuesto de viajes |
| Auto · Inflación | Consumo de combustible; gastos e ingresos contra el IPC |
| Importar | Resúmenes de tarjeta Visa/Mastercard y comprobantes de Galicia (PDF o foto) se leen en el teléfono y completan consumos, cuotas, totales, pagos y fijos |
| Inversiones | CEDEARs (por ratio BYMA), acciones, bonos, ON, FCI, plazo fijo, dólares y cripto; ganancia, comparación con el S&P 500 y datos de cada empresa |

## Cómo está armado

```
app/        La app publicada (HTML + CSS + JavaScript, sin dependencias ni build)
  js/       store (datos y fusión) · sync + crypto (sincronización cifrada) · calc (todos los cálculos)
            fx (tipo de cambio) · prices (cotizaciones) · forms · views1-3 · ui · app (arranque)
  js/importar/  extraer (pdf.js + OCR) · parse (lectores por formato) · plan (propuesta revisable y reglas)
  data/     Ratios de CEDEARs (BYMA) e historial de SPY
  vendor/   pdf.js (Mozilla, Apache-2.0) y tesseract.js (Apache-2.0): leer PDF e imágenes sin internet
docs/       Guía de instalación, arquitectura, cálculos y seguridad
tests/      Pruebas de cálculo e importación (Node, con documentos ficticios) y de sincronización (Playwright).
            tests/privado/ (no se sube) guarda pruebas con documentos reales
.github/    Publicación automática en GitHub Pages (corre las pruebas antes)
```

## Datos y privacidad

- Los datos viven en cada teléfono y se sincronizan con el repositorio **privado** [`finanzas-datos`](https://github.com/FedeAllegri79/finanzas-datos), **cifrados con AES-256** con una contraseña que solo conocen ustedes.
- Este repositorio es público porque solo tiene el código: no tiene datos, claves ni tokens.
- Detalle en [docs/seguridad.md](docs/seguridad.md).

## Documentación

- [Guía de instalación](docs/guia-instalacion.md): activar la app y configurar los dos iPhones
- [Arquitectura](docs/arquitectura.md): cómo se guardan y sincronizan los datos
- [Cálculos](docs/calculos.md): fórmulas y supuestos (el registro de supuestos está ahí)
- [Seguridad](docs/seguridad.md)
- [Cambios](CHANGELOG.md)

## Desarrollo

```bash
npm test                 # pruebas de cálculo e importación (Node 18+)
npm run serve            # sirve app/ en http://localhost:8765
npm run e2e              # sincronización de punta a punta (requiere Playwright)
```

Cada push a `main` corre las pruebas y, si pasan, publica `app/` en GitHub Pages. Al cambiar archivos de la app, subir `VERSION` en `app/sw.js` para que los teléfonos tomen la versión nueva.
