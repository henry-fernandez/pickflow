// Vuelve a pedir los datos cada pocos segundos mientras se cumpla una condición: que la última carga
// haya fallado o que la conexión de tiempo real esté caída. Sin esta red de seguridad, una pantalla
// en esa situación no se actualizaría hasta el próximo aviso de la API.
import { useEffect } from 'react';

const POLL_INTERVAL_MS = 10_000;

export function usePollWhile(shouldPoll: boolean, refresh: () => Promise<void>): void {
  useEffect(() => {
    if (!shouldPoll) {
      return;
    }
    let timerId: ReturnType<typeof setTimeout> | undefined;
    let isStopped = false;

    // La siguiente carga se programa cuando termina la actual, no cada 10 segundos fijos: así dos
    // cargas nunca se cruzan y una respuesta lenta no queda descartada por una más nueva.
    function scheduleNext() {
      timerId = setTimeout(async () => {
        await refresh();
        if (!isStopped) {
          scheduleNext();
        }
      }, POLL_INTERVAL_MS);
    }

    scheduleNext();
    return () => {
      isStopped = true;
      clearTimeout(timerId);
    };
  }, [shouldPoll, refresh]);
}
