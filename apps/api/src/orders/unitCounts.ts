// Condiciones y sumas SQL sobre filas de order_items que dependen de la decisión sobre un faltante:
// la del cliente en la llamada (REQUISITOS 7.4) o la del experto cuando el cliente no contesta
// (REQUISITOS 7.5). Las comparten el marcado, el cierre, la pausa y las vistas del asignador, para
// que todas cuenten el avance de la misma forma.

/**
 * Ya se decidió qué hacer con el faltante del producto: decidió el cliente o el experto autorizó
 * omitirlo. Un producto así está resuelto aunque le falten unidades, y ya no se marca ni se reporta.
 */
export const IS_RESOLVED_BY_DECISION = `EXISTS (
  SELECT 1 FROM shortages
  WHERE shortages.order_item_id = order_items.id
    AND shortages.status IN ('customer_decided', 'expert_omitted')
)`;

// El producto se omitió, por pedido del cliente o con autorización del experto: ya no es parte del
// pedido y lo recogido vuelve al estante.
const IS_OMITTED = `EXISTS (
  SELECT 1 FROM shortages
  WHERE shortages.order_item_id = order_items.id
    AND (shortages.customer_response = 'omit' OR shortages.status = 'expert_omitted')
)`;

/**
 * Unidades recogidas que cuentan en el avance. La fila conserva lo que se marcó, para el historial,
 * pero un producto omitido no aporta unidades.
 */
export const COUNTED_PICKED_UNITS = `CASE WHEN ${IS_OMITTED} THEN 0
  ELSE order_items.picked_quantity END`;

/**
 * Unidades pedidas que cuentan en el avance (REQUISITOS 7.4). Si el cliente aceptó menos unidades
 * (también al sustituir o agregar otro producto), el producto pide solo las que se recogieron; si
 * se omitió, no pide ninguna. Así un pedido que se puede cerrar se ve completo.
 */
export const COUNTED_TOTAL_UNITS = `CASE WHEN ${IS_OMITTED} THEN 0
  WHEN ${IS_RESOLVED_BY_DECISION} THEN order_items.picked_quantity
  ELSE order_items.quantity END`;
