// Acciones del asignador que cambian el estado de un pedido: asignar, desasignar y pausar.
import {
  EARLIER_WINDOW_PENDING,
  hasEarlierPendingWindow,
  type PauseReason,
} from '@pickflow/shared';
import pg from 'pg';
import { withTransaction } from '../db/transaction.ts';
import { HttpError } from '../httpErrors.ts';
import {
  assertTransition,
  lockOrder,
  recordOrderEvent,
  type LockedOrder,
} from './orderTransitions.ts';
import { savePause } from './pausing.ts';

// Código de PostgreSQL para "se violó una restricción UNIQUE".
const UNIQUE_VIOLATION = '23505';

type AssignOrderRequest = {
  orderId: number;
  pickerId: number;
  dispatcherId: number;
  /** El asignador ya vio el aviso de ventanas anteriores pendientes y decidió seguir. */
  confirmEarlierWindow: boolean;
};

export async function assignOrder(pool: pg.Pool, request: AssignOrderRequest): Promise<void> {
  const { orderId, pickerId, dispatcherId, confirmEarlierWindow } = request;
  try {
    await withTransaction(pool, async (client) => {
      const order = await lockOrder(client, orderId);
      assertTransition(order, 'assigned', 'dispatcher');
      if (!confirmEarlierWindow) {
        await assertNoEarlierPendingWindow(client, orderId);
      }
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

/**
 * Quita el pedido al picker antes de que lo confirme (REQUISITOS 6.1). Vuelve a pendiente o, si
 * venía de una pausa, a pausado con su motivo y su avance (REQUISITOS 6.2). `shownPickerId` es el
 * picker que el asignador ve en pantalla. Devuelve el picker que lo tenía, para avisarle.
 */
export async function unassignOrder(
  pool: pg.Pool,
  request: DispatcherOrderRequest,
): Promise<number> {
  return withTransaction(pool, async (client) => {
    const order = await lockOrder(client, request.orderId);
    const nextStatus = (await wasPaused(client, order.id)) ? 'paused' : 'pending';
    // Solo se desasigna antes de que el picker confirme; un pedido en armado se pausa, con motivo.
    assertTransition(order, nextStatus, 'dispatcher', 'assigned');
    const pickerId = assertShownPicker(order, request.shownPickerId);

    await client.query(
      `UPDATE orders SET status = $2, picker_id = NULL, assigned_at = NULL WHERE id = $1`,
      [order.id, nextStatus],
    );
    await recordOrderEvent(client, {
      orderId: order.id,
      userId: request.dispatcherId,
      pickerId,
      type: 'unassigned',
    });
    return pickerId;
  });
}

/**
 * El asignador pausa un pedido en armado, por ejemplo si el picker se fue sin pausarlo. El picker
 * recibe un aviso al instante (REQUISITOS 6.2). Devuelve el picker que lo tenía, para avisarle.
 */
export async function pauseOrderAsDispatcher(
  pool: pg.Pool,
  request: DispatcherOrderRequest & { reason: PauseReason; comment?: string },
): Promise<number> {
  return withTransaction(pool, async (client) => {
    const order = await lockOrder(client, request.orderId);
    // La tabla también permite asignado → pausado, pero eso es desasignar un pedido que venía de
    // una pausa. Pausar es solo para pedidos en armado (REQUISITOS 6.2).
    assertTransition(order, 'paused', 'dispatcher', 'picking');
    const pickerId = assertShownPicker(order, request.shownPickerId);
    await savePause(client, order, {
      userId: request.dispatcherId,
      reason: request.reason,
      comment: request.comment,
    });
    return pickerId;
  });
}

type DispatcherOrderRequest = {
  orderId: number;
  dispatcherId: number;
  /** Picker que el asignador ve en pantalla para ese pedido. */
  shownPickerId: number;
};

/**
 * Corta con 409 si el pedido ya no es del picker que el asignador ve en pantalla: otra persona lo
 * cambió mientras tanto, y actuar le quitaría el pedido a otro picker. Devuelve el picker.
 */
function assertShownPicker(order: LockedOrder, shownPickerId: number): number {
  if (order.pickerId !== shownPickerId) {
    throw new HttpError(409, 'El pedido cambió mientras lo veías. Revisa el panel actualizado');
  }
  return shownPickerId;
}

/** Indica si el pedido estuvo pausado alguna vez: entonces conserva un motivo y un avance. */
async function wasPaused(client: pg.PoolClient, orderId: number): Promise<boolean> {
  const result = await client.query(
    `SELECT 1 FROM order_events WHERE order_id = $1 AND type = 'paused' LIMIT 1`,
    [orderId],
  );
  return result.rows.length > 0;
}

/**
 * Si quedan pedidos sin asignar (pendientes o pausados) de una ventana anterior, pide confirmación con 409 y un código que
 * el frontend reconoce. No es una prohibición: con la confirmación, la asignación sigue
 * (REQUISITOS 5). Se revisa aquí, y no solo en el navegador, porque los datos de la pantalla
 * pueden tener unos segundos de atraso.
 */
async function assertNoEarlierPendingWindow(client: pg.PoolClient, orderId: number): Promise<void> {
  // Un pedido pausado también espera asignación (REQUISITOS 5 y 6.2), así que cuenta igual.
  const pending = await client.query<{ id: number; windowStart: Date }>(
    `SELECT id, window_start AS "windowStart" FROM orders WHERE status IN ('pending', 'paused')`,
  );
  // El pedido a asignar sigue sin asignar (lo comprobó assertTransition), así que está en la lista.
  const selected = pending.rows.find((order) => order.id === orderId)!;
  const pendingWindowStarts = pending.rows.map((order) => order.windowStart);

  if (hasEarlierPendingWindow(pendingWindowStarts, selected.windowStart)) {
    throw new HttpError(
      409,
      'Hay pedidos pendientes de ventanas anteriores',
      EARLIER_WINDOW_PENDING,
    );
  }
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
