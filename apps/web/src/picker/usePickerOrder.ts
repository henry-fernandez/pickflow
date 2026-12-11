// Pedido activo del picker. Se vuelve a pedir cada vez que la API avisa en tiempo real que cambió
// (REQUISITOS 9): por ejemplo, cuando el asignador le asigna un pedido o se lo quita.
import type { PickerOrder } from '@pickflow/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, apiRequest } from '../api.ts';
import { useOrdersChanged } from '../realtime.ts';
import { usePollWhile } from '../usePollWhile.ts';
import { useSerialRefresh } from '../useSerialRefresh.ts';
import { withPickedQuantity } from './orderProgress.ts';

export function usePickerOrder() {
  const [order, setOrder] = useState<PickerOrder | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Cambia cada vez que la pantalla muestra una cantidad nueva. Si cambió mientras una carga
  // esperaba, esa carga pudo leer la cantidad anterior: se descarta y se vuelve a pedir.
  const localChangeRef = useRef(0);

  const load = useCallback(async () => {
    const localChangeAtStart = localChangeRef.current;
    try {
      const newOrder = await apiRequest<PickerOrder | null>('GET', '/api/picker/order');
      if (localChangeAtStart !== localChangeRef.current) {
        return false;
      }
      setOrder(newOrder);
      setIsLoaded(true);
      setLoadError(null);
    } catch (error) {
      setLoadError(
        error instanceof ApiError ? error.message : 'No se pudo conectar con el servidor',
      );
    }
    return true;
  }, []);
  // Las cargas van de a una, así una respuesta vieja nunca pisa una más nueva.
  const refresh = useSerialRefresh(load);

  // Primera carga, sin esperar a la conexión de tiempo real: si esta tardara o fallara, la pantalla
  // igual muestra los datos. refresh solo actualiza el estado cuando responde la API.
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void refresh();
  }, [refresh]);

  // Después se vuelven a pedir con cada aviso de la API y al reconectarse.
  const { isConnectionLost } = useOrdersChanged(refresh);
  usePollWhile(loadError !== null || isConnectionLost, refresh);

  /** Cambia la cantidad recogida en pantalla, antes de que responda la API, para no hacer esperar. */
  const showPickedQuantity = useCallback((itemId: number, pickedQuantity: number) => {
    localChangeRef.current += 1;
    setOrder((current) => current && withPickedQuantity(current, itemId, pickedQuantity));
  }, []);

  return { order, isLoaded, loadError, isConnectionLost, refresh, showPickedQuantity };
}
