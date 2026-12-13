// El picker reporta un faltante desde un producto de su pedido (REQUISITOS 7.1).
import { OPEN_SHORTAGE_STATUSES, type ShortageReason } from '@pickflow/shared';
import type pg from 'pg';
import { withTransaction } from '../db/transaction.ts';
import { HttpError } from '../httpErrors.ts';
import { lockPickerOrder } from '../orders/picking.ts';
import { IS_RESOLVED_BY_DECISION } from '../orders/unitCounts.ts';
import { recordShortageEvent } from './shortageTransitions.ts';

type ReportShortageRequest = { itemId: number; reason: ShortageReason };

type ReportedItem = {
  quantity: number;
  pickedQuantity: number;
  systemStock: number;
  hasOpenShortage: boolean;
  isResolvedByDecision: boolean;
};

/**
 * Crea el caso en "buscando en almacén". El reporte se completa solo con la cantidad pedida, las
 * unidades que el picker ya marcó y el stock del sistema. Devuelve el id del faltante.
 */
export async function reportShortage(
  pool: pg.Pool,
  pickerId: number,
  request: ReportShortageRequest,
): Promise<number> {
  return withTransaction(pool, async (client) => {
    // Bloquear el pedido ordena los reportes del mismo pedido: dos toques seguidos del mismo
    // producto no crean dos casos.
    const order = await lockPickerOrder(client, pickerId);
    if (order.status !== 'picking') {
      throw new HttpError(409, 'Confirma el pedido antes de reportar un faltante');
    }
    const item = await findReportedItem(client, order.id, request.itemId);
    if (item.isResolvedByDecision) {
      throw new HttpError(409, 'Ya se decidió qué hacer con este producto');
    }
    if (item.pickedQuantity >= item.quantity) {
      throw new HttpError(409, 'El producto ya está completo');
    }
    if (item.hasOpenShortage) {
      throw new HttpError(409, 'Este producto ya tiene un faltante abierto');
    }

    const result = await client.query<{ id: number }>(
      `INSERT INTO shortages
         (order_id, order_item_id, reason, requested_quantity, found_units, system_stock, reported_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [
        order.id,
        request.itemId,
        request.reason,
        item.quantity,
        item.pickedQuantity,
        item.systemStock,
        pickerId,
      ],
    );
    const shortageId = result.rows[0]!.id;
    await recordShortageEvent(client, { shortageId, userId: pickerId, type: 'reported' });
    return shortageId;
  });
}

// Se busca el producto dentro del pedido del picker: un id de otro pedido da 404.
async function findReportedItem(
  client: pg.PoolClient,
  orderId: number,
  itemId: number,
): Promise<ReportedItem> {
  const result = await client.query<ReportedItem>(
    `SELECT order_items.quantity,
            order_items.picked_quantity AS "pickedQuantity",
            products.system_stock AS "systemStock",
            EXISTS (
              SELECT 1 FROM shortages
              WHERE shortages.order_item_id = order_items.id
                AND shortages.status = ANY($3)
            ) AS "hasOpenShortage",
            ${IS_RESOLVED_BY_DECISION} AS "isResolvedByDecision"
     FROM order_items
     JOIN products ON products.id = order_items.product_id
     WHERE order_items.id = $1 AND order_items.order_id = $2`,
    [itemId, orderId, OPEN_SHORTAGE_STATUSES],
  );
  const item = result.rows[0];
  if (!item) {
    throw new HttpError(404, 'El producto no está en tu pedido');
  }
  return item;
}
