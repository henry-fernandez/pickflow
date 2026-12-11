// Comando `pnpm db:migrate`: aplica las migraciones pendientes en la base de desarrollo.
import { runMigrations } from './migrations.ts';
import { pool } from './pool.ts';

try {
  const applied = await runMigrations(pool);
  console.log(
    applied.length > 0 ? `Migraciones aplicadas: ${applied.join(', ')}` : 'La base ya está al día.',
  );
} finally {
  await pool.end();
}
