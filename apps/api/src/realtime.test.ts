import { ORDERS_CHANGED_EVENT } from '@pickflow/shared';
import { io as connectSocket, type Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { seedDemoData } from './db/demoSeed.ts';
import { createTestPool } from './testing/testDatabase.ts';
import { loginAs, startRealtimeTestServer } from './testing/testServer.ts';

const DEMO_PASSWORD = 'clave-demo';
// Ids que crea el seed: picker1 es el usuario 2.
const PICKER_1 = 2;
const ORDER_ID = 1;

const pool = createTestPool();
const server = startRealtimeTestServer(pool);
const openSockets: Socket[] = [];

beforeEach(async () => {
  await seedDemoData(pool, DEMO_PASSWORD, new Date());
});
afterEach(() => {
  for (const socket of openSockets.splice(0)) {
    socket.disconnect();
  }
});
afterAll(async () => {
  server.close();
  await pool.end();
});

/**
 * Abre una conexión de tiempo real con la cookie de sesión, como lo hace el navegador: primero por
 * peticiones HTTP (polling) y luego pasa a WebSocket.
 */
function openSocket(cookie?: string): Socket {
  const socket = connectSocket(server.baseUrl, {
    extraHeaders: cookie ? { Cookie: cookie } : {},
    reconnection: false,
  });
  openSockets.push(socket);
  return socket;
}

function waitForConnect(socket: Socket): Promise<void> {
  return new Promise((resolve) => socket.once('connect', () => resolve()));
}

async function connectAs(username: string): Promise<Socket> {
  const socket = openSocket(await loginAs(server.baseUrl, username, DEMO_PASSWORD));
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return socket;
}

/** Cuenta cuántas veces llega el aviso de pedidos cambiados a una conexión. */
function countOrderNotices(socket: Socket): () => number {
  let count = 0;
  socket.on(ORDERS_CHANGED_EVENT, () => {
    count += 1;
  });
  return () => count;
}

function nextOrderNotice(socket: Socket): Promise<void> {
  return new Promise((resolve) => socket.once(ORDERS_CHANGED_EVENT, () => resolve()));
}

async function post(cookie: string, path: string, body: object): Promise<Response> {
  return fetch(`${server.baseUrl}${path}`, {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('conexión de tiempo real', () => {
  it('rechaza la conexión sin una sesión válida', async () => {
    const socket = openSocket();
    const error = await new Promise<Error>((resolve) => socket.once('connect_error', resolve));
    expect(error.message).toBe('Inicia sesión para continuar');
  });

  it('al asignar, avisa al asignador y al picker que recibe el pedido, pero no a otro picker', async () => {
    const dispatcherSocket = await connectAs('asignador');
    const picker1Socket = await connectAs('picker1');
    const picker2Socket = await connectAs('picker2');
    const picker2Notices = countOrderNotices(picker2Socket);

    const dispatcherNotice = nextOrderNotice(dispatcherSocket);
    const picker1Notice = nextOrderNotice(picker1Socket);
    const dispatcherCookie = await loginAs(server.baseUrl, 'asignador', DEMO_PASSWORD);
    const response = await post(dispatcherCookie, `/api/dispatcher/orders/${ORDER_ID}/assign`, {
      pickerId: PICKER_1,
      confirmEarlierWindow: true,
    });
    expect(response.status).toBe(204);

    await Promise.all([dispatcherNotice, picker1Notice]);
    expect(picker2Notices()).toBe(0);
  });

  it('al pausar, avisa al asignador', async () => {
    const dispatcherCookie = await loginAs(server.baseUrl, 'asignador', DEMO_PASSWORD);
    const pickerCookie = await loginAs(server.baseUrl, 'picker1', DEMO_PASSWORD);
    await post(dispatcherCookie, `/api/dispatcher/orders/${ORDER_ID}/assign`, {
      pickerId: PICKER_1,
      confirmEarlierWindow: true,
    });
    await post(pickerCookie, '/api/picker/order/confirm', { orderId: ORDER_ID });

    const dispatcherSocket = await connectAs('asignador');
    const dispatcherNotice = nextOrderNotice(dispatcherSocket);
    const response = await post(pickerCookie, '/api/picker/order/pause', {
      orderId: ORDER_ID,
      reason: 'pre_picking',
    });
    expect(response.status).toBe(204);
    await dispatcherNotice;
  });

  it('cuando el asignador pausa, avisa al picker que tenía el pedido', async () => {
    const dispatcherCookie = await loginAs(server.baseUrl, 'asignador', DEMO_PASSWORD);
    const pickerCookie = await loginAs(server.baseUrl, 'picker1', DEMO_PASSWORD);
    await post(dispatcherCookie, `/api/dispatcher/orders/${ORDER_ID}/assign`, {
      pickerId: PICKER_1,
      confirmEarlierWindow: true,
    });
    await post(pickerCookie, '/api/picker/order/confirm', { orderId: ORDER_ID });

    const pickerSocket = openSocket(pickerCookie);
    await waitForConnect(pickerSocket);
    const pickerNotice = nextOrderNotice(pickerSocket);
    const response = await post(dispatcherCookie, `/api/dispatcher/orders/${ORDER_ID}/pause`, {
      pickerId: PICKER_1,
      reason: 'other',
    });
    expect(response.status).toBe(204);
    await pickerNotice;
  });

  it('al reportar un faltante avisa al almacenero; al no encontrarlo avisa al picker y al experto', async () => {
    const dispatcherCookie = await loginAs(server.baseUrl, 'asignador', DEMO_PASSWORD);
    const pickerCookie = await loginAs(server.baseUrl, 'picker1', DEMO_PASSWORD);
    const clerkCookie = await loginAs(server.baseUrl, 'almacenero', DEMO_PASSWORD);
    await post(dispatcherCookie, `/api/dispatcher/orders/${ORDER_ID}/assign`, {
      pickerId: PICKER_1,
      confirmEarlierWindow: true,
    });
    await post(pickerCookie, '/api/picker/order/confirm', { orderId: ORDER_ID });
    const item = await pool.query<{ id: number }>(
      'SELECT id FROM order_items WHERE order_id = $1 ORDER BY id LIMIT 1',
      [ORDER_ID],
    );

    const clerkSocket = await connectAs('almacenero');
    const clerkNotice = nextOrderNotice(clerkSocket);
    const reported = await post(
      pickerCookie,
      `/api/picker/order/items/${item.rows[0]!.id}/shortage`,
      {
        reason: 'not_enough_on_shelf',
      },
    );
    expect(reported.status).toBe(201);
    await clerkNotice;

    const pickerSocket = await connectAs('picker1');
    const expertSocket = await connectAs('experto');
    const pickerNotice = nextOrderNotice(pickerSocket);
    const expertNotice = nextOrderNotice(expertSocket);
    const { id } = (await reported.json()) as { id: number };
    const lastEvent = await pool.query<{ id: number }>(
      'SELECT max(id) AS id FROM shortage_events WHERE shortage_id = $1',
      [id],
    );
    const response = await post(clerkCookie, `/api/warehouse/shortages/${id}/not-found`, {
      lastEventId: lastEvent.rows[0]!.id,
    });
    expect(response.status).toBe(204);
    await Promise.all([pickerNotice, expertNotice]);
  });

  it('al cerrar sesión, corta las conexiones de esa sesión', async () => {
    const cookie = await loginAs(server.baseUrl, 'asignador', DEMO_PASSWORD);
    const socket = openSocket(cookie);
    await waitForConnect(socket);

    const disconnected = new Promise<string>((resolve) => socket.once('disconnect', resolve));
    expect((await post(cookie, '/api/auth/logout', {})).status).toBe(204);
    // "io server disconnect": lo cortó el servidor, no fue un problema de red.
    expect(await disconnected).toBe('io server disconnect');
  });

  it('corta la conexión cuando vence la sesión', async () => {
    const cookie = await loginAs(server.baseUrl, 'asignador', DEMO_PASSWORD);
    // Para no esperar 12 horas, la sesión se acorta a un segundo y medio.
    await pool.query(
      `UPDATE sessions SET expires_at = now() + interval '1.5 seconds'
       WHERE expires_at = (SELECT max(expires_at) FROM sessions)`,
    );
    const socket = openSocket(cookie);
    await waitForConnect(socket);

    const reason = await new Promise<string>((resolve) => socket.once('disconnect', resolve));
    expect(reason).toBe('io server disconnect');
  });
});
