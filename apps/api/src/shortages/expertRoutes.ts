// Rutas del experto, montadas en /api/expert: ver los faltantes que evaluar y decidir
// (REQUISITOS 7.3). Todas exigen el rol de experto. Cada decisión se avisa en tiempo real al
// picker, al asignador, al almacenero y a los demás expertos.
import { expertDecisionSchema, idParamSchema } from '@pickflow/shared';
import express from 'express';
import type pg from 'pg';
import { requireRole } from '../auth/middleware.ts';
import { parseInput } from '../httpErrors.ts';
import type { RealtimeNotifier } from '../realtime.ts';
import { decideShortage, listExpertShortages } from './expertReview.ts';

export function createExpertRouter(pool: pg.Pool, notifier: RealtimeNotifier) {
  const router = express.Router();
  router.use(requireRole('expert'));

  router.get('/shortages', async (_req, res) => {
    res.json(await listExpertShortages(pool, new Date()));
  });

  router.post('/shortages/:shortageId/decision', async (req, res) => {
    const shortageId = parseInput(idParamSchema, req.params.shortageId);
    const input = parseInput(expertDecisionSchema, req.body);
    const pickerIds = await decideShortage(
      pool,
      res.locals.user!.id,
      shortageId,
      input,
      new Date(),
    );
    notifier.shortagesChanged(pickerIds);
    res.status(204).end();
  });

  return router;
}
