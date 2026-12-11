// Datos del panel del asignador: pendientes, seguimiento y pickers. Se vuelven a pedir cada vez
// que la API avisa en tiempo real que cambió un pedido (REQUISITOS 9).
import type { PendingOrder, PickerSummary, TrackedOrder } from '@pickflow/shared';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiRequest } from '../api.ts';
import { useOrdersChanged } from '../realtime.ts';
import { usePollWhile } from '../usePollWhile.ts';
import { useSerialRefresh } from '../useSerialRefresh.ts';

export type DispatcherData = {
  pendingOrders: PendingOrder[];
  trackedOrders: TrackedOrder[];
  pickers: PickerSummary[];
};

async function fetchDispatcherData(): Promise<DispatcherData> {
  // Las tres consultas son independientes: se piden a la vez para no esperar una tras otra.
  const [pendingOrders, trackedOrders, pickers] = await Promise.all([
    apiRequest<PendingOrder[]>('GET', '/api/dispatcher/orders/pending'),
    apiRequest<TrackedOrder[]>('GET', '/api/dispatcher/orders/tracking'),
    apiRequest<PickerSummary[]>('GET', '/api/dispatcher/pickers'),
  ]);
  return { pendingOrders, trackedOrders, pickers };
}

export function useDispatcherData() {
  const [data, setData] = useState<DispatcherData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await fetchDispatcherData());
      setLoadError(null);
    } catch (error) {
      // Se conservan los últimos datos y se avisa: la próxima actualización puede funcionar.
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

  // refresh también se usa después de asignar o desasignar, para ver el cambio sin esperar.
  return { data, loadError, isConnectionLost, refresh };
}
