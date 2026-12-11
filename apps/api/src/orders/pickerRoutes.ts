// Rutas del picker, montadas en /api/picker: ver su pedido activo, confirmarlo, marcar unidades
// y cerrarlo. Todas exigen el rol de picker y actúan solo sobre el pedido del propio picker.
import { idParamSchema, updatePickedQuantitySchema } from '@pickflow/shared';
import express from 'express';
import type pg from 'pg';
import { requireRole } from '../auth/middleware.ts';
import { parseInput } from '../httpErrors.ts';
import { getActivePickerOrder } from './pickerQueries.ts';
import { closeOrder, confirmOrder, updatePickedQuantity } from './picking.ts';

export function createPickerRouter(pool: pg.Pool) {
  const router = express.Router();
  router.use(requireRole('picker'));

  // Responde null si el picker no tiene un pedido activo: no es un error, está libre.
  router.get('/order', async (_req, res) => {
    res.json(await getActivePickerOrder(pool, res.locals.user!.id));
  });

  router.post('/order/confirm', async (_req, res) => {
    await confirmOrder(pool, res.locals.user!.id);
    res.status(204).end();
  });

  router.put('/order/items/:itemId', async (req, res) => {
    const itemId = parseInput(idParamSchema, req.params.itemId);
    const { pickedQuantity } = parseInput(updatePickedQuantitySchema, req.body);
    await updatePickedQuantity(pool, res.locals.user!.id, itemId, pickedQuantity);
    res.status(204).end();
  });

  router.post('/order/close', async (_req, res) => {
    await closeOrder(pool, res.locals.user!.id);
    res.status(204).end();
  });

  return router;
}
