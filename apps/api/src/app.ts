// Aplicación Express: rutas y middlewares. Se separa de index.ts para poder probarla sin abrir un puerto.
import type { ApiErrorBody } from '@pickflow/shared';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import type pg from 'pg';
import { createAuthRouter } from './auth/authRoutes.ts';
import { createDispatcherRouter } from './orders/dispatcherRoutes.ts';
import { createPickerRouter } from './orders/pickerRoutes.ts';
import { loadSessionUser } from './auth/middleware.ts';
import { isDatabaseUp } from './db/health.ts';
import { HttpError } from './httpErrors.ts';

// La base de datos se recibe como parámetro: las pruebas pasan la base de pruebas.
export function createApp(pool: pg.Pool) {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(loadSessionUser(pool));

  // Estado del servicio: lo usa el frontend para mostrar si la API y la base están disponibles.
  app.get('/api/health', async (_req, res) => {
    const database = await isDatabaseUp(pool);
    res.status(database ? 200 : 503).json({ api: 'ok', database: database ? 'ok' : 'unavailable' });
  });

  app.use('/api/auth', createAuthRouter(pool));
  app.use('/api/dispatcher', createDispatcherRouter(pool));
  app.use('/api/picker', createPickerRouter(pool));

  app.use(handleErrors);
  return app;
}

// Express reconoce un manejador de errores porque recibe cuatro parámetros, aunque no use next.
export function handleErrors(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (error instanceof HttpError) {
    const body: ApiErrorBody = { error: error.message };
    if (error.code) {
      body.code = error.code;
    }
    res.status(error.status).json(body);
    return;
  }
  // Un error inesperado se registra completo en el servidor, pero al cliente no se le dan detalles.
  console.error(error);
  res.status(500).json({ error: 'Error interno del servidor' });
}
