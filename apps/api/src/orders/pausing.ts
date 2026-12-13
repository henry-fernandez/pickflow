// Guardar una pausa (REQUISITOS 6.2). La usan el picker, al pausar su pedido, y el asignador, al
// pausar el pedido de un picker que se fue sin hacerlo: en los dos casos se hace lo mismo.
import type { PauseReason } from '@pickflow/shared';
import type pg from 'pg';
import { recordOrderEvent, type LockedOrder } from './orderTransitions.ts';
import { COUNTED_PICKED_UNITS, COUNTED_TOTAL_UNITS } from './unitCounts.ts';

export type PauseRequest = {
  /** Quién pausa: el picker del pedido o el asignador. */
  userId: number;
  reason: PauseReason;
  comment?: string;
};

/**
 * Pausa un pedido ya bloqueado y con la transición validada. Las unidades recogidas se conservan y
 * el picker queda libre: el pedido vuelve a la lista del asignador sin picker. El historial guarda
 * el avance al pausar, para saber qué parte armó cada picker; se cuenta como en el resto de la app,
 * sin los productos que el cliente omitió.
 */
export async function savePause(
  client: pg.PoolClient,
  order: LockedOrder,
  request: PauseRequest,
): Promise<void> {
  const progress = await client.query<{ pickedUnits: number; totalUnits: number }>(
    `SELECT sum(${COUNTED_PICKED_UNITS})::int AS "pickedUnits",
            sum(${COUNTED_TOTAL_UNITS})::int AS "totalUnits"
     FROM order_items WHERE order_id = $1`,
    [order.id],
  );
  await client.query(
    `UPDATE orders SET status = 'paused', picker_id = NULL, assigned_at = NULL WHERE id = $1`,
    [order.id],
  );
  // Un pedido en armado siempre tiene picker (restricción picker_matches_status).
  await recordOrderEvent(client, {
    orderId: order.id,
    userId: request.userId,
    pickerId: order.pickerId!,
    type: 'paused',
    pause: {
      reason: request.reason,
      comment: request.comment ?? null,
      ...progress.rows[0]!,
    },
  });
}
