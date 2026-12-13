// Consultas de lectura para el panel del asignador: pendientes, seguimiento y pickers.
import {
  getClosingDeadline,
  getStoreDate,
  getWindowStart,
  isBurned,
  isLargeOrder,
  OPEN_SHORTAGE_STATUSES,
  type OrderStatus,
  type PauseReason,
  type PendingOrder,
  type PickerSummary,
  type TrackedOrder,
} from '@pickflow/shared';
import type pg from 'pg';
import { COUNTED_PICKED_UNITS, COUNTED_TOTAL_UNITS } from './unitCounts.ts';

/**
 * Pedidos que esperan asignación, pendientes y pausados, ordenados por hora límite para atender
 * primero las ventanas más próximas (REQUISITOS 5 y 6.2). Ordenar por inicio de ventana es lo
 * mismo: la hora límite es 15 minutos antes.
 */
export async function listPendingOrders(pool: pg.Pool): Promise<PendingOrder[]> {
  // La subconsulta LATERAL busca, para cada pedido pausado, su última pausa: el motivo y quién
  // pausó están en el historial, no en la tabla orders.
  const result = await pool.query<{
    id: number;
    customerName: string;
    status: 'pending' | 'paused';
    windowStart: Date;
    productCount: number;
    pickedUnits: number;
    totalUnits: number;
    openShortages: number;
    pauseReason: PauseReason | null;
    pauseComment: string | null;
    pausedByName: string | null;
  }>(
    `SELECT orders.id,
            orders.customer_name AS "customerName",
            orders.status,
            orders.window_start AS "windowStart",
            count(order_items.id)::int AS "productCount",
            sum(${COUNTED_PICKED_UNITS})::int AS "pickedUnits",
            sum(${COUNTED_TOTAL_UNITS})::int AS "totalUnits",
            (SELECT count(*)::int FROM shortages
             WHERE shortages.order_id = orders.id
               AND shortages.status = ANY($1)) AS "openShortages",
            last_pause.pause_reason AS "pauseReason",
            last_pause.pause_comment AS "pauseComment",
            last_pause.paused_by_name AS "pausedByName"
     FROM orders
     JOIN order_items ON order_items.order_id = orders.id
     LEFT JOIN LATERAL (
       SELECT order_events.pause_reason, order_events.pause_comment, users.display_name AS paused_by_name
       FROM order_events
       JOIN users ON users.id = order_events.user_id
       WHERE order_events.order_id = orders.id AND order_events.type = 'paused'
       ORDER BY order_events.created_at DESC, order_events.id DESC
       LIMIT 1
     ) AS last_pause ON orders.status = 'paused'
     WHERE orders.status IN ('pending', 'paused')
     GROUP BY orders.id, last_pause.pause_reason, last_pause.pause_comment, last_pause.paused_by_name
     ORDER BY orders.window_start, orders.id`,
    [OPEN_SHORTAGE_STATUSES],
  );

  return result.rows.map((row) => ({
    id: row.id,
    customerName: row.customerName,
    status: row.status,
    windowStart: row.windowStart.toISOString(),
    closingDeadline: getClosingDeadline(row.windowStart).toISOString(),
    productCount: row.productCount,
    isLarge: isLargeOrder(row.productCount),
    pickedUnits: row.pickedUnits,
    totalUnits: row.totalUnits,
    openShortages: row.openShortages,
    pause:
      row.pauseReason === null
        ? null
        : {
            reason: row.pauseReason,
            comment: row.pauseComment,
            pausedByName: row.pausedByName!,
          },
  }));
}

/** Pedidos asignados y en armado, más los cerrados o cancelados hoy, para que el asignador siga su estado. */
export async function listTrackedOrders(pool: pg.Pool, now: Date): Promise<TrackedOrder[]> {
  const startOfToday = getWindowStart(getStoreDate(now), 0);
  const result = await pool.query<{
    id: number;
    customerName: string;
    status: OrderStatus;
    pickerId: number;
    pickerName: string;
    windowStart: Date;
    closedAt: Date | null;
    pickedUnits: number;
    totalUnits: number;
    openShortages: number;
  }>(
    `SELECT orders.id,
            orders.customer_name AS "customerName",
            orders.status,
            (SELECT count(*)::int FROM shortages
             WHERE shortages.order_id = orders.id
               AND shortages.status = ANY($2)) AS "openShortages",
            users.id AS "pickerId",
            users.display_name AS "pickerName",
            orders.window_start AS "windowStart",
            orders.closed_at AS "closedAt",
            sum(${COUNTED_PICKED_UNITS})::int AS "pickedUnits",
            sum(${COUNTED_TOTAL_UNITS})::int AS "totalUnits"
     FROM orders
     JOIN users ON users.id = orders.picker_id
     JOIN order_items ON order_items.order_id = orders.id
     WHERE orders.status IN ('assigned', 'picking')
        OR (orders.status = 'closed' AND orders.closed_at >= $1)
        OR (orders.status = 'cancelled' AND orders.cancelled_at >= $1)
     GROUP BY orders.id, users.id
     ORDER BY orders.window_start, orders.id`,
    [startOfToday, OPEN_SHORTAGE_STATUSES],
  );

  return result.rows.map((row) => {
    const closingDeadline = getClosingDeadline(row.windowStart);
    return {
      id: row.id,
      customerName: row.customerName,
      status: row.status,
      pickerId: row.pickerId,
      pickerName: row.pickerName,
      windowStart: row.windowStart.toISOString(),
      closingDeadline: closingDeadline.toISOString(),
      closedAt: row.closedAt?.toISOString() ?? null,
      pickedUnits: row.pickedUnits,
      totalUnits: row.totalUnits,
      // Un pedido cancelado no se entrega: no tiene sentido marcarlo como quemado.
      isBurned: row.status !== 'cancelled' && isBurned(closingDeadline, row.closedAt, now),
      openShortages: row.openShortages,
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
            sum(${COUNTED_PICKED_UNITS})::int AS "pickedUnits",
            sum(${COUNTED_TOTAL_UNITS})::int AS "totalUnits"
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
