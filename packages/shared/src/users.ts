// Datos del usuario que la API comparte con el frontend. Nunca incluye el hash de la contraseña.
import type { Role } from './roles.ts';

export type SessionUser = {
  id: number;
  username: string;
  displayName: string;
  role: Role;
};
