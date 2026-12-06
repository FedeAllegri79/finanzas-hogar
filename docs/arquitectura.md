# Arquitectura

## Resumen

- **PWA estática**: HTML + CSS + JavaScript (módulos ES) sin frameworks ni paso de build. Se publica la carpeta `app/` tal cual.
- **Local primero**: todo el estado vive en IndexedDB del teléfono. La app funciona sin conexión; el service worker (`app/sw.js`) guarda los archivos.
- **Sincronización**: un archivo cifrado en el repositorio privado `finanzas-datos`, vía la API de contenidos de GitHub.

## Módulos (`app/js/`)

| Archivo | Responsabilidad |
|---|---|
| `app.js` | Arranque, navegación por pestañas, botón +, tema |
| `ctx.js` | Estado de navegación (vista, mes, filtro Hogar/Fede/April) |
| `store.js` | Estado, colecciones, IndexedDB, reloj híbrido y **fusión por registro** |
| `sync.js` | Ciclo bajar → descifrar → fusionar → cifrar → subir, con control de concurrencia |
| `crypto.js` | AES-256-GCM + PBKDF2 (Web Crypto) |
| `calc.js` | **Todos los cálculos**: resumen, división, tarjetas, préstamos, ahorros, inflación, inversiones |
| `fx.js` | Tipo de cambio del día (dolarapi.com) e historial (argentinadatos.com) |
| `prices.js` | Precios (Finnhub, CoinGecko) y datos de empresas |
| `forms.js` | Formularios de alta/edición |
| `views1.js` | Resumen, Movimientos, Tarjetas |
| `views2.js` | Inversiones |
| `views3.js` | Menú "Más": División, Préstamos, Ahorros, Metas, Viajes, Auto, Inflación, Fijos, Categorías, Ajustes |
| `ui.js` | Hoja inferior, formularios genéricos, gráficos SVG, toasts |
| `util.js` | Fechas, formato de dinero, utilidades |
| `demo.js` | Datos de ejemplo ficticios |

## Modelo de datos

Cada registro lleva `id`, `updatedAt` (reloj híbrido), `by` (quién lo cargó) y, si se borró, `deleted: true` (lápida).

| Colección | Contenido |
|---|---|
| `movs` | Ingresos, gastos fijos y variables. Con `medio: 'tarjeta'` son consumos de tarjeta (`tarjetaId`, `cuotas`, `tipoConsumo`, `primerResumen`) |
| `recurrentes` | Plantillas de fijos mensuales. Al generarse, el gasto toma id `<plantilla>_<YYYY-MM>` |
| `categorias` | Con ids fijos para las del Excel (`cat_<tipo>_<nombre>`) y presupuesto opcional |
| `tarjetas`, `resumenes` | Tarjetas y datos reales de cada resumen (id `<tarjeta>_<YYYY-MM>`), con pagos por id |
| `transf` | Transferencias entre Fede y April |
| `prestamos`, `movPrest` | Préstamos recibidos y sus devoluciones/ampliaciones |
| `ahorros`, `metas`, `viajes`, `viajeItems` | Ahorro y objetivos |
| `auto`, `ipc`, `tcMes`, `divMes` | Combustible, IPC mensual, TC por mes, método de división por mes |
| `activos`, `operaciones`, `snapshots` | Inversiones y foto diaria del valor de la cartera |
| `config` | Nombres, tipo de cambio, método de división, API key. Cada clave con su propia marca de tiempo |

## Sincronización

1. **Bajar** `datos/finanzas.enc.json` y su `sha`.
2. **Descifrar** con la contraseña.
3. **Fusionar**: por cada registro gana el `updatedAt` más alto; las lápidas propagan bajas; los pagos de un mismo resumen se unen por id; `config` se fusiona por clave; se conservan colecciones desconocidas (de una versión más nueva).
4. **Cifrar y subir** con el `sha` leído. Si el otro teléfono subió en el medio, GitHub responde 409/422 y se repite el ciclo (hasta 4 veces).

Cuándo sincroniza: al abrir la app, al volver a ella, 2,5 s después de cada cambio y cada 2 minutos con la app abierta.

Cada subida es un commit en `finanzas-datos`: queda un historial completo de versiones (cifradas).

**Reloj híbrido**: `updatedAt = max(ahora, mayor marca vista + 1)`. Evita que un teléfono con la hora atrasada pierda siempre.

## Tipo de cambio

TC usado de un mes, en orden:
1. El cargado a mano o el congelado para ese mes (`tcMes`).
2. Mes en curso: cotización del día.
3. Mes cerrado: cierre del último día hábil del historial. Se congela solo si hay historial real, así los dos teléfonos usan el mismo valor.
4. Si no hay datos (sin conexión): la cotización de hoy, sin congelar, o el TC de respaldo de Ajustes.
