import { describe, expect, it } from 'vitest';
import { hasEarlierPendingWindow, isBurned, isLargeOrder } from './orders.ts';

describe('isLargeOrder', () => {
  it('marca como grande desde 30 productos distintos', () => {
    expect(isLargeOrder(29)).toBe(false);
    expect(isLargeOrder(30)).toBe(true);
  });
});

describe('isBurned', () => {
  const deadline = new Date('2026-12-10T09:45:00-05:00');
  const before = new Date('2026-12-10T09:30:00-05:00');
  const after = new Date('2026-12-10T10:00:00-05:00');

  it('no está quemado si sigue abierto y la hora límite no pasó', () => {
    expect(isBurned(deadline, null, before)).toBe(false);
  });

  it('está quemado si sigue abierto y la hora límite ya pasó', () => {
    expect(isBurned(deadline, null, after)).toBe(true);
  });

  it('no está quemado si se cerró a tiempo, aunque ahora sea más tarde', () => {
    expect(isBurned(deadline, before, after)).toBe(false);
  });

  it('está quemado si se cerró después de la hora límite', () => {
    expect(isBurned(deadline, after, after)).toBe(true);
  });

  it('cerrar justo en la hora límite todavía cuenta como a tiempo', () => {
    expect(isBurned(deadline, deadline, after)).toBe(false);
  });
});

describe('hasEarlierPendingWindow', () => {
  const nine = new Date('2026-12-10T09:00:00-05:00');
  const ten = new Date('2026-12-10T10:00:00-05:00');

  it('avisa si hay pendientes de una ventana anterior', () => {
    expect(hasEarlierPendingWindow([nine, ten], ten)).toBe(true);
  });

  it('no avisa si la elegida es la ventana más próxima', () => {
    expect(hasEarlierPendingWindow([nine, ten], nine)).toBe(false);
  });
});
