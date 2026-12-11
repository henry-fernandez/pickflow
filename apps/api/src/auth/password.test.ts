import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password.ts';

describe('hashPassword y verifyPassword', () => {
  it('acepta la contraseña correcta y rechaza una incorrecta', async () => {
    const stored = await hashPassword('clave-secreta');
    expect(await verifyPassword('clave-secreta', stored)).toBe(true);
    expect(await verifyPassword('otra-clave', stored)).toBe(false);
  });

  it('genera hashes distintos para la misma contraseña', async () => {
    expect(await hashPassword('igual')).not.toBe(await hashPassword('igual'));
  });

  it('rechaza un hash guardado con formato inválido', async () => {
    expect(await verifyPassword('clave', 'sin-separador')).toBe(false);
  });
});
