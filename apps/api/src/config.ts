// Configuración de la API leída de las variables de entorno.
import { requireEnv } from './env.ts';

export const config = {
  port: Number(process.env.API_PORT ?? 3000),
  databaseUrl: requireEnv('DATABASE_URL'),
};
