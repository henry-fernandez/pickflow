// Piezas comunes a todo cambio de estado de un faltante: bloquear el caso, validar la transición y
// dejar constancia en su historial. Toda acción sobre un faltante pasa por aquí (AGENTS 5 y 7).
import {
  SHORTAGE_STATUS_LABELS,
  canShortageTransition,
  type Role,
  type ShortageStatus,
} from '@pickflow/shared';
import type pg from 'pg';
import { HttpError } from '../httpErrors.ts';

export type LockedShortage = {
  id: number;
  status: ShortageStatus;
  orderId: number;
  reportedBy: number;
};

/**
 * Lee el faltante y bloquea su fila hasta el fin de la transacción (FOR UPDATE). Si dos
 * almaceneros responden el mismo caso a la vez, el segundo espera y luego ve el caso ya respondido.
 */
export async function lockShortage(
  client: pg.PoolClient,
  shortageId: number,
): Promise<LockedShortage> {
  const result = await client.query<LockedShortage>(
    `SELECT id, status, order_id AS "orderId", reported_by AS "reportedBy"
     FROM shortages WHERE id = $1 FOR UPDATE`,
    [shortageId],
  );
  const shortage = result.rows[0];
  if (!shortage) {
    throw new HttpError(404, 'El faltante no existe');
  }
  return shortage;
}

/** Corta la petición con 409 si la tabla de REQUISITOS 7.7 no permite el cambio. */
export function assertShortageTransition(
  shortage: LockedShortage,
  nextStatus: ShortageStatus,
  role: Role,
): void {
  if (!canShortageTransition(shortage.status, nextStatus, role)) {
    throw new HttpError(
      409,
      `El faltante está ${SHORTAGE_STATUS_LABELS[shortage.status]} y no puede pasar a ${SHORTAGE_STATUS_LABELS[nextStatus]}`,
    );
  }
}

/**
 * Cierra como encontrado el faltante abierto de un producto que el picker acaba de completar: las
 * unidades aparecieron (REQUISITOS 7.7). Devuelve true si había un caso abierto.
 */
export async function resolveShortageFoundByPicker(
  client: pg.PoolClient,
  orderItemId: number,
  pickerId: number,
): Promise<boolean> {
  const result = await client.query<LockedShortage>(
    `SELECT id, status, order_id AS "orderId", reported_by AS "reportedBy"
     FROM shortages
     WHERE order_item_id = $1 AND status IN ('warehouse_search', 'expert_review')
     FOR UPDATE`,
    [orderItemId],
  );
  const shortage = result.rows[0];
  if (!shortage) {
    return false;
  }
  assertShortageTransition(shortage, 'found', 'picker');
  await client.query(`UPDATE shortages SET status = 'found', resolved_at = now() WHERE id = $1`, [
    shortage.id,
  ]);
  await recordShortageEvent(client, {
    shortageId: shortage.id,
    userId: pickerId,
    type: 'found_by_picker',
  });
  return true;
}

/** Indica si el producto del pedido tiene un faltante abierto. */
export async function hasOpenShortage(
  client: pg.PoolClient,
  orderItemId: number,
): Promise<boolean> {
  const result = await client.query(
    `SELECT 1 FROM shortages
     WHERE order_item_id = $1 AND status IN ('warehouse_search', 'expert_review')`,
    [orderItemId],
  );
  return result.rows.length > 0;
}

/** Registra la acción en el historial del caso, con usuario y hora (AGENTS 7). */
export async function recordShortageEvent(
  client: pg.PoolClient,
  event: { shortageId: number; userId: number; type: string },
): Promise<void> {
  await client.query(
    'INSERT INTO shortage_events (shortage_id, user_id, type) VALUES ($1, $2, $3)',
    [event.shortageId, event.userId, event.type],
  );
}
