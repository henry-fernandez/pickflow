// Antes de las pruebas, deja la base de pruebas vacía y con todas las migraciones aplicadas.
import { runMigrations } from '../db/migrations.ts';
import { createTestPool } from './testDatabase.ts';

export async function setup(): Promise<void> {
  const pool = createTestPool();
  try {
    // Se borra el esquema completo para que las pruebas usen siempre la versión actual de las
    // migraciones, aunque se haya editado una que ya estaba aplicada.
    await pool.query('DROP SCHEMA public CASCADE');
    await pool.query('CREATE SCHEMA public');
    await runMigrations(pool);
  } finally {
    await pool.end();
  }
}
