// Pantalla de inicio de cada rol: a dónde se lleva al usuario después de iniciar sesión.
import type { Role } from '@pickflow/shared';

export const ROLE_HOME_PATHS: Record<Role, string> = {
  dispatcher: '/dispatcher',
  picker: '/picker',
  warehouse_clerk: '/warehouse',
  expert: '/expert',
  // El área de apoyo trabaja en un paso del flujo de faltantes que llega después.
  support_area: '/not-available',
};
