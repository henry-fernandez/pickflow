// Rutas del almacenero, montadas en /api/warehouse: ver los faltantes que buscar y responder si los
// encontró (REQUISITOS 7.2). Todas exigen el rol de almacenero. Cada respuesta se avisa en tiempo
// real al picker, al asignador y a los demás almaceneros.
import { idParamSchema, warehouseResponseSchema } from '@pickflow/shared';
import express from 'express';
import type pg from 'pg';
import { requireRole } from '../auth/middleware.ts';
import { parseInput } from '../httpErrors.ts';
import type { RealtimeNotifier } from '../realtime.ts';
import {
  listWarehouseShortages,
  respondToShortage,
  type WarehouseOutcome,
} from './warehouseSearch.ts';

export function createWarehouseRouter(pool: pg.Pool, notifier: RealtimeNotifier) {
  const router = express.Router();
  router.use(requireRole('warehouse_clerk'));

  router.get('/shortages', async (_req, res) => {
    res.json(await listWarehouseShortages(pool));
  });

  const respond =
    (outcome: WarehouseOutcome) => async (req: express.Request, res: express.Response) => {
      const shortageId = parseInput(idParamSchema, req.params.shortageId);
      const { lastEventId } = parseInput(warehouseResponseSchema, req.body);
      const pickerIds = await respondToShortage(
        pool,
        res.locals.user!.id,
        shortageId,
        outcome,
        lastEventId,
      );
      notifier.shortagesChanged(pickerIds);
      res.status(204).end();
    };
  router.post('/shortages/:shortageId/found', respond('found'));
  router.post('/shortages/:shortageId/not-found', respond('not_found'));

  return router;
}
