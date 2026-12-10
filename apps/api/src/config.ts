// Configuración de la API leída de las variables de entorno.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// El archivo .env vive en la raíz del monorepo, compartido con docker-compose.yml.
const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Falta la variable de entorno ${name}. Revisa el archivo .env (ver .env.example).`,
    );
  }
  return value;
}

export const config = {
  port: Number(process.env.API_PORT ?? 3000),
  databaseUrl: requireEnv('DATABASE_URL'),
};
