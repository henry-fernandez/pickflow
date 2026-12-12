// Búsqueda en almacén (REQUISITOS 7.2): la lista de casos del almacenero y su respuesta,
// encontrado o no encontrado.
import { getClosingDeadline, type ShortageReason, type WarehouseShortage } from '@pickflow/shared';
import type pg from 'pg';
import { withTransaction } from '../db/transaction.ts';
import {
  assertCurrentRound,
  assertShortageTransition,
  findPickersToNotify,
  lockShortage,
  recordShortageEvent,
} from './shortageTransitions.ts';

/** Casos que esperan al almacenero, el de hora límite más próxima primero. */
export async function listWarehouseShortages(pool: pg.Pool): Promise<WarehouseShortage[]> {
  const result = await pool.query<{
    id: number;
    orderId: number;
    pickerName: string | null;
    productName: string;
    productCode: string;
    sectionName: string;
    reason: ShortageReason;
    requestedQuantity: number;
    foundUnits: number;
    pickedQuantity: number;
    systemStock: number;
    windowStart: Date;
    reportedAt: Date;
    expertComment: string | null;
    isRepeatSearch: boolean;
    lastEventId: number;
  }>(
    `SELECT shortages.id,
            shortages.order_id AS "orderId",
            users.display_name AS "pickerName",
            products.name AS "productName",
            products.code AS "productCode",
            sections.name AS "sectionName",
            shortages.reason,
            shortages.requested_quantity AS "requestedQuantity",
            shortages.found_units AS "foundUnits",
            order_items.picked_quantity AS "pickedQuantity",
            shortages.system_stock AS "systemStock",
            orders.window_start AS "windowStart",
            shortages.created_at AS "reportedAt",
            last_expert_decision.comment AS "expertComment",
            last_expert_decision.id IS NOT NULL AS "isRepeatSearch",
            (SELECT max(shortage_events.id) FROM shortage_events
             WHERE shortage_events.shortage_id = shortages.id) AS "lastEventId"
     FROM shortages
     JOIN orders ON orders.id = shortages.order_id
     JOIN order_items ON order_items.id = shortages.order_item_id
     JOIN products ON products.id = order_items.product_id
     JOIN sections ON sections.id = products.section_id
     -- El picker actual del pedido, no el que reportó: a él se le entrega lo encontrado. Un pedido
     -- pausado no tiene picker.
     LEFT JOIN users ON users.id = orders.picker_id
     -- Si el caso volvió del experto, su último pedido de seguir buscando y su comentario.
     LEFT JOIN LATERAL (
       SELECT shortage_events.id, shortage_events.comment
       FROM shortage_events
       WHERE shortage_events.shortage_id = shortages.id
         AND shortage_events.type = 'continue_search'
       ORDER BY shortage_events.id DESC
       LIMIT 1
     ) AS last_expert_decision ON true
     WHERE shortages.status = 'warehouse_search'
     ORDER BY orders.window_start, shortages.created_at, shortages.id`,
  );

  return result.rows.map(({ windowStart, reportedAt, ...shortage }) => ({
    ...shortage,
    closingDeadline: getClosingDeadline(windowStart).toISOString(),
    reportedAt: reportedAt.toISOString(),
  }));
}

/** Respuesta del almacenero: encontrado cierra el caso; no encontrado lo pasa al experto. */
export type WarehouseOutcome = 'found' | 'not_found';

/** Registra la respuesta del almacenero y devuelve los pickers a los que hay que avisar. */
export async function respondToShortage(
  pool: pg.Pool,
  clerkId: number,
  shortageId: number,
  outcome: WarehouseOutcome,
  lastEventId: number,
): Promise<number[]> {
  return withTransaction(pool, async (client) => {
    const shortage = await lockShortage(client, shortageId);
    const nextStatus = outcome === 'found' ? 'found' : 'expert_review';
    assertShortageTransition(shortage, nextStatus, 'warehouse_clerk');
    await assertCurrentRound(client, shortageId, lastEventId);

    // Solo "encontrado" cierra el caso; "no encontrado" lo deja abierto para el experto.
    await client.query(
      `UPDATE shortages
       SET status = $2, resolved_at = CASE WHEN $2 = 'found' THEN now() ELSE NULL END
       WHERE id = $1`,
      [shortageId, nextStatus],
    );
    await recordShortageEvent(client, { shortageId, userId: clerkId, type: outcome });

    return findPickersToNotify(client, shortage);
  });
}
