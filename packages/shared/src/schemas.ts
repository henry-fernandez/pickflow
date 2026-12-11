// Esquemas de validación de lo que el frontend envía a la API.
// La API los usa para rechazar datos inválidos (AGENTS 5) y el frontend, para validar formularios.
import { z } from 'zod';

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

// Se envía la cantidad total recogida, no "+1": si la petición se repite, el resultado no cambia.
// Que no supere la cantidad pedida lo revisa la API, porque depende del producto en el pedido.
export const updatePickedQuantitySchema = z.object({
  pickedQuantity: z.number().int().min(0),
});
export type UpdatePickedQuantityInput = z.infer<typeof updatePickedQuantitySchema>;
