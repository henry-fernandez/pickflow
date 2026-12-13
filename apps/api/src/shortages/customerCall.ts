// El picker registra lo que respondió el cliente en la llamada por un faltante (REQUISITOS 7.4):
// aceptar lo disponible, omitir, sustituir, agregar otro producto o cancelar todo el pedido.
import {
  OPEN_SHORTAGE_STATUSES,
  type CustomerResponseInput,
  type NewProductInput,
} from '@pickflow/shared';
import type pg from 'pg';
import { withTransaction } from '../db/transaction.ts';
import { HttpError } from '../httpErrors.ts';
import {
  assertTransition,
  recordOrderEvent,
  type LockedOrder,
} from '../orders/orderTransitions.ts';
import { lockPickerOrder } from '../orders/picking.ts';
import {
  assertCurrentRound,
  assertShortageTransition,
  lockShortage,
  recordShortageEvent,
  type LockedShortage,
} from './shortageTransitions.ts';

/**
 * Guarda la respuesta del cliente y cierra el caso como decidido por el cliente. Solo la registra
 * el picker que tiene el pedido en armado: es quien llama y quien arma lo que el cliente decida.
 */
export async function recordCustomerResponse(
  pool: pg.Pool,
  pickerId: number,
  shortageId: number,
  input: CustomerResponseInput,
): Promise<void> {
  await withTransaction(pool, async (client) => {
    // El pedido se bloquea antes que el caso, en el mismo orden que al marcar unidades o reportar:
    // así dos acciones del mismo pedido nunca se esperan mutuamente.
    const order = await lockPickerOrder(client, pickerId);
    if (order.status !== 'picking') {
      throw new HttpError(409, 'Confirma el pedido antes de registrar la llamada');
    }
    const shortage = await lockShortage(client, shortageId);
    if (shortage.orderId !== order.id) {
      throw new HttpError(404, 'El faltante no es de tu pedido');
    }
    assertShortageTransition(shortage, 'customer_decided', 'picker');
    await assertCurrentRound(client, shortage.id, input.lastEventId);
    await assertSamePickedQuantity(client, shortage.id, input.shownPickedQuantity);

    if (input.newProduct) {
      await addProductToOrder(client, order.id, shortage.id, input.newProduct);
    }
    await client.query(
      `UPDATE shortages
       SET status = 'customer_decided', customer_response = $2, resolved_at = now()
       WHERE id = $1`,
      [shortage.id, input.response],
    );
    await recordShortageEvent(client, {
      shortageId: shortage.id,
      userId: pickerId,
      type: input.response,
    });

    if (input.response === 'cancel_order') {
      await cancelOrder(client, order, pickerId);
    }
  });
}

/**
 * Corta con 409 si las unidades recogidas del producto ya no son las que el picker le informó al
 * cliente: por ejemplo, otra pestaña marcó una unidad más durante la llamada. El cliente decidió
 * sobre la cantidad que oyó; con otra, el picker debe revisarla y volver a informarle. El pedido ya
 * está bloqueado, así que nadie marca unidades entre esta comparación y el cierre del caso.
 */
async function assertSamePickedQuantity(
  client: pg.PoolClient,
  shortageId: number,
  shownPickedQuantity: number,
): Promise<void> {
  const result = await client.query<{ pickedQuantity: number }>(
    `SELECT order_items.picked_quantity AS "pickedQuantity"
     FROM shortages
     JOIN order_items ON order_items.id = shortages.order_item_id
     WHERE shortages.id = $1`,
    [shortageId],
  );
  if (result.rows[0]!.pickedQuantity !== shownPickedQuantity) {
    throw new HttpError(
      409,
      'Las unidades recogidas cambiaron: revisa el producto e informa al cliente la cantidad actual',
    );
  }
}

/**
 * Suma al pedido el sustituto o el producto que agregó el cliente; el picker lo recoge como
 * cualquier otro. Si el producto ya está en el pedido se rechaza: cambiar la cantidad de un
 * producto ya pedido no es parte de esta etapa.
 */
async function addProductToOrder(
  client: pg.PoolClient,
  orderId: number,
  shortageId: number,
  newProduct: NewProductInput,
): Promise<void> {
  const product = await client.query<{ id: number; isInOrder: boolean }>(
    `SELECT products.id,
            EXISTS (
              SELECT 1 FROM order_items
              WHERE order_items.order_id = $2 AND order_items.product_id = products.id
            ) AS "isInOrder"
     FROM products WHERE products.code = $1`,
    [newProduct.productCode, orderId],
  );
  const found = product.rows[0];
  if (!found) {
    throw new HttpError(404, `No hay ningún producto con el código ${newProduct.productCode}`);
  }
  if (found.isInOrder) {
    throw new HttpError(409, 'Ese producto ya está en el pedido');
  }
  await client.query(
    `INSERT INTO order_items (order_id, product_id, quantity, added_by_shortage_id)
     VALUES ($1, $2, $3, $4)`,
    [orderId, found.id, newProduct.quantity, shortageId],
  );
}

/**
 * El cliente canceló todo el pedido: el pedido pasa a cancelado, el picker queda libre y los demás
 * faltantes abiertos del pedido se cierran, para que nadie siga buscando productos que ya no se
 * entregan. Cada cambio queda en su historial (REQUISITOS 6.1 y AGENTS 7).
 */
async function cancelOrder(
  client: pg.PoolClient,
  order: LockedOrder,
  pickerId: number,
): Promise<void> {
  assertTransition(order, 'cancelled', 'picker');
  await client.query(`UPDATE orders SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [
    order.id,
  ]);
  await recordOrderEvent(client, {
    orderId: order.id,
    userId: pickerId,
    pickerId,
    type: 'cancelled',
  });

  const openShortages = await client.query<LockedShortage>(
    `SELECT id, status, order_id AS "orderId", reported_by AS "reportedBy"
     FROM shortages
     WHERE order_id = $1 AND status = ANY($2)
     ORDER BY id
     FOR UPDATE`,
    [order.id, OPEN_SHORTAGE_STATUSES],
  );
  for (const shortage of openShortages.rows) {
    assertShortageTransition(shortage, 'order_cancelled', 'picker');
    await client.query(
      `UPDATE shortages SET status = 'order_cancelled', resolved_at = now() WHERE id = $1`,
      [shortage.id],
    );
    await recordShortageEvent(client, {
      shortageId: shortage.id,
      userId: pickerId,
      type: 'order_cancelled',
    });
  }
}
