// Hora actual que se actualiza sola cada cierto tiempo, para las cuentas regresivas.
// Una pantalla usa un solo reloj para todas sus cuentas, en vez de un temporizador por fila.
import { useEffect, useState } from 'react';

export function useNow(intervalMs = 1000): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timerId = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timerId);
  }, [intervalMs]);

  return now;
}
