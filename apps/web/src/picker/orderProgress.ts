// Cálculos de avance del pedido del picker: unidades recogidas y cuántas faltan para poder cerrarlo.
import type { PickerOrder, PickerOrderItem } from '@pickflow/shared';

export type UnitCount = { picked: number; total: number };

/**
 * Suma las unidades recogidas y pedidas de una lista de productos, igual que la API en el panel del
 * asignador (REQUISITOS 7.4): si el cliente aceptó menos unidades, el producto pide solo las
 * recogidas, y si lo omitió, no cuenta. Así un pedido que se puede cerrar se ve completo.
 */
export function countUnits(items: PickerOrderItem[]): UnitCount {
  let picked = 0;
  let total = 0;
  for (const item of items) {
    const isDecided = item.shortage?.status === 'customer_decided';
    if (isDecided && item.shortage?.customerResponse === 'omit') {
      continue;
    }
    picked += item.pickedQuantity;
    total += isDecided ? item.pickedQuantity : item.quantity;
  }
  return { picked, total };
}

/** Unidades de todo el pedido, juntando todas sus secciones. */
export function countOrderUnits(order: PickerOrder): UnitCount {
  return countUnits(order.sections.flatMap((section) => section.items));
}

/**
 * Un producto está resuelto con todas sus unidades recogidas o con la decisión del cliente sobre
 * su faltante: por ejemplo, aceptó las 3 de 5 que había (REQUISITOS 7.4).
 */
export function isItemResolved(item: PickerOrderItem): boolean {
  return item.pickedQuantity === item.quantity || item.shortage?.status === 'customer_decided';
}

/**
 * Unidades que faltan recoger en los productos sin resolver. El pedido se puede cerrar cuando
 * llega a cero (REQUISITOS 6); la API lo vuelve a comprobar al cerrar.
 */
export function countPendingUnits(order: PickerOrder): number {
  let pending = 0;
  for (const section of order.sections) {
    for (const item of section.items) {
      if (!isItemResolved(item)) {
        pending += item.quantity - item.pickedQuantity;
      }
    }
  }
  return pending;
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
