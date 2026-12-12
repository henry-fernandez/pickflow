import type { PendingOrder, PickerSummary, TrackedOrder } from '@pickflow/shared';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.ts';
import { seedDemoData } from '../db/demoSeed.ts';
import { createTestPool } from '../testing/testDatabase.ts';
import { loginAs, startTestServer } from '../testing/testServer.ts';

const DEMO_PASSWORD = 'clave-demo';
// Hora fija para el seed: a las 08:00 de Lima quedan muchas ventanas por delante, así las pruebas
// no dependen de la hora en que se ejecuten (de noche quedaría una sola ventana).
const SEED_TIME = new Date('2026-12-10T08:00:00-05:00');
// Ids que crea el seed: 1 es el asignador y del 2 al 5 son los pickers.
const DISPATCHER_ID = 1;
const PICKER_1 = 2;
const PICKER_2 = 3;

const pool = createTestPool();
const server = startTestServer(createApp(pool));
let dispatcherCookie: string;

// Cada prueba parte de los datos de demo recién cargados: todos los pedidos pendientes.
beforeEach(async () => {
  await seedDemoData(pool, DEMO_PASSWORD, SEED_TIME);
  dispatcherCookie = await loginAs(server.baseUrl, 'asignador', DEMO_PASSWORD);
});
afterAll(async () => {
  server.close();
  await pool.end();
});

function get(path: string, cookie = dispatcherCookie): Promise<Response> {
  return fetch(`${server.baseUrl}/api/dispatcher${path}`, { headers: { Cookie: cookie } });
}

function post(path: string, body?: object): Promise<Response> {
  return fetch(`${server.baseUrl}/api/dispatcher${path}`, {
    method: 'POST',
    headers: { Cookie: dispatcherCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
}

async function getJson<T>(path: string): Promise<T> {
  return (await (await get(path)).json()) as T;
}

function assign(orderId: number, pickerId: number): Promise<Response> {
  return post(`/orders/${orderId}/assign`, { pickerId });
}

/** Desasigna indicando el picker que el asignador ve en pantalla. */
function unassign(orderId: number, shownPickerId: number): Promise<Response> {
  return post(`/orders/${orderId}/unassign`, { pickerId: shownPickerId });
}

describe('permisos', () => {
  it('rechaza a un picker con 403', async () => {
    const pickerCookie = await loginAs(server.baseUrl, 'picker1', DEMO_PASSWORD);
    expect((await get('/orders/pending', pickerCookie)).status).toBe(403);
  });
});

describe('GET /orders/pending', () => {
  it('ordena por hora límite, 15 minutos antes de cada ventana', async () => {
    const orders = await getJson<PendingOrder[]>('/orders/pending');
    expect(orders).toHaveLength(20);

    const deadlines = orders.map((order) => order.closingDeadline);
    expect(deadlines).toEqual(deadlines.toSorted());

    const first = orders[0]!;
    const minutesBefore =
      (Date.parse(first.windowStart) - Date.parse(first.closingDeadline)) / 60_000;
    expect(minutesBefore).toBe(15);
  });

  it('marca como grandes los pedidos de 30 productos distintos o más', async () => {
    const orders = await getJson<PendingOrder[]>('/orders/pending');
    for (const order of orders) {
      expect(order.isLarge).toBe(order.productCount >= 30);
    }
  });
});

describe('POST /orders/:id/assign', () => {
  it('asigna el pedido: sale de pendientes y el picker queda ocupado', async () => {
    expect((await assign(1, PICKER_1)).status).toBe(204);

    const pending = await getJson<PendingOrder[]>('/orders/pending');
    expect(pending.map((order) => order.id)).not.toContain(1);

    const tracked = await getJson<TrackedOrder[]>('/orders/tracking');
    expect(tracked).toEqual([
      expect.objectContaining({ id: 1, status: 'assigned', pickerName: 'Luis Quispe' }),
    ]);

    const pickers = await getJson<PickerSummary[]>('/pickers');
    const picker = pickers.find((candidate) => candidate.id === PICKER_1);
    expect(picker?.activeOrder).toMatchObject({ id: 1, status: 'assigned', pickedUnits: 0 });
  });

  it('deja constancia en el historial con usuario y hora', async () => {
    await assign(1, PICKER_1);
    const events = await pool.query(
      'SELECT user_id, picker_id, type, created_at FROM order_events',
    );
    expect(events.rows).toEqual([
      {
        user_id: DISPATCHER_ID,
        picker_id: PICKER_1,
        type: 'assigned',
        created_at: expect.any(Date),
      },
    ]);
  });

  it('el historial conserva qué picker tuvo el pedido aunque luego se reasigne', async () => {
    await assign(1, PICKER_1);
    await unassign(1, PICKER_1);
    await assign(1, PICKER_2);

    const events = await pool.query('SELECT type, picker_id FROM order_events ORDER BY id');
    expect(events.rows).toEqual([
      { type: 'assigned', picker_id: PICKER_1 },
      { type: 'unassigned', picker_id: PICKER_1 },
      { type: 'assigned', picker_id: PICKER_2 },
    ]);
  });

  it('responde 409 si el pedido ya no está pendiente', async () => {
    await assign(1, PICKER_1);
    const response = await assign(1, PICKER_2);
    expect(response.status).toBe(409);
  });

  it('responde 409 si el picker ya tiene un pedido activo', async () => {
    await assign(1, PICKER_1);
    const response = await assign(2, PICKER_1);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: 'El picker ya tiene un pedido activo' });
  });

  it('si dos asignaciones al mismo picker llegan a la vez, solo una se guarda', async () => {
    const responses = await Promise.all([assign(1, PICKER_1), assign(2, PICKER_1)]);
    const statuses = responses.map((response) => response.status).toSorted();
    expect(statuses).toEqual([204, 409]);
  });

  // El seed reparte tres pedidos por ventana: el 4 es de la segunda, con 1 a 3 pendientes antes.
  it('pide confirmación si quedan pendientes de una ventana anterior', async () => {
    const response = await assign(4, PICKER_1);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: 'Hay pedidos pendientes de ventanas anteriores',
      code: 'EARLIER_WINDOW_PENDING',
    });
  });

  it('con la confirmación del asignador, asigna aunque queden ventanas anteriores', async () => {
    const response = await post('/orders/4/assign', {
      pickerId: PICKER_1,
      confirmEarlierWindow: true,
    });
    expect(response.status).toBe(204);
  });

  it('responde 400 si el usuario elegido no es un picker', async () => {
    expect((await assign(1, DISPATCHER_ID)).status).toBe(400);
  });

  it('responde 404 si el pedido no existe', async () => {
    expect((await assign(9999, PICKER_1)).status).toBe(404);
  });

  it('responde 400 si falta el picker', async () => {
    expect((await post('/orders/1/assign', {})).status).toBe(400);
  });
});

/** Asigna el pedido a picker1, que lo confirma, marca una unidad y lo pausa (REQUISITOS 6.2). */
/** Asigna el pedido a picker1, que lo confirma y marca una unidad: queda en armado. */
async function startPickingAsPicker1(orderId: number) {
  await post(`/orders/${orderId}/assign`, { pickerId: PICKER_1, confirmEarlierWindow: true });
  const pickerCookie = await loginAs(server.baseUrl, 'picker1', DEMO_PASSWORD);
  const pickerRequest = (method: string, path: string, body: object) =>
    fetch(`${server.baseUrl}/api/picker${path}`, {
      method,
      headers: { Cookie: pickerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  await pickerRequest('POST', '/order/confirm', { orderId });
  const item = await pool.query<{ id: number }>(
    'SELECT id FROM order_items WHERE order_id = $1 ORDER BY id LIMIT 1',
    [orderId],
  );
  await pickerRequest('PUT', `/order/items/${item.rows[0]!.id}`, {
    previousPickedQuantity: 0,
    pickedQuantity: 1,
  });
  return pickerRequest;
}

async function pauseAsPicker1(orderId: number): Promise<void> {
  const pickerRequest = await startPickingAsPicker1(orderId);
  const response = await pickerRequest('POST', '/order/pause', {
    orderId,
    reason: 'waiting_perishables',
    comment: 'Vuelve mañana',
  });
  expect(response.status).toBe(204);
}

async function getDisplayName(userId: number): Promise<string> {
  const result = await pool.query<{ displayName: string }>(
    'SELECT display_name AS "displayName" FROM users WHERE id = $1',
    [userId],
  );
  return result.rows[0]!.displayName;
}

describe('pedidos pausados', () => {
  it('aparecen en pendientes con su motivo, quién lo pausó y su avance', async () => {
    await pauseAsPicker1(1);
    const orders = await getJson<PendingOrder[]>('/orders/pending');
    expect(orders).toHaveLength(20);

    expect(orders.find((order) => order.id === 1)).toMatchObject({
      status: 'paused',
      pickedUnits: 1,
      pause: {
        reason: 'waiting_perishables',
        comment: 'Vuelve mañana',
        pausedByName: await getDisplayName(PICKER_1),
      },
    });
    expect(orders.find((order) => order.id === 2)).toMatchObject({
      status: 'pending',
      pickedUnits: 0,
      pause: null,
    });
  });

  it('el picker que pausó queda libre', async () => {
    await pauseAsPicker1(1);
    const pickers = await getJson<PickerSummary[]>('/pickers');
    expect(pickers.find((picker) => picker.id === PICKER_1)!.activeOrder).toBeNull();
  });

  it('se reanuda asignándolo de nuevo', async () => {
    await pauseAsPicker1(1);
    expect((await assign(1, PICKER_2)).status).toBe(204);
    const pending = await getJson<PendingOrder[]>('/orders/pending');
    expect(pending.some((order) => order.id === 1)).toBe(false);
  });

  // El seed reparte tres pedidos por ventana: 1 a 3 son de la primera y 4, de la segunda.
  it('cuentan como pendientes para el aviso de ventanas anteriores', async () => {
    await pauseAsPicker1(1);
    await assign(2, PICKER_2);
    await assign(3, 4);
    const response = await assign(4, 5);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'EARLIER_WINDOW_PENDING' });
  });

  it('al desasignarlo antes de confirmar, vuelve a pausado con su motivo y su avance', async () => {
    await pauseAsPicker1(1);
    await assign(1, PICKER_2);
    expect((await unassign(1, PICKER_2)).status).toBe(204);

    const orders = await getJson<PendingOrder[]>('/orders/pending');
    expect(orders.find((order) => order.id === 1)).toMatchObject({
      status: 'paused',
      pickedUnits: 1,
      pause: { reason: 'waiting_perishables', pausedByName: await getDisplayName(PICKER_1) },
    });
  });
});

function pauseAsDispatcher(orderId: number, shownPickerId: number): Promise<Response> {
  return post(`/orders/${orderId}/pause`, {
    pickerId: shownPickerId,
    reason: 'other',
    comment: 'El picker se retiró',
  });
}

describe('POST /orders/:id/pause', () => {
  it('pausa el pedido en armado: conserva el avance y libera al picker', async () => {
    await startPickingAsPicker1(1);
    expect((await pauseAsDispatcher(1, PICKER_1)).status).toBe(204);

    const orders = await getJson<PendingOrder[]>('/orders/pending');
    expect(orders.find((order) => order.id === 1)).toMatchObject({
      status: 'paused',
      pickedUnits: 1,
      pause: {
        reason: 'other',
        comment: 'El picker se retiró',
        pausedByName: await getDisplayName(DISPATCHER_ID),
      },
    });
    const pickers = await getJson<PickerSummary[]>('/pickers');
    expect(pickers.find((picker) => picker.id === PICKER_1)!.activeOrder).toBeNull();
  });

  it('el historial guarda quién pausó y a qué picker afectó', async () => {
    await startPickingAsPicker1(1);
    await pauseAsDispatcher(1, PICKER_1);
    const events = await pool.query(
      `SELECT user_id, picker_id, picked_units FROM order_events WHERE type = 'paused'`,
    );
    expect(events.rows).toEqual([{ user_id: DISPATCHER_ID, picker_id: PICKER_1, picked_units: 1 }]);
  });

  it('responde 409 si el pedido no está en armado', async () => {
    await assign(1, PICKER_1);
    const response = await pauseAsDispatcher(1, PICKER_1);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: 'El pedido está asignado y no puede pasar a pausado',
    });
  });

  it('responde 409 si el pedido ya es de otro picker', async () => {
    await startPickingAsPicker1(1);
    expect((await pauseAsDispatcher(1, PICKER_2)).status).toBe(409);
  });

  it('responde 400 si falta el motivo', async () => {
    await startPickingAsPicker1(1);
    const response = await post('/orders/1/pause', { pickerId: PICKER_1 });
    expect(response.status).toBe(400);
  });
});

describe('POST /orders/:id/unassign', () => {
  it('devuelve el pedido a pendientes y libera al picker', async () => {
    await assign(1, PICKER_1);
    expect((await unassign(1, PICKER_1)).status).toBe(204);

    const pending = await getJson<PendingOrder[]>('/orders/pending');
    expect(pending.map((order) => order.id)).toContain(1);
    const pickers = await getJson<PickerSummary[]>('/pickers');
    expect(pickers.every((picker) => picker.activeOrder === null)).toBe(true);
  });

  it('responde 409 si el pedido sigue pendiente', async () => {
    expect((await unassign(1, PICKER_1)).status).toBe(409);
  });

  // Otra pestaña lo desasignó y lo dio a picker2: la pestaña vieja todavía muestra a picker1.
  it('responde 409 si el pedido ya es de otro picker y no lo toca', async () => {
    await assign(1, PICKER_1);
    await unassign(1, PICKER_1);
    await assign(1, PICKER_2);

    const response = await unassign(1, PICKER_1);
    expect(response.status).toBe(409);
    const tracked = await getJson<TrackedOrder[]>('/orders/tracking');
    expect(tracked.find((order) => order.id === 1)).toMatchObject({ pickerId: PICKER_2 });
  });

  it('responde 409 si el pedido está en armado, aunque haya estado pausado antes', async () => {
    await pauseAsPicker1(1);
    await assign(1, PICKER_1);
    await pool.query(`UPDATE orders SET status = 'picking' WHERE id = 1`);
    expect((await unassign(1, PICKER_1)).status).toBe(409);
    const tracked = await getJson<TrackedOrder[]>('/orders/tracking');
    expect(tracked.find((order) => order.id === 1)).toMatchObject({ status: 'picking' });
  });

  it('responde 400 si falta el picker que muestra la pantalla', async () => {
    await assign(1, PICKER_1);
    expect((await post('/orders/1/unassign')).status).toBe(400);
  });

  it('responde 409 si el picker ya confirmó el pedido', async () => {
    await assign(1, PICKER_1);
    await pool.query(`UPDATE orders SET status = 'picking' WHERE id = 1`);
    const response = await unassign(1, PICKER_1);
    expect(response.status).toBe(409);
    // El mensaje llega a la pantalla: usa los nombres de los estados en español.
    expect(await response.json()).toEqual({
      error: 'El pedido está en armado y no puede pasar a pendiente',
    });
  });
});
