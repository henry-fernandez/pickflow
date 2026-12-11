import { describe, expect, it } from 'vitest';
import { formatTimeRemaining, formatWindow } from './time.ts';

describe('formatWindow', () => {
  it('muestra la ventana de una hora en la hora de la tienda', () => {
    expect(formatWindow('2026-12-10T15:00:00.000Z')).toBe('10:00–11:00');
  });
});

describe('formatTimeRemaining', () => {
  const deadline = '2026-12-10T14:45:00.000Z';

  it('muestra horas y minutos si falta una hora o más', () => {
    expect(formatTimeRemaining(deadline, new Date('2026-12-10T13:40:00.000Z'))).toBe('1 h 05 min');
  });

  it('muestra minutos y segundos en la última hora', () => {
    expect(formatTimeRemaining(deadline, new Date('2026-12-10T14:35:30.000Z'))).toBe('09:30');
  });

  it('devuelve null cuando la hora límite ya pasó', () => {
    expect(formatTimeRemaining(deadline, new Date('2026-12-10T14:45:00.000Z'))).toBeNull();
    expect(formatTimeRemaining(deadline, new Date('2026-12-10T15:00:00.000Z'))).toBeNull();
  });
});
