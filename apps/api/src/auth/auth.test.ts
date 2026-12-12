import cookieParser from 'cookie-parser';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, handleErrors } from '../app.ts';
import { seedDemoData } from '../db/demoSeed.ts';
import { createTestPool } from '../testing/testDatabase.ts';
import { getSessionCookie, startTestServer } from '../testing/testServer.ts';
import { loadSessionUser, requireRole } from './middleware.ts';

const DEMO_PASSWORD = 'clave-demo';
const pool = createTestPool();
const server = startTestServer(createApp(pool));

beforeAll(() => seedDemoData(pool, DEMO_PASSWORD, new Date()));
afterAll(async () => {
  server.close();
  await pool.end();
});

function login(username: string, password: string): Promise<Response> {
  return fetch(`${server.baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
}

function getMe(cookie?: string): Promise<Response> {
  return fetch(`${server.baseUrl}/api/auth/me`, { headers: cookie ? { Cookie: cookie } : {} });
}

describe('POST /api/auth/login', () => {
  it('inicia sesión y devuelve el usuario sin el hash de la contraseña', async () => {
    const response = await login('picker1', DEMO_PASSWORD);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      id: 2,
      username: 'picker1',
      displayName: 'Luis Quispe',
      role: 'picker',
    });
  });

  it('entrega una cookie que el JavaScript de la página no puede leer', async () => {
    const response = await login('picker1', DEMO_PASSWORD);
    const cookie = response.headers.getSetCookie()[0];
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
  });

  it('responde lo mismo con contraseña incorrecta y con usuario inexistente', async () => {
    const wrongPassword = await login('picker1', 'incorrecta');
    const unknownUser = await login('no-existe', DEMO_PASSWORD);
    expect(wrongPassword.status).toBe(401);
    expect(unknownUser.status).toBe(401);
    expect(await wrongPassword.json()).toEqual(await unknownUser.json());
  });

  it('responde 400 si falta el usuario', async () => {
    const response = await login('', DEMO_PASSWORD);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Ingresa tu usuario' });
  });
});

describe('GET /api/auth/me', () => {
  it('responde 401 sin sesión', async () => {
    expect((await getMe()).status).toBe(401);
  });

  it('devuelve el usuario de la sesión', async () => {
    const cookie = getSessionCookie(await login('asignador', DEMO_PASSWORD));
    const response = await getMe(cookie);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ username: 'asignador', role: 'dispatcher' });
  });

  it('responde 401 si la sesión ya venció', async () => {
    const cookie = getSessionCookie(await login('picker2', DEMO_PASSWORD));
    await pool.query(
      `UPDATE sessions SET expires_at = now() - interval '1 minute'
       WHERE user_id = (SELECT id FROM users WHERE username = 'picker2')`,
    );
    expect((await getMe(cookie)).status).toBe(401);
  });
});

describe('POST /api/auth/logout', () => {
  it('cierra la sesión: la cookie deja de servir', async () => {
    const cookie = getSessionCookie(await login('picker3', DEMO_PASSWORD));
    const response = await fetch(`${server.baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    expect(response.status).toBe(204);
    expect((await getMe(cookie)).status).toBe(401);
  });

  // REQUISITOS 6.2: antes de salir, el picker pausa o cierra su pedido en armado.
  it('no deja salir a un picker con un pedido en armado, y sí después de pausarlo', async () => {
    const cookie = getSessionCookie(await login('picker4', DEMO_PASSWORD));
    const logout = () =>
      fetch(`${server.baseUrl}/api/auth/logout`, { method: 'POST', headers: { Cookie: cookie } });
    await pool.query(
      `UPDATE orders SET status = 'picking', picker_id = 5, assigned_at = now() WHERE id = 1`,
    );

    const blocked = await logout();
    expect(blocked.status).toBe(409);
    expect(await blocked.json()).toEqual({ error: 'Pausa o cierra tu pedido antes de salir' });
    expect((await getMe(cookie)).status).toBe(200);

    await pool.query(
      `UPDATE orders SET status = 'paused', picker_id = NULL, assigned_at = NULL WHERE id = 1`,
    );
    expect((await logout()).status).toBe(204);
  });
});

describe('requireRole', () => {
  // Una aplicación mínima con una ruta solo para asignadores.
  const app = express();
  app.use(cookieParser());
  app.use(loadSessionUser(pool));
  app.get('/solo-asignador', requireRole('dispatcher'), (_req, res) => {
    res.json({ ok: true });
  });
  app.use(handleErrors);
  const roleServer = startTestServer(app);
  afterAll(() => roleServer.close());

  async function getRestricted(username?: string): Promise<number> {
    const headers: Record<string, string> = {};
    if (username) {
      headers.Cookie = getSessionCookie(await login(username, DEMO_PASSWORD));
    }
    const response = await fetch(`${roleServer.baseUrl}/solo-asignador`, { headers });
    return response.status;
  }

  it('responde 401 sin sesión', async () => {
    expect(await getRestricted()).toBe(401);
  });

  it('responde 403 a otro rol', async () => {
    expect(await getRestricted('picker1')).toBe(403);
  });

  it('deja pasar al rol permitido', async () => {
    expect(await getRestricted('asignador')).toBe(200);
  });
});
