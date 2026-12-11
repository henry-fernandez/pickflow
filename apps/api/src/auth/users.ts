// Consultas sobre la tabla de usuarios.
import type { SessionUser } from '@pickflow/shared';
import type pg from 'pg';

type UserWithPassword = SessionUser & { passwordHash: string };

export async function findUserByUsername(
  pool: pg.Pool,
  username: string,
): Promise<UserWithPassword | null> {
  const result = await pool.query<UserWithPassword>(
    `SELECT id, username, display_name AS "displayName", role, password_hash AS "passwordHash"
     FROM users
     WHERE username = $1`,
    [username],
  );
  return result.rows[0] ?? null;
}
