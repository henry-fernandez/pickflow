// Rutas del picker, montadas en /api/picker: ver su pedido activo, confirmarlo, marcar unidades,
// pausarlo y cerrarlo. Todas exigen el rol de picker y actúan solo sobre el pedido del propio picker.
import {
  idParamSchema,
  pauseOrderSchema,
  pickerOrderActionSchema,
  updatePickedQuantitySchema,
} from '@pickflow/shared';
import express from 'express';
import type pg from 'pg';
import { requireRole } from '../auth/middleware.ts';
import { parseInput } from '../httpErrors.ts';
import { getActivePickerOrder } from './pickerQueries.ts';
import { closeOrder, confirmOrder, pauseOrder, updatePickedQuantity } from './picking.ts';

export function createPickerRouter(pool: pg.Pool) {
  const router = express.Router();
  router.use(requireRole('picker'));

  // Responde null si el picker no tiene un pedido activo: no es un error, está libre.
  router.get('/order', async (_req, res) => {
    res.json(await getActivePickerOrder(pool, res.locals.user!.id));
  });

  router.post('/order/confirm', async (req, res) => {
    const { orderId } = parseInput(pickerOrderActionSchema, req.body);
    await confirmOrder(pool, res.locals.user!.id, orderId);
    res.status(204).end();
  });

  router.put('/order/items/:itemId', async (req, res) => {
    const itemId = parseInput(idParamSchema, req.params.itemId);
    const input = parseInput(updatePickedQuantitySchema, req.body);
    await updatePickedQuantity(pool, res.locals.user!.id, { itemId, ...input });
    res.status(204).end();
  });

  router.post('/order/pause', async (req, res) => {
    const input = parseInput(pauseOrderSchema, req.body);
    await pauseOrder(pool, res.locals.user!.id, input);
    res.status(204).end();
  });

  router.post('/order/close', async (req, res) => {
    const { orderId } = parseInput(pickerOrderActionSchema, req.body);
    await closeOrder(pool, res.locals.user!.id, orderId);
    res.status(204).end();
  });

  return router;
}
