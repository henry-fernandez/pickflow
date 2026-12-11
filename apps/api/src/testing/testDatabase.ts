// Conexión a la base de pruebas (pickflow_test), separada de la de desarrollo para no borrar sus datos.
import pg from 'pg';
import { requireEnv } from '../env.ts';

export function createTestPool(): pg.Pool {
  return new pg.Pool({ connectionString: requireEnv('TEST_DATABASE_URL') });
}
