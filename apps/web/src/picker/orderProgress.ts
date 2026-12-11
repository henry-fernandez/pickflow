// Cálculos de avance del pedido del picker: unidades recogidas y si ya se puede cerrar.
import type { PickerOrder, PickerOrderItem } from '@pickflow/shared';

export type UnitCount = { picked: number; total: number };

/** Suma las unidades recogidas y pedidas de una lista de productos. */
export function countUnits(items: PickerOrderItem[]): UnitCount {
  let picked = 0;
  let total = 0;
  for (const item of items) {
    picked += item.pickedQuantity;
    total += item.quantity;
  }
  return { picked, total };
}

/** Unidades de todo el pedido, juntando todas sus secciones. */
export function countOrderUnits(order: PickerOrder): UnitCount {
  return countUnits(order.sections.flatMap((section) => section.items));
}

/**
 * Mientras no exista el flujo de faltantes, el pedido solo se cierra con todas sus unidades
 * recogidas (REQUISITOS 6). La API lo vuelve a comprobar al cerrar.
 */
export function isOrderComplete(order: PickerOrder): boolean {
  const { picked, total } = countOrderUnits(order);
  return picked === total;
}

/** Copia del pedido con la cantidad recogida de un producto cambiada. No modifica el original. */
export function withPickedQuantity(
  order: PickerOrder,
  itemId: number,
  pickedQuantity: number,
): PickerOrder {
  return {
    ...order,
    sections: order.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => (item.id === itemId ? { ...item, pickedQuantity } : item)),
    })),
  };
}

/** Busca en el pedido el producto con ese código (REQUISITOS 6: el picker lo ingresa a mano). */
export function findItemByCode(order: PickerOrder, productCode: string): PickerOrderItem | null {
  for (const section of order.sections) {
    const item = section.items.find((candidate) => candidate.productCode === productCode);
    if (item) {
      return item;
    }
  }
  return null;
}
