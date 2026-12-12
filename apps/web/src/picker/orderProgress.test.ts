import type { PickerOrder } from '@pickflow/shared';
import { describe, expect, it } from 'vitest';
import {
  countOrderUnits,
  findItemByCode,
  isOrderComplete,
  withPickedQuantity,
} from './orderProgress.ts';

function makeOrder(): PickerOrder {
  return {
    id: 1,
    customerName: 'Cliente de prueba',
    status: 'picking',
    windowStart: '2026-12-10T15:00:00.000Z',
    closingDeadline: '2026-12-10T14:45:00.000Z',
    sections: [
      {
        name: 'Lácteos',
        items: [
          {
            id: 10,
            productCode: 'L-1',
            productName: 'Leche',
            quantity: 3,
            pickedQuantity: 3,
            shortage: null,
          },
          {
            id: 11,
            productCode: 'L-2',
            productName: 'Yogur',
            quantity: 2,
            pickedQuantity: 0,
            shortage: null,
          },
        ],
      },
      {
        name: 'Limpieza',
        items: [
          {
            id: 20,
            productCode: 'P-1',
            productName: 'Jabón',
            quantity: 1,
            pickedQuantity: 1,
            shortage: null,
          },
        ],
      },
    ],
  };
}

describe('countOrderUnits', () => {
  it('suma las unidades de todas las secciones', () => {
    expect(countOrderUnits(makeOrder())).toEqual({ picked: 4, total: 6 });
  });
});

describe('isOrderComplete', () => {
  it('es falso si falta alguna unidad', () => {
    expect(isOrderComplete(makeOrder())).toBe(false);
  });

  it('es verdadero cuando todas las unidades están recogidas', () => {
    expect(isOrderComplete(withPickedQuantity(makeOrder(), 11, 2))).toBe(true);
  });
});

describe('withPickedQuantity', () => {
  it('cambia solo el producto indicado y no modifica el pedido original', () => {
    const order = makeOrder();
    const updated = withPickedQuantity(order, 11, 1);

    expect(updated.sections[0]!.items[1]!.pickedQuantity).toBe(1);
    expect(updated.sections[0]!.items[0]!.pickedQuantity).toBe(3);
    expect(order.sections[0]!.items[1]!.pickedQuantity).toBe(0);
  });
});

describe('findItemByCode', () => {
  it('encuentra el producto en cualquier sección', () => {
    expect(findItemByCode(makeOrder(), 'P-1')?.productName).toBe('Jabón');
  });

  it('devuelve null si el código no está en el pedido', () => {
    expect(findItemByCode(makeOrder(), 'X-9')).toBeNull();
  });
});
