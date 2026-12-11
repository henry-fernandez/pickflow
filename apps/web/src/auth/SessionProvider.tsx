// Mantiene la sesión del usuario: la recupera al abrir la app y ofrece iniciar y cerrar sesión.
import type { LoginInput, SessionUser } from '@pickflow/shared';
import { useEffect, useState, type ReactNode } from 'react';
import { apiRequest, setUnauthorizedHandler } from '../api.ts';
import { SessionContext } from './sessionContext.ts';

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Si cualquier petición responde 401, la sesión venció: se vuelve a la pantalla de login.
    setUnauthorizedHandler(() => setUser(null));

    // Al recargar la página, la cookie sigue en el navegador: se pregunta a la API de quién es.
    apiRequest<SessionUser>('GET', '/api/auth/me')
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setIsLoading(false));
  }, []);

  async function login(input: LoginInput): Promise<SessionUser> {
    const loggedUser = await apiRequest<SessionUser>('POST', '/api/auth/login', input);
    setUser(loggedUser);
    return loggedUser;
  }

  async function logout(): Promise<void> {
    await apiRequest('POST', '/api/auth/logout');
    setUser(null);
  }

  return (
    <SessionContext.Provider value={{ user, isLoading, login, logout }}>
      {children}
    </SessionContext.Provider>
  );
}
