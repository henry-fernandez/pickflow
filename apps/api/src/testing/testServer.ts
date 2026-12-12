// Levanta una aplicación Express en un puerto libre para probarla con fetch, como lo haría el frontend.
import type { Express } from 'express';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type pg from 'pg';
import { createApp } from '../app.ts';
import { attachRealtimeServer, createRealtimeNotifier, createRealtimeServer } from '../realtime.ts';

export type TestServer = { baseUrl: string; close: () => void };

export function startTestServer(app: Express): TestServer {
  // El puerto 0 le pide al sistema operativo cualquier puerto libre.
  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  return { baseUrl: `http://127.0.0.1:${port}`, close: () => server.close() };
}

/** Levanta la API con el tiempo real, armada igual que en index.ts, para probar los avisos. */
export function startRealtimeTestServer(pool: pg.Pool): TestServer {
  const io = createRealtimeServer(pool);
  const server = createServer(createApp(pool, createRealtimeNotifier(io)));
  attachRealtimeServer(io, server);
  server.listen(0);
  const { port } = server.address() as AddressInfo;
  // io.close() cierra también el servidor HTTP y las conexiones abiertas.
  return { baseUrl: `http://127.0.0.1:${port}`, close: () => void io.close() };
}

/** Inicia sesión y devuelve la cookie para usarla en las siguientes peticiones. */
export async function loginAs(
  baseUrl: string,
  username: string,
  password: string,
): Promise<string> {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return getSessionCookie(response);
}

/** Extrae "nombre=valor" de la cookie de sesión de una respuesta, para reenviarla en otra petición. */
export function getSessionCookie(response: Response): string {
  const cookie = response.headers.getSetCookie()[0];
  if (!cookie) {
    throw new Error('La respuesta no incluye una cookie');
  }
  return cookie.split(';')[0]!;
}
