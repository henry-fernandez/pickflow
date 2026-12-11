// Errores HTTP que las rutas lanzan para cortar la petición con un código y un mensaje claros.
// El manejador de errores de app.ts los convierte en la respuesta JSON.
import type { z } from 'zod';

export class HttpError extends Error {
  readonly status: number;
  /** Código opcional para los casos que el frontend debe reconocer y tratar de forma especial. */
  readonly code: string | undefined;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Valida los datos con un esquema de Zod; si no son válidos, responde 400 con el primer problema. */
export function parseInput<Schema extends z.ZodType>(
  schema: Schema,
  data: unknown,
): z.infer<Schema> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new HttpError(400, result.error.issues[0]?.message ?? 'Datos inválidos');
  }
  return result.data;
}
