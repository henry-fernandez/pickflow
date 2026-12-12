import { describe, expect, it } from 'vitest';
import { daysSince, suggestDiagnosis } from './diagnosis.ts';

const NOW = new Date('2026-12-11T15:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

describe('suggestDiagnosis', () => {
  it('sugiere stock ficticio si hay stock y no se vende hace 14 días o más', () => {
    expect(
      suggestDiagnosis(
        { systemStock: 5, lastReceiptAt: daysAgo(40), lastSaleAt: daysAgo(14) },
        NOW,
      ),
    ).toBe('phantom_stock');
  });

  it('con 13 días sin ventas todavía no es stock ficticio', () => {
    expect(
      suggestDiagnosis(
        { systemStock: 5, lastReceiptAt: daysAgo(40), lastSaleAt: daysAgo(13) },
        NOW,
      ),
    ).toBe('real_shortage');
  });

  it('sin datos de ventas ni de ingresos, las reglas no se aplican', () => {
    expect(suggestDiagnosis({ systemStock: 5, lastReceiptAt: null, lastSaleAt: null }, NOW)).toBe(
      'real_shortage',
    );
  });

  it('sin stock en el sistema no puede ser stock ficticio', () => {
    expect(
      suggestDiagnosis(
        { systemStock: 0, lastReceiptAt: daysAgo(40), lastSaleAt: daysAgo(30) },
        NOW,
      ),
    ).toBe('real_shortage');
  });

  it('sugiere mercadería en paleta si hubo un ingreso hace 3 días o menos', () => {
    expect(
      suggestDiagnosis({ systemStock: 5, lastReceiptAt: daysAgo(3), lastSaleAt: daysAgo(1) }, NOW),
    ).toBe('unloaded_delivery');
    expect(
      suggestDiagnosis({ systemStock: 5, lastReceiptAt: daysAgo(4), lastSaleAt: daysAgo(1) }, NOW),
    ).toBe('real_shortage');
  });

  it('el límite de 3 días no se redondea: 3 días y 1 hora ya no es reciente', () => {
    expect(
      suggestDiagnosis(
        { systemStock: 5, lastReceiptAt: daysAgo(3 + 1 / 24), lastSaleAt: daysAgo(1) },
        NOW,
      ),
    ).toBe('real_shortage');
  });

  it('el stock ficticio gana aunque haya un ingreso reciente', () => {
    expect(
      suggestDiagnosis({ systemStock: 5, lastReceiptAt: daysAgo(1), lastSaleAt: daysAgo(20) }, NOW),
    ).toBe('phantom_stock');
  });
});

describe('daysSince', () => {
  it('cuenta días completos y devuelve null si nunca pasó', () => {
    expect(daysSince(new Date(NOW.getTime() - 36 * 60 * 60 * 1000), NOW)).toBe(1);
    expect(daysSince(null, NOW)).toBeNull();
  });
});
