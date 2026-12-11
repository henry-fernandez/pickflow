// Reglas de las ventanas horarias de entrega y de la hora de la tienda.

/** Zona horaria de la tienda (REQUISITOS 4). */
export const STORE_TIME_ZONE = 'America/Lima';

/** Desfase de America/Lima respecto de UTC. Es fijo porque Perú no usa horario de verano. */
const STORE_UTC_OFFSET = '-05:00';

/** Hora de inicio de la primera y la última ventana del día: 07:00–08:00 y 22:00–23:00 (REQUISITOS 4). */
export const FIRST_WINDOW_HOUR = 7;
export const LAST_WINDOW_HOUR = 22;

/** Minutos antes del inicio de la ventana en que el pedido debe quedar cerrado. */
export const CLOSING_MARGIN_MINUTES = 15;

/**
 * Hora límite para cerrar un pedido: 15 minutos antes del inicio de su ventana, para dejar
 * tiempo al empaque, el despacho y el traslado (REQUISITOS 4).
 */
export function getClosingDeadline(windowStart: Date): Date {
  return new Date(windowStart.getTime() - CLOSING_MARGIN_MINUTES * 60_000);
}

/** Fecha de la tienda en formato AAAA-MM-DD para un instante dado. */
export function getStoreDate(instant: Date): string {
  // El formato en-CA produce AAAA-MM-DD, que es justo lo que necesitamos.
  return new Intl.DateTimeFormat('en-CA', { timeZone: STORE_TIME_ZONE }).format(instant);
}

// Se crea una sola vez: construir un formateador de Intl es relativamente costoso.
const storeTimeFormatter = new Intl.DateTimeFormat('es-PE', {
  timeZone: STORE_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Hora de la tienda en formato HH:MM, sin importar la zona horaria del dispositivo. */
export function formatStoreTime(instant: Date): string {
  return storeTimeFormatter.format(instant);
}

/** Inicio de la ventana que empieza a la hora indicada (0–23) de una fecha de la tienda. */
export function getWindowStart(storeDate: string, hour: number): Date {
  const paddedHour = String(hour).padStart(2, '0');
  return new Date(`${storeDate}T${paddedHour}:00:00${STORE_UTC_OFFSET}`);
}
