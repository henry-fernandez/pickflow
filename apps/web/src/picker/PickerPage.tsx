// Pantalla del picker (REQUISITOS 6): espera un pedido, lo confirma, marca las unidades por
// sección y lo cierra o lo pausa (REQUISITOS 6.2). Se usa en el celular, con una mano (REQUISITOS 9).
import type { PauseReason, PickerOrderItem } from '@pickflow/shared';
import { useState } from 'react';
import { ApiError, apiRequest } from '../api.ts';
import { AppHeader } from '../components/AppHeader.tsx';
import { useNow } from '../components/useNow.ts';
import { AssignedOrder } from './AssignedOrder.tsx';
import { OrderSummary } from './OrderSummary.tsx';
import styles from './PickerPage.module.css';
import { PickingOrder } from './PickingOrder.tsx';
import { usePickerOrder } from './usePickerOrder.ts';

// Sin respuesta no se sabe si la API guardó la marca: el picker debe mirar la cantidad, que se
// recarga desde la API, antes de volver a marcar. Pedirle "intenta de nuevo" podría duplicarla.
const SAVE_UNKNOWN_MESSAGE =
  'Sin conexión: no se sabe si se guardó la marca. Revisa la cantidad antes de volver a marcar.';

/** Último pedido que el picker soltó, para confirmarle qué pasó mientras espera otro. */
type ReleasedOrder = { id: number; outcome: 'cerrado' | 'pausado' };

export function PickerPage() {
  const { order, isLoaded, loadError, isConnectionLost, refresh, showPickedQuantity } =
    usePickerOrder();
  const now = useNow();
  const [actionError, setActionError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [savingItemIds, setSavingItemIds] = useState<ReadonlySet<number>>(new Set());
  const [releasedOrder, setReleasedOrder] = useState<ReleasedOrder | null>(null);

  // El aviso "Pedido cerrado" o "pausado" deja de valer cuando llega otro pedido. Se compara el id
  // porque, justo después de soltarlo, el pedido sigue en pantalla hasta que termina la recarga.
  // React permite actualizar el estado durante el render cuando depende de datos que cambiaron.
  if (order && releasedOrder !== null && order.id !== releasedOrder.id) {
    setReleasedOrder(null);
  }

  /** Ejecuta una acción y, salga bien o mal, recarga el pedido para mostrar el estado real. */
  async function runAction(action: () => Promise<void>) {
    setActionError(null);
    setIsBusy(true);
    try {
      await action();
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : 'No se pudo completar la acción');
    } finally {
      await refresh();
      setIsBusy(false);
    }
  }

  function handleConfirm() {
    if (!order) {
      return;
    }
    // Se envía el pedido que está en pantalla: si el asignador lo cambió, la API no lo confirma.
    const orderId = order.id;
    void runAction(() => apiRequest('POST', '/api/picker/order/confirm', { orderId }));
  }

  function handleClose() {
    // Cerrar no se puede deshacer: se pide confirmación para evitar un toque accidental.
    if (!order || !window.confirm(`¿Cerrar el pedido #${order.id}?`)) {
      return;
    }
    const orderId = order.id;
    void runAction(async () => {
      await apiRequest('POST', '/api/picker/order/close', { orderId });
      setReleasedOrder({ id: orderId, outcome: 'cerrado' });
    });
  }

  function handlePause(reason: PauseReason, comment: string) {
    if (!order) {
      return;
    }
    const orderId = order.id;
    void runAction(async () => {
      await apiRequest('POST', '/api/picker/order/pause', { orderId, reason, comment });
      setReleasedOrder({ id: orderId, outcome: 'pausado' });
    });
  }

  /**
   * Muestra el cambio al instante y lo guarda en la API. Si falla, vuelve a mostrar la cantidad
   * anterior: nunca se aparenta haber guardado una marca (REQUISITOS 9). Luego recarga el pedido,
   * porque la API pudo guardarlo aunque la respuesta no llegara. Si la pantalla quedara
   * desactualizada igual, la API rechaza la siguiente marca en vez de perder una unidad: se envía
   * la cantidad que se veía y la API la compara con la guardada.
   */
  async function changePickedQuantity(item: PickerOrderItem, pickedQuantity: number) {
    setActionError(null);
    setSavingItemIds((ids) => new Set(ids).add(item.id));
    showPickedQuantity(item.id, pickedQuantity);
    try {
      await apiRequest('PUT', `/api/picker/order/items/${item.id}`, {
        previousPickedQuantity: item.pickedQuantity,
        pickedQuantity,
      });
      // Se vuelve a mostrar la cantidad guardada por si una recarga hecha mientras tanto la pisó.
      showPickedQuantity(item.id, pickedQuantity);
    } catch (error) {
      showPickedQuantity(item.id, item.pickedQuantity);
      setActionError(error instanceof ApiError ? error.message : SAVE_UNKNOWN_MESSAGE);
      await refresh();
    } finally {
      setSavingItemIds((ids) => withoutId(ids, item.id));
    }
  }

  function renderContent() {
    if (!isLoaded) {
      return loadError ? null : <p className="page-message">Cargando tu pedido…</p>;
    }
    if (!order) {
      return <WaitingForOrder releasedOrder={releasedOrder} />;
    }
    if (order.status === 'assigned') {
      return <AssignedOrder order={order} isBusy={isBusy} onConfirm={handleConfirm} />;
    }
    return (
      <PickingOrder
        order={order}
        savingItemIds={savingItemIds}
        isBusy={isBusy}
        onChangeQuantity={(item, quantity) => void changePickedQuantity(item, quantity)}
        onPause={handlePause}
        onClose={handleClose}
      />
    );
  }

  return (
    <>
      <AppHeader />
      <main className={styles.page}>
        <div className={styles.stickyTop}>
          {order && <OrderSummary order={order} now={now} />}
          {loadError && (
            <p className={styles.errorBanner} role="alert">
              {loadError}. Se reintentará en unos segundos.
            </p>
          )}
          {actionError && (
            <p className={styles.errorBanner} role="alert">
              {actionError}
            </p>
          )}
          {isConnectionLost && (
            <p className={styles.errorBanner} role="status">
              Sin conexión en tiempo real. Reconectando…
            </p>
          )}
        </div>
        {renderContent()}
      </main>
    </>
  );
}

function WaitingForOrder({ releasedOrder }: { releasedOrder: ReleasedOrder | null }) {
  return (
    <section className={styles.card}>
      {releasedOrder !== null && (
        <p className={styles.success} role="status">
          Pedido #{releasedOrder.id} {releasedOrder.outcome}.
        </p>
      )}
      <h1 className={styles.cardTitle}>No tienes un pedido asignado</h1>
      <p className={styles.muted}>
        Esta pantalla se actualiza sola cuando el asignador te asigne uno.
      </p>
    </section>
  );
}

function withoutId(ids: ReadonlySet<number>, id: number): ReadonlySet<number> {
  const remaining = new Set(ids);
  remaining.delete(id);
  return remaining;
}
