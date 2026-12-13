import {
  CALL_ATTEMPTS_LIMIT,
  type CustomerResponse,
  type ExpertShortage,
  type PendingOrder,
  type PickerOrder,
  type TrackedOrder,
  type WarehouseShortage,
} from '@pickflow/shared';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.ts';
import { seedDemoData } from '../db/demoSeed.ts';
import { createTestPool } from '../testing/testDatabase.ts';
import { loginAs, startTestServer } from '../testing/testServer.ts';

const DEMO_PASSWORD = 'clave-demo';
// Ids que crea el seed: picker1 es el usuario 2 y el experto, el 7.
const PICKER_1 = 2;
const ORDER_ID = 1;
const EXPERT_ID = 7;

const pool = createTestPool();
const server = startTestServer(createApp(pool));
let dispatcherCookie: string;
let pickerCookie: string;
let clerkCookie: string;
let expertCookie: string;

// Cada prueba parte del pedido 1 asignado a picker1 y ya confirmado: en armado.
beforeEach(async () => {
  await seedDemoData(pool, DEMO_PASSWORD, new Date());
  dispatcherCookie = await loginAs(server.baseUrl, 'asignador', DEMO_PASSWORD);
  pickerCookie = await loginAs(server.baseUrl, 'picker1', DEMO_PASSWORD);
  clerkCookie = await loginAs(server.baseUrl, 'almacenero', DEMO_PASSWORD);
  expertCookie = await loginAs(server.baseUrl, 'experto', DEMO_PASSWORD);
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

/** Último evento del historial del caso: las respuestas lo envían para probar que son de esta ronda. */
async function getLastEventId(shortageId: number): Promise<number> {
  const result = await pool.query<{ id: number }>(
    'SELECT max(id) AS id FROM shortage_events WHERE shortage_id = $1',
    [shortageId],
  );
  return result.rows[0]!.id;
}

async function respond(
  shortageId: number,
  outcome: 'found' | 'not-found',
  cookie = clerkCookie,
  lastEventId?: number,
) {
  return request(cookie, 'POST', `/api/warehouse/shortages/${shortageId}/${outcome}`, {
    lastEventId: lastEventId ?? (await getLastEventId(shortageId)),
  });
}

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
      id: expect.any(Number),
      status: 'warehouse_search',
      reason: 'expired_or_damaged',
      foundByPicker: false,
      customerResponse: null,
      callAttempts: 0,
      lastEventId: expect.any(Number),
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

  it('responde 409 si la respuesta del almacenero viene de una ronda anterior', async () => {
    const shortageId = await sendFirstItemToExpert();
    const staleEventId = (await getLastEventId(shortageId)) - 1;
    await decide(shortageId, { decision: 'continue_search' });
    const response = await respond(shortageId, 'found', clerkCookie, staleEventId);
    expect(response.status).toBe(409);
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

async function listExpertShortages(): Promise<ExpertShortage[]> {
  return (await (
    await request(expertCookie, 'GET', '/api/expert/shortages')
  ).json()) as ExpertShortage[];
}

/**
 * Decisión del experto con la ronda y el diagnóstico actuales, como los enviaría su pantalla; el
 * cuerpo puede reemplazarlos para simular una pestaña vieja.
 */
async function decide(shortageId: number, body: object, cookie = expertCookie) {
  const shown = (await listExpertShortages()).find((shortage) => shortage.id === shortageId);
  return request(cookie, 'POST', `/api/expert/shortages/${shortageId}/decision`, {
    lastEventId: await getLastEventId(shortageId),
    shownDiagnosis: shown?.diagnosis ?? 'real_shortage',
    ...body,
  });
}

/** Reporta el primer producto y el almacenero no lo encuentra: el caso queda con el experto. */
async function sendFirstItemToExpert(): Promise<number> {
  const shortageId = await reportFirstItem();
  await respond(shortageId, 'not-found');
  return shortageId;
}

/** Deja el producto del caso con datos que dan "posible stock ficticio". */
async function makePhantomStock(shortageId: number): Promise<void> {
  await pool.query(
    `UPDATE products SET last_sale_at = now() - interval '30 days', last_receipt_at = now() - interval '60 days'
     FROM order_items, shortages
     WHERE shortages.id = $1 AND order_items.id = shortages.order_item_id
       AND products.id = order_items.product_id`,
    [shortageId],
  );
  await pool.query('UPDATE shortages SET system_stock = 8 WHERE id = $1', [shortageId]);
}

describe('evaluación del experto', () => {
  it('solo el experto ve y decide los casos', async () => {
    const shortageId = await sendFirstItemToExpert();
    expect((await request(clerkCookie, 'GET', '/api/expert/shortages')).status).toBe(403);
    expect((await decide(shortageId, { decision: 'authorize_call' }, clerkCookie)).status).toBe(
      403,
    );
  });

  it('muestra los casos no encontrados con los datos del producto y el diagnóstico', async () => {
    const shortageId = await sendFirstItemToExpert();
    await makePhantomStock(shortageId);
    const [shortage] = await listExpertShortages();
    expect(shortage).toMatchObject({
      id: shortageId,
      orderId: ORDER_ID,
      pickerName: 'Luis Quispe',
      systemStock: 8,
      diagnosis: 'phantom_stock',
    });
    expect(typeof shortage!.dailySales).toBe('number');
    expect(shortage!.lastReceiptAt).not.toBeNull();
    expect(shortage!.lastSaleAt).not.toBeNull();
  });

  it('no muestra los casos que siguen en el almacén', async () => {
    await reportFirstItem();
    expect(await listExpertShortages()).toEqual([]);
  });

  it('seguir buscando devuelve el caso al almacenero con el comentario del experto', async () => {
    const shortageId = await sendFirstItemToExpert();
    const response = await decide(shortageId, {
      decision: 'continue_search',
      comment: 'Revisa la paleta del pasillo 4',
    });
    expect(response.status).toBe(204);
    expect(await listExpertShortages()).toEqual([]);
    expect((await listShortages())[0]).toMatchObject({
      id: shortageId,
      isRepeatSearch: true,
      expertComment: 'Revisa la paleta del pasillo 4',
    });

    // El almacenero puede volver a responder y el caso vuelve al experto.
    expect((await respond(shortageId, 'not-found')).status).toBe(204);
    expect((await listExpertShortages()).map((shortage) => shortage.id)).toEqual([shortageId]);
  });

  it('un caso nuevo no figura como segunda búsqueda', async () => {
    await reportFirstItem();
    expect((await listShortages())[0]).toMatchObject({
      isRepeatSearch: false,
      expertComment: null,
    });
  });

  it('autorizar la llamada deja el caso abierto y el picker lo ve', async () => {
    const shortageId = await sendFirstItemToExpert();
    expect((await decide(shortageId, { decision: 'authorize_call' })).status).toBe(204);
    expect(await listExpertShortages()).toEqual([]);
    expect(await listShortages()).toEqual([]);
    const [item] = await getItems();
    expect(item!.shortage).toMatchObject({ status: 'customer_call' });
    expect((await getTrackedOrder()).openShortages).toBe(1);
  });

  it('registra la decisión con el experto, su comentario y el diagnóstico sugerido', async () => {
    const shortageId = await sendFirstItemToExpert();
    await makePhantomStock(shortageId);
    await decide(shortageId, { decision: 'authorize_call', comment: 'Stock dudoso' });
    const events = await pool.query(
      `SELECT type, user_id, comment, suggested_diagnosis, created_at IS NOT NULL AS has_time
       FROM shortage_events WHERE shortage_id = $1 ORDER BY id`,
      [shortageId],
    );
    expect(events.rows.at(-1)).toEqual({
      type: 'authorize_call',
      user_id: EXPERT_ID,
      comment: 'Stock dudoso',
      suggested_diagnosis: 'phantom_stock',
      has_time: true,
    });
  });

  it('responde 409 si el caso ya se decidió', async () => {
    const shortageId = await sendFirstItemToExpert();
    await decide(shortageId, { decision: 'authorize_call' });
    const response = await decide(shortageId, { decision: 'continue_search' });
    expect(response.status).toBe(409);
  });

  it('responde 409 si el caso todavía está en el almacén', async () => {
    const shortageId = await reportFirstItem();
    expect((await decide(shortageId, { decision: 'authorize_call' })).status).toBe(409);
  });

  it('responde 409 si la decisión viene de una ronda anterior del caso', async () => {
    const shortageId = await sendFirstItemToExpert();
    const staleEventId = await getLastEventId(shortageId);
    await decide(shortageId, { decision: 'continue_search' });
    await respond(shortageId, 'not-found');

    const response = await decide(shortageId, {
      decision: 'authorize_call',
      lastEventId: staleEventId,
    });
    expect(response.status).toBe(409);
    expect((await listExpertShortages()).map((shortage) => shortage.id)).toEqual([shortageId]);
  });

  it('responde 409 si el diagnóstico que vio el experto ya no es el actual', async () => {
    const shortageId = await sendFirstItemToExpert();
    await makePhantomStock(shortageId);
    const response = await decide(shortageId, {
      decision: 'authorize_call',
      shownDiagnosis: 'unloaded_delivery',
    });
    expect(response.status).toBe(409);
  });

  it('responde 400 con una decisión desconocida', async () => {
    const shortageId = await sendFirstItemToExpert();
    expect((await decide(shortageId, { decision: 'omit' })).status).toBe(400);
  });

  it('con la llamada autorizada, el producto no admite otro faltante ni el pedido se cierra', async () => {
    const shortageId = await sendFirstItemToExpert();
    await decide(shortageId, { decision: 'authorize_call' });
    const [item] = await getItems();
    expect((await report(item!.id)).status).toBe(409);

    await pool.query('UPDATE order_items SET picked_quantity = quantity WHERE order_id = $1', [
      ORDER_ID,
    ]);
    const response = await request(pickerCookie, 'POST', '/api/picker/order/close', {
      orderId: ORDER_ID,
    });
    expect(await response.json()).toEqual({ error: 'El pedido tiene faltantes abiertos' });
  });

  it('si el picker completa el producto con la llamada autorizada, el caso se cierra', async () => {
    const shortageId = await sendFirstItemToExpert();
    await decide(shortageId, { decision: 'authorize_call' });
    const [item] = await getItems();
    await request(pickerCookie, 'PUT', `/api/picker/order/items/${item!.id}`, {
      previousPickedQuantity: item!.pickedQuantity,
      pickedQuantity: item!.quantity,
    });
    expect((await getTrackedOrder()).openShortages).toBe(0);
  });
});

/** Lleva el caso del primer producto hasta la llamada autorizada por el experto. */
async function sendFirstItemToCall(): Promise<number> {
  const shortageId = await sendFirstItemToExpert();
  await decide(shortageId, { decision: 'authorize_call' });
  return shortageId;
}

/** Unidades recogidas del producto del caso: las que el picker le informa al cliente. */
async function getShortagePickedQuantity(shortageId: number): Promise<number> {
  const result = await pool.query<{ pickedQuantity: number }>(
    `SELECT order_items.picked_quantity AS "pickedQuantity"
     FROM shortages JOIN order_items ON order_items.id = shortages.order_item_id
     WHERE shortages.id = $1`,
    [shortageId],
  );
  return result.rows[0]!.pickedQuantity;
}

/**
 * Respuesta del cliente con la ronda actual del caso y las unidades recogidas, como la enviaría la
 * pantalla del picker.
 */
async function answer(
  shortageId: number,
  response: CustomerResponse,
  body: object = {},
  cookie = pickerCookie,
) {
  return request(cookie, 'POST', `/api/picker/order/shortages/${shortageId}/response`, {
    response,
    lastEventId: await getLastEventId(shortageId),
    shownPickedQuantity: await getShortagePickedQuantity(shortageId),
    ...body,
  });
}

/** Un producto del catálogo que no está en el pedido de prueba: el sustituto o el agregado. */
async function findProductOutsideOrder(): Promise<{ code: string; name: string }> {
  const result = await pool.query<{ code: string; name: string }>(
    `SELECT code, name FROM products
     WHERE id NOT IN (SELECT product_id FROM order_items WHERE order_id = $1)
     ORDER BY id LIMIT 1`,
    [ORDER_ID],
  );
  return result.rows[0]!;
}

/** Marca todas las unidades de los productos del pedido, salvo el del faltante. */
async function completeOtherItems(shortageId: number): Promise<void> {
  await pool.query(
    `UPDATE order_items SET picked_quantity = quantity
     WHERE order_id = $1 AND id <> (SELECT order_item_id FROM shortages WHERE id = $2)`,
    [ORDER_ID, shortageId],
  );
}

const closeOrder = () =>
  request(pickerCookie, 'POST', '/api/picker/order/close', { orderId: ORDER_ID });

describe('llamada al cliente', () => {
  it('aceptar lo disponible cierra el caso y el pedido se cierra con las unidades encontradas', async () => {
    const shortageId = await sendFirstItemToCall();
    expect((await answer(shortageId, 'accept_available')).status).toBe(204);

    const [item] = await getItems();
    expect(item!.shortage).toMatchObject({
      status: 'customer_decided',
      customerResponse: 'accept_available',
    });
    expect((await getTrackedOrder()).openShortages).toBe(0);
    await completeOtherItems(shortageId);
    expect((await closeOrder()).status).toBe(204);
  });

  // Aceptar deja el producto en 1 de 1; omitirlo lo saca del avance.
  it.each([
    { response: 'accept_available', keptUnits: 1 },
    { response: 'omit', keptUnits: 0 },
  ] as const)(
    'el avance cuenta lo que queda del producto al responder $response',
    async ({ response, keptUnits }) => {
      const shortageId = await sendFirstItemToCall();
      // El producto del caso tiene 1 de 3 unidades; el resto del pedido está completo.
      await pool.query(
        `UPDATE order_items SET quantity = 3, picked_quantity = 1
         WHERE id = (SELECT order_item_id FROM shortages WHERE id = $1)`,
        [shortageId],
      );
      await completeOtherItems(shortageId);
      const others = await pool.query<{ units: number }>(
        `SELECT sum(quantity)::int AS units FROM order_items
         WHERE order_id = $1 AND id <> (SELECT order_item_id FROM shortages WHERE id = $2)`,
        [ORDER_ID, shortageId],
      );
      const otherUnits = others.rows[0]!.units;
      expect(await getTrackedOrder()).toMatchObject({
        pickedUnits: otherUnits + 1,
        totalUnits: otherUnits + 3,
      });

      await answer(shortageId, response);
      expect(await getTrackedOrder()).toMatchObject({
        pickedUnits: otherUnits + keptUnits,
        totalUnits: otherUnits + keptUnits,
      });
    },
  );

  it('registra la respuesta en el historial con el picker y la hora', async () => {
    const shortageId = await sendFirstItemToCall();
    await answer(shortageId, 'omit');
    const events = await pool.query(
      `SELECT type, user_id, created_at IS NOT NULL AS has_time
       FROM shortage_events WHERE shortage_id = $1 ORDER BY id`,
      [shortageId],
    );
    expect(events.rows.at(-1)).toEqual({ type: 'omit', user_id: PICKER_1, has_time: true });
  });

  it('un producto decidido por el cliente ya no se marca ni admite otro faltante', async () => {
    const shortageId = await sendFirstItemToCall();
    await answer(shortageId, 'omit');
    const [item] = await getItems();

    const mark = await request(pickerCookie, 'PUT', `/api/picker/order/items/${item!.id}`, {
      previousPickedQuantity: item!.pickedQuantity,
      pickedQuantity: item!.pickedQuantity + 1,
    });
    expect(mark.status).toBe(409);
    expect(await mark.json()).toEqual({ error: 'Ya se decidió qué hacer con este producto' });
    expect((await report(item!.id)).status).toBe(409);
  });

  it('sustituir suma el producto nuevo, que se recoge antes de cerrar', async () => {
    const shortageId = await sendFirstItemToCall();
    await completeOtherItems(shortageId);
    const [original] = await getItems();
    const substitute = await findProductOutsideOrder();
    const response = await answer(shortageId, 'substitute', {
      newProduct: { productCode: substitute.code, quantity: 2 },
    });
    expect(response.status).toBe(204);

    const added = (await getItems()).find((item) => item.productCode === substitute.code)!;
    expect(added).toMatchObject({
      quantity: 2,
      pickedQuantity: 0,
      addedByCustomer: { response: 'substitute', originalProductName: original!.productName },
    });
    expect(await (await closeOrder()).json()).toEqual({ error: 'Faltan unidades por recoger' });
  });

  it('agregar otro producto también lo suma al pedido', async () => {
    const shortageId = await sendFirstItemToCall();
    const product = await findProductOutsideOrder();
    await answer(shortageId, 'add_product', {
      newProduct: { productCode: product.code, quantity: 1 },
    });
    const added = (await getItems()).find((item) => item.productCode === product.code);
    expect(added!.addedByCustomer).toMatchObject({ response: 'add_product' });
  });

  it('rechaza un código que no existe o un producto que ya está en el pedido, sin cambiar nada', async () => {
    const shortageId = await sendFirstItemToCall();
    const [item] = await getItems();

    const unknown = await answer(shortageId, 'substitute', {
      newProduct: { productCode: 'NO-EXISTE', quantity: 1 },
    });
    expect(unknown.status).toBe(404);
    const repeated = await answer(shortageId, 'add_product', {
      newProduct: { productCode: item!.productCode, quantity: 1 },
    });
    expect(await repeated.json()).toEqual({ error: 'Ese producto ya está en el pedido' });

    const [unchanged] = await getItems();
    expect(unchanged!.shortage).toMatchObject({ status: 'customer_call' });
  });

  it('responde 400 si sustituir no trae el producto nuevo, o si aceptar lo trae', async () => {
    const shortageId = await sendFirstItemToCall();
    expect((await answer(shortageId, 'substitute')).status).toBe(400);
    const response = await answer(shortageId, 'accept_available', {
      newProduct: { productCode: 'X', quantity: 1 },
    });
    expect(response.status).toBe(400);
  });

  it('cancelar el pedido libera al picker y cierra los demás faltantes del pedido', async () => {
    const shortageId = await sendFirstItemToCall();
    const [, secondItem] = await getItems();
    const otherShortageId = ((await (await report(secondItem!.id)).json()) as { id: number }).id;

    expect((await answer(shortageId, 'cancel_order')).status).toBe(204);
    expect(await (await request(pickerCookie, 'GET', '/api/picker/order')).json()).toBeNull();
    expect(await listShortages()).toEqual([]);

    const tracked = await getTrackedOrder();
    expect(tracked).toMatchObject({ status: 'cancelled', isBurned: false, openShortages: 0 });
    const shortages = await pool.query(
      'SELECT id, status, customer_response FROM shortages WHERE order_id = $1 ORDER BY id',
      [ORDER_ID],
    );
    expect(shortages.rows).toEqual([
      { id: shortageId, status: 'customer_decided', customer_response: 'cancel_order' },
      { id: otherShortageId, status: 'order_cancelled', customer_response: null },
    ]);
    const orderEvents = await pool.query(
      `SELECT type, user_id FROM order_events WHERE order_id = $1 ORDER BY id DESC LIMIT 1`,
      [ORDER_ID],
    );
    expect(orderEvents.rows).toEqual([{ type: 'cancelled', user_id: PICKER_1 }]);
  });

  it('responde 409 si el caso todavía no tiene la llamada autorizada', async () => {
    const shortageId = await sendFirstItemToExpert();
    expect((await answer(shortageId, 'accept_available')).status).toBe(409);
  });

  it('responde 409 si la respuesta viene de una ronda anterior del caso', async () => {
    const shortageId = await sendFirstItemToCall();
    const response = await request(
      pickerCookie,
      'POST',
      `/api/picker/order/shortages/${shortageId}/response`,
      {
        response: 'accept_available',
        lastEventId: (await getLastEventId(shortageId)) - 1,
        shownPickedQuantity: await getShortagePickedQuantity(shortageId),
      },
    );
    expect(response.status).toBe(409);
  });

  it('responde 409 si las unidades recogidas cambiaron después de informar al cliente', async () => {
    const shortageId = await sendFirstItemToCall();
    const shownPickedQuantity = await getShortagePickedQuantity(shortageId);
    // Con unidades de sobra, una marca más no completa el producto ni cierra el caso.
    await pool.query(
      `UPDATE order_items SET quantity = picked_quantity + 2
       WHERE id = (SELECT order_item_id FROM shortages WHERE id = $1)`,
      [shortageId],
    );
    // Otra pestaña marca una unidad más mientras el picker habla con el cliente.
    const item = (await getItems()).find((orderItem) => orderItem.shortage?.id === shortageId);
    const mark = await request(pickerCookie, 'PUT', `/api/picker/order/items/${item!.id}`, {
      previousPickedQuantity: item!.pickedQuantity,
      pickedQuantity: item!.pickedQuantity + 1,
    });
    expect(mark.status).toBe(204);

    const response = await answer(shortageId, 'accept_available', { shownPickedQuantity });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error:
        'Las unidades recogidas cambiaron: revisa el producto e informa al cliente la cantidad actual',
    });
    const status = await pool.query('SELECT status FROM shortages WHERE id = $1', [shortageId]);
    expect(status.rows[0].status).toBe('customer_call');
  });

  it('responde 409 con un mensaje claro si la llamada ya se registró', async () => {
    const shortageId = await sendFirstItemToCall();
    expect((await answer(shortageId, 'accept_available')).status).toBe(204);
    const repeated = await answer(shortageId, 'accept_available');
    expect(repeated.status).toBe(409);
    expect(await repeated.json()).toEqual({
      error: 'El faltante ya está decidido por el cliente',
    });
  });

  it('solo el picker que tiene el pedido registra la llamada', async () => {
    const shortageId = await sendFirstItemToCall();
    expect((await answer(shortageId, 'accept_available', {}, clerkCookie)).status).toBe(403);
    const otherPicker = await loginAs(server.baseUrl, 'picker2', DEMO_PASSWORD);
    expect((await answer(shortageId, 'accept_available', {}, otherPicker)).status).toBe(404);
  });
});

/** Una llamada sin respuesta, con la ronda actual del caso como la enviaría la pantalla. */
async function noAnswer(shortageId: number, cookie = pickerCookie) {
  return request(cookie, 'POST', `/api/picker/order/shortages/${shortageId}/no-answer`, {
    lastEventId: await getLastEventId(shortageId),
  });
}

/** El picker llama tres veces sin respuesta: el caso vuelve al experto. */
async function sendFirstItemToNoAnswer(): Promise<number> {
  const shortageId = await sendFirstItemToCall();
  for (let attempt = 1; attempt <= CALL_ATTEMPTS_LIMIT; attempt++) {
    await noAnswer(shortageId);
  }
  return shortageId;
}

async function decideNoAnswer(
  shortageId: number,
  decision: string,
  body: object = {},
  cookie = expertCookie,
) {
  return request(cookie, 'POST', `/api/expert/shortages/${shortageId}/no-answer-decision`, {
    decision,
    lastEventId: await getLastEventId(shortageId),
    ...body,
  });
}

const getShortageStatus = async (shortageId: number) =>
  (await pool.query('SELECT status FROM shortages WHERE id = $1', [shortageId])).rows[0].status;

describe('cliente que no contesta', () => {
  it('cada llamada sin respuesta queda en el historial y el picker ve los intentos', async () => {
    const shortageId = await sendFirstItemToCall();
    expect((await noAnswer(shortageId)).status).toBe(204);
    expect((await noAnswer(shortageId)).status).toBe(204);

    const [item] = await getItems();
    expect(item!.shortage).toMatchObject({ status: 'customer_call', callAttempts: 2 });
    const events = await pool.query(
      `SELECT type, user_id, created_at IS NOT NULL AS has_time
       FROM shortage_events WHERE shortage_id = $1 AND type = 'no_answer'`,
      [shortageId],
    );
    expect(events.rows).toEqual([
      { type: 'no_answer', user_id: PICKER_1, has_time: true },
      { type: 'no_answer', user_id: PICKER_1, has_time: true },
    ]);
  });

  it('al último intento el caso vuelve al experto con las horas de las llamadas', async () => {
    const shortageId = await sendFirstItemToNoAnswer();
    expect(await getShortageStatus(shortageId)).toBe('no_answer');

    const shown = (await listExpertShortages()).find((shortage) => shortage.id === shortageId);
    expect(shown).toMatchObject({ status: 'no_answer' });
    expect(shown!.callAttempts).toHaveLength(CALL_ATTEMPTS_LIMIT);
    expect((await getTrackedOrder()).openShortages).toBe(1);
    expect((await noAnswer(shortageId)).status).toBe(409);
  });

  it('sin respuesta del cliente no se sustituye, no se omite solo ni se cierra el pedido', async () => {
    const shortageId = await sendFirstItemToNoAnswer();
    const product = await findProductOutsideOrder();
    const substitute = await answer(shortageId, 'substitute', {
      newProduct: { productCode: product.code, quantity: 1 },
    });
    expect(substitute.status).toBe(409);
    await completeOtherItems(shortageId);
    expect((await closeOrder()).status).toBe(409);
    expect(await getShortageStatus(shortageId)).toBe('no_answer');
  });

  it('autorizar omitir cierra el caso y el producto deja de contar en el avance', async () => {
    const shortageId = await sendFirstItemToNoAnswer();
    await completeOtherItems(shortageId);
    const response = await decideNoAnswer(shortageId, 'authorize_omit', {
      comment: 'El cliente no contestó en 20 minutos',
    });
    expect(response.status).toBe(204);

    const item = (await getItems()).find((orderItem) => orderItem.shortage?.id === shortageId);
    expect(item!.shortage!.status).toBe('expert_omitted');
    const tracked = await getTrackedOrder();
    expect(tracked.pickedUnits).toBe(tracked.totalUnits);
    const mark = await request(pickerCookie, 'PUT', `/api/picker/order/items/${item!.id}`, {
      previousPickedQuantity: item!.pickedQuantity,
      pickedQuantity: item!.pickedQuantity + 1,
    });
    expect(await mark.json()).toEqual({ error: 'Ya se decidió qué hacer con este producto' });

    const events = await pool.query(
      `SELECT type, user_id, comment FROM shortage_events WHERE shortage_id = $1 ORDER BY id`,
      [shortageId],
    );
    expect(events.rows.at(-1)).toEqual({
      type: 'authorize_omit',
      user_id: EXPERT_ID,
      comment: 'El cliente no contestó en 20 minutos',
    });
    expect((await closeOrder()).status).toBe(204);
  });

  it('seguir esperando devuelve la llamada con nuevos intentos, aunque pasó la hora límite', async () => {
    const shortageId = await sendFirstItemToNoAnswer();
    await pool.query(
      `UPDATE orders SET window_start = date_trunc('hour', now()) - interval '1 hour' WHERE id = $1`,
      [ORDER_ID],
    );
    expect((await decideNoAnswer(shortageId, 'keep_waiting')).status).toBe(204);

    const item = (await getItems()).find((orderItem) => orderItem.shortage?.id === shortageId);
    expect(item!.shortage).toMatchObject({ status: 'customer_call', callAttempts: 0 });
    expect((await noAnswer(shortageId)).status).toBe(204);
    expect((await answer(shortageId, 'accept_available')).status).toBe(204);
  });

  it('cada decisión del experto vale solo en su estado', async () => {
    const inReview = await sendFirstItemToExpert();
    expect((await decideNoAnswer(inReview, 'keep_waiting')).status).toBe(409);
    expect((await decideNoAnswer(inReview, 'authorize_omit')).status).toBe(409);

    await decide(inReview, { decision: 'authorize_call' });
    expect((await decideNoAnswer(inReview, 'authorize_omit')).status).toBe(409);
    for (let attempt = 1; attempt <= CALL_ATTEMPTS_LIMIT; attempt++) {
      await noAnswer(inReview);
    }
    expect((await decide(inReview, { decision: 'authorize_call' })).status).toBe(409);
    expect(await getShortageStatus(inReview)).toBe('no_answer');
  });

  it('responde 409 si el intento o la decisión vienen de una ronda anterior', async () => {
    const shortageId = await sendFirstItemToCall();
    const staleEventId = await getLastEventId(shortageId);
    await noAnswer(shortageId);
    const repeated = await request(
      pickerCookie,
      'POST',
      `/api/picker/order/shortages/${shortageId}/no-answer`,
      { lastEventId: staleEventId },
    );
    expect(repeated.status).toBe(409);

    await noAnswer(shortageId);
    await noAnswer(shortageId);
    const staleDecision = await decideNoAnswer(shortageId, 'keep_waiting', {
      lastEventId: staleEventId,
    });
    expect(staleDecision.status).toBe(409);
  });

  it('responde 400 con una decisión desconocida', async () => {
    const shortageId = await sendFirstItemToNoAnswer();
    expect((await decideNoAnswer(shortageId, 'substitute')).status).toBe(400);
  });

  it('solo el picker del pedido registra los intentos y solo el experto decide', async () => {
    const shortageId = await sendFirstItemToCall();
    expect((await noAnswer(shortageId, clerkCookie)).status).toBe(403);
    const otherPicker = await loginAs(server.baseUrl, 'picker2', DEMO_PASSWORD);
    expect((await noAnswer(shortageId, otherPicker)).status).toBe(404);

    await noAnswer(shortageId);
    await noAnswer(shortageId);
    await noAnswer(shortageId);
    expect((await decideNoAnswer(shortageId, 'keep_waiting', {}, pickerCookie)).status).toBe(403);
    expect((await decideNoAnswer(shortageId, 'keep_waiting', {}, clerkCookie)).status).toBe(403);
  });
});
