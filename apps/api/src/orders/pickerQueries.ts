// Consultas del picker: su pedido activo, con los productos agrupados por sección.
import {
  getClosingDeadline,
  type OrderStatus,
  type PickerOrder,
  type PickerOrderItem,
  type PickerOrderSection,
} from '@pickflow/shared';
import type pg from 'pg';
import { HttpError } from '../httpErrors.ts';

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
    status: OrderStatus;
    windowStart: Date;
  }>(
    `SELECT id, customer_name AS "customerName", status, window_start AS "windowStart"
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
            sections.name AS "sectionName"
     FROM order_items
     JOIN products ON products.id = order_items.product_id
     JOIN sections ON sections.id = products.section_id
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
