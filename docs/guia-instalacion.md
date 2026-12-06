# Guía de instalación

Se hace una sola vez. Orden: **1 → 2 → 3 en la compu**, después **4 en el iPhone de Fede** y **5 en el de April**.

## 1. Activar la publicación (GitHub Pages)

1. Entrá a https://github.com/FedeAllegri79/finanzas-hogar/settings/pages
2. En **Build and deployment → Source**, elegí **GitHub Actions**.
3. Andá a la pestaña **Actions** del repositorio. Si el workflow "Publicar app" no corrió todavía, abrilo y tocá **Run workflow**.
4. Cuando termine (tilde verde), la app queda en **https://fedeallegri79.github.io/finanzas-hogar/**

## 2. Crear el token para sincronizar

1. Entrá a https://github.com/settings/personal-access-tokens/new
2. Completá:
   - **Token name:** `finanzas-app`
   - **Expiration:** *No expiration* (el token está limitado a un solo repositorio y los datos están cifrados; si se pierde un teléfono, se borra a mano)
   - **Repository access:** *Only select repositories* → `finanzas-datos` (solo ese)
   - **Permissions → Repository permissions → Contents:** *Read and write* (Metadata queda en *Read-only* solo)
3. **Generate token** y copialo (empieza con `github_pat_`). GitHub no lo vuelve a mostrar.

> El token solo puede leer y escribir `finanzas-datos`. No toca tus otros repositorios.

## 3. Elegir la contraseña de datos

- Mínimo 10 caracteres. Mejor una frase: `tres-palabras-que-recuerden-2027`.
- La usan **los dos** teléfonos. Guardenla en un gestor de contraseñas.
- **Si se pierde, los datos de GitHub no se pueden recuperar** (los de cada teléfono siguen ahí y se pueden exportar).

## 4. iPhone de Fede (primero)

1. Abrí **Safari** (tiene que ser Safari) → https://fedeallegri79.github.io/finanzas-hogar/
2. **Compartir → Agregar a inicio → Agregar**.
3. **Abrí la app desde el ícono** del inicio. En iPhone la app instalada guarda sus datos aparte de Safari: configurá siempre dentro de la app.
4. **Más → Ajustes:**
   - *Este teléfono es de:* **Fede**
   - *Sincronización cifrada:* el repositorio ya viene puesto. Pegá el **token** y escribí la **contraseña** → **Conectar**.
   - Va a decir que no hay datos: aceptá **crear el archivo cifrado** y repetí la contraseña.
   - *Inversiones* (opcional): pegá la API key gratuita de https://finnhub.io
5. Cargá las **tarjetas** (día de cierre y de vencimiento) y los **Fijos mensuales** (alquiler, servicios, sueldos).

## 5. iPhone de April

1. Pasos 4.1 a 4.3.
2. **Más → Ajustes:** *Este teléfono es de:* **April** → mismo **token** y misma **contraseña** → **Conectar**.
   Esta vez encuentra los datos y los descarga. **No** crea nada nuevo.

## Uso diario

- **+** carga un gasto. Si la descripción ya se usó, completa la categoría sola.
- El punto al lado del título indica la sincronización: verde = al día, amarillo = sincronizando, rojo = error (el detalle está en Ajustes).
- A principio de mes, el Resumen avisa los fijos sin cargar → **Cargar**.

## Importar resúmenes y comprobantes

1. **Movimientos → Importar resumen o comprobante** (o **Tarjetas → Importar resumen**).
2. Elegí uno o varios archivos: PDF del resumen de la tarjeta, o PDF/foto/captura de comprobantes de Galicia.
3. Revisá la lista: categoría y "de quién" vienen propuestos. Lo que corrijas se recuerda.
4. **Guardar**. Si importás el mismo archivo dos veces, no se duplica.

Qué se puede subir:
- **Pago de tarjeta:** en la app Galicia, tocá el movimiento "PAGO TARJETA…" y sacá captura del **Detalle**. Si pagaste en partes, subí todas.
- **Transferencia de April:** captura del **Detalle** del crédito en tu cuenta.
- **Dólares:** Online Banking → movimiento de compra/venta → descargá el PDF "Detalle de la operación".
- **Mercado Pago → Créditos:** cada mes, la captura de **Detalle del pago** (Créditos → próximo vencimiento: lista todas las compras con su cuota y "Cuota n de N") y, cuando pagues, el **comprobante del pago**. Con eso alcanza; la captura de cada compra es opcional.

Después de guardar, la pantalla muestra qué fijos y tarjetas del mes siguen sin comprobante. El botón **Vencimientos al calendario** descarga un archivo; abrilo y tocá **Agregar todo**.

La primera foto tarda unos segundos más: se prepara el lector de imágenes (queda guardado en el teléfono).

## Consultorio (teléfono de April)

1. **Más → Consultorio → Activar**: elegí una contraseña propia (mínimo 10 caracteres). No es la del hogar y no se puede recuperar.
2. En **Ajustes del consultorio**, cargá el **punto de venta** y revisá el detalle de la factura.
3. Cada vez que cobres, **Cargar comprobantes** con la captura o el PDF (Cuenta DNI, Mercado Pago, Galicia). La primera vez de cada paciente elegí "+ Nuevo" o el paciente que corresponda; después se asigna solo.
4. En **Pacientes**, completá el CUIT para la factura (para menores, el del padre o la madre) y el honorario por sesión.
5. A fin de mes, tocá cada paciente: están los datos para Comprobantes en línea con botón **Copiar**. Después, **Marcar facturada**.
6. **PDF con comprobantes** arma el reporte del mes para guardar o mandar.

## Si algo pasa

| Situación | Qué hacer |
|---|---|
| Se pierde o roban un teléfono | Borrá el token en https://github.com/settings/personal-access-tokens y creá uno nuevo para el otro teléfono |
| Hay que cambiar el token | Creá uno nuevo (paso 2) y en cada teléfono: Ajustes → Desconectar → Conectar con el token nuevo y la misma contraseña |
| Error "Contraseña incorrecta" | La contraseña no es la misma que en el otro teléfono |
| La app no muestra cambios nuevos | Cerrala del todo y abrila de nuevo (a veces dos veces) |
| Backup manual | Ajustes → Descargar backup (JSON) |
