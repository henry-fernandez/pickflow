// Barra superior de las pantallas con sesión: muestra quién está conectado y permite salir.
// La API puede rechazar la salida (un picker con un pedido en armado, REQUISITOS 6.2): entonces se
// muestra el motivo.
import { ROLE_LABELS } from '@pickflow/shared';
import { useEffect, useState } from 'react';
import { ApiError } from '../api.ts';
import { useSession } from '../auth/sessionContext.ts';
import styles from './AppHeader.module.css';

const LOGOUT_ERROR_DURATION_MS = 6000;

export function AppHeader() {
  const { user, logout } = useSession();
  const [logoutError, setLogoutError] = useState<string | null>(null);

  // El aviso se oculta solo: el picker puede pausar o cerrar su pedido y el aviso ya no aplicaría.
  useEffect(() => {
    if (!logoutError) {
      return;
    }
    const timerId = setTimeout(() => setLogoutError(null), LOGOUT_ERROR_DURATION_MS);
    return () => clearTimeout(timerId);
  }, [logoutError]);

  if (!user) {
    return null;
  }

  async function handleLogout() {
    setLogoutError(null);
    try {
      await logout();
    } catch (error) {
      setLogoutError(error instanceof ApiError ? error.message : 'No se pudo cerrar la sesión');
    }
  }

  return (
    <header className={styles.header}>
      <span className={styles.brand}>PickFlow</span>
      <span className={styles.user}>
        {user.displayName} · {ROLE_LABELS[user.role]}
      </span>
      {/* Al cerrar sesión, RequireRole detecta que ya no hay usuario y lleva al login. */}
      <button className="button" type="button" onClick={() => void handleLogout()}>
        Salir
      </button>
      {logoutError && (
        <p className={styles.error} role="alert">
          {logoutError}
        </p>
      )}
    </header>
  );
}
