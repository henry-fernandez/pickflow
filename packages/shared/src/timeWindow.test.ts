import { describe, expect, it } from 'vitest';
import { formatStoreTime, getClosingDeadline, getStoreDate, getWindowStart } from './timeWindow.ts';

describe('formatStoreTime', () => {
  it('muestra la hora de Lima en formato de 24 horas', () => {
    expect(formatStoreTime(new Date('2026-12-10T14:05:00Z'))).toBe('09:05');
    expect(formatStoreTime(new Date('2026-12-11T03:00:00Z'))).toBe('22:00');
  });
});

describe('getClosingDeadline', () => {
  it('cierra 15 minutos antes del inicio de la ventana', () => {
    const windowStart = new Date('2026-12-10T10:00:00-05:00');
    expect(getClosingDeadline(windowStart)).toEqual(new Date('2026-12-10T09:45:00-05:00'));
  });
});

describe('getStoreDate', () => {
  it('usa la fecha de Lima, no la de UTC', () => {
    // 02:00 UTC del 11 de diciembre todavía es 10 de diciembre en Lima.
    expect(getStoreDate(new Date('2026-12-11T02:00:00Z'))).toBe('2026-12-10');
  });
});

describe('getWindowStart', () => {
  it('interpreta la hora en la zona de la tienda', () => {
    expect(getWindowStart('2026-12-10', 7)).toEqual(new Date('2026-12-10T12:00:00Z'));
  });
});
