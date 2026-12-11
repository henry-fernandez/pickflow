// Recarga de datos de a una a la vez. Los avisos de tiempo real pueden llegar en ráfagas (varios
// pickers marcando a la vez): si cada aviso iniciara su propia carga, se cruzarían. Aquí hay como
// máximo una carga en curso; los avisos que llegan mientras tanto se juntan en una sola carga más.
import { useMemo } from 'react';

/**
 * `load` carga y muestra los datos. Devuelve false si descartó la respuesta porque la pantalla
 * cambió mientras esperaba; entonces se vuelve a cargar, para no perder lo que traía.
 */
export type Load = () => Promise<boolean>;

export function createSerialRefresh(load: Load): () => Promise<void> {
  let inFlight: Promise<void> | null = null;
  let isQueued = false;

  return () => {
    isQueued = true;
    if (!inFlight) {
      inFlight = (async () => {
        while (isQueued) {
          isQueued = false;
          const wasApplied = await load();
          if (!wasApplied) {
            isQueued = true;
          }
        }
        inFlight = null;
      })();
    }
    // Quien espera esta promesa ve los datos ya actualizados, incluida la carga que pidió.
    return inFlight;
  };
}

/** `load` debe ser estable (useCallback): si cambia, se empieza de cero. */
export function useSerialRefresh(load: Load): () => Promise<void> {
  return useMemo(() => createSerialRefresh(load), [load]);
}
