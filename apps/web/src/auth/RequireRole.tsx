// Protege una pantalla: sin sesión lleva al login y, con otro rol, a la pantalla propia de ese rol.
// Es una comodidad de la interfaz; la seguridad real la aplica la API en cada petición.
import type { Role } from '@pickflow/shared';
import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import { ROLE_HOME_PATHS } from './rolePaths.ts';
import { useSession } from './sessionContext.ts';

type RequireRoleProps = {
  roles: Role[];
  children: ReactNode;
};

export function RequireRole({ roles, children }: RequireRoleProps) {
  const { user, isLoading } = useSession();

  if (isLoading) {
    return <p className="page-message">Cargando…</p>;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (!roles.includes(user.role)) {
    return <Navigate to={ROLE_HOME_PATHS[user.role]} replace />;
  }
  return children;
}
