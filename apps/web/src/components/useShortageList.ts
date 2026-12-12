// Lista de faltantes de un rol (almacenero o experto). Se vuelve a pedir cada vez que la API avisa
// en tiempo real que algo cambió: así un caso nuevo aparece al instante (REQUISITOS 7.2 y 7.3).
import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiRequest } from '../api.ts';
import { useOrdersChanged } from '../realtime.ts';
import { usePollWhile } from '../usePollWhile.ts';
import { useSerialRefresh } from '../useSerialRefresh.ts';

export function useShortageList<Shortage>(path: string) {
  const [shortages, setShortages] = useState<Shortage[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setShortages(await apiRequest<Shortage[]>('GET', path));
      setLoadError(null);
    } catch (error) {
      setLoadError(
        error instanceof ApiError ? error.message : 'No se pudo conectar con el servidor',
      );
    }
    return true;
  }, [path]);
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
