// Cliente de la API: envía y recibe JSON y convierte las respuestas de error en excepciones.
// La cookie de sesión viaja sola, porque el frontend y la API comparten origen (proxy de Vite).

/** Error que devolvió la API, con su código HTTP y el mensaje que la API pensó para el usuario. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Se llama cuando la API responde 401 (por ejemplo, la sesión venció): la sesión se da por cerrada.
let handleUnauthorized: () => void = () => {};

export function setUnauthorizedHandler(handler: () => void): void {
  handleUnauthorized = handler;
}

export async function apiRequest<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!response.ok) {
    if (response.status === 401) {
      handleUnauthorized();
    }
    throw new ApiError(response.status, await readErrorMessage(response));
  }
  // 204 significa "hecho, sin contenido": no hay JSON que leer.
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

/** La API responde los errores como { error: "mensaje" }; si no viene así, se usa un mensaje genérico. */
async function readErrorMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: unknown };
    if (typeof data.error === 'string') {
      return data.error;
    }
  } catch {
    // La respuesta no era JSON (por ejemplo, la API no está corriendo y responde el proxy).
  }
  return 'No se pudo completar la acción. Intenta de nuevo.';
}
