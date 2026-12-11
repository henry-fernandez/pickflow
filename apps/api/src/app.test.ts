import pg from 'pg';
import { describe, expect, it, onTestFinished } from 'vitest';
import { createApp } from './app.ts';
import { createTestPool } from './testing/testDatabase.ts';
import { startTestServer } from './testing/testServer.ts';

describe('GET /api/health', () => {
  it('responde 200 cuando la base de datos está disponible', async () => {
    const pool = createTestPool();
    const server = startTestServer(createApp(pool));
    onTestFinished(async () => {
      server.close();
      await pool.end();
    });

    const response = await fetch(`${server.baseUrl}/api/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ api: 'ok', database: 'ok' });
  });

  it('responde 503 cuando la base de datos no responde', async () => {
    // El puerto 1 no tiene ninguna base escuchando: la conexión falla de inmediato.
    const unreachablePool = new pg.Pool({ connectionString: 'postgres://nadie@127.0.0.1:1/nada' });
    const server = startTestServer(createApp(unreachablePool));
    onTestFinished(async () => {
      server.close();
      await unreachablePool.end();
    });

    const response = await fetch(`${server.baseUrl}/api/health`);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ api: 'ok', database: 'unavailable' });
  });
});

describe('rutas /api desconocidas', () => {
  it('responden 404 en JSON', async () => {
    const pool = createTestPool();
    const server = startTestServer(createApp(pool));
    onTestFinished(async () => {
      server.close();
      await pool.end();
    });

    const response = await fetch(`${server.baseUrl}/api/no-existe`);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Ruta no encontrada' });
  });
});
