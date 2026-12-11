// Piezas comunes a todo cambio de estado de un pedido: bloquear la fila, validar la transición
// y dejar constancia en el historial. Toda ruta que cambia un estado pasa por aquí (AGENTS 5).
import { canTransition, type OrderStatus, type Role } from '@pickflow/shared';
import type pg from 'pg';
import { HttpError } from '../httpErrors.ts';

export type LockedOrder = { id: number; status: OrderStatus; pickerId: number | null };

/**
 * Lee el pedido y bloquea su fila hasta el fin de la transacción (FOR UPDATE). Si dos personas
 * actúan sobre el mismo pedido a la vez, la segunda espera y luego ve el estado ya cambiado.
 */
export async function lockOrder(client: pg.PoolClient, orderId: number): Promise<LockedOrder> {
  const result = await client.query<LockedOrder>(
    'SELECT id, status, picker_id AS "pickerId" FROM orders WHERE id = $1 FOR UPDATE',
    [orderId],
  );
  const order = result.rows[0];
  if (!order) {
    throw new HttpError(404, 'El pedido no existe');
  }
  return order;
}

/** Corta la petición con 409 si la tabla de REQUISITOS 6.1 no permite el cambio. */
export function assertTransition(order: LockedOrder, nextStatus: OrderStatus, role: Role): void {
  if (!canTransition(order.status, nextStatus, role)) {
    throw new HttpError(409, `No se puede pasar el pedido de "${order.status}" a "${nextStatus}"`);
  }
}

/** Registra el cambio en el historial del pedido, con usuario y hora (REQUISITOS 6.1). */
export async function recordOrderEvent(
  client: pg.PoolClient,
  orderId: number,
  userId: number,
  type: string,
): Promise<void> {
  await client.query('INSERT INTO order_events (order_id, user_id, type) VALUES ($1, $2, $3)', [
    orderId,
    userId,
    type,
  ]);
}
