// Pantalla de inicio de cada rol: a dónde se lleva al usuario después de iniciar sesión.
import type { Role } from '@pickflow/shared';

export const ROLE_HOME_PATHS: Record<Role, string> = {
  dispatcher: '/dispatcher',
  picker: '/picker',
  // Almacenero, experto y área de apoyo trabajan en el flujo de faltantes (etapa 2).
  warehouse_clerk: '/not-available',
  expert: '/not-available',
  support_area: '/not-available',
};
