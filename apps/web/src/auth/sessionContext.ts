// Contexto de React con la sesión actual, para que cualquier pantalla sepa quién está conectado.
import type { LoginInput, SessionUser } from '@pickflow/shared';
import { createContext, useContext } from 'react';

export type Session = {
  /** null mientras no hay sesión iniciada. */
  user: SessionUser | null;
  /** true mientras se consulta a la API si ya había una sesión abierta. */
  isLoading: boolean;
  login: (input: LoginInput) => Promise<SessionUser>;
  logout: () => Promise<void>;
};

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) {
    throw new Error('useSession debe usarse dentro de <SessionProvider>');
  }
  return session;
}
