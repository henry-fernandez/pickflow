// Roles de los usuarios de PickFlow (REQUISITOS 3).

export const ROLES = ['picker', 'dispatcher', 'warehouse_clerk', 'expert', 'support_area'] as const;

export type Role = (typeof ROLES)[number];
