// Conexión de tiempo real con la API (REQUISITOS 9). La API solo avisa que algo cambió; la pantalla
// vuelve a pedir sus datos. La cookie de sesión viaja sola porque la web y la API comparten origen.
import { ORDERS_CHANGED_EVENT } from '@pickflow/shared';
import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';

// Si la API rechaza la conexión (por ejemplo, la base no respondió), Socket.IO no reintenta solo.
const RETRY_AFTER_REJECTION_MS = 10_000;

/**
 * Llama a `onChange` cada vez que la API avisa que cambiaron los pedidos, y también al conectarse
 * o reconectarse: así se recupera lo que pasó mientras la conexión estuvo caída. La primera carga
 * de datos no depende de esto: la hace cada pantalla por su cuenta. `onChange` debe
 * ser estable (useCallback); si cambia, se abre una conexión nueva.
 */
export function useOrdersChanged(onChange: () => void): { isConnectionLost: boolean } {
  const [isConnectionLost, setIsConnectionLost] = useState(false);

  useEffect(() => {
    const socket = io();
    let retryTimerId: ReturnType<typeof setTimeout> | undefined;

    socket.on('connect', () => {
      setIsConnectionLost(false);
      onChange();
    });
    socket.on('disconnect', (reason) => {
      setIsConnectionLost(true);
      // El servidor corta la conexión cuando la sesión se cerró o venció, y no se reconecta solo.
      // Al volver a pedir los datos, la API responde 401 y la app lleva al login.
      if (reason === 'io server disconnect') {
        onChange();
      }
    });
    socket.on('connect_error', () => {
      setIsConnectionLost(true);
      // socket.active es false cuando la API rechazó la conexión: entonces se reintenta a mano.
      if (!socket.active) {
        retryTimerId = setTimeout(() => socket.connect(), RETRY_AFTER_REJECTION_MS);
      }
    });
    socket.on(ORDERS_CHANGED_EVENT, onChange);

    return () => {
      clearTimeout(retryTimerId);
      socket.disconnect();
    };
  }, [onChange]);

  return { isConnectionLost };
}
