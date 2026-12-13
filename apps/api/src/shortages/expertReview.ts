// Evaluación del experto (REQUISITOS 7.3): los casos que no se encontraron en el almacén, con los
// datos del producto y un diagnóstico sugerido, y la decisión del experto. La lista incluye también
// los casos cuyo cliente no contesta (REQUISITOS 7.5), que se deciden en noAnswer.ts.
import {
  EXPERT_DECISION_STATUSES,
  getClosingDeadline,
  suggestDiagnosis,
  type ExpertDecisionInput,
  type ExpertShortage,
  type ShortageReason,
} from '@pickflow/shared';
import type pg from 'pg';
import { withTransaction } from '../db/transaction.ts';
import { HttpError } from '../httpErrors.ts';
import {
  assertCurrentRound,
  assertShortageStatus,
  assertShortageTransition,
  findPickersToNotify,
  lockShortage,
  recordShortageEvent,
} from './shortageTransitions.ts';
import { CURRENT_ROUND_CALL_ATTEMPTS } from './callAttempts.ts';

type ExpertShortageRow = {
  id: number;
  status: 'expert_review' | 'no_answer';
  callAttempts: Date[];
  orderId: number;
  pickerName: string | null;
  productName: string;
  productCode: string;
  sectionName: string;
  reason: ShortageReason;
  requestedQuantity: number;
  pickedQuantity: number;
  systemStock: number;
  lastReceiptAt: Date | null;
  lastReceiptQuantity: number | null;
  lastSaleAt: Date | null;
  dailySales: number | null;
  windowStart: Date;
  lastEventId: number;
};

/**
 * Casos que esperan al experto, el de hora límite más próxima primero. Los de un cliente que no
 * contesta traen las horas de sus llamadas sin respuesta.
 */
export async function listExpertShortages(pool: pg.Pool, now: Date): Promise<ExpertShortage[]> {
  const result = await pool.query<ExpertShortageRow>(
    `SELECT shortages.id,
            shortages.status,
            ARRAY(
              SELECT attempts.created_at ${CURRENT_ROUND_CALL_ATTEMPTS} ORDER BY attempts.id
            ) AS "callAttempts",
            shortages.order_id AS "orderId",
            users.display_name AS "pickerName",
            products.name AS "productName",
            products.code AS "productCode",
            sections.name AS "sectionName",
            shortages.reason,
            shortages.requested_quantity AS "requestedQuantity",
            order_items.picked_quantity AS "pickedQuantity",
            shortages.system_stock AS "systemStock",
            products.last_receipt_at AS "lastReceiptAt",
            products.last_receipt_quantity AS "lastReceiptQuantity",
            products.last_sale_at AS "lastSaleAt",
            -- numeric llega como texto desde pg; float8 llega como número.
            products.daily_sales::float8 AS "dailySales",
            orders.window_start AS "windowStart",
            (SELECT max(shortage_events.id) FROM shortage_events
             WHERE shortage_events.shortage_id = shortages.id) AS "lastEventId"
     FROM shortages
     JOIN orders ON orders.id = shortages.order_id
     JOIN order_items ON order_items.id = shortages.order_item_id
     JOIN products ON products.id = order_items.product_id
     JOIN sections ON sections.id = products.section_id
     LEFT JOIN users ON users.id = orders.picker_id
     WHERE shortages.status IN ('expert_review', 'no_answer')
     ORDER BY orders.window_start, shortages.created_at, shortages.id`,
  );

  return result.rows.map(
    ({ windowStart, lastReceiptAt, lastSaleAt, callAttempts, ...shortage }) => ({
      ...shortage,
      callAttempts: callAttempts.map((attempt) => attempt.toISOString()),
      lastReceiptAt: lastReceiptAt?.toISOString() ?? null,
      lastSaleAt: lastSaleAt?.toISOString() ?? null,
      diagnosis: suggestDiagnosis(
        { systemStock: shortage.systemStock, lastReceiptAt, lastSaleAt },
        now,
      ),
      closingDeadline: getClosingDeadline(windowStart).toISOString(),
    }),
  );
}

/**
 * Registra la decisión del experto: seguir buscando devuelve el caso al almacenero; autorizar la
 * llamada lo deja listo para que el picker llame al cliente. El historial guarda el comentario y
 * el diagnóstico que el experto tenía delante. Devuelve los pickers a los que hay que avisar.
 */
export async function decideShortage(
  pool: pg.Pool,
  expertId: number,
  shortageId: number,
  input: ExpertDecisionInput,
  now: Date,
): Promise<number[]> {
  return withTransaction(pool, async (client) => {
    const shortage = await lockShortage(client, shortageId);
    assertShortageStatus(shortage, 'expert_review');
    assertShortageTransition(shortage, EXPERT_DECISION_STATUSES[input.decision], 'expert');
    await assertCurrentRound(client, shortageId, input.lastEventId);
    // Si la sugerencia cambió mientras la tarjeta estaba abierta (por ejemplo, un ingreso dejó de
    // ser reciente), el experto debe verla antes de decidir.
    if ((await findSuggestedDiagnosis(client, shortageId, now)) !== input.shownDiagnosis) {
      throw new HttpError(409, 'El diagnóstico sugerido cambió. Revísalo antes de decidir');
    }

    await client.query('UPDATE shortages SET status = $2 WHERE id = $1', [
      shortageId,
      EXPERT_DECISION_STATUSES[input.decision],
    ]);
    await recordShortageEvent(client, {
      shortageId,
      userId: expertId,
      type: input.decision,
      comment: input.comment,
      suggestedDiagnosis: input.shownDiagnosis,
    });
    return findPickersToNotify(client, shortage);
  });
}

/** El diagnóstico sugerido con los datos de ahora, como lo calcula la lista del experto. */
async function findSuggestedDiagnosis(client: pg.PoolClient, shortageId: number, now: Date) {
  const result = await client.query<{
    systemStock: number;
    lastReceiptAt: Date | null;
    lastSaleAt: Date | null;
  }>(
    `SELECT shortages.system_stock AS "systemStock",
            products.last_receipt_at AS "lastReceiptAt",
            products.last_sale_at AS "lastSaleAt"
     FROM shortages
     JOIN order_items ON order_items.id = shortages.order_item_id
     JOIN products ON products.id = order_items.product_id
     WHERE shortages.id = $1`,
    [shortageId],
  );
  const signals = result.rows[0];
  if (!signals) {
    throw new HttpError(404, 'El faltante no existe');
  }
  return suggestDiagnosis(signals, now);
}
