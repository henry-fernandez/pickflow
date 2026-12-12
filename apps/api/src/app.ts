// Aplicación Express: rutas y middlewares. Se separa de index.ts para poder probarla sin abrir un puerto.
import type { ApiErrorBody } from '@pickflow/shared';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';
import { createAuthRouter } from './auth/authRoutes.ts';
import { createDispatcherRouter } from './orders/dispatcherRoutes.ts';
import { createPickerRouter } from './orders/pickerRoutes.ts';
import { createExpertRouter } from './shortages/expertRoutes.ts';
import { createWarehouseRouter } from './shortages/warehouseRoutes.ts';
import { loadSessionUser } from './auth/middleware.ts';
import { isDatabaseUp } from './db/health.ts';
import { HttpError } from './httpErrors.ts';
import { silentNotifier, type RealtimeNotifier } from './realtime.ts';

// La base de datos se recibe como parámetro: las pruebas pasan la base de pruebas. El notificador
// avisa en tiempo real de los cambios; las pruebas que no lo necesitan usan uno que no avisa a nadie.
export function createApp(pool: pg.Pool, notifier: RealtimeNotifier = silentNotifier) {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  // La sesión solo se busca en las rutas de la API: los archivos de la web no consultan la base.
  app.use('/api', loadSessionUser(pool));

  // Estado del servicio: lo usa el frontend para mostrar si la API y la base están disponibles.
  app.get('/api/health', async (_req, res) => {
    const database = await isDatabaseUp(pool);
    res.status(database ? 200 : 503).json({ api: 'ok', database: database ? 'ok' : 'unavailable' });
  });

  app.use('/api/auth', createAuthRouter(pool, notifier));
  app.use('/api/dispatcher', createDispatcherRouter(pool, notifier));
  app.use('/api/picker', createPickerRouter(pool, notifier));
  app.use('/api/warehouse', createWarehouseRouter(pool, notifier));
  app.use('/api/expert', createExpertRouter(pool, notifier));

  // Una ruta /api desconocida responde JSON, como el resto de la API, y no la página de la web.
  app.use('/api', (_req, res) => {
    const body: ApiErrorBody = { error: 'Ruta no encontrada' };
    res.status(404).json(body);
  });

  // En producción, la API también sirve la web ya construida: todo queda en un mismo dominio,
  // así la cookie de sesión funciona sin configurar CORS. En desarrollo la sirve Vite.
  if (process.env.NODE_ENV === 'production') {
    serveWebApp(app);
  }

  app.use(handleErrors);
  return app;
}

// Carpeta que genera `pnpm build` en apps/web.
const webBuildFolder = fileURLToPath(new URL('../../web/dist', import.meta.url));

function serveWebApp(app: express.Express): void {
  app.use(express.static(webBuildFolder));
  // Las rutas de la web (/login, /picker, /dispatcher...) las resuelve react-router en el navegador,
  // así que cualquier otra ruta devuelve index.html.
  app.get('/{*path}', (_req, res) => {
    res.sendFile(path.join(webBuildFolder, 'index.html'));
  });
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
