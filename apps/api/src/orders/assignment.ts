// Asignar y desasignar pedidos: las dos acciones del asignador que cambian el estado de un pedido.
import pg from 'pg';
import { withTransaction } from '../db/transaction.ts';
import { HttpError } from '../httpErrors.ts';
import { assertTransition, lockOrder, recordOrderEvent } from './orderTransitions.ts';

// Código de PostgreSQL para "se violó una restricción UNIQUE".
const UNIQUE_VIOLATION = '23505';

export async function assignOrder(
  pool: pg.Pool,
  orderId: number,
  pickerId: number,
  dispatcherId: number,
): Promise<void> {
  try {
    await withTransaction(pool, async (client) => {
      const order = await lockOrder(client, orderId);
      assertTransition(order, 'assigned', 'dispatcher');
      await assertIsFreePicker(client, pickerId);

      await client.query(
        `UPDATE orders SET status = 'assigned', picker_id = $2, assigned_at = now() WHERE id = $1`,
        [orderId, pickerId],
      );
      await recordOrderEvent(client, {
        orderId,
        userId: dispatcherId,
        pickerId,
        type: 'assigned',
      });
    });
  } catch (error) {
    // Si dos asignadores le dan a la vez un pedido distinto al mismo picker, los dos pasan la
    // revisión de "libre", pero el índice one_active_order_per_picker solo deja guardar uno.
    if (isActiveOrderConflict(error)) {
      throw new HttpError(409, 'El picker ya tiene un pedido activo');
    }
    throw error;
  }
}

/** Devuelve el pedido a pendiente. Solo antes de que el picker lo confirme (REQUISITOS 6.1). */
export async function unassignOrder(
  pool: pg.Pool,
  orderId: number,
  dispatcherId: number,
): Promise<void> {
  await withTransaction(pool, async (client) => {
    const order = await lockOrder(client, orderId);
    assertTransition(order, 'pending', 'dispatcher');

    await client.query(
      `UPDATE orders SET status = 'pending', picker_id = NULL, assigned_at = NULL WHERE id = $1`,
      [orderId],
    );
    // Se usa el picker leído al bloquear el pedido, porque el UPDATE de arriba ya lo borró de
    // orders. Un pedido asignado siempre tiene picker (restricción picker_matches_status).
    await recordOrderEvent(client, {
      orderId,
      userId: dispatcherId,
      pickerId: order.pickerId!,
      type: 'unassigned',
    });
  });
}

/** Un picker está libre si no tiene un pedido asignado ni en armado (REQUISITOS 5). */
async function assertIsFreePicker(client: pg.PoolClient, pickerId: number): Promise<void> {
  const picker = await client.query<{ role: string }>('SELECT role FROM users WHERE id = $1', [
    pickerId,
  ]);
  if (picker.rows[0]?.role !== 'picker') {
    throw new HttpError(400, 'El usuario elegido no es un picker');
  }

  const activeOrders = await client.query(
    `SELECT 1 FROM orders WHERE picker_id = $1 AND status IN ('assigned', 'picking')`,
    [pickerId],
  );
  if (activeOrders.rows.length > 0) {
    throw new HttpError(409, 'El picker ya tiene un pedido activo');
  }
}

function isActiveOrderConflict(error: unknown): boolean {
  return (
    error instanceof pg.DatabaseError &&
    error.code === UNIQUE_VIOLATION &&
    error.constraint === 'one_active_order_per_picker'
  );
}
