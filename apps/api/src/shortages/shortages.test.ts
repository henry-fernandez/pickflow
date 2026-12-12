import type { PendingOrder, PickerOrder, TrackedOrder, WarehouseShortage } from '@pickflow/shared';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.ts';
import { seedDemoData } from '../db/demoSeed.ts';
import { createTestPool } from '../testing/testDatabase.ts';
import { loginAs, startTestServer } from '../testing/testServer.ts';

const DEMO_PASSWORD = 'clave-demo';
// Ids que crea el seed: picker1 es el usuario 2.
const PICKER_1 = 2;
const ORDER_ID = 1;

const pool = createTestPool();
const server = startTestServer(createApp(pool));
let dispatcherCookie: string;
let pickerCookie: string;
let clerkCookie: string;

// Cada prueba parte del pedido 1 asignado a picker1 y ya confirmado: en armado.
beforeEach(async () => {
  await seedDemoData(pool, DEMO_PASSWORD, new Date());
  dispatcherCookie = await loginAs(server.baseUrl, 'asignador', DEMO_PASSWORD);
  pickerCookie = await loginAs(server.baseUrl, 'picker1', DEMO_PASSWORD);
  clerkCookie = await loginAs(server.baseUrl, 'almacenero', DEMO_PASSWORD);
  await request(dispatcherCookie, 'POST', `/api/dispatcher/orders/${ORDER_ID}/assign`, {
    pickerId: PICKER_1,
  });
  await request(pickerCookie, 'POST', '/api/picker/order/confirm', { orderId: ORDER_ID });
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

async function getItems() {
  const response = await request(pickerCookie, 'GET', '/api/picker/order');
  const order = (await response.json()) as PickerOrder;
  return order.sections.flatMap((section) => section.items);
}

/** Primer producto del pedido que se pide de a varias unidades, para probar faltantes parciales. */
async function getMultiUnitItem() {
  await pool.query(
    'UPDATE order_items SET quantity = 3 WHERE id = (SELECT min(id) FROM order_items WHERE order_id = $1)',
    [ORDER_ID],
  );
  return (await getItems()).find((item) => item.quantity === 3)!;
}

const report = (itemId: number, reason = 'not_enough_on_shelf', cookie = pickerCookie) =>
  request(cookie, 'POST', `/api/picker/order/items/${itemId}/shortage`, { reason });

async function listShortages(): Promise<WarehouseShortage[]> {
  return (await (
    await request(clerkCookie, 'GET', '/api/warehouse/shortages')
  ).json()) as WarehouseShortage[];
}

const respond = (shortageId: number, outcome: 'found' | 'not-found', cookie = clerkCookie) =>
  request(cookie, 'POST', `/api/warehouse/shortages/${shortageId}/${outcome}`);

describe('POST /api/picker/order/items/:id/shortage', () => {
  it('crea el caso con la cantidad pedida, lo ya marcado y el stock del sistema', async () => {
    const item = await getMultiUnitItem();
    await request(pickerCookie, 'PUT', `/api/picker/order/items/${item.id}`, {
      previousPickedQuantity: 0,
      pickedQuantity: 1,
    });
    await pool.query(
      'UPDATE products SET system_stock = 7 FROM order_items WHERE order_items.product_id = products.id AND order_items.id = $1',
      [item.id],
    );

    const response = await report(item.id);
    expect(response.status).toBe(201);
    const [shortage] = await listShortages();
    expect(shortage).toMatchObject({
      orderId: ORDER_ID,
      productName: item.productName,
      reason: 'not_enough_on_shelf',
      requestedQuantity: 3,
      foundUnits: 1,
      systemStock: 7,
      pickerName: 'Luis Quispe',
    });
  });

  it('el picker ve el estado del faltante en el producto', async () => {
    const [item] = await getItems();
    await report(item!.id, 'expired_or_damaged');
    const updated = (await getItems()).find((candidate) => candidate.id === item!.id);
    expect(updated!.shortage).toEqual({
      status: 'warehouse_search',
      reason: 'expired_or_damaged',
      foundByPicker: false,
    });
  });

  it('deja constancia en el historial con usuario y hora', async () => {
    const [item] = await getItems();
    await report(item!.id);
    const events = await pool.query('SELECT type, user_id, created_at FROM shortage_events');
    expect(events.rows).toEqual([
      { type: 'reported', user_id: PICKER_1, created_at: expect.any(Date) },
    ]);
  });

  it('responde 409 si el producto ya tiene un faltante abierto', async () => {
    const [item] = await getItems();
    await report(item!.id);
    const response = await report(item!.id);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: 'Este producto ya tiene un faltante abierto' });
  });

  it('responde 409 si el producto ya está completo', async () => {
    const [item] = await getItems();
    await request(pickerCookie, 'PUT', `/api/picker/order/items/${item!.id}`, {
      previousPickedQuantity: 0,
      pickedQuantity: item!.quantity,
    });
    expect((await report(item!.id)).status).toBe(409);
  });

  it('responde 409 si el pedido todavía no está confirmado', async () => {
    await pool.query(`UPDATE orders SET status = 'assigned' WHERE id = $1`, [ORDER_ID]);
    const [item] = await getItems();
    expect((await report(item!.id)).status).toBe(409);
  });

  it('responde 404 si el producto es de otro pedido', async () => {
    const other = await pool.query<{ id: number }>(
      'SELECT id FROM order_items WHERE order_id = 2 LIMIT 1',
    );
    expect((await report(other.rows[0]!.id)).status).toBe(404);
  });

  it('responde 400 si falta el motivo', async () => {
    const [item] = await getItems();
    const response = await request(
      pickerCookie,
      'POST',
      `/api/picker/order/items/${item!.id}/shortage`,
      {},
    );
    expect(response.status).toBe(400);
  });
});

/** Reporta un faltante del primer producto del pedido y devuelve el id del caso. */
async function reportFirstItem(): Promise<number> {
  const [item] = await getItems();
  const response = await report(item!.id);
  return ((await response.json()) as { id: number }).id;
}

/** El pedido de prueba tal como lo ve el asignador en Seguimiento. */
async function getTrackedOrder(): Promise<TrackedOrder> {
  const response = await request(dispatcherCookie, 'GET', '/api/dispatcher/orders/tracking');
  return ((await response.json()) as TrackedOrder[]).find((order) => order.id === ORDER_ID)!;
}

describe('búsqueda en almacén', () => {
  it('solo el almacenero ve y responde los casos', async () => {
    const shortageId = await reportFirstItem();
    expect((await request(pickerCookie, 'GET', '/api/warehouse/shortages')).status).toBe(403);
    expect((await respond(shortageId, 'found', dispatcherCookie)).status).toBe(403);
  });

  it('encontrado cierra el caso y sale de la lista', async () => {
    const shortageId = await reportFirstItem();
    expect((await respond(shortageId, 'found')).status).toBe(204);
    expect(await listShortages()).toEqual([]);
    const [item] = await getItems();
    expect(item!.shortage).toMatchObject({ status: 'found' });
    const shortage = await pool.query('SELECT resolved_at FROM shortages WHERE id = $1', [
      shortageId,
    ]);
    expect(shortage.rows[0].resolved_at).toBeInstanceOf(Date);
  });

  it('no encontrado pasa el caso al experto y sigue abierto', async () => {
    const shortageId = await reportFirstItem();
    expect((await respond(shortageId, 'not-found')).status).toBe(204);
    expect(await listShortages()).toEqual([]);
    const [item] = await getItems();
    expect(item!.shortage).toMatchObject({ status: 'expert_review' });
    // Sigue abierto: no se puede reportar otro faltante del mismo producto.
    expect((await report(item!.id)).status).toBe(409);
  });

  it('registra la respuesta en el historial con el almacenero', async () => {
    const shortageId = await reportFirstItem();
    await respond(shortageId, 'not-found');
    const events = await pool.query(
      `SELECT shortage_events.type, users.username FROM shortage_events
       JOIN users ON users.id = shortage_events.user_id ORDER BY shortage_events.id`,
    );
    expect(events.rows).toEqual([
      { type: 'reported', username: 'picker1' },
      { type: 'not_found', username: 'almacenero' },
    ]);
  });

  it('responde 409 si el caso ya se respondió', async () => {
    const shortageId = await reportFirstItem();
    await respond(shortageId, 'found');
    const response = await respond(shortageId, 'not-found');
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: 'El faltante está encontrado y no puede pasar a en evaluación del experto',
    });
  });

  it('después de encontrado, el picker puede reportar otro faltante del mismo producto', async () => {
    const shortageId = await reportFirstItem();
    await respond(shortageId, 'found');
    const [item] = await getItems();
    expect((await report(item!.id)).status).toBe(201);
  });

  it('el caso sigue en la lista aunque el pedido se pause (REQUISITOS 6.2)', async () => {
    await reportFirstItem();
    await request(pickerCookie, 'POST', '/api/picker/order/pause', {
      orderId: ORDER_ID,
      reason: 'pending_shortage',
    });
    expect(await listShortages()).toHaveLength(1);
  });

  it('el asignador ve cuántos faltantes abiertos tiene el pedido', async () => {
    const shortageId = await reportFirstItem();
    expect((await getTrackedOrder()).openShortages).toBe(1);
    await respond(shortageId, 'not-found');
    expect((await getTrackedOrder()).openShortages).toBe(1);
    await pool.query(`UPDATE shortages SET status = 'found' WHERE id = $1`, [shortageId]);
    expect((await getTrackedOrder()).openShortages).toBe(0);
  });

  it('muestra al almacenero el picker que tiene ahora el pedido, o ninguno si está pausado', async () => {
    await reportFirstItem();
    expect((await listShortages())[0]!.pickerName).toBe('Luis Quispe');
    await request(pickerCookie, 'POST', '/api/picker/order/pause', {
      orderId: ORDER_ID,
      reason: 'pending_shortage',
    });
    expect((await listShortages())[0]!.pickerName).toBeNull();

    await request(dispatcherCookie, 'POST', `/api/dispatcher/orders/${ORDER_ID}/assign`, {
      pickerId: 3,
      confirmEarlierWindow: true,
    });
    expect((await listShortages())[0]!.pickerName).toBe('María Flores');
  });

  it('el asignador ve los faltantes abiertos de un pedido pausado', async () => {
    await reportFirstItem();
    await request(pickerCookie, 'POST', '/api/picker/order/pause', {
      orderId: ORDER_ID,
      reason: 'pending_shortage',
    });
    const response = await request(dispatcherCookie, 'GET', '/api/dispatcher/orders/pending');
    const pending = (await response.json()) as PendingOrder[];
    expect(pending.find((order) => order.id === ORDER_ID)!.openShortages).toBe(1);
  });
});

describe('el picker encuentra las unidades por su cuenta', () => {
  it('al completar el producto, el caso abierto se cierra como encontrado', async () => {
    const shortageId = await reportFirstItem();
    const [item] = await getItems();
    await request(pickerCookie, 'PUT', `/api/picker/order/items/${item!.id}`, {
      previousPickedQuantity: item!.pickedQuantity,
      pickedQuantity: item!.quantity,
    });

    expect(await listShortages()).toEqual([]);
    const events = await pool.query(
      'SELECT type, user_id FROM shortage_events WHERE shortage_id = $1 ORDER BY id',
      [shortageId],
    );
    expect(events.rows).toEqual([
      { type: 'reported', user_id: PICKER_1 },
      { type: 'found_by_picker', user_id: PICKER_1 },
    ]);
    const [updated] = await getItems();
    expect(updated!.shortage).toMatchObject({ status: 'found', foundByPicker: true });
  });

  it('la tarjeta del almacenero usa las unidades marcadas ahora', async () => {
    const item = await getMultiUnitItem();
    await report(item.id);
    await request(pickerCookie, 'PUT', `/api/picker/order/items/${item.id}`, {
      previousPickedQuantity: 0,
      pickedQuantity: 2,
    });
    expect((await listShortages())[0]).toMatchObject({
      requestedQuantity: 3,
      foundUnits: 0,
      pickedQuantity: 2,
    });
  });

  it('también cierra un caso que ya estaba con el experto', async () => {
    const shortageId = await reportFirstItem();
    await respond(shortageId, 'not-found');
    const [item] = await getItems();
    await request(pickerCookie, 'PUT', `/api/picker/order/items/${item!.id}`, {
      previousPickedQuantity: item!.pickedQuantity,
      pickedQuantity: item!.quantity,
    });
    expect((await getTrackedOrder()).openShortages).toBe(0);
  });

  it('el pedido no se cierra con un faltante abierto', async () => {
    await reportFirstItem();
    // Se completan todas las unidades directo en la base, sin pasar por la marca que cierra el caso.
    await pool.query('UPDATE order_items SET picked_quantity = quantity WHERE order_id = $1', [
      ORDER_ID,
    ]);
    const response = await request(pickerCookie, 'POST', '/api/picker/order/close', {
      orderId: ORDER_ID,
    });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: 'El pedido tiene faltantes abiertos' });
  });
});
