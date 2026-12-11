// Comprobación de que la base de datos responde.
// Está separado de pool.ts para que la aplicación no dependa del pool de desarrollo.
import type pg from 'pg';

export async function isDatabaseUp(pool: pg.Pool): Promise<boolean> {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}
