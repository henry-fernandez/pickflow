// Esquemas de validación de lo que el frontend envía a la API.
// La API los usa para rechazar datos inválidos (AGENTS 5) y el frontend, para validar formularios.
import { z } from 'zod';
import { PAUSE_REASONS } from './orderPause.ts';
import { DIAGNOSES } from './diagnosis.ts';
import {
  CUSTOMER_RESPONSES,
  EXPERT_DECISIONS,
  NO_ANSWER_DECISIONS,
  RESPONSES_WITH_NEW_PRODUCT,
  SHORTAGE_REASONS,
} from './shortages.ts';

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Ingresa tu usuario'),
  password: z.string().min(1, 'Ingresa tu contraseña'),
});
export type LoginInput = z.infer<typeof loginSchema>;

/** Los ids de la URL llegan como texto: coerce los convierte a número antes de validarlos. */
export const idParamSchema = z.coerce.number().int().positive();

export const assignOrderSchema = z.object({
  pickerId: z.number().int().positive(),
  // true cuando el asignador ya vio el aviso de ventanas anteriores pendientes y decidió seguir.
  confirmEarlierWindow: z.boolean().default(false),
});
export type AssignOrderInput = z.infer<typeof assignOrderSchema>;

// El asignador indica el picker que ve en pantalla. Si el pedido cambió de manos mientras tanto, la
// API lo rechaza: así una pestaña desactualizada no le quita el pedido a otro picker.
export const unassignOrderSchema = z.object({
  pickerId: z.number().int().positive(),
});
export type UnassignOrderInput = z.infer<typeof unassignOrderSchema>;

// El picker indica sobre qué pedido actúa (confirmar o cerrar): si el pedido activo ya no es el que
// tiene en pantalla, la API lo rechaza y el picker revisa el pedido actual antes de seguir.
export const pickerOrderActionSchema = z.object({
  orderId: z.number().int().positive(),
});
export type PickerOrderActionInput = z.infer<typeof pickerOrderActionSchema>;

// Se envía la cantidad que el picker veía y la nueva, no un "+1". La API solo guarda si la cantidad
// guardada sigue siendo la que el picker veía: así una pantalla desactualizada o una petición
// repetida no pierde ni suma dos veces una unidad. Que la nueva no supere la cantidad pedida lo
// revisa la API, porque depende del producto en el pedido.
export const updatePickedQuantitySchema = z.object({
  previousPickedQuantity: z.number().int().min(0),
  pickedQuantity: z.number().int().min(0),
});
export type UpdatePickedQuantityInput = z.infer<typeof updatePickedQuantitySchema>;

/** Largo máximo del comentario opcional al pausar un pedido. */
export const PAUSE_COMMENT_MAX_LENGTH = 200;

// Motivo y comentario de una pausa (REQUISITOS 6.2). Un comentario vacío se guarda como "sin
// comentario".
const pauseDetailsSchema = z.object({
  reason: z.enum(PAUSE_REASONS, 'Elige el motivo de la pausa'),
  comment: z
    .string()
    .trim()
    .max(
      PAUSE_COMMENT_MAX_LENGTH,
      `El comentario admite hasta ${PAUSE_COMMENT_MAX_LENGTH} caracteres`,
    )
    .optional()
    .transform((comment) => comment || undefined),
});

// El picker pausa su pedido. Como al confirmar o cerrar, envía el pedido que tiene en pantalla.
export const pauseOrderSchema = pauseDetailsSchema.extend({
  orderId: z.number().int().positive(),
});
export type PauseOrderInput = z.input<typeof pauseOrderSchema>;

// El asignador pausa un pedido en armado. Como al desasignar, envía el picker que ve en pantalla.
export const dispatcherPauseOrderSchema = pauseDetailsSchema.extend({
  pickerId: z.number().int().positive(),
});
export type DispatcherPauseOrderInput = z.input<typeof dispatcherPauseOrderSchema>;

// El picker reporta un faltante (REQUISITOS 7.1). El producto va en la URL; las unidades
// encontradas, el stock y la cantidad pedida los completa la API.
export const reportShortageSchema = z.object({
  reason: z.enum(SHORTAGE_REASONS, 'Elige por qué falta el producto'),
});
export type ReportShortageInput = z.infer<typeof reportShortageSchema>;

// Decisión del experto sobre un faltante (REQUISITOS 7.3). El comentario es opcional: por ejemplo,
// una pista para el almacenero si el caso vuelve a buscarse.
// Último evento del historial que vio quien responde: si el caso avanzó desde entonces (por ejemplo,
// volvió al almacén y regresó), la respuesta corresponde a una ronda anterior y se rechaza.
const lastEventIdSchema = z.number().int().positive();

// Respuesta del almacenero (REQUISITOS 7.2).
export const warehouseResponseSchema = z.object({ lastEventId: lastEventIdSchema });
export type WarehouseResponseInput = z.infer<typeof warehouseResponseSchema>;

// Comentario opcional del experto a su decisión; vacío se guarda como null.
const expertCommentSchema = z
  .string()
  .trim()
  .max(200, 'El comentario puede tener hasta 200 caracteres')
  .transform((comment) => (comment === '' ? null : comment))
  .nullable()
  .default(null);

export const expertDecisionSchema = z.object({
  decision: z.enum(EXPERT_DECISIONS, 'Elige una decisión'),
  lastEventId: lastEventIdSchema,
  // El diagnóstico que el experto tenía delante: se guarda en el historial para saber si lo siguió.
  shownDiagnosis: z.enum(DIAGNOSES),
  comment: expertCommentSchema,
});
export type ExpertDecisionInput = z.infer<typeof expertDecisionSchema>;

// Un intento de llamada sin respuesta (REQUISITOS 7.5). Con la ronda del caso, un doble toque o una
// pestaña vieja no suma un intento de más.
export const noAnswerSchema = z.object({ lastEventId: lastEventIdSchema });
export type NoAnswerInput = z.infer<typeof noAnswerSchema>;

// Decisión del experto cuando el cliente no contesta (REQUISITOS 7.5). Sin diagnóstico: aquí ya no
// se busca el producto, se decide si omitirlo o seguir esperando al cliente.
export const noAnswerDecisionSchema = z.object({
  decision: z.enum(NO_ANSWER_DECISIONS, 'Elige una decisión'),
  lastEventId: lastEventIdSchema,
  comment: expertCommentSchema,
});
export type NoAnswerDecisionInput = z.infer<typeof noAnswerDecisionSchema>;

/** Cantidad máxima de un producto nuevo que el cliente pide en la llamada. */
export const NEW_PRODUCT_MAX_QUANTITY = 99;

// Producto que el cliente pide en la llamada: el sustituto o el que agrega (REQUISITOS 7.4). El
// picker ingresa su código; el buscador del catálogo por nombre llega en la etapa 3.
const newProductSchema = z.object({
  productCode: z.string().trim().min(1, 'Ingresa el código del producto'),
  quantity: z
    .number('Ingresa la cantidad')
    .int('La cantidad debe ser un número entero')
    .min(1, 'La cantidad debe ser al menos 1')
    .max(NEW_PRODUCT_MAX_QUANTITY, `La cantidad puede ser hasta ${NEW_PRODUCT_MAX_QUANTITY}`),
});
export type NewProductInput = z.infer<typeof newProductSchema>;

// Respuesta del cliente que registra el picker (REQUISITOS 7.4). Sustituir y agregar exigen el
// producto nuevo; las demás respuestas no lo llevan.
export const customerResponseSchema = z
  .object({
    response: z.enum(CUSTOMER_RESPONSES, 'Elige la respuesta del cliente'),
    lastEventId: lastEventIdSchema,
    // Las unidades recogidas que el picker le informó al cliente. Marcar unidades no cambia la
    // ronda del caso, así que la API compara esta cantidad con la guardada: el cliente decidió
    // sobre lo que oyó, no sobre una cantidad que cambió después en otra pestaña.
    shownPickedQuantity: z.number('Indica las unidades que informaste al cliente').int().min(0),
    newProduct: newProductSchema.nullable().default(null),
  })
  .refine(
    (input) => RESPONSES_WITH_NEW_PRODUCT.includes(input.response) === (input.newProduct !== null),
    { message: 'Indica el producto nuevo solo al sustituir o agregar', path: ['newProduct'] },
  );
export type CustomerResponseInput = z.infer<typeof customerResponseSchema>;
