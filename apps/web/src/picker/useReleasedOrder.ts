// Aviso que ve el picker cuando se queda sin pedido: si lo cerró o pausó él mismo, se le confirma;
// si fue el asignador quien lo pausó o se lo quitó, se le explica, así nunca pierde un pedido sin
// saberlo (REQUISITOS 6.2).
import type { OrderStatus, PickerOrder } from '@pickflow/shared';
import { useState } from 'react';

export type ReleasedOrder = { id: number; message: string };

type SeenOrder = { id: number; status: OrderStatus };

export function useReleasedOrder(order: PickerOrder | null) {
  const [releasedOrder, setReleasedOrder] = useState<ReleasedOrder | null>(null);
  // Pedido que el picker está soltando él mismo: si desaparece, no fue cosa del asignador.
  const [ownReleaseOrderId, setOwnReleaseOrderId] = useState<number | null>(null);
  const [lastSeenOrder, setLastSeenOrder] = useState<SeenOrder | null>(null);

  // React permite actualizar el estado durante el render cuando depende de datos que cambiaron:
  // aquí se compara el pedido actual con el último que se vio.
  if (order?.id !== lastSeenOrder?.id || order?.status !== lastSeenOrder?.status) {
    const lostOrder = wasLost(lastSeenOrder, order) ? lastSeenOrder : null;
    if (lostOrder && lostOrder.id === ownReleaseOrderId) {
      // Lo soltó el propio picker: finishOwnRelease le confirma lo que hizo.
      setOwnReleaseOrderId(null);
    } else if (lostOrder && releasedOrder?.id !== lostOrder.id) {
      setReleasedOrder({ id: lostOrder.id, message: describeRemoval(lostOrder) });
    } else if (order && lastSeenOrder) {
      // El aviso se mantiene sobre el pedido que llega después, y se quita cuando ese pedido cambia
      // (por ejemplo, al confirmarlo): así no se pierde si el asignador asigna otro al instante.
      setReleasedOrder(null);
    }
    setLastSeenOrder(order && { id: order.id, status: order.status });
  }

  return {
    releasedOrder,
    /** Llamar antes de pedirle a la API que cierre o pause el pedido. */
    startOwnRelease: (orderId: number) => setOwnReleaseOrderId(orderId),
    /** Llamar cuando la API ya cerró o pausó el pedido, con el mensaje para el picker. */
    finishOwnRelease: (orderId: number, message: string) => {
      setOwnReleaseOrderId(null);
      setReleasedOrder({ id: orderId, message });
    },
    /** Llamar si la API rechazó el cierre o la pausa: el pedido sigue siendo del picker. */
    cancelOwnRelease: () => setOwnReleaseOrderId(null),
  };
}

/**
 * Indica si el picker perdió el pedido que tenía: ya no tiene pedido, el asignador puso otro en su
 * lugar, o el mismo pedido volvió de en armado a asignado (el asignador lo pausó y se lo reasignó).
 */
function wasLost(lastSeenOrder: SeenOrder | null, order: PickerOrder | null): boolean {
  if (!lastSeenOrder) {
    return false;
  }
  const isSameOrder = lastSeenOrder.id === order?.id;
  return !isSameOrder || (lastSeenOrder.status === 'picking' && order?.status === 'assigned');
}

// Un pedido en armado solo lo saca el asignador pausándolo; uno sin confirmar, desasignándolo.
function describeRemoval(order: SeenOrder): string {
  return order.status === 'picking'
    ? `El asignador pausó tu pedido #${order.id}. Lo que armaste quedó guardado.`
    : `El asignador te quitó el pedido #${order.id}.`;
}
