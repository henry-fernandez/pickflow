// Cliente que no contesta (REQUISITOS 7.5): el picker registra cada llamada sin respuesta y, al
// último intento, el caso vuelve al experto, que autoriza omitir el producto o sigue esperando.
// Nada se sustituye ni se omite solo.
import {
  CALL_ATTEMPTS_LIMIT,
  NO_ANSWER_DECISION_STATUSES,
  type NoAnswerDecisionInput,
  type NoAnswerInput,
} from '@pickflow/shared';
import type pg from 'pg';
import { withTransaction } from '../db/transaction.ts';
import { HttpError } from '../httpErrors.ts';
import { lockOrder } from '../orders/orderTransitions.ts';
import { lockPickerOrder } from '../orders/picking.ts';
import {
  assertCurrentRound,
  assertShortageStatus,
  assertShortageTransition,
  findPickersToNotify,
  lockShortage,
  recordShortageEvent,
} from './shortageTransitions.ts';
import { CURRENT_ROUND_CALL_ATTEMPTS } from './callAttempts.ts';

/**
 * Registra una llamada sin respuesta. Al llegar al límite de intentos, el caso pasa a esperar al
 * experto. Como la respuesta del cliente, solo la registra el picker que tiene el pedido en armado.
 */
export async function recordNoAnswer(
  pool: pg.Pool,
  pickerId: number,
  shortageId: number,
  input: NoAnswerInput,
): Promise<void> {
  await withTransaction(pool, async (client) => {
    // El pedido se bloquea antes que el caso, en el mismo orden que el resto de acciones del picker.
    const order = await lockPickerOrder(client, pickerId);
    if (order.status !== 'picking') {
      throw new HttpError(409, 'Confirma el pedido antes de registrar la llamada');
    }
    const shortage = await lockShortage(client, shortageId);
    if (shortage.orderId !== order.id) {
      throw new HttpError(404, 'El faltante no es de tu pedido');
    }
    // Registrar un intento solo vale con la llamada autorizada: la misma condición que permite
    // pasar el caso a "sin respuesta del cliente" en la tabla de transiciones.
    assertShortageTransition(shortage, 'no_answer', 'picker');
    await assertCurrentRound(client, shortage.id, input.lastEventId);

    await recordShortageEvent(client, {
      shortageId: shortage.id,
      userId: pickerId,
      type: 'no_answer',
    });
    if ((await countCallAttempts(client, shortage.id)) >= CALL_ATTEMPTS_LIMIT) {
      await client.query(`UPDATE shortages SET status = 'no_answer' WHERE id = $1`, [shortage.id]);
    }
  });
}

async function countCallAttempts(client: pg.PoolClient, shortageId: number): Promise<number> {
  const result = await client.query<{ attempts: number }>(
    `SELECT (SELECT count(*)::int ${CURRENT_ROUND_CALL_ATTEMPTS}) AS attempts
     FROM shortages WHERE shortages.id = $1`,
    [shortageId],
  );
  return result.rows[0]!.attempts;
}

/**
 * Registra la decisión del experto sobre un cliente que no contesta. Autorizar omitir cierra el
 * caso y el producto queda resuelto sin esas unidades; seguir esperando lo devuelve a la llamada,
 * aunque el pedido ya haya pasado su hora límite. Devuelve los pickers a los que hay que avisar.
 */
export async function decideNoAnswer(
  pool: pg.Pool,
  expertId: number,
  shortageId: number,
  input: NoAnswerDecisionInput,
): Promise<number[]> {
  return withTransaction(pool, async (client) => {
    // Omitir cambia el producto del pedido: se bloquea primero el pedido, como al marcar unidades.
    // Así, si el picker completa el producto a la vez, una acción espera a la otra y la segunda ve
    // el resultado de la primera: no queda un producto completo y a la vez omitido.
    await lockOrder(client, await findShortageOrderId(client, shortageId));
    const shortage = await lockShortage(client, shortageId);
    assertShortageStatus(shortage, 'no_answer');
    const nextStatus = NO_ANSWER_DECISION_STATUSES[input.decision];
    assertShortageTransition(shortage, nextStatus, 'expert');
    await assertCurrentRound(client, shortageId, input.lastEventId);

    await client.query(
      `UPDATE shortages
       SET status = $2, resolved_at = CASE WHEN $2 = 'expert_omitted' THEN now() END
       WHERE id = $1`,
      [shortageId, nextStatus],
    );
    await recordShortageEvent(client, {
      shortageId,
      userId: expertId,
      type: input.decision,
      comment: input.comment,
    });
    return findPickersToNotify(client, shortage);
  });
}

/** Pedido del faltante. No cambia nunca, así que se puede leer antes de bloquear nada. */
async function findShortageOrderId(client: pg.PoolClient, shortageId: number): Promise<number> {
  const result = await client.query<{ orderId: number }>(
    'SELECT order_id AS "orderId" FROM shortages WHERE id = $1',
    [shortageId],
  );
  const shortage = result.rows[0];
  if (!shortage) {
    throw new HttpError(404, 'El faltante no existe');
  }
  return shortage.orderId;
}
