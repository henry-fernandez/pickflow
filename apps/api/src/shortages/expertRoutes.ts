// Rutas del experto, montadas en /api/expert: ver los faltantes que evaluar y decidir, tanto los
// que no se encontraron en el almacén (REQUISITOS 7.3) como los de clientes que no contestan
// (REQUISITOS 7.5). Todas exigen el rol de experto. Cada decisión se avisa en tiempo real al
// picker, al asignador, al almacenero y a los demás expertos.
import { expertDecisionSchema, idParamSchema, noAnswerDecisionSchema } from '@pickflow/shared';
import express from 'express';
import type pg from 'pg';
import { requireRole } from '../auth/middleware.ts';
import { parseInput } from '../httpErrors.ts';
import type { RealtimeNotifier } from '../realtime.ts';
import { decideShortage, listExpertShortages } from './expertReview.ts';
import { decideNoAnswer } from './noAnswer.ts';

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

  router.post('/shortages/:shortageId/no-answer-decision', async (req, res) => {
    const shortageId = parseInput(idParamSchema, req.params.shortageId);
    const input = parseInput(noAnswerDecisionSchema, req.body);
    const pickerIds = await decideNoAnswer(pool, res.locals.user!.id, shortageId, input);
    notifier.shortagesChanged(pickerIds);
    res.status(204).end();
  });

  return router;
}
