// Sesiones guardadas en PostgreSQL. El navegador guarda un token aleatorio en una cookie;
// la base guarda solo su hash, así que leer la tabla no permite hacerse pasar por nadie.
import { createHash, randomBytes } from 'node:crypto';
import type { SessionUser } from '@pickflow/shared';
import type pg from 'pg';

/** Una sesión dura un turno de trabajo. */
export const SESSION_DURATION_MS = 12 * 60 * 60_000;

const TOKEN_BYTES = 32;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Crea una sesión para el usuario y devuelve el token que irá en la cookie. */
export async function createSession(pool: pg.Pool, userId: number): Promise<string> {
  // Aprovecha cada inicio de sesión para borrar las sesiones vencidas y que la tabla no crezca.
  await pool.query('DELETE FROM sessions WHERE expires_at < now()');

  const token = randomBytes(TOKEN_BYTES).toString('base64url');
  await pool.query('INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, $3)', [
    hashToken(token),
    userId,
    new Date(Date.now() + SESSION_DURATION_MS),
  ]);
  return token;
}

/** Devuelve el usuario de una sesión vigente, o null si el token no existe o ya venció. */
export async function findSessionUser(pool: pg.Pool, token: string): Promise<SessionUser | null> {
  const result = await pool.query<SessionUser>(
    `SELECT users.id, users.username, users.display_name AS "displayName", users.role
     FROM sessions
     JOIN users ON users.id = sessions.user_id
     WHERE sessions.id = $1 AND sessions.expires_at > now()`,
    [hashToken(token)],
  );
  return result.rows[0] ?? null;
}

export async function deleteSession(pool: pg.Pool, token: string): Promise<void> {
  await pool.query('DELETE FROM sessions WHERE id = $1', [hashToken(token)]);
}
