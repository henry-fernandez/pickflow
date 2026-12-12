import type { PickerOrder, PickerSummary, TrackedOrder } from '@pickflow/shared';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.ts';
import { seedDemoData } from '../db/demoSeed.ts';
import { createTestPool } from '../testing/testDatabase.ts';
import { loginAs, startTestServer } from '../testing/testServer.ts';

const DEMO_PASSWORD = 'clave-demo';
// Ids que crea el seed: picker1 es el usuario 2 y picker2, el 3.
const PICKER_1 = 2;
const PICKER_2 = 3;
const ORDER_ID = 1;

const pool = createTestPool();
const server = startTestServer(createApp(pool));
let dispatcherCookie: string;
let pickerCookie: string;

// Cada prueba parte de los datos de demo y del pedido 1 asignado a picker1.
beforeEach(async () => {
  await seedDemoData(pool, DEMO_PASSWORD, new Date());
  dispatcherCookie = await loginAs(server.baseUrl, 'asignador', DEMO_PASSWORD);
  pickerCookie = await loginAs(server.baseUrl, 'picker1', DEMO_PASSWORD);
  await request(dispatcherCookie, 'POST', `/api/dispatcher/orders/${ORDER_ID}/assign`, {
    pickerId: PICKER_1,
  });
});
afterAll(async () => {
  server.close();
  await pool.end();
});

function request(cookie: string, method: string, path: string, body?: object): Promise<Response> {
  return fetch(`${server.baseUrl}${path}`, {
    method,
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function getOrder(cookie = pickerCookie): Promise<PickerOrder | null> {
  const response = await request(cookie, 'GET', '/api/picker/order');
  return (await response.json()) as PickerOrder | null;
}

const confirm = (orderId = ORDER_ID) =>
  request(pickerCookie, 'POST', '/api/picker/order/confirm', { orderId });
const close = (orderId = ORDER_ID) =>
  request(pickerCookie, 'POST', '/api/picker/order/close', { orderId });
const pause = (body: object = { orderId: ORDER_ID, reason: 'pre_picking' }) =>
  request(pickerCookie, 'POST', '/api/picker/order/pause', body);

// Por defecto, el picker veía 0 unidades recogidas, como al empezar.
const setPicked = (itemId: number, pickedQuantity: number, previousPickedQuantity = 0) =>
  request(pickerCookie, 'PUT', `/api/picker/order/items/${itemId}`, {
    previousPickedQuantity,
    pickedQuantity,
  });

/** Todos los productos del pedido, en el orden en que el picker los ve. */
async function getItems() {
  const order = await getOrder();
  return order!.sections.flatMap((section) => section.items);
}

describe('permisos', () => {
  it('rechaza a un asignador con 403', async () => {
    expect((await request(dispatcherCookie, 'GET', '/api/picker/order')).status).toBe(403);
  });
});

describe('GET /api/picker/order', () => {
  it('responde null si el picker no tiene un pedido activo', async () => {
    const otherPicker = await loginAs(server.baseUrl, 'picker2', DEMO_PASSWORD);
    expect(await getOrder(otherPicker)).toBeNull();
  });

  it('agrupa los productos por sección, en el orden de recorrido de la tienda', async () => {
    const order = await getOrder();
    expect(order).toMatchObject({ id: ORDER_ID, status: 'assigned' });

    const routeOrders = await pool.query<{ name: string }>(
      'SELECT name FROM sections ORDER BY route_order',
    );
    const expectedOrder = routeOrders.rows
      .map((row) => row.name)
      .filter((name) => order!.sections.some((section) => section.name === name));
    expect(order!.sections.map((section) => section.name)).toEqual(expectedOrder);
  });

  it('incluye todos los productos del pedido, sin unidades recogidas', async () => {
    const items = await getItems();
    const count = await pool.query<{ count: number }>(
      'SELECT count(*)::int FROM order_items WHERE order_id = $1',
      [ORDER_ID],
    );
    expect(items).toHaveLength(count.rows[0]!.count);
    expect(items.every((item) => item.pickedQuantity === 0)).toBe(true);
  });
});

describe('POST /api/picker/order/confirm', () => {
  it('pasa el pedido a en armado y lo registra en el historial', async () => {
    expect((await confirm()).status).toBe(204);
    expect((await getOrder())!.status).toBe('picking');

    const events = await pool.query('SELECT type FROM order_events ORDER BY id');
    expect(events.rows.map((row) => row.type)).toEqual(['assigned', 'confirmed']);
  });

  it('responde 409 si el pedido en pantalla ya no es el asignado', async () => {
    await request(dispatcherCookie, 'POST', `/api/dispatcher/orders/${ORDER_ID}/unassign`, {
      pickerId: PICKER_1,
    });
    await request(dispatcherCookie, 'POST', '/api/dispatcher/orders/2/assign', {
      pickerId: PICKER_1,
    });

    const response = await confirm(ORDER_ID);
    expect(response.status).toBe(409);
    expect((await getOrder())!.status).toBe('assigned');
  });

  it('responde 409 si ya estaba confirmado', async () => {
    await confirm();
    expect((await confirm()).status).toBe(409);
  });
});

describe('PUT /api/picker/order/items/:itemId', () => {
  it('responde 409 si el pedido todavía no se confirmó', async () => {
    const [item] = await getItems();
    expect((await setPicked(item!.id, 1)).status).toBe(409);
  });

  it('guarda la cantidad al instante: sigue ahí al volver a pedir el pedido', async () => {
    await confirm();
    const [item] = await getItems();
    expect((await setPicked(item!.id, 1)).status).toBe(204);

    const [reloaded] = await getItems();
    expect(reloaded!.pickedQuantity).toBe(1);

    const saved = await pool.query('SELECT updated_by FROM order_items WHERE id = $1', [item!.id]);
    expect(saved.rows[0].updated_by).toBe(PICKER_1);
  });

  it('responde 409 si la cantidad guardada ya no es la que veía el picker', async () => {
    await confirm();
    const [item] = await getItems();
    await setPicked(item!.id, 1);
    // Una pantalla desactualizada todavía ve 0 y vuelve a enviar 0 → 1: no se guarda.
    expect((await setPicked(item!.id, 1, 0)).status).toBe(409);
    // Con la cantidad actual, sí (se quita la unidad, que siempre es válido).
    expect((await setPicked(item!.id, 0, 1)).status).toBe(204);
  });

  it('responde 400 si la cantidad supera la pedida', async () => {
    await confirm();
    const [item] = await getItems();
    expect((await setPicked(item!.id, item!.quantity + 1)).status).toBe(400);
  });

  it('responde 400 si la cantidad es negativa', async () => {
    await confirm();
    const [item] = await getItems();
    expect((await setPicked(item!.id, -1)).status).toBe(400);
  });

  it('responde 404 si el producto es de otro pedido', async () => {
    await confirm();
    const otherItem = await pool.query<{ id: number }>(
      'SELECT id FROM order_items WHERE order_id <> $1 LIMIT 1',
      [ORDER_ID],
    );
    expect((await setPicked(otherItem.rows[0]!.id, 0)).status).toBe(404);
  });
});

describe('POST /api/picker/order/close', () => {
  it('responde 409 si el pedido indicado no es el activo', async () => {
    await confirm();
    for (const item of await getItems()) {
      await setPicked(item.id, item.quantity);
    }
    expect((await close(ORDER_ID + 1)).status).toBe(409);
    expect((await getOrder())!.status).toBe('picking');
  });

  it('responde 409 si faltan unidades por recoger', async () => {
    await confirm();
    const response = await close();
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: 'Faltan unidades por recoger' });
  });

  it('cierra con todo recogido: el picker queda libre y el asignador lo ve cerrado', async () => {
    await confirm();
    for (const item of await getItems()) {
      await setPicked(item.id, item.quantity);
    }
    expect((await close()).status).toBe(204);

    expect(await getOrder()).toBeNull();

    const trackingResponse = await request(
      dispatcherCookie,
      'GET',
      '/api/dispatcher/orders/tracking',
    );
    const tracked = (await trackingResponse.json()) as TrackedOrder[];
    expect(tracked).toEqual([
      expect.objectContaining({ id: ORDER_ID, status: 'closed', closedAt: expect.any(String) }),
    ]);

    const pickersResponse = await request(dispatcherCookie, 'GET', '/api/dispatcher/pickers');
    const pickers = (await pickersResponse.json()) as PickerSummary[];
    expect(pickers.find((picker) => picker.id === PICKER_1)!.activeOrder).toBeNull();
  });

  it('un pedido cerrado ya no acepta cambios', async () => {
    await confirm();
    const items = await getItems();
    for (const item of items) {
      await setPicked(item.id, item.quantity);
    }
    await close();
    // Sin pedido activo, el producto ya no pertenece a "su" pedido.
    expect((await setPicked(items[0]!.id, 0)).status).toBe(404);
  });
});

describe('POST /api/picker/order/pause', () => {
  it('conserva lo recogido, libera al picker y registra motivo y avance', async () => {
    await confirm();
    const [firstItem] = await getItems();
    await setPicked(firstItem!.id, 1);

    const response = await pause({ orderId: ORDER_ID, reason: 'other', comment: ' Sin pan ' });
    expect(response.status).toBe(204);
    expect(await getOrder()).toBeNull();

    const order = await pool.query(
      'SELECT status, picker_id AS "pickerId" FROM orders WHERE id = $1',
      [ORDER_ID],
    );
    expect(order.rows[0]).toEqual({ status: 'paused', pickerId: null });

    const item = await pool.query(
      'SELECT picked_quantity AS "pickedQuantity" FROM order_items WHERE id = $1',
      [firstItem!.id],
    );
    expect(item.rows[0]).toEqual({ pickedQuantity: 1 });

    const totals = await pool.query<{ totalUnits: number }>(
      'SELECT sum(quantity)::int AS "totalUnits" FROM order_items WHERE order_id = $1',
      [ORDER_ID],
    );
    const event = await pool.query(
      `SELECT user_id AS "userId", picker_id AS "pickerId", pause_reason AS "pauseReason",
              pause_comment AS "pauseComment", picked_units AS "pickedUnits",
              total_units AS "totalUnits"
       FROM order_events WHERE order_id = $1 AND type = 'paused'`,
      [ORDER_ID],
    );
    expect(event.rows).toEqual([
      {
        userId: PICKER_1,
        pickerId: PICKER_1,
        pauseReason: 'other',
        pauseComment: 'Sin pan',
        pickedUnits: 1,
        totalUnits: totals.rows[0]!.totalUnits,
      },
    ]);
  });

  it('responde 409 si el pedido todavía no se confirmó', async () => {
    const response = await pause();
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: 'El pedido está asignado y no puede pasar a pausado',
    });
  });

  it('responde 409 si el pedido en pantalla ya no es el activo', async () => {
    await confirm();
    expect((await pause({ orderId: ORDER_ID + 1, reason: 'pre_picking' })).status).toBe(409);
  });

  it('responde 400 si el motivo no está en la lista', async () => {
    await confirm();
    expect((await pause({ orderId: ORDER_ID, reason: 'cansado' })).status).toBe(400);
  });

  it('un pedido pausado ya no acepta marcas del picker que lo pausó', async () => {
    await confirm();
    const [firstItem] = await getItems();
    await pause();
    expect((await setPicked(firstItem!.id, 1)).status).toBe(404);
  });

  it('otro picker lo reanuda desde donde quedó y lo cierra', async () => {
    await confirm();
    const items = await getItems();
    await setPicked(items[0]!.id, items[0]!.quantity);
    await pause();

    const reassign = await request(
      dispatcherCookie,
      'POST',
      `/api/dispatcher/orders/${ORDER_ID}/assign`,
      { pickerId: PICKER_2 },
    );
    expect(reassign.status).toBe(204);

    pickerCookie = await loginAs(server.baseUrl, 'picker2', DEMO_PASSWORD);
    expect(await getOrder()).toMatchObject({ id: ORDER_ID, status: 'assigned' });
    await confirm();
    const resumedItems = await getItems();
    expect(resumedItems[0]!.pickedQuantity).toBe(items[0]!.quantity);

    for (const item of resumedItems.slice(1)) {
      await setPicked(item.id, item.quantity);
    }
    expect((await close()).status).toBe(204);
  });
});
