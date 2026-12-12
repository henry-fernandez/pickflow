// Rutas del asignador, montadas en /api/dispatcher: consultar pedidos y pickers, y asignar,
// desasignar o pausar pedidos. Todas exigen el rol de asignador. Tras cada cambio se avisa en tiempo real,
// también al almacenero: a quién entregar un faltante encontrado depende de quién tiene el pedido.
import {
  assignOrderSchema,
  dispatcherPauseOrderSchema,
  idParamSchema,
  unassignOrderSchema,
} from '@pickflow/shared';
import express from 'express';
import type pg from 'pg';
import { requireRole } from '../auth/middleware.ts';
import { parseInput } from '../httpErrors.ts';
import type { RealtimeNotifier } from '../realtime.ts';
import { assignOrder, pauseOrderAsDispatcher, unassignOrder } from './assignment.ts';
import { listPendingOrders, listPickers, listTrackedOrders } from './dispatcherQueries.ts';

export function createDispatcherRouter(pool: pg.Pool, notifier: RealtimeNotifier) {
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
    // Se avisa después de guardar: quien vuelva a pedir los datos ya ve el cambio.
    notifier.shortagesChanged([input.pickerId]);
    res.status(204).end();
  });

  router.post('/orders/:orderId/unassign', async (req, res) => {
    const orderId = parseInput(idParamSchema, req.params.orderId);
    const input = parseInput(unassignOrderSchema, req.body);
    const previousPickerId = await unassignOrder(pool, {
      orderId,
      dispatcherId: res.locals.user!.id,
      shownPickerId: input.pickerId,
    });
    notifier.shortagesChanged([previousPickerId]);
    res.status(204).end();
  });

  router.post('/orders/:orderId/pause', async (req, res) => {
    const orderId = parseInput(idParamSchema, req.params.orderId);
    const input = parseInput(dispatcherPauseOrderSchema, req.body);
    const previousPickerId = await pauseOrderAsDispatcher(pool, {
      orderId,
      dispatcherId: res.locals.user!.id,
      shownPickerId: input.pickerId,
      reason: input.reason,
      comment: input.comment,
    });
    // El picker recibe el aviso al instante: así nunca pierde un pedido sin saberlo (REQUISITOS 6.2).
    notifier.shortagesChanged([previousPickerId]);
    res.status(204).end();
  });

  return router;
}
