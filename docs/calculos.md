# Cálculos

> **CONTIENE SUPUESTOS A VERIFICAR**: ver el registro al final.

Todas las fórmulas están en [`app/js/calc.js`](../app/js/calc.js) y se prueban en [`tests/calc.test.mjs`](../tests/calc.test.mjs) con valores resueltos a mano.

## Conversión a pesos

$$M_{ARS} = M_{USD}\cdot TC$$

$TC$ = el de la operación si se cargó; si no, el TC usado del mes (ver [arquitectura](arquitectura.md#tipo-de-cambio)).

## Resultado del mes

$$G = G_{fijos} + G_{variables} + G_{tarjetas} + G_{auto} + G_{interés\ préstamos}$$

$$\text{Balance} = I - G - A_{neto} \qquad \%\,\text{ahorro} = \frac{A_{neto}}{I}$$

- $G_{tarjetas}$: gasto de cada resumen en el mes en que **vence** (no en el de la compra).
- $A_{neto}$: depósitos − retiros de Ahorros + compras − ventas de inversiones marcadas "cuenta como ahorro" + plazos fijos marcados.

**Vista por persona:** gastos propios + su parte de los compartidos. Un ingreso o gasto compartido se reparte con el método del mes o con el reparto propio del registro.

## Préstamos (aparte del ahorro)

$$\text{Disponible} = \text{Balance} + P_{recibido} - D_{capital}$$

(el interés devuelto ya está dentro de $G$)

- Cada devolución se aplica **primero al interés pendiente y después al capital**.
- Interés tipo TNA: simple, diario, sobre el capital pendiente: $i = C\cdot\frac{TNA}{365}\cdot d$.
- Interés tipo monto fijo: se suma completo al recibir.

$$\text{Deuda} = \sum P_{recibido} + \text{Int}_{devengado} - \sum D$$

## Tarjetas (igual que el Excel)

**Primer resumen** de una compra:

$$m_c = \text{mes compra} + \begin{cases}0 & \text{día} \le \text{cierre}\\ 1 & \text{día} > \text{cierre}\end{cases} \qquad m_1 = m_c + \begin{cases}1 & \text{venc.} \le \text{cierre}\\ 0 & \text{si no}\end{cases}$$

**Impuestos por cuota**: servicio digital del exterior → $IVA + IIBB$; turismo pagado en pesos → percepción; otros → 0.

$$\text{Sellos} = (C_{ARS} + C_{USD}\cdot TC + Imp)\cdot s$$

$$\text{Estimado}_{ARS} = C_{ARS} + Imp + \text{Sellos} + \text{Intereses}\cdot(1 + IVA)$$

**Gasto del mes:**
- con pagos: costo real de los pagos + saldo sin pagar;
- con resumen real: $Real_{ARS} + Real_{USD}\cdot TC$;
- si no: $\text{Estimado}_{ARS} + C_{USD}\cdot TC$.

**Control**: diferencia real − estimado por moneda; "Coincide" si $|\Delta_{ARS}| + |\Delta_{USD}|\cdot TC \le$ tolerancia.

## División entre Fede y April

$$s_F = \begin{cases}0{,}5 & 50/50\\ \dfrac{I_F}{I_F + I_A} & \text{proporcional}\\ p & \text{personalizado}\end{cases}$$

Para cada gasto compartido **no** pagado desde la cuenta común: $\text{Le toca}_F \mathrel{+}= f_F\cdot M$, con $f_F = s_F$ o el reparto propio del gasto (acotado entre 0 y 1).

$$\text{Saldo} = (\text{Pagó}_F - \text{Le toca}_F) + \text{F pagó de A} - \text{A pagó de F} - T_{A\to F} + T_{F\to A}$$

Saldo positivo = April le debe a Fede. El saldo acumulado suma todos los meses hasta el elegido.

## Inversiones

- **Costo** en USD, promedio ponderado. Operaciones en pesos se pasan a USD con el TC cargado en la operación (o el CCL del día).
- **CEDEAR**: ratio $N:M$ (N CEDEARs = M acciones) → $P_{CEDEAR,USD} = P_{subyacente}\cdot\frac{M}{N}$; en pesos $\times$ CCL.
- **Plazo fijo**: $V = C\left(1 + TNA\cdot\frac{\min(d, \text{plazo})}{365}\right)$.
- **Venta**: resultado realizado = ingreso − costo promedio de lo vendido.
- **Contra SPY**: cada compra/venta se replica en SPY el mismo día por el mismo monto en USD; se compara valor actual + dividendos.

## Registro de supuestos y pendientes

| ID | Dato | Valor adoptado | Justificación | Impacto | Estado |
|---|---|---|---|---|---|
| S-01 | Interés de un préstamo | Gasto del mes (afecta el Balance); el capital no | El interés es costo real; el capital es solo flujo | % de ahorro | a verificar |
| S-02 | Ahorro vs. inversión | Comprar una inversión marcada = depósito de ahorro; la valuación diaria no es ingreso | Evita contar dos veces | Ahorro neto | a verificar |
| S-03 | TC por defecto | Oficial vendedor; meses cerrados al último día hábil (cambiable en Ajustes) | Un TC de referencia único | USD → ARS | a definir |
| S-04 | IPC | Carga manual o botón "Traer IPC" (argentinadatos.com); lo cargado a mano no se pisa | Las APIs públicas pueden cambiar | Inflación | a definir |
| S-05 | Precio CEDEAR | Subyacente × ratio × CCL, o precio manual | Misma lógica que la app de referencia | Valuación | a verificar |
| S-06 | Token | Fine-grained, solo `finanzas-datos`, permiso Contents | Mínimo acceso | Seguridad | a verificar |
| S-07 | Préstamo del hogar devuelto por uno solo | Capital + interés devuelto de su bolsillo generan deuda del otro según el método de división | Igual que un gasto compartido | Saldo entre ustedes | a verificar |
| S-08 | Cartera en USD | Activos en pesos → USD con el CCL del día | Coherente con CEDEARs | Valor de la cartera | a verificar |
| S-09 | Mercado Crédito: cuotas | Cuotas iguales; total $= c\cdot N$. Sin la captura de cuotas, $N=\mathrm{round}(T/\text{pagado})$ (supone 1 cuota pagada) y 1ª cuota el mes siguiente a la compra | Cuota fija de Mercado Pago | Cuotas por mes | a verificar |
| S-10 | Mercado Crédito: gasto del mes | Con pago registrado, el gasto del mes es lo pagado y se reparte entre las compras cargadas | Igual que las tarjetas | Gasto por categoría si faltan compras | a verificar |
| S-11 | Pago de tarjeta por captura | Se asigna al resumen que vence antes de la fecha de cierre siguiente al pago (editable en la revisión) | Pagos entre cierre y vencimiento o con atraso | Estado del resumen | a verificar |

## Importación

- **Cuotas:** un renglón "cuota n/N" del resumen que vence en el mes $m$ se carga como compra de $N$ cuotas por $N\cdot c$, con primer resumen en $m-(n-1)$. Así la app proyecta las cuotas que faltan y no duplica al importar el mes siguiente (mismo comprobante y fecha de compra).
- **Total real:** el total a pagar se guarda como "resumen real"; el gasto de la tarjeta en el mes usa ese total (con impuestos y sellos), no el estimado.
- **Control:** $\sum$ consumos + impuestos del resumen debe igualar el total a pagar; si no, la revisión avisa.
- **Pago de tarjeta por captura:** con fecha $f$, cierre $c$ y vencimiento $v$: mes de compra $m_c = \mathrm{mes}(f) + [\mathrm{día}(f) > c]$; resumen pagado $= m_c + [v \le c] - 1$. Si se debitó el saldo en USD a la cotización $k$: $\text{USD} = \text{débito}/k$, con $k$ como TC del pago.
- **Mercado Crédito:** cada compra es un consumo en $N$ cuotas con su 1ª cuota tomada de la lista de cuotas ($m_1 = m_n - (n-1)$). Interés + IVA de la compra $= c\cdot N - \text{solicitado}$ (ya está dentro de las cuotas).
- **Dólares:** compra → depósito de ahorro en USD con $TC = $ cotización del boleto; venta → retiro.
- **Seguimiento desde:** antes de ese mes no se cuentan resúmenes de tarjeta ni el saldo entre ustedes.
