// Rutas de inicio y cierre de sesión, y de consulta del usuario actual. Al cerrar sesión también se
// cortan las conexiones de tiempo real de esa sesión.
import { loginSchema, type SessionUser } from '@pickflow/shared';
import express, { type CookieOptions } from 'express';
import type pg from 'pg';
import { HttpError, parseInput } from '../httpErrors.ts';
import { SESSION_COOKIE, requireLogin } from './middleware.ts';
import { verifyPassword } from './password.ts';
import { SESSION_DURATION_MS, createSession, deleteSession } from './sessions.ts';
import { hasOrderInPicking } from '../orders/pickerQueries.ts';
import type { RealtimeNotifier } from '../realtime.ts';
import { findUserByUsername } from './users.ts';

const sessionCookieOptions: CookieOptions = {
  // httpOnly: el JavaScript de la página no puede leer la cookie, así un script inyectado no la roba.
  httpOnly: true,
  // lax: el navegador no envía la cookie en peticiones que otros sitios disparan en segundo plano.
  sameSite: 'lax',
  // En producción la cookie solo viaja por HTTPS; en desarrollo se usa http://localhost.
  secure: process.env.NODE_ENV === 'production',
  path: '/',
};

export function createAuthRouter(pool: pg.Pool, notifier: RealtimeNotifier) {
  const router = express.Router();

  router.post('/login', async (req, res) => {
    const { username, password } = parseInput(loginSchema, req.body);

    const user = await findUserByUsername(pool, username);
    // El mismo mensaje para usuario inexistente y contraseña incorrecta: no revela qué usuarios existen.
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      throw new HttpError(401, 'Usuario o contraseña incorrectos');
    }

    const token = await createSession(pool, user.id);
    res.cookie(SESSION_COOKIE, token, { ...sessionCookieOptions, maxAge: SESSION_DURATION_MS });
    const sessionUser: SessionUser = {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
    };
    res.json(sessionUser);
  });

  router.post('/logout', async (req, res) => {
    const user = res.locals.user;
    // Así nunca queda un pedido en armado sin nadie que lo arme (REQUISITOS 6.2).
    if (user?.role === 'picker' && (await hasOrderInPicking(pool, user.id))) {
      throw new HttpError(409, 'Pausa o cierra tu pedido antes de salir');
    }
    const token: unknown = req.cookies[SESSION_COOKIE];
    if (typeof token === 'string') {
      await deleteSession(pool, token);
      notifier.sessionClosed(token);
    }
    res.clearCookie(SESSION_COOKIE, sessionCookieOptions);
    res.status(204).end();
  });

  router.get('/me', requireLogin, (_req, res) => {
    res.json(res.locals.user);
  });

  return router;
}
