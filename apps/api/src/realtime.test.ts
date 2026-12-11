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
});
