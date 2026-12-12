import type { PickerOrder } from '@pickflow/shared';
import { describe, expect, it } from 'vitest';
import {
  countOrderUnits,
  countPendingUnits,
  findItemByCode,
  withPickedQuantity,
} from './orderProgress.ts';

function makeOrder(): PickerOrder {
  return {
    id: 1,
    customerName: 'Cliente de prueba',
    customerPhone: '999 000 111',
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
            addedByCustomer: null,
          },
          {
            id: 11,
            productCode: 'L-2',
            productName: 'Yogur',
            quantity: 2,
            pickedQuantity: 0,
            shortage: null,
            addedByCustomer: null,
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
            addedByCustomer: null,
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

describe('countPendingUnits', () => {
  it('cuenta las unidades que faltan en los productos sin resolver', () => {
    expect(countPendingUnits(makeOrder())).toBe(2);
  });

  it('es cero cuando todas las unidades están recogidas', () => {
    expect(countPendingUnits(withPickedQuantity(makeOrder(), 11, 2))).toBe(0);
  });

  it('no cuenta un producto sobre el que el cliente ya decidió', () => {
    const order = makeOrder();
    order.sections[0]!.items[1]!.shortage = {
      id: 1,
      status: 'customer_decided',
      reason: 'not_enough_on_shelf',
      foundByPicker: false,
      customerResponse: 'omit',
      lastEventId: 5,
    };
    expect(countPendingUnits(order)).toBe(0);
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
