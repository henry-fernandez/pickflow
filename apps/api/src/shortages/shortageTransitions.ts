// Piezas comunes a todo cambio de estado de un faltante: bloquear el caso, validar la transición y
// dejar constancia en su historial. Toda acción sobre un faltante pasa por aquí (AGENTS 5 y 7).
import {
  OPEN_SHORTAGE_STATUSES,
  SHORTAGE_STATUS_LABELS,
  canShortageTransition,
  type Diagnosis,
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

/**
 * Corta con 409 si el caso no está en el estado que espera la decisión. Hace falta además de la
 * tabla de transiciones cuando dos decisiones llevan al mismo estado: autorizar la llamada (desde
 * la evaluación) y seguir esperando (desde un cliente que no contesta) terminan ambas en la llamada.
 */
export function assertShortageStatus(shortage: LockedShortage, expected: ShortageStatus): void {
  if (shortage.status !== expected) {
    throw new HttpError(
      409,
      `El faltante está ${SHORTAGE_STATUS_LABELS[shortage.status]}: esta decisión no le corresponde`,
    );
  }
}

/** Corta la petición con 409 si la tabla de REQUISITOS 7.7 no permite el cambio. */
export function assertShortageTransition(
  shortage: LockedShortage,
  nextStatus: ShortageStatus,
  role: Role,
): void {
  if (!canShortageTransition(shortage.status, nextStatus, role)) {
    // Una acción repetida (doble toque, otra pestaña) pide el estado en que el caso ya está.
    if (shortage.status === nextStatus) {
      throw new HttpError(409, `El faltante ya está ${SHORTAGE_STATUS_LABELS[nextStatus]}`);
    }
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
     WHERE order_item_id = $1 AND status = ANY($2)
     FOR UPDATE`,
    [orderItemId, OPEN_SHORTAGE_STATUSES],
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
     WHERE order_item_id = $1 AND status = ANY($2)`,
    [orderItemId, OPEN_SHORTAGE_STATUSES],
  );
  return result.rows.length > 0;
}

/**
 * Corta con 409 si el caso avanzó desde que el usuario lo vio: por ejemplo, una decisión hecha en
 * una pestaña vieja después de que el caso volvió al almacén y regresó al experto. Se llama con el
 * caso ya bloqueado, así nadie puede agregar un evento entre la comparación y el cambio.
 */
export async function assertCurrentRound(
  client: pg.PoolClient,
  shortageId: number,
  lastEventId: number,
): Promise<void> {
  const result = await client.query<{ lastEventId: number }>(
    'SELECT max(id) AS "lastEventId" FROM shortage_events WHERE shortage_id = $1',
    [shortageId],
  );
  if (result.rows[0]?.lastEventId !== lastEventId) {
    throw new HttpError(409, 'El caso cambió mientras lo revisabas. Revisa la lista actualizada');
  }
}

export type ShortageEvent = {
  shortageId: number;
  userId: number;
  type: string;
  comment?: string | null;
  suggestedDiagnosis?: Diagnosis | null;
};

/**
 * Registra la acción en el historial del caso, con usuario y hora (AGENTS 7). Las decisiones del
 * experto guardan además su comentario y el diagnóstico que la app sugería.
 */
export async function recordShortageEvent(
  client: pg.PoolClient,
  event: ShortageEvent,
): Promise<void> {
  await client.query(
    `INSERT INTO shortage_events (shortage_id, user_id, type, comment, suggested_diagnosis)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      event.shortageId,
      event.userId,
      event.type,
      event.comment ?? null,
      event.suggestedDiagnosis ?? null,
    ],
  );
}

/**
 * Devuelve los pickers a los que hay que avisar de un cambio en el caso: el que lo reportó y el
 * que tiene ahora el pedido, si es otro (el pedido pudo pausarse y reasignarse).
 */
export async function findPickersToNotify(
  client: pg.PoolClient,
  shortage: LockedShortage,
): Promise<number[]> {
  const order = await client.query<{ pickerId: number | null }>(
    'SELECT picker_id AS "pickerId" FROM orders WHERE id = $1',
    [shortage.orderId],
  );
  const currentPickerId = order.rows[0]?.pickerId;
  return currentPickerId && currentPickerId !== shortage.reportedBy
    ? [shortage.reportedBy, currentPickerId]
    : [shortage.reportedBy];
}
