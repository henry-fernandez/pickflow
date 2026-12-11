// Datos del panel del asignador: pendientes, seguimiento y pickers.
// Se vuelven a pedir cada pocos segundos; el tiempo real con Socket.IO llega en la etapa 2
// (REQUISITOS 10).
import type { PendingOrder, PickerSummary, TrackedOrder } from '@pickflow/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, apiRequest } from '../api.ts';

const REFRESH_INTERVAL_MS = 10_000;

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
  // Número de la última petición enviada. Una respuesta solo se aplica si es de la última: así una
  // actualización automática que estaba en curso no pisa la que se pidió después de asignar.
  const latestRequestRef = useRef(0);

  const refresh = useCallback(async () => {
    latestRequestRef.current += 1;
    const requestNumber = latestRequestRef.current;
    try {
      const newData = await fetchDispatcherData();
      if (requestNumber === latestRequestRef.current) {
        setData(newData);
        setLoadError(null);
      }
    } catch (error) {
      // Se conservan los últimos datos y se avisa: la próxima actualización puede funcionar.
      if (requestNumber === latestRequestRef.current) {
        setLoadError(
          error instanceof ApiError ? error.message : 'No se pudo conectar con el servidor',
        );
      }
    }
  }, []);

  useEffect(() => {
    let timerId: ReturnType<typeof setTimeout> | undefined;
    let isStopped = false;

    // La siguiente actualización se programa cuando termina la actual, no cada 10 segundos fijos.
    // Así dos actualizaciones automáticas nunca se cruzan y una respuesta lenta no se descarta.
    async function poll() {
      await refresh();
      if (!isStopped) {
        timerId = setTimeout(() => void poll(), REFRESH_INTERVAL_MS);
      }
    }

    // La regla avisa de un setState síncrono dentro del efecto; aquí no lo hay: refresh solo
    // actualiza el estado después de que responde la API.
    // oxlint-disable-next-line react/set-state-in-effect
    void poll();
    return () => {
      isStopped = true;
      clearTimeout(timerId);
    };
  }, [refresh]);

  // refresh también se usa después de asignar o desasignar, para ver el cambio sin esperar.
  return { data, loadError, refresh };
}
