// Rutas del picker, montadas en /api/picker: ver su pedido activo, confirmarlo, marcar unidades,
// reportar faltantes, registrar la respuesta del cliente, pausarlo y cerrarlo. Todas exigen el rol de picker y actúan solo sobre el pedido del propio picker.
// Tras cada cambio se avisa en tiempo real a los asignadores. Los cambios de estado (confirmar,
// pausar, cerrar) también avisan al propio picker, por si tiene el pedido abierto en otro dispositivo.
// Las marcas no: una recarga a mitad de una marca podría mostrarle una cantidad vieja.
import {
  customerResponseSchema,
  idParamSchema,
  noAnswerSchema,
  pauseOrderSchema,
  pickerOrderActionSchema,
  reportShortageSchema,
  updatePickedQuantitySchema,
} from '@pickflow/shared';
import express from 'express';
import type pg from 'pg';
import { requireRole } from '../auth/middleware.ts';
import { parseInput } from '../httpErrors.ts';
import type { RealtimeNotifier } from '../realtime.ts';
import { recordCustomerResponse } from '../shortages/customerCall.ts';
import { recordNoAnswer } from '../shortages/noAnswer.ts';
import { reportShortage } from '../shortages/reportShortage.ts';
import { getActivePickerOrder } from './pickerQueries.ts';
import { closeOrder, confirmOrder, pauseOrder, updatePickedQuantity } from './picking.ts';

export function createPickerRouter(pool: pg.Pool, notifier: RealtimeNotifier) {
  const router = express.Router();
  router.use(requireRole('picker'));

  // Responde null si el picker no tiene un pedido activo: no es un error, está libre.
  router.get('/order', async (_req, res) => {
    res.json(await getActivePickerOrder(pool, res.locals.user!.id));
  });

  router.post('/order/confirm', async (req, res) => {
    const { orderId } = parseInput(pickerOrderActionSchema, req.body);
    await confirmOrder(pool, res.locals.user!.id, orderId);
    notifier.ordersChanged([res.locals.user!.id]);
    res.status(204).end();
  });

  router.put('/order/items/:itemId', async (req, res) => {
    const itemId = parseInput(idParamSchema, req.params.itemId);
    const input = parseInput(updatePickedQuantitySchema, req.body);
    const pickerId = res.locals.user!.id;
    const shortageEffect = await updatePickedQuantity(pool, pickerId, { itemId, ...input });
    if (shortageEffect === 'resolved') {
      // El caso se cerró solo: el almacenero deja de verlo y el picker ve el cambio en el producto.
      notifier.shortagesChanged([pickerId]);
    } else if (shortageEffect === 'open') {
      // El almacenero ve cuántas unidades faltan ahora.
      notifier.shortagesChanged([]);
    } else {
      notifier.ordersChanged([]);
    }
    res.status(204).end();
  });

  // El almacenero recibe el caso al instante (REQUISITOS 7.2).
  router.post('/order/items/:itemId/shortage', async (req, res) => {
    const itemId = parseInput(idParamSchema, req.params.itemId);
    const { reason } = parseInput(reportShortageSchema, req.body);
    const shortageId = await reportShortage(pool, res.locals.user!.id, { itemId, reason });
    notifier.shortagesChanged([res.locals.user!.id]);
    res.status(201).json({ id: shortageId });
  });

  // Respuesta del cliente en la llamada (REQUISITOS 7.4). Si canceló el pedido, el asignador lo ve
  // al instante y el almacenero y el experto dejan de ver sus demás faltantes.
  router.post('/order/shortages/:shortageId/response', async (req, res) => {
    const shortageId = parseInput(idParamSchema, req.params.shortageId);
    const input = parseInput(customerResponseSchema, req.body);
    await recordCustomerResponse(pool, res.locals.user!.id, shortageId, input);
    notifier.shortagesChanged([res.locals.user!.id]);
    res.status(204).end();
  });

  // Llamada sin respuesta (REQUISITOS 7.5): al último intento, el experto recibe el caso al instante.
  router.post('/order/shortages/:shortageId/no-answer', async (req, res) => {
    const shortageId = parseInput(idParamSchema, req.params.shortageId);
    const input = parseInput(noAnswerSchema, req.body);
    await recordNoAnswer(pool, res.locals.user!.id, shortageId, input);
    notifier.shortagesChanged([res.locals.user!.id]);
    res.status(204).end();
  });

  router.post('/order/pause', async (req, res) => {
    const input = parseInput(pauseOrderSchema, req.body);
    await pauseOrder(pool, res.locals.user!.id, input);
    // El almacenero también: a quién entregar lo encontrado depende de quién tiene el pedido.
    notifier.shortagesChanged([res.locals.user!.id]);
    res.status(204).end();
  });

  router.post('/order/close', async (req, res) => {
    const { orderId } = parseInput(pickerOrderActionSchema, req.body);
    await closeOrder(pool, res.locals.user!.id, orderId);
    notifier.ordersChanged([res.locals.user!.id]);
    res.status(204).end();
  });

  return router;
}
