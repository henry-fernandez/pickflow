// Conexión a PostgreSQL mediante un pool: reutiliza conexiones en lugar de abrir una por consulta.
import pg from 'pg';
import { config } from '../config.ts';

export const pool = new pg.Pool({ connectionString: config.databaseUrl });

/** Devuelve true si la base de datos responde a una consulta mínima. */
export async function isDatabaseUp(): Promise<boolean> {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}
