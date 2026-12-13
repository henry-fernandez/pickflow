# Requisitos de PickFlow

Este documento describe qué debe hacer PickFlow y por qué. Está escrito a partir de la experiencia real como picker en un supermercado con pedidos online. Los nombres de la empresa y de sus sistemas no se mencionan a propósito.

## 1. El problema

En un supermercado con pedidos online, cada pedido lo arma un **picker** que recorre la tienda abierta al público con su celular. El proceso tiene tres puntos débiles:

1. **La lista del pedido es difícil de recorrer.** Cuando los productos aparecen en una lista plana, sin agrupar por sección, el picker va y vuelve por la tienda.
2. **El progreso se puede perder.** Un toque equivocado en «retroceder» puede borrar lo avanzado.
3. **Los faltantes se resuelven fuera del sistema.** Cuando un producto figura con stock pero no está en el estante, la coordinación ocurre por WhatsApp y llamadas entre cinco personas. El pedido queda detenido, nadie ve en qué paso está, la información se copia a mano varias veces y no queda registro.

El tercer punto es el más costoso. Para un solo faltante, el recorrido actual es:

> picker → almacenero (foto por WhatsApp) → picker → asignador → experto → asignador → picker → cliente (llamada) → picker → asignador (comentario a mano)

## 2. La propuesta

PickFlow lleva todo ese proceso a una sola aplicación web:

- El picker ve su pedido **agrupado por secciones y en orden de recorrido**, y su progreso **se guarda con cada acción**.
- Un faltante se convierte en un **caso con estados** que pasa por cada rol, con notificaciones en tiempo real y un historial completo.
- El experto decide con **los datos del producto en una pantalla** y una **sugerencia de diagnóstico**.

## 3. Roles

| Rol                                        | Dispositivo | Responsabilidad                                                                                                                                                         |
| ------------------------------------------ | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Picker**                                 | Celular     | Arma los pedidos que le asignan, reporta faltantes, llama al cliente y registra su decisión.                                                                            |
| **Asignador**                              | Computadora | Asigna pedidos a pickers, sigue su estado y su ventana horaria y revisa los comentarios.                                                                                |
| **Almacenero**                             | Celular     | Busca en el almacén los productos reportados como faltantes y responde si los encontró.                                                                                 |
| **Experto**                                | Computadora | Evalúa cada faltante con los datos del producto y decide: seguir buscando, pedir apoyo a un área, autorizar la llamada al cliente, autorizar omitir o seguir esperando. |
| **Área de apoyo** (por ejemplo, abarrotes) | Celular     | Recibe pedidos de apoyo para buscar un producto y reportes de stock ficticio.                                                                                           |

Cada usuario entra con su propia cuenta y solo ve las acciones de su rol.

## 4. Conceptos

- **Pedido:** lista de productos con cantidades, un cliente y una ventana horaria de entrega.
- **Ventana horaria:** franja de una hora en la que el cliente recibe el pedido. Van desde 07:00–08:00 hasta 22:00–23:00.
- **Hora de la tienda:** todas las horas (ventanas, hora límite, historial) se expresan en la zona horaria de la tienda, **America/Lima** (UTC−5, sin horario de verano).
- **Hora límite de cierre:** el picker debe cerrar el pedido **15 minutos antes del inicio de su ventana**, para dejar tiempo al empaque, el despacho y el traslado. Ejemplo: ventana 10:00–11:00, cierre hasta las 09:45.
- **Pedido quemado:** pedido que no se cerró antes de su hora límite. No es un estado del pedido, sino una marca que se deduce: el pedido sigue sin cerrar y ya pasó su hora límite, o se cerró después de ella.
- **Faltante:** producto del pedido que el picker no encuentra en el estante, o del que encuentra menos unidades de las pedidas, o cuyas únicas unidades están vencidas o dañadas.
- **Código del producto:** código de barras o, si no tiene, un código interno que se ingresa a mano (por ejemplo, el pan en bolsa).
- **Pedido grande:** pedido con 30 productos distintos o más, sin contar las cantidades de cada uno. La app lo marca como grande para que el asignador considere enviar apoyo.

## 5. Asignación de pedidos

El asignador decide a quién asignar cada pedido según quién está libre y su propio criterio. La regla práctica es **atender primero las ventanas más próximas**: a las 15:00 se asignan los pedidos de la ventana 16:00–17:00, y no tiene sentido asignar uno de 21:00–22:00 mientras queden pendientes de ventanas anteriores.

La app apoya esa decisión sin reemplazarla:

- Los pedidos pendientes aparecen **ordenados por hora límite de cierre**, con su cantidad de productos y la marca de pedido grande.
- Se ve qué pickers están **libres** y cuáles están ocupados, con el avance de su pedido actual. Un picker está libre si no tiene ningún pedido asignado ni en armado. Por ahora, cada picker tiene como máximo un pedido activo; los pedidos con varios pickers se describen en la sección 8.
- Si el asignador elige un pedido de una ventana posterior mientras hay pendientes de una anterior, la app **muestra un aviso**, pero le permite continuar.
- Los pedidos **pausados** (sección 6.2) aparecen junto a los pendientes, ordenados por hora límite, con su motivo y su avance.

## 6. Flujo principal: armar un pedido

1. El asignador asigna el pedido a un picker.
2. El picker recibe el pedido en su celular y lo confirma.
3. La app muestra los productos agrupados por sección (lácteos, abarrotes, limpieza…) y ordenados según el recorrido de la tienda.
4. El picker recoge cada producto y lo marca escaneando su código o ingresándolo a mano. El marcado es **por unidades** («recogidas 3 de 5»). Cada marca se guarda al instante.
5. Cuando todo está resuelto, el picker cierra el pedido. El asignador ve el cambio de estado en tiempo real.

En todo momento, el pedido muestra una **cuenta regresiva** hasta su hora límite de cierre.

Un producto está resuelto cuando se recogieron todas sus unidades o cuando el cliente decidió sobre su faltante (sección 7.4). Un faltante encontrado no resuelve el producto por sí solo: el picker igual marca las unidades que le entregan.

### 6.1 Estados del pedido

| Estado    | Código      | Puede pasar a                                                                                   | Quién hace el cambio |
| --------- | ----------- | ----------------------------------------------------------------------------------------------- | -------------------- |
| Pendiente | `pending`   | Asignado                                                                                        | Asignador            |
| Asignado  | `assigned`  | En armado (el picker lo confirma) o, al desasignarse, Pendiente o Pausado si venía de una pausa | Picker o asignador   |
| En armado | `picking`   | Cerrado o Cancelado (picker) o Pausado (picker o asignador)                                     | Picker o asignador   |
| Pausado   | `paused`    | Asignado (al reasignarlo)                                                                       | Asignador            |
| Cerrado   | `closed`    | —                                                                                               | —                    |
| Cancelado | `cancelled` | —                                                                                               | —                    |

El pedido pasa a cancelado cuando el cliente cancela todo el pedido en la llamada por un faltante (sección 7.4); el picker queda libre. Cada cambio de estado queda en el historial del pedido con usuario, hora y el picker afectado: el que recibe el pedido, el que lo pierde al desasignarse, el que lo arma o el que tenía el pedido al pausarse. Al pausar se registran además el motivo y el avance en ese momento, así se sabe qué parte armó cada picker.

### 6.2 Pausar un pedido

El picker puede pausar el pedido que está armando, por ejemplo cuando arma un día antes un pedido de mañana (pre-picking) y deja los perecibles para el día siguiente. Al pausar elige un motivo: **Pre-picking**, **Esperando perecibles**, **Faltante pendiente** u **Otro**, con un comentario opcional. La app le recuerda cuidar la cadena de frío de los productos congelados.

- Lo recogido se conserva: pausar no borra ninguna marca.
- El picker queda libre para recibir otro pedido.
- El pedido vuelve a la lista del asignador, marcado como pausado con su motivo y su avance. Para reanudarlo, el asignador lo asigna a cualquier picker, que continúa desde donde quedó.
- Si el asignador desasigna un pedido que venía de una pausa, antes de que el picker lo confirme, vuelve a pausado con su motivo y su avance.
- El asignador también puede pausar un pedido en armado, por ejemplo si el picker se fue sin pausarlo. Elige un motivo de la misma lista y el picker recibe un aviso al instante, así nunca pierde un pedido sin saberlo.
- El picker no puede cerrar sesión con un pedido en armado: antes debe pausarlo o cerrarlo.
- Un faltante abierto sigue su curso aunque el pedido esté pausado.
- Un pedido pausado que no se cierra antes de su hora límite queda quemado, como cualquier otro.

## 7. Flujo de faltantes

### 7.1 Reporte

El picker reporta el faltante desde el producto. El reporte incluye automáticamente el producto, el stock del sistema, la cantidad pedida y las unidades que el picker ya marcó como encontradas; el picker indica si faltan unidades en el estante o si estaban vencidas o dañadas. Adjuntar una foto llega en la etapa 3.

Un producto tiene como máximo un faltante abierto a la vez.

Unidades vencidas o dañadas cuentan como no disponibles: si eran las únicas, el caso se trata como faltante total.

### 7.2 Búsqueda en almacén

El almacenero recibe el caso al instante y responde **encontrado** o **no encontrado**. Si lo encuentra, se lo hace llegar al picker y el caso se cierra.

### 7.3 Evaluación del experto

Si el almacenero no lo encuentra, el caso pasa al experto. Su pantalla muestra:

- Stock del sistema.
- Fecha y cantidad del último ingreso de mercadería.
- Fecha de la última venta y unidades vendidas por día.
- Tiempo restante hasta la hora límite del pedido.

La app sugiere un diagnóstico con reglas simples:

| Señal en los datos                                         | Diagnóstico sugerido                            | Acción sugerida                                    |
| ---------------------------------------------------------- | ----------------------------------------------- | -------------------------------------------------- |
| Hay stock, pero el producto no se vende desde hace semanas | Posible stock ficticio                          | Reportar al área y autorizar la llamada al cliente |
| Hubo un ingreso de mercadería hoy o hace pocos días        | Posible mercadería aún en paleta, sin descargar | Seguir buscando y pedir apoyo al área              |
| Sin ingresos recientes y con ventas normales               | Faltante real probable                          | Autorizar la llamada al cliente                    |

Las reglas se revisan en ese orden y gana la primera que se cumple. «No se vende desde hace semanas» significa sin ventas desde hace 14 días o más; «hace pocos días», 3 días o menos, contados en horas exactas. Si falta el dato que usa una regla, esa regla no se aplica. Si no se cumple ninguna de las dos primeras, se sugiere faltante real probable.

La decisión siempre es del experto. Sus opciones son:

- **Seguir buscando** (vuelve al almacenero).
- **Pedir apoyo a un área.**
- **Reportar stock ficticio** al área correspondiente.
- **Autorizar la llamada al cliente.**

Puede agregar un comentario a su decisión; por ejemplo, una pista para el almacenero si el caso vuelve a buscarse. El historial guarda la decisión con el comentario y el diagnóstico que la app sugería en ese momento.

### 7.4 Llamada al cliente

Con la autorización, el picker llama al cliente y le informa el faltante (por ejemplo, «solo había 3 de las 5 unidades»). Registra la respuesta en la app:

| Respuesta del cliente   | Resultado                                                                    |
| ----------------------- | ---------------------------------------------------------------------------- |
| Acepta lo disponible    | Se entrega la cantidad encontrada                                            |
| Omitir el producto      | El producto se quita del pedido                                              |
| Sustituir               | El cliente elige el reemplazo, que puede ser cualquier producto de la tienda |
| Agregar otro producto   | Se suma al pedido                                                            |
| Cancelar todo el pedido | El pedido se cancela                                                         |

- La respuesta la registra el picker que tiene el pedido en armado: es quien llama y quien arma lo que el cliente decida. La app le muestra el nombre y el teléfono del cliente.
- **Acepta lo disponible**, **Sustituir** y **Agregar otro producto** conservan las unidades ya encontradas. **Omitir** quita el producto: el picker devuelve al estante lo que recogió.
- Al **sustituir** o **agregar**, el picker ingresa el código y la cantidad del producto nuevo, que se suma al pedido y se recoge como cualquier otro. Si ese producto ya está en el pedido, la app lo rechaza: cambiar la cantidad de un producto ya pedido queda fuera de esta etapa.
- Con la respuesta registrada, el faltante se cierra y el producto queda resuelto: ya no se marcan sus unidades ni se reporta otro faltante, y no frena el cierre del pedido.
- En el avance del pedido, un producto decidido por el cliente cuenta solo las unidades que se conservan; uno omitido no cuenta. Así, un pedido que se puede cerrar se ve completo.
- Al **cancelar todo el pedido**, los demás faltantes abiertos del pedido se cierran, para que nadie siga buscando productos que ya no se entregan.

**Sustituir o agregar productos sin código de barras.** Cuando el producto nuevo no estaba en el pedido y no tiene código de barras (por ejemplo, pan en bolsa), el picker no tiene su código a mano. La app ofrece un **buscador del catálogo por nombre** que muestra el código del producto (etapa 3; mientras tanto, el picker ingresa el código).

### 7.5 Cliente que no contesta

- Se intenta llamar hasta **3 veces**, y cada intento queda registrado. Los registra el picker que tiene el pedido en armado, desde el mismo diálogo de la llamada.
- Si el cliente no contesta, **no se sustituye nada**: sustituir requiere siempre la autorización del cliente.
- Tampoco se omite automáticamente al acabarse el tiempo. Al tercer intento sin respuesta, el caso vuelve al experto, que ve las horas de las llamadas y decide:
  - **Autorizar omitir** el producto: se quita del pedido como si lo omitiera el cliente (el picker devuelve al estante lo que recogió y no cuenta en el avance), pero el historial registra que lo decidió el experto. O bien
  - **Seguir esperando**, incluso si el pedido ya pasó su hora límite: el caso vuelve a la llamada y el picker tiene otros 3 intentos. Si el cliente devuelve la llamada, el picker registra su respuesta como en la sección 7.4.

### 7.6 Cierre del caso

Al resolverse, el caso genera **automáticamente el comentario del pedido** (por ejemplo, «Cliente omitió Leche X: solo había 3 de 5 unidades»). El asignador ve el historial completo: cada paso, quién lo hizo y a qué hora. Mientras tanto, en el seguimiento ve cuántos faltantes abiertos tiene cada pedido.

### 7.7 Estados del faltante

| Estado                    | Código             | Puede pasar a                                       | Quién hace el cambio |
| ------------------------- | ------------------ | --------------------------------------------------- | -------------------- |
| Buscando en almacén       | `warehouse_search` | Encontrado o En evaluación del experto              | Almacenero           |
| Encontrado                | `found`            | — (caso cerrado)                                    | —                    |
| En evaluación del experto | `expert_review`    | Buscando en almacén o Llamada autorizada            | Experto              |
| Llamada autorizada        | `customer_call`    | Decidido por el cliente o Sin respuesta del cliente | Picker               |
| Sin respuesta del cliente | `no_answer`        | Omitido por el experto o Llamada autorizada         | Experto              |
| Decidido por el cliente   | `customer_decided` | — (caso cerrado)                                    | —                    |
| Omitido por el experto    | `expert_omitted`   | — (caso cerrado)                                    | —                    |
| Cerrado por cancelación   | `order_cancelled`  | — (caso cerrado)                                    | —                    |

El faltante nace en **Buscando en almacén** cuando el picker lo reporta. Si después el picker encuentra las unidades por su cuenta y completa el producto, el caso abierto pasa solo a **Encontrado**. Si el cliente cancela el pedido por un faltante, los demás casos abiertos del pedido pasan a **Cerrado por cancelación**. Un pedido no se cierra con faltantes abiertos. Cada cambio queda en el historial del caso con usuario y hora.

## 8. Pedidos con apoyo

Un pedido lo arma normalmente una sola persona. Si es urgente o muy grande, el asignador puede sumar más pickers. En ese caso, cada picker **toma** productos de la lista y la app muestra quién lleva qué, para que no se dupliquen ni se olviden productos.

## 9. Requisitos no funcionales

- **El progreso nunca se pierde:** cada acción se guarda al momento; recargar la página, retroceder o cerrar la app no borra nada.
- **Tiempo real:** los cambios de estado llegan a los demás roles sin recargar la página.
- **Uso en celular:** la vista del picker, del almacenero y del área está pensada para una mano y una pantalla pequeña.
- **Datos ficticios:** el catálogo, los pedidos y los usuarios de demostración son inventados. Se generan con un script que crea las cuentas de cada rol, el catálogo y los pedidos del día. No hay registro de usuarios ni rol de administrador.

## 10. Etapas

Cada etapa termina con la app desplegada y funcionando.

| Etapa                    | Contenido                                                                                                                                                                                                                                                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Pedido del picker** | Cuentas y roles, catálogo ficticio, asignación de pedidos con orden por ventana, lista por secciones y en orden de recorrido, marcado manual con progreso persistente, cierre del pedido, cuenta regresiva hasta la hora límite. El panel del asignador se actualiza cada pocos segundos; el tiempo real con Socket.IO llega en la etapa 2. |
| **2. Faltantes**         | Pausar y reanudar pedidos (sección 6.2). Flujo completo de la sección 7 con los cinco roles, notificaciones en tiempo real, panel del experto con diagnóstico sugerido, historial y comentario automático.                                                                                                                                  |
| **3. Mejoras**           | Escaneo de códigos de barras con la cámara, foto en el reporte de faltantes, buscador del catálogo para sustituciones, pedidos con apoyo (sección 8), métricas de tiempo por pedido.                                                                                                                                                        |

## 11. Fuera de alcance

- Empaque, despacho y entrega al cliente.
- La llamada telefónica en sí: la app solo registra su resultado.
- Integración con sistemas reales de inventario o ventas.
- Pagos y facturación.
