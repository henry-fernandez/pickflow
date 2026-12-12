// Faltantes que el almacenero debe buscar. Se vuelven a pedir cada vez que la API avisa en tiempo
// real que algo cambió: así un caso nuevo aparece al instante (REQUISITOS 7.2).
import type { WarehouseShortage } from '@pickflow/shared';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiRequest } from '../api.ts';
import { useOrdersChanged } from '../realtime.ts';
import { usePollWhile } from '../usePollWhile.ts';
import { useSerialRefresh } from '../useSerialRefresh.ts';

export function useWarehouseShortages() {
  const [shortages, setShortages] = useState<WarehouseShortage[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setShortages(await apiRequest<WarehouseShortage[]>('GET', '/api/warehouse/shortages'));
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

  // Primera carga sin esperar a la conexión de tiempo real, como en las demás pantallas.
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void refresh();
  }, [refresh]);

  const { isConnectionLost } = useOrdersChanged(refresh);
  usePollWhile(loadError !== null || isConnectionLost, refresh);

  return { shortages, loadError, isConnectionLost, refresh };
}
