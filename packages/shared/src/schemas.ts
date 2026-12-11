// Esquemas de validación de lo que el frontend envía a la API.
// La API los usa para rechazar datos inválidos (AGENTS 5) y el frontend, para validar formularios.
import { z } from 'zod';
import { PAUSE_REASONS } from './orderPause.ts';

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

// Pausar un pedido (REQUISITOS 6.2). Como al confirmar o cerrar, se envía el pedido que el picker
// tiene en pantalla. Un comentario vacío se guarda como "sin comentario".
export const pauseOrderSchema = z.object({
  orderId: z.number().int().positive(),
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
export type PauseOrderInput = z.input<typeof pauseOrderSchema>;
