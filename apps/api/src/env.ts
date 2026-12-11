// Carga las variables de entorno del archivo .env y ofrece una forma segura de leerlas.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// El archivo .env vive en la raíz del monorepo, compartido con docker-compose.yml.
// En CI no existe: allí las variables vienen del propio entorno.
const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

/** Devuelve el valor de la variable o lanza un error que explica cómo resolverlo. */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Falta la variable de entorno ${name}. Revisa el archivo .env (ver .env.example).`,
    );
  }
  return value;
}
