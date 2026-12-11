// Reglas del pedido que se calculan a partir de sus datos: pedido grande, quemado y orden de asignación.

/** Cantidad de productos distintos desde la que un pedido es grande (REQUISITOS 4). */
export const LARGE_ORDER_MIN_PRODUCTS = 30;

/** Se cuentan productos distintos, no unidades: 30 leches iguales no hacen un pedido grande. */
export function isLargeOrder(distinctProductCount: number): boolean {
  return distinctProductCount >= LARGE_ORDER_MIN_PRODUCTS;
}

/**
 * Un pedido está quemado si se cerró después de su hora límite o si sigue abierto y la hora
 * límite ya pasó. No es un estado guardado: se deduce cada vez (REQUISITOS 4).
 */
export function isBurned(closingDeadline: Date, closedAt: Date | null, now: Date): boolean {
  const reference = closedAt ?? now;
  return reference > closingDeadline;
}

/**
 * Indica si quedan pedidos pendientes de una ventana anterior a la elegida. En ese caso la app
 * avisa al asignador, pero le deja continuar (REQUISITOS 5).
 */
export function hasEarlierPendingWindow(
  pendingWindowStarts: Date[],
  selectedWindowStart: Date,
): boolean {
  return pendingWindowStarts.some((windowStart) => windowStart < selectedWindowStart);
}
