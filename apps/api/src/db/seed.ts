// Comando `pnpm db:seed`: borra todos los datos y carga los de demostración.
import { requireEnv } from '../env.ts';
import { seedDemoData } from './demoSeed.ts';
import { pool } from './pool.ts';

try {
  await seedDemoData(pool, requireEnv('DEMO_PASSWORD'), new Date());
  console.log('Datos de demostración cargados.');
} finally {
  await pool.end();
}
