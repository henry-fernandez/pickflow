// Configuración de la API leída de las variables de entorno.
import { requireEnv } from './env.ts';

export const config = {
  // PORT lo define el servicio de hosting al desplegar; API_PORT es el del archivo .env local.
  port: Number(process.env.PORT ?? process.env.API_PORT ?? 3000),
  databaseUrl: requireEnv('DATABASE_URL'),
};
