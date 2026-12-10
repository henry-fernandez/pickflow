import { describe, expect, it } from 'vitest';
import { getClosingDeadline } from './timeWindow.ts';

describe('getClosingDeadline', () => {
  it('cierra 15 minutos antes del inicio de la ventana', () => {
    const windowStart = new Date('2026-12-10T10:00:00-05:00');
    expect(getClosingDeadline(windowStart)).toEqual(new Date('2026-12-10T09:45:00-05:00'));
  });
});
