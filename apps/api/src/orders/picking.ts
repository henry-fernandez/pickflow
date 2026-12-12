// Acciones del picker sobre su pedido: confirmarlo, marcar unidades recogidas, pausarlo y cerrarlo.
// Cada acción se guarda en el momento, dentro de una transacción (REQUISITOS 9).
import { OPEN_SHORTAGE_STATUSES, ORDER_STATUS_LABELS, type PauseReason } from '@pickflow/shared';
import type pg from 'pg';
import { withTransaction } from '../db/transaction.ts';
import { HttpError } from '../httpErrors.ts';
import {
  assertTransition,
  lockOrder,
  recordOrderEvent,
  type LockedOrder,
} from './orderTransitions.ts';
import { hasOpenShortage, resolveShortageFoundByPicker } from '../shortages/shortageTransitions.ts';
import { savePause } from './pausing.ts';
import { requireActiveOrderId } from './pickerQueries.ts';

/**
 * Condición SQL sobre una fila de order_items: el cliente ya decidió sobre su faltante (REQUISITOS
 * 7.4). Un producto así está resuelto aunque le falten unidades, y ya no se marca ni se reporta.
 */
export const IS_DECIDED_BY_CUSTOMER = `EXISTS (
  SELECT 1 FROM shortages
  WHERE shortages.order_item_id = order_items.id AND shortages.status = 'customer_decided'
)`;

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
/**
 * Qué pasó con el faltante del producto al marcarlo: se cerró solo, sigue abierto (el almacenero ve
 * cuántas unidades faltan ahora) o el producto no tiene faltante abierto.
 */
export type ShortageEffect = 'resolved' | 'open' | 'none';

export async function updatePickedQuantity(
  pool: pg.Pool,
  pickerId: number,
  change: PickedQuantityChange,
): Promise<ShortageEffect> {
  const { itemId, previousPickedQuantity, pickedQuantity } = change;
  return withTransaction(pool, async (client) => {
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
    // Lo que el cliente decidió no se cambia marcando: por ejemplo, un producto omitido no vuelve.
    if (item.isDecidedByCustomer) {
      throw new HttpError(409, 'El cliente ya decidió sobre este producto');
    }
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
    // Si el producto quedó completo, un faltante abierto ya no tiene sentido (REQUISITOS 7.7).
    if (pickedQuantity === item.quantity) {
      if (await resolveShortageFoundByPicker(client, itemId, pickerId)) {
        return 'resolved';
      }
      return 'none';
    }
    return (await hasOpenShortage(client, itemId)) ? 'open' : 'none';
  });
}

type PickerPauseRequest = {
  /** Pedido que el picker tiene en pantalla. */
  orderId: number;
  reason: PauseReason;
  comment?: string;
};

/** El picker pausa el pedido que está armando (REQUISITOS 6.2). */
export async function pauseOrder(
  pool: pg.Pool,
  pickerId: number,
  request: PickerPauseRequest,
): Promise<void> {
  await withTransaction(pool, async (client) => {
    const order = await lockPickerOrder(client, pickerId, request.orderId);
    assertTransition(order, 'paused', 'picker');
    await savePause(client, order, {
      userId: pickerId,
      reason: request.reason,
      comment: request.comment,
    });
  });
}

/**
 * Cierra el pedido. Se cierra cuando todos sus productos están resueltos: con todas sus unidades
 * recogidas o con la decisión del cliente sobre su faltante (REQUISITOS 6 y 7.4).
 */
export async function closeOrder(pool: pg.Pool, pickerId: number, orderId: number): Promise<void> {
  await withTransaction(pool, async (client) => {
    const order = await lockPickerOrder(client, pickerId, orderId);
    assertTransition(order, 'closed', 'picker');

    const missing = await client.query(
      `SELECT 1 FROM order_items
       WHERE order_id = $1 AND picked_quantity < quantity AND NOT ${IS_DECIDED_BY_CUSTOMER}`,
      [order.id],
    );
    if (missing.rows.length > 0) {
      throw new HttpError(409, 'Faltan unidades por recoger');
    }
    // Un pedido no se cierra con faltantes abiertos (REQUISITOS 7.7).
    const openShortages = await client.query(
      `SELECT 1 FROM shortages
       WHERE order_id = $1 AND status = ANY($2)`,
      [order.id, OPEN_SHORTAGE_STATUSES],
    );
    if (openShortages.rows.length > 0) {
      throw new HttpError(409, 'El pedido tiene faltantes abiertos');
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

type OrderItemToMark = { quantity: number; pickedQuantity: number; isDecidedByCustomer: boolean };

// Se busca el producto dentro del pedido del picker: un id de otro pedido da 404.
// FOR UPDATE: dos marcas del mismo producto a la vez se guardan una después de la otra.
async function findOrderItem(
  client: pg.PoolClient,
  orderId: number,
  itemId: number,
): Promise<OrderItemToMark> {
  const result = await client.query<OrderItemToMark>(
    `SELECT quantity, picked_quantity AS "pickedQuantity",
            ${IS_DECIDED_BY_CUSTOMER} AS "isDecidedByCustomer"
     FROM order_items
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
export async function lockPickerOrder(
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
