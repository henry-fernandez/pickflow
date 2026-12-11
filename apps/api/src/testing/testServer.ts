// Levanta una aplicación Express en un puerto libre para probarla con fetch, como lo haría el frontend.
import type { Express } from 'express';
import type { AddressInfo } from 'node:net';

export type TestServer = { baseUrl: string; close: () => void };

export function startTestServer(app: Express): TestServer {
  // El puerto 0 le pide al sistema operativo cualquier puerto libre.
  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  return { baseUrl: `http://127.0.0.1:${port}`, close: () => server.close() };
}

/** Extrae "nombre=valor" de la cookie de sesión de una respuesta, para reenviarla en otra petición. */
export function getSessionCookie(response: Response): string {
  const cookie = response.headers.getSetCookie()[0];
  if (!cookie) {
    throw new Error('La respuesta no incluye una cookie');
  }
  return cookie.split(';')[0]!;
}
