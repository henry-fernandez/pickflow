// Aplica en orden los archivos .sql de la carpeta migrations que todavía no se aplicaron.
// Cada migración se registra en la tabla schema_migrations para no aplicarla dos veces.
import { readdir, readFile } from 'node:fs/promises';
import type pg from 'pg';
import { withTransaction } from './transaction.ts';

const migrationsDirectory = new URL('./migrations/', import.meta.url);

/** Aplica las migraciones pendientes y devuelve los nombres de las que aplicó. */
export async function runMigrations(pool: pg.Pool): Promise<string[]> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const alreadyApplied = await getAppliedMigrations(pool);
  const pending = (await listMigrationFiles()).filter((file) => !alreadyApplied.has(file));

  for (const file of pending) {
    await applyMigration(pool, file);
  }
  return pending;
}

async function getAppliedMigrations(pool: pg.Pool): Promise<Set<string>> {
  const result = await pool.query<{ name: string }>('SELECT name FROM schema_migrations');
  return new Set(result.rows.map((row) => row.name));
}

/** Los archivos empiezan con un número (001_, 002_…), así que ordenarlos por nombre da su orden. */
async function listMigrationFiles(): Promise<string[]> {
  const files = await readdir(migrationsDirectory);
  return files.filter((file) => file.endsWith('.sql')).toSorted();
}

// Si una migración falla a la mitad, la transacción deshace sus cambios y no queda registrada.
async function applyMigration(pool: pg.Pool, file: string): Promise<void> {
  const sql = await readFile(new URL(file, migrationsDirectory), 'utf8');
  await withTransaction(pool, async (client) => {
    await client.query(sql);
    await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
  });
}
