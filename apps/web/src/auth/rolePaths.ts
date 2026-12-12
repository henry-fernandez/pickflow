// Pantalla de inicio de cada rol: a dónde se lleva al usuario después de iniciar sesión.
import type { Role } from '@pickflow/shared';

export const ROLE_HOME_PATHS: Record<Role, string> = {
  dispatcher: '/dispatcher',
  picker: '/picker',
  warehouse_clerk: '/warehouse',
  // Experto y área de apoyo trabajan en los pasos del flujo de faltantes que llegan después.
  expert: '/not-available',
  support_area: '/not-available',
};
