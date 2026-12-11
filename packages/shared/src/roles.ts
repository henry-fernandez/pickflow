// Roles de los usuarios de PickFlow (REQUISITOS 3).

export const ROLES = ['picker', 'dispatcher', 'warehouse_clerk', 'expert', 'support_area'] as const;

export type Role = (typeof ROLES)[number];

/** Nombre de cada rol para mostrar al usuario. */
export const ROLE_LABELS: Record<Role, string> = {
  picker: 'Picker',
  dispatcher: 'Asignador',
  warehouse_clerk: 'Almacenero',
  expert: 'Experto',
  support_area: 'Área de apoyo',
};
