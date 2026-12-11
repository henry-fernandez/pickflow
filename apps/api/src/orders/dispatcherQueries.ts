// Consultas de lectura para el panel del asignador: pendientes, seguimiento y pickers.
import {
  getClosingDeadline,
  getStoreDate,
  getWindowStart,
  isBurned,
  isLargeOrder,
  type OrderStatus,
  type PendingOrder,
  type PickerSummary,
  type TrackedOrder,
} from '@pickflow/shared';
import type pg from 'pg';

/**
 * Pedidos pendientes ordenados por hora límite, para atender primero las ventanas más próximas
 * (REQUISITOS 5). Ordenar por inicio de ventana es lo mismo: la hora límite es 15 minutos antes.
 */
export async function listPendingOrders(pool: pg.Pool): Promise<PendingOrder[]> {
  const result = await pool.query<{
    id: number;
    customerName: string;
    windowStart: Date;
    productCount: number;
  }>(
    `SELECT orders.id,
            orders.customer_name AS "customerName",
            orders.window_start AS "windowStart",
            count(order_items.id)::int AS "productCount"
     FROM orders
     JOIN order_items ON order_items.order_id = orders.id
     WHERE orders.status = 'pending'
     GROUP BY orders.id
     ORDER BY orders.window_start, orders.id`,
  );

  return result.rows.map((row) => ({
    id: row.id,
    customerName: row.customerName,
    windowStart: row.windowStart.toISOString(),
    closingDeadline: getClosingDeadline(row.windowStart).toISOString(),
    productCount: row.productCount,
    isLarge: isLargeOrder(row.productCount),
  }));
}

/** Pedidos asignados y en armado, más los cerrados hoy, para que el asignador siga su estado. */
export async function listTrackedOrders(pool: pg.Pool, now: Date): Promise<TrackedOrder[]> {
  const startOfToday = getWindowStart(getStoreDate(now), 0);
  const result = await pool.query<{
    id: number;
    customerName: string;
    status: OrderStatus;
    pickerName: string;
    windowStart: Date;
    closedAt: Date | null;
    pickedUnits: number;
    totalUnits: number;
  }>(
    `SELECT orders.id,
            orders.customer_name AS "customerName",
            orders.status,
            users.display_name AS "pickerName",
            orders.window_start AS "windowStart",
            orders.closed_at AS "closedAt",
            sum(order_items.picked_quantity)::int AS "pickedUnits",
            sum(order_items.quantity)::int AS "totalUnits"
     FROM orders
     JOIN users ON users.id = orders.picker_id
     JOIN order_items ON order_items.order_id = orders.id
     WHERE orders.status IN ('assigned', 'picking')
        OR (orders.status = 'closed' AND orders.closed_at >= $1)
     GROUP BY orders.id, users.display_name
     ORDER BY orders.window_start, orders.id`,
    [startOfToday],
  );

  return result.rows.map((row) => {
    const closingDeadline = getClosingDeadline(row.windowStart);
    return {
      id: row.id,
      customerName: row.customerName,
      status: row.status,
      pickerName: row.pickerName,
      windowStart: row.windowStart.toISOString(),
      closingDeadline: closingDeadline.toISOString(),
      closedAt: row.closedAt?.toISOString() ?? null,
      pickedUnits: row.pickedUnits,
      totalUnits: row.totalUnits,
      isBurned: isBurned(closingDeadline, row.closedAt, now),
    };
  });
}

/** Todos los pickers con su pedido activo, si lo tienen; sin pedido activo están libres. */
export async function listPickers(pool: pg.Pool): Promise<PickerSummary[]> {
  // LEFT JOIN: un picker sin pedido activo también aparece, con las columnas del pedido en null.
  const result = await pool.query<{
    id: number;
    displayName: string;
    orderId: number | null;
    orderStatus: OrderStatus | null;
    pickedUnits: number | null;
    totalUnits: number | null;
  }>(
    `SELECT users.id,
            users.display_name AS "displayName",
            orders.id AS "orderId",
            orders.status AS "orderStatus",
            sum(order_items.picked_quantity)::int AS "pickedUnits",
            sum(order_items.quantity)::int AS "totalUnits"
     FROM users
     LEFT JOIN orders
       ON orders.picker_id = users.id AND orders.status IN ('assigned', 'picking')
     LEFT JOIN order_items ON order_items.order_id = orders.id
     WHERE users.role = 'picker'
     GROUP BY users.id, orders.id
     ORDER BY users.display_name`,
  );

  return result.rows.map((row) => ({
    id: row.id,
    displayName: row.displayName,
    activeOrder:
      row.orderId === null
        ? null
        : {
            id: row.orderId,
            status: row.orderStatus!,
            pickedUnits: row.pickedUnits ?? 0,
            totalUnits: row.totalUnits ?? 0,
          },
  }));
}
