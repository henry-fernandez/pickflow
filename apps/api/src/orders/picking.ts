// Acciones del picker sobre su pedido: confirmarlo, marcar unidades recogidas y cerrarlo.
// Cada acción se guarda en el momento, dentro de una transacción (REQUISITOS 9).
import { ORDER_STATUS_LABELS } from '@pickflow/shared';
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

/** El picker recibe el pedido y lo confirma: pasa de asignado a en armado (REQUISITOS 6). */
export async function confirmOrder(pool: pg.Pool, pickerId: number): Promise<void> {
  await withTransaction(pool, async (client) => {
    const order = await lockPickerOrder(client, pickerId);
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

/**
 * Guarda cuántas unidades de un producto lleva recogidas el picker. Se recibe el total, no un
 * "+1", para que repetir la misma petición no sume dos veces.
 */
export async function updatePickedQuantity(
  pool: pg.Pool,
  pickerId: number,
  itemId: number,
  pickedQuantity: number,
): Promise<void> {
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

/**
 * Cierra el pedido. Mientras no exista el flujo de faltantes, solo se cierra con todas las
 * unidades recogidas (REQUISITOS 6).
 */
export async function closeOrder(pool: pg.Pool, pickerId: number): Promise<void> {
  await withTransaction(pool, async (client) => {
    const order = await lockPickerOrder(client, pickerId);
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
async function findOrderItem(
  client: pg.PoolClient,
  orderId: number,
  itemId: number,
): Promise<{ quantity: number }> {
  const result = await client.query<{ quantity: number }>(
    'SELECT quantity FROM order_items WHERE id = $1 AND order_id = $2',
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
 * desasignado y dado a otro picker; por eso se revisa de nuevo que siga siendo suyo.
 */
async function lockPickerOrder(client: pg.PoolClient, pickerId: number): Promise<LockedOrder> {
  const order = await lockOrder(client, await requireActiveOrderId(client, pickerId));
  if (order.pickerId !== pickerId) {
    throw new HttpError(409, 'Este pedido ya no está asignado a ti');
  }
  return order;
}
