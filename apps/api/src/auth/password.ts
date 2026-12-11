// Hash y verificación de contraseñas con scrypt, incluido en Node (node:crypto).
// scrypt es lento a propósito: dificulta probar millones de contraseñas si se filtra la base.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  length: number,
) => Promise<Buffer>;

const SALT_BYTES = 16;
const HASH_BYTES = 64;

/** Devuelve "sal:hash" en hexadecimal, listo para guardar en users.password_hash. */
export async function hashPassword(password: string): Promise<string> {
  // La sal aleatoria hace que dos usuarios con la misma contraseña tengan hashes distintos.
  const salt = randomBytes(SALT_BYTES);
  const hash = await scryptAsync(password, salt, HASH_BYTES);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const [saltHex, hashHex] = storedHash.split(':');
  if (!saltHex || !hashHex) {
    return false;
  }
  const expected = Buffer.from(hashHex, 'hex');
  const actual = await scryptAsync(password, Buffer.from(saltHex, 'hex'), expected.length);
  // timingSafeEqual tarda lo mismo acierte o no, así el tiempo de respuesta no da pistas.
  return timingSafeEqual(actual, expected);
}
