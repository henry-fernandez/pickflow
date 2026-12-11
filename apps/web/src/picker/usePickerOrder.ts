// Pedido activo del picker. Mientras espera un pedido, o espera confirmar uno, se vuelve a pedir
// cada pocos segundos: el asignador puede asignarlo o quitárselo. El tiempo real con Socket.IO
// llega en la etapa 2 (REQUISITOS 10).
import type { PickerOrder } from '@pickflow/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, apiRequest } from '../api.ts';
import { withPickedQuantity } from './orderProgress.ts';

const REFRESH_INTERVAL_MS = 10_000;

export function usePickerOrder() {
  const [order, setOrder] = useState<PickerOrder | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Solo se aplica la respuesta de la última petición, como en el panel del asignador: una
  // actualización automática que estaba en curso no pisa la que se pidió después de una acción.
  const latestRequestRef = useRef(0);

  const refresh = useCallback(async () => {
    latestRequestRef.current += 1;
    const requestNumber = latestRequestRef.current;
    try {
      const newOrder = await apiRequest<PickerOrder | null>('GET', '/api/picker/order');
      if (requestNumber === latestRequestRef.current) {
        setOrder(newOrder);
        setIsLoaded(true);
        setLoadError(null);
      }
    } catch (error) {
      if (requestNumber === latestRequestRef.current) {
        setLoadError(
          error instanceof ApiError ? error.message : 'No se pudo conectar con el servidor',
        );
      }
    }
  }, []);

  useEffect(() => {
    // refresh solo actualiza el estado después de que responde la API, no de forma síncrona.
    // oxlint-disable-next-line react/set-state-in-effect
    void refresh();
  }, [refresh]);

  // También se reintenta si la última carga falló, para que la pantalla se recupere sola al volver
  // la conexión. En armado y sin errores no hace falta: el pedido solo lo cambia el propio picker.
  const shouldRefresh =
    !isLoaded || loadError !== null || order === null || order.status === 'assigned';

  useEffect(() => {
    if (!shouldRefresh) {
      return;
    }
    let timerId: ReturnType<typeof setTimeout> | undefined;
    let isStopped = false;

    // La siguiente actualización se programa cuando termina la actual, para que no se crucen.
    function scheduleNextRefresh() {
      timerId = setTimeout(async () => {
        await refresh();
        if (!isStopped) {
          scheduleNextRefresh();
        }
      }, REFRESH_INTERVAL_MS);
    }

    scheduleNextRefresh();
    return () => {
      isStopped = true;
      clearTimeout(timerId);
    };
  }, [shouldRefresh, refresh]);

  /** Cambia la cantidad recogida en pantalla, antes de que responda la API, para no hacer esperar. */
  const showPickedQuantity = useCallback((itemId: number, pickedQuantity: number) => {
    setOrder((current) => current && withPickedQuantity(current, itemId, pickedQuantity));
  }, []);

  return { order, isLoaded, loadError, refresh, showPickedQuantity };
}
