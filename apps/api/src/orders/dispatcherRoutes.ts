// Rutas del asignador, montadas en /api/dispatcher: consultar pedidos y pickers, y asignar o
// desasignar pedidos. Todas exigen el rol de asignador.
import { assignOrderSchema, idParamSchema } from '@pickflow/shared';
import express from 'express';
import type pg from 'pg';
import { requireRole } from '../auth/middleware.ts';
import { parseInput } from '../httpErrors.ts';
import { assignOrder, unassignOrder } from './assignment.ts';
import { listPendingOrders, listPickers, listTrackedOrders } from './dispatcherQueries.ts';

export function createDispatcherRouter(pool: pg.Pool) {
  const router = express.Router();
  router.use(requireRole('dispatcher'));

  router.get('/orders/pending', async (_req, res) => {
    res.json(await listPendingOrders(pool));
  });

  router.get('/orders/tracking', async (_req, res) => {
    res.json(await listTrackedOrders(pool, new Date()));
  });

  router.get('/pickers', async (_req, res) => {
    res.json(await listPickers(pool));
  });

  router.post('/orders/:orderId/assign', async (req, res) => {
    const orderId = parseInput(idParamSchema, req.params.orderId);
    const input = parseInput(assignOrderSchema, req.body);
    await assignOrder(pool, {
      orderId,
      pickerId: input.pickerId,
      dispatcherId: res.locals.user!.id,
      confirmEarlierWindow: input.confirmEarlierWindow,
    });
    res.status(204).end();
  });

  router.post('/orders/:orderId/unassign', async (req, res) => {
    const orderId = parseInput(idParamSchema, req.params.orderId);
    await unassignOrder(pool, orderId, res.locals.user!.id);
    res.status(204).end();
  });

  return router;
}
