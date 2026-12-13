// Condiciones y sumas SQL sobre filas de order_items que dependen de la decisión del cliente por un
// faltante (REQUISITOS 7.4). Las comparten el marcado, el cierre, la pausa y las vistas del
// asignador, para que todas cuenten el avance de la misma forma.

/**
 * El cliente ya decidió sobre el faltante del producto. Un producto así está resuelto aunque le
 * falten unidades, y ya no se marca ni se reporta.
 */
export const IS_DECIDED_BY_CUSTOMER = `EXISTS (
  SELECT 1 FROM shortages
  WHERE shortages.order_item_id = order_items.id AND shortages.status = 'customer_decided'
)`;

// El cliente pidió omitir el producto: ya no es parte del pedido y lo recogido vuelve al estante.
const IS_OMITTED_BY_CUSTOMER = `EXISTS (
  SELECT 1 FROM shortages
  WHERE shortages.order_item_id = order_items.id AND shortages.customer_response = 'omit'
)`;

/**
 * Unidades recogidas que cuentan en el avance. La fila conserva lo que se marcó, para el historial,
 * pero un producto omitido no aporta unidades.
 */
export const COUNTED_PICKED_UNITS = `CASE WHEN ${IS_OMITTED_BY_CUSTOMER} THEN 0
  ELSE order_items.picked_quantity END`;

/**
 * Unidades pedidas que cuentan en el avance. Si el cliente aceptó menos unidades (también al
 * sustituir o agregar otro producto), el producto pide solo las que se recogieron; si lo omitió, no
 * pide ninguna. Así un pedido que se puede cerrar se ve completo.
 */
export const COUNTED_TOTAL_UNITS = `CASE WHEN ${IS_OMITTED_BY_CUSTOMER} THEN 0
  WHEN ${IS_DECIDED_BY_CUSTOMER} THEN order_items.picked_quantity
  ELSE order_items.quantity END`;
