// Consultas del picker: su pedido activo, con los productos agrupados por sección y el estado del
// último faltante de cada producto.
import {
  getClosingDeadline,
  type OrderStatus,
  type PickerOrder,
  type PickerOrderItem,
  type PickerOrderSection,
} from '@pickflow/shared';
import type pg from 'pg';
import { HttpError } from '../httpErrors.ts';
import { CURRENT_ROUND_CALL_ATTEMPTS } from '../shortages/callAttempts.ts';

/**
 * Id del pedido asignado o en armado del picker. Las rutas del picker no reciben el id del pedido
 * en la URL: así un picker no puede actuar sobre un pedido que no es suyo.
 */
export async function requireActiveOrderId(
  client: pg.PoolClient,
  pickerId: number,
): Promise<number> {
  const result = await client.query<{ id: number }>(
    `SELECT id FROM orders WHERE picker_id = $1 AND status IN ('assigned', 'picking')`,
    [pickerId],
  );
  const orderId = result.rows[0]?.id;
  if (orderId === undefined) {
    throw new HttpError(404, 'No tienes un pedido activo');
  }
  return orderId;
}

/** Pedido activo del picker, o null si no tiene ninguno asignado. */
export async function getActivePickerOrder(
  pool: pg.Pool,
  pickerId: number,
): Promise<PickerOrder | null> {
  // Una sola consulta filtra por picker y estado a la vez. Si se buscara primero el id y luego el
  // pedido por id, el asignador podría desasignarlo entre ambas y el picker vería un pedido ajeno.
  const orderResult = await pool.query<{
    id: number;
    customerName: string;
    customerPhone: string;
    status: OrderStatus;
    windowStart: Date;
  }>(
    `SELECT id, customer_name AS "customerName", customer_phone AS "customerPhone", status,
            window_start AS "windowStart"
     FROM orders
     WHERE picker_id = $1 AND status IN ('assigned', 'picking')`,
    [pickerId],
  );
  const order = orderResult.rows[0];
  if (!order) {
    return null;
  }

  return {
    id: order.id,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    status: order.status,
    windowStart: order.windowStart.toISOString(),
    closingDeadline: getClosingDeadline(order.windowStart).toISOString(),
    sections: await getItemsBySection(pool, order.id),
  };
}

// El orden de recorrido lo define sections.route_order (REQUISITOS 6).
async function getItemsBySection(pool: pg.Pool, orderId: number): Promise<PickerOrderSection[]> {
  const result = await pool.query<PickerOrderItem & { sectionName: string }>(
    `SELECT order_items.id,
            products.code AS "productCode",
            products.name AS "productName",
            order_items.quantity,
            order_items.picked_quantity AS "pickedQuantity",
            CASE WHEN last_shortage.status IS NULL THEN NULL
                 ELSE json_build_object(
                   'id', last_shortage.id,
                   'status', last_shortage.status,
                   'reason', last_shortage.reason,
                   'foundByPicker', last_shortage.found_by_picker,
                   'customerResponse', last_shortage.customer_response,
                   'callAttempts', last_shortage.call_attempts,
                   'lastEventId', last_shortage.last_event_id
                 )
            END AS shortage,
            CASE WHEN origin_shortage.id IS NULL THEN NULL
                 ELSE json_build_object(
                   'response', origin_shortage.customer_response,
                   'originalProductName', original_products.name
                 )
            END AS "addedByCustomer",
            sections.name AS "sectionName"
     FROM order_items
     JOIN products ON products.id = order_items.product_id
     JOIN sections ON sections.id = products.section_id
     -- Si el producto llegó por la llamada de un faltante: el caso y el producto que faltaba.
     LEFT JOIN shortages AS origin_shortage
       ON origin_shortage.id = order_items.added_by_shortage_id
     LEFT JOIN order_items AS original_items
       ON original_items.id = origin_shortage.order_item_id
     LEFT JOIN products AS original_products
       ON original_products.id = original_items.product_id
     -- El último faltante del producto: el abierto, si hay uno, o el último resuelto.
     LEFT JOIN LATERAL (
       SELECT shortages.id, shortages.status, shortages.reason, shortages.customer_response,
              (SELECT max(shortage_events.id) FROM shortage_events
               WHERE shortage_events.shortage_id = shortages.id) AS last_event_id,
              (SELECT count(*)::int ${CURRENT_ROUND_CALL_ATTEMPTS}) AS call_attempts,
              EXISTS (
                SELECT 1 FROM shortage_events
                WHERE shortage_events.shortage_id = shortages.id
                  AND shortage_events.type = 'found_by_picker'
              ) AS found_by_picker
       FROM shortages
       WHERE shortages.order_item_id = order_items.id
       ORDER BY shortages.created_at DESC, shortages.id DESC
       LIMIT 1
     ) AS last_shortage ON true
     WHERE order_items.order_id = $1
     ORDER BY sections.route_order, products.name`,
    [orderId],
  );
  return groupBySection(result.rows);
}

/** Como las filas ya vienen ordenadas por sección, basta con abrir una sección nueva al cambiar. */
function groupBySection(rows: (PickerOrderItem & { sectionName: string })[]): PickerOrderSection[] {
  const sections: PickerOrderSection[] = [];
  for (const { sectionName, ...item } of rows) {
    const currentSection = sections.at(-1);
    if (currentSection?.name === sectionName) {
      currentSection.items.push(item);
    } else {
      sections.push({ name: sectionName, items: [item] });
    }
  }
  return sections;
}

/** Indica si el picker tiene un pedido en armado (no basta con que esté asignado). */
export async function hasOrderInPicking(pool: pg.Pool, pickerId: number): Promise<boolean> {
  const result = await pool.query(
    `SELECT 1 FROM orders WHERE picker_id = $1 AND status = 'picking'`,
    [pickerId],
  );
  return result.rows.length > 0;
}
