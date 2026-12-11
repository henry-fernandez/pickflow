import { describe, expect, it } from 'vitest';
import { idParamSchema, loginSchema, updatePickedQuantitySchema } from './schemas.ts';

describe('loginSchema', () => {
  it('quita los espacios del usuario', () => {
    expect(loginSchema.parse({ username: '  picker1 ', password: 'x' }).username).toBe('picker1');
  });

  it('rechaza un usuario vacío con un mensaje en español', () => {
    const result = loginSchema.safeParse({ username: '   ', password: 'x' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('Ingresa tu usuario');
  });
});

describe('idParamSchema', () => {
  it('convierte el texto de la URL en número', () => {
    expect(idParamSchema.parse('12')).toBe(12);
  });

  it('rechaza ids que no son enteros positivos', () => {
    expect(idParamSchema.safeParse('abc').success).toBe(false);
    expect(idParamSchema.safeParse('0').success).toBe(false);
    expect(idParamSchema.safeParse('1.5').success).toBe(false);
  });
});

function isValidQuantityChange(pickedQuantity: number, previousPickedQuantity = 0): boolean {
  return updatePickedQuantitySchema.safeParse({ previousPickedQuantity, pickedQuantity }).success;
}

describe('updatePickedQuantitySchema', () => {
  it('acepta cero y cantidades positivas', () => {
    expect(isValidQuantityChange(0, 1)).toBe(true);
    expect(isValidQuantityChange(3)).toBe(true);
  });

  it('rechaza cantidades negativas o con decimales', () => {
    expect(isValidQuantityChange(-1)).toBe(false);
    expect(isValidQuantityChange(1.5)).toBe(false);
  });

  it('exige la cantidad que el picker veía', () => {
    expect(updatePickedQuantitySchema.safeParse({ pickedQuantity: 1 }).success).toBe(false);
  });
});
