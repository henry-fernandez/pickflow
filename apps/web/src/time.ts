// Formatos de tiempo para la interfaz: ventanas horarias y tiempo restante hasta la hora límite.
import { formatStoreTime } from '@pickflow/shared';

const ONE_HOUR_MS = 60 * 60_000;

/** Ventana horaria como "10:00–11:00", en la hora de la tienda. Las ventanas duran una hora. */
export function formatWindow(windowStart: string): string {
  const start = new Date(windowStart);
  const end = new Date(start.getTime() + ONE_HOUR_MS);
  return `${formatStoreTime(start)}–${formatStoreTime(end)}`;
}

/**
 * Tiempo que queda hasta la hora límite: "1 h 05 min" si falta una hora o más, y "MM:SS" en la
 * última hora, cuando cada minuto cuenta. Devuelve null si la hora límite ya pasó.
 */
export function formatTimeRemaining(deadline: string, now: Date): string | null {
  const remainingMs = new Date(deadline).getTime() - now.getTime();
  if (remainingMs <= 0) {
    return null;
  }

  const totalSeconds = Math.floor(remainingMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours} h ${padTwoDigits(minutes)} min`;
  }
  return `${padTwoDigits(minutes)}:${padTwoDigits(seconds)}`;
}

function padTwoDigits(value: number): string {
  return String(value).padStart(2, '0');
}
