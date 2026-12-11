// Conexión a PostgreSQL mediante un pool: reutiliza conexiones en lugar de abrir una por consulta.
import pg from 'pg';
import { config } from '../config.ts';

export const pool = new pg.Pool({ connectionString: config.databaseUrl });
