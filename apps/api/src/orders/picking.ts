// Acciones del picker sobre su pedido: confirmarlo, marcar unidades recogidas, pausarlo y cerrarlo.
// Cada acción se guarda en el momento, dentro de una transacción (REQUISITOS 9).
import { ORDER_STATUS_LABELS, type PauseReason } from '@pickflow/shared';
import type pg from 'pg';
import { withTransaction } from '../db/transaction.ts';
import { HttpError } from '../httpErrors.ts';
import {
  assertTransition,
  lockOrder,
  recordOrderEvent,
  type LockedOrder,
} from './orderTransitions.ts';
import { requireActiveOrderId } from './pickerQueries.ts';

/**
 * El picker recibe el pedido y lo confirma: pasa de asignado a en armado (REQUISITOS 6).
 * Se confirma solo el pedido que el picker tiene en pantalla: si el asignador se lo cambió por
 * otro, el picker debe ver el nuevo antes de confirmarlo.
 */
export async function confirmOrder(
  pool: pg.Pool,
  pickerId: number,
  orderId: number,
): Promise<void> {
  await withTransaction(pool, async (client) => {
    const order = await lockPickerOrder(client, pickerId, orderId);
    assertTransition(order, 'picking', 'picker');

    await client.query(`UPDATE orders SET status = 'picking', confirmed_at = now() WHERE id = $1`, [
      order.id,
    ]);
    await recordOrderEvent(client, {
      orderId: order.id,
      userId: pickerId,
      pickerId,
      type: 'confirmed',
    });
  });
}

type PickedQuantityChange = {
  itemId: number;
  /** Cantidad que el picker tenía en pantalla al marcar. */
  previousPickedQuantity: number;
  pickedQuantity: number;
};

/**
 * Guarda cuántas unidades de un producto lleva recogidas el picker. Solo se guarda si la cantidad
 * guardada sigue siendo la que el picker veía; si no, su pantalla está desactualizada (o la
 * petición se repitió) y guardar podría perder o duplicar una unidad.
 */
export async function updatePickedQuantity(
  pool: pg.Pool,
  pickerId: number,
  change: PickedQuantityChange,
): Promise<void> {
  const { itemId, previousPickedQuantity, pickedQuantity } = change;
  await withTransaction(pool, async (client) => {
    // Bloquear el pedido evita que se cierre mientras se está cambiando una cantidad.
    const order = await lockPickerOrder(client, pickerId);
    if (order.status === 'assigned') {
      throw new HttpError(409, 'Confirma el pedido antes de marcar productos');
    }
    // Puede pasar si el pedido se cerró desde otra pestaña mientras esta petición esperaba el bloqueo.
    if (order.status !== 'picking') {
      throw new HttpError(
        409,
        `El pedido está ${ORDER_STATUS_LABELS[order.status]} y ya no admite cambios`,
      );
    }

    const item = await findOrderItem(client, order.id, itemId);
    if (item.pickedQuantity !== previousPickedQuantity) {
      throw new HttpError(409, 'La cantidad de este producto cambió. Revísala y vuelve a marcar');
    }
    if (pickedQuantity > item.quantity) {
      throw new HttpError(400, `Este producto tiene solo ${item.quantity} unidades pedidas`);
    }

    await client.query(
      `UPDATE order_items SET picked_quantity = $2, updated_at = now(), updated_by = $3
       WHERE id = $1`,
      [itemId, pickedQuantity, pickerId],
    );
  });
}

type PauseRequest = {
  /** Pedido que el picker tiene en pantalla. */
  orderId: number;
  reason: PauseReason;
  comment?: string;
};

/**
 * Pausa el pedido en armado (REQUISITOS 6.2). Las unidades recogidas se conservan y el picker queda
 * libre: el pedido vuelve a la lista del asignador sin picker, hasta que lo asigne a otro o al mismo.
 * El historial guarda el avance al pausar, para saber qué parte armó cada picker.
 */
export async function pauseOrder(
  pool: pg.Pool,
  pickerId: number,
  request: PauseRequest,
): Promise<void> {
  await withTransaction(pool, async (client) => {
    const order = await lockPickerOrder(client, pickerId, request.orderId);
    assertTransition(order, 'paused', 'picker');

    const progress = await client.query<{ pickedUnits: number; totalUnits: number }>(
      `SELECT sum(picked_quantity)::int AS "pickedUnits", sum(quantity)::int AS "totalUnits"
       FROM order_items WHERE order_id = $1`,
      [order.id],
    );
    await client.query(
      `UPDATE orders SET status = 'paused', picker_id = NULL, assigned_at = NULL WHERE id = $1`,
      [order.id],
    );
    await recordOrderEvent(client, {
      orderId: order.id,
      userId: pickerId,
      pickerId,
      type: 'paused',
      pause: {
        reason: request.reason,
        comment: request.comment ?? null,
        ...progress.rows[0]!,
      },
    });
  });
}

/**
 * Cierra el pedido. Mientras no exista el flujo de faltantes, solo se cierra con todas las
 * unidades recogidas (REQUISITOS 6).
 */
export async function closeOrder(pool: pg.Pool, pickerId: number, orderId: number): Promise<void> {
  await withTransaction(pool, async (client) => {
    const order = await lockPickerOrder(client, pickerId, orderId);
    assertTransition(order, 'closed', 'picker');

    const missing = await client.query(
      'SELECT 1 FROM order_items WHERE order_id = $1 AND picked_quantity < quantity',
      [order.id],
    );
    if (missing.rows.length > 0) {
      throw new HttpError(409, 'Faltan unidades por recoger');
    }

    await client.query(`UPDATE orders SET status = 'closed', closed_at = now() WHERE id = $1`, [
      order.id,
    ]);
    await recordOrderEvent(client, {
      orderId: order.id,
      userId: pickerId,
      pickerId,
      type: 'closed',
    });
  });
}

// Se busca el producto dentro del pedido del picker: un id de otro pedido da 404.
// FOR UPDATE: dos marcas del mismo producto a la vez se guardan una después de la otra.
async function findOrderItem(
  client: pg.PoolClient,
  orderId: number,
  itemId: number,
): Promise<{ quantity: number; pickedQuantity: number }> {
  const result = await client.query<{ quantity: number; pickedQuantity: number }>(
    `SELECT quantity, picked_quantity AS "pickedQuantity" FROM order_items
     WHERE id = $1 AND order_id = $2 FOR UPDATE`,
    [itemId, orderId],
  );
  const item = result.rows[0];
  if (!item) {
    throw new HttpError(404, 'El producto no está en tu pedido');
  }
  return item;
}

/**
 * Bloquea el pedido activo del picker. Entre buscarlo y bloquearlo, el asignador podría haberlo
 * desasignado y dado a otro picker; por eso se revisa de nuevo que siga siendo suyo. Si se indica
 * el pedido que el picker tiene en pantalla, también se exige que sea ese.
 */
async function lockPickerOrder(
  client: pg.PoolClient,
  pickerId: number,
  expectedOrderId?: number,
): Promise<LockedOrder> {
  const order = await lockOrder(client, await requireActiveOrderId(client, pickerId));
  if (order.pickerId !== pickerId) {
    throw new HttpError(409, 'Este pedido ya no está asignado a ti');
  }
  if (expectedOrderId !== undefined && order.id !== expectedOrderId) {
    throw new HttpError(409, 'Tu pedido cambió. Revisa el pedido actual antes de seguir');
  }
  return order;
}
