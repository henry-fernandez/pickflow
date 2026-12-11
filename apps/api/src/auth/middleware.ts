// Middlewares de autenticación: identifican al usuario de la cookie y restringen rutas por rol.
import type { Role, SessionUser } from '@pickflow/shared';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type pg from 'pg';
import { HttpError } from '../httpErrors.ts';
import { findSessionUser } from './sessions.ts';

export const SESSION_COOKIE = 'pickflow_session';

// Le dice a TypeScript que res.locals.user existe en todas las respuestas.
declare global {
  namespace Express {
    interface Locals {
      user: SessionUser | null;
    }
  }
}

/** Carga en res.locals.user el usuario de la sesión, o null si no hay una sesión válida. */
export function loadSessionUser(pool: pg.Pool): RequestHandler {
  return async (req, res, next) => {
    const token: unknown = req.cookies[SESSION_COOKIE];
    res.locals.user = typeof token === 'string' ? await findSessionUser(pool, token) : null;
    next();
  };
}

/** Exige una sesión iniciada, de cualquier rol. */
export function requireLogin(_req: Request, res: Response, next: NextFunction): void {
  if (!res.locals.user) {
    throw new HttpError(401, 'Inicia sesión para continuar');
  }
  next();
}

/**
 * Exige una sesión de alguno de los roles indicados: cada usuario solo ve las acciones de su
 * rol (REQUISITOS 3).
 */
export function requireRole(...allowedRoles: Role[]): RequestHandler {
  return (req, res, next) => {
    requireLogin(req, res, () => {
      if (!allowedRoles.includes(res.locals.user!.role)) {
        throw new HttpError(403, 'Tu rol no tiene permiso para esta acción');
      }
      next();
    });
  };
}
