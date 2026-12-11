// Barra superior de las pantallas con sesión: muestra quién está conectado y permite salir.
import { ROLE_LABELS } from '@pickflow/shared';
import { useSession } from '../auth/sessionContext.ts';
import styles from './AppHeader.module.css';

export function AppHeader() {
  const { user, logout } = useSession();
  if (!user) {
    return null;
  }

  return (
    <header className={styles.header}>
      <span className={styles.brand}>PickFlow</span>
      <span className={styles.user}>
        {user.displayName} · {ROLE_LABELS[user.role]}
      </span>
      {/* Al cerrar sesión, RequireRole detecta que ya no hay usuario y lleva al login. */}
      <button className="button" type="button" onClick={() => void logout()}>
        Salir
      </button>
    </header>
  );
}
