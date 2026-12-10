// Reglas de las ventanas horarias de entrega.

/** Minutos antes del inicio de la ventana en que el pedido debe quedar cerrado. */
export const CLOSING_MARGIN_MINUTES = 15;

/**
 * Hora límite para cerrar un pedido: 15 minutos antes del inicio de su ventana, para dejar
 * tiempo al empaque, el despacho y el traslado (REQUISITOS 4).
 */
export function getClosingDeadline(windowStart: Date): Date {
  return new Date(windowStart.getTime() - CLOSING_MARGIN_MINUTES * 60_000);
}
