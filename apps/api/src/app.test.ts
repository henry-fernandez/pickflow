import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from './app.ts';

// Levanta la aplicación en un puerto libre y devuelve su URL base.
let close: (() => void) | undefined;
function start(checkDatabase: () => Promise<boolean>): string {
  const server = createApp(checkDatabase).listen(0);
  close = () => server.close();
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${port}`;
}
afterEach(() => close?.());

describe('GET /api/health', () => {
  it('responde 200 cuando la base de datos está disponible', async () => {
    const response = await fetch(`${start(async () => true)}/api/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ api: 'ok', database: 'ok' });
  });

  it('responde 503 cuando la base de datos no responde', async () => {
    const response = await fetch(`${start(async () => false)}/api/health`);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ api: 'ok', database: 'unavailable' });
  });
});
