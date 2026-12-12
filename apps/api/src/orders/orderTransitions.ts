// Piezas comunes a todo cambio de estado de un pedido: bloquear la fila, validar la transición
// y dejar constancia en el historial. Toda ruta que cambia un estado pasa por aquí (AGENTS 5).
import {
  ORDER_STATUS_LABELS,
  canTransition,
  type OrderStatus,
  type PauseReason,
  type Role,
} from '@pickflow/shared';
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

/**
 * Corta la petición con 409 si la tabla de REQUISITOS 6.1 no permite el cambio. Si se indica
 * `requiredStatus`, además exige que el pedido esté en ese estado: sirve cuando la tabla permite
 * el cambio desde varios estados pero la acción solo tiene sentido desde uno.
 */
export function assertTransition(
  order: LockedOrder,
  nextStatus: OrderStatus,
  role: Role,
  requiredStatus?: OrderStatus,
): void {
  const isRequiredStatus = requiredStatus === undefined || order.status === requiredStatus;
  if (!isRequiredStatus || !canTransition(order.status, nextStatus, role)) {
    // El mensaje llega a la pantalla, por eso usa los nombres en español y no los códigos.
    throw new HttpError(
      409,
      `El pedido está ${ORDER_STATUS_LABELS[order.status]} y no puede pasar a ${ORDER_STATUS_LABELS[nextStatus]}`,
    );
  }
}

type OrderEvent = {
  orderId: number;
  /** Quién hizo el cambio. */
  userId: number;
  /** Picker al que afecta el cambio: el que recibe el pedido, el que lo pierde o el que lo arma. */
  pickerId: number;
  type: string;
  /** Solo en las pausas: motivo, comentario y avance del pedido al pausar (REQUISITOS 6.2). */
  pause?: PauseDetails;
};

export type PauseDetails = {
  reason: PauseReason;
  comment: string | null;
  pickedUnits: number;
  totalUnits: number;
};

/** Registra el cambio en el historial del pedido, con usuario y hora (REQUISITOS 6.1). */
export async function recordOrderEvent(client: pg.PoolClient, event: OrderEvent): Promise<void> {
  const { pause } = event;
  await client.query(
    `INSERT INTO order_events
       (order_id, user_id, picker_id, type, pause_reason, pause_comment, picked_units, total_units)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      event.orderId,
      event.userId,
      event.pickerId,
      event.type,
      pause?.reason ?? null,
      pause?.comment ?? null,
      pause?.pickedUnits ?? null,
      pause?.totalUnits ?? null,
    ],
  );
}
