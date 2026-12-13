// Pantalla del picker (REQUISITOS 6): espera un pedido, lo confirma, marca las unidades por
// sección, reporta faltantes y registra la llamada al cliente (REQUISITOS 7), y lo cierra o lo
// pausa (REQUISITOS 6.2). Si el asignador le pausa o le quita el pedido,
// se le avisa. Se usa en el celular, con una mano (REQUISITOS 9).
import type {
  CustomerResponse,
  NewProductInput,
  PauseReason,
  PickerOrderItem,
  ShortageReason,
} from '@pickflow/shared';
import { useState } from 'react';
import { ApiError, apiRequest } from '../api.ts';
import { AppHeader } from '../components/AppHeader.tsx';
import { useNow } from '../components/useNow.ts';
import { AssignedOrder } from './AssignedOrder.tsx';
import { OrderSummary } from './OrderSummary.tsx';
import styles from './PickerPage.module.css';
import { PickingOrder } from './PickingOrder.tsx';
import { usePickerOrder } from './usePickerOrder.ts';
import { useReleasedOrder, type ReleasedOrder } from './useReleasedOrder.ts';

// Sin respuesta no se sabe si la API guardó la marca: el picker debe mirar la cantidad, que se
// recarga desde la API, antes de volver a marcar. Pedirle "intenta de nuevo" podría duplicarla.
const SAVE_UNKNOWN_MESSAGE =
  'Sin conexión: no se sabe si se guardó la marca. Revisa la cantidad antes de volver a marcar.';

export function PickerPage() {
  const { order, isLoaded, loadError, isConnectionLost, refresh, showPickedQuantity } =
    usePickerOrder();
  const now = useNow();
  const [actionError, setActionError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [savingItemIds, setSavingItemIds] = useState<ReadonlySet<number>>(new Set());
  const { releasedOrder, startOwnRelease, finishOwnRelease, cancelOwnRelease } =
    useReleasedOrder(order);

  /**
   * Ejecuta una acción y, salga bien o mal, recarga el pedido para mostrar el estado real. Devuelve
   * el error, o null si salió bien, para que un diálogo pueda mostrarlo sin cerrarse.
   */
  async function runAction(action: () => Promise<void>): Promise<string | null> {
    setActionError(null);
    setIsBusy(true);
    try {
      await action();
      return null;
    } catch (error) {
      const message = error instanceof ApiError ? error.message : 'No se pudo completar la acción';
      setActionError(message);
      return message;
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
    startOwnRelease(orderId);
    void runAction(async () => {
      try {
        await apiRequest('POST', '/api/picker/order/close', { orderId });
      } catch (error) {
        cancelOwnRelease();
        throw error;
      }
      finishOwnRelease(orderId, `Pedido #${orderId} cerrado.`);
    });
  }

  function handlePause(reason: PauseReason, comment: string) {
    if (!order) {
      return;
    }
    const orderId = order.id;
    startOwnRelease(orderId);
    void runAction(async () => {
      try {
        await apiRequest('POST', '/api/picker/order/pause', { orderId, reason, comment });
      } catch (error) {
        cancelOwnRelease();
        throw error;
      }
      finishOwnRelease(orderId, `Pedido #${orderId} pausado.`);
    });
  }

  function handleReportShortage(item: PickerOrderItem, reason: ShortageReason) {
    void runAction(() =>
      apiRequest('POST', `/api/picker/order/items/${item.id}/shortage`, { reason }),
    );
  }

  /**
   * Registra la respuesta del cliente (REQUISITOS 7.4). Se envían el último evento del caso que se
   * veía y las unidades recogidas que se le informaron al cliente: si alguno cambió mientras tanto,
   * la API lo rechaza. Si el cliente canceló el pedido, el picker queda libre y se
   * le confirma, igual que al cerrarlo. Devuelve el error, o null si se guardó.
   */
  async function handleRecordCall(
    item: PickerOrderItem,
    response: CustomerResponse,
    newProduct: NewProductInput | null,
    shownPickedQuantity: number,
  ): Promise<string | null> {
    if (!order || !item.shortage) {
      return null;
    }
    const orderId = order.id;
    const request = {
      response,
      lastEventId: item.shortage.lastEventId,
      shownPickedQuantity,
      newProduct,
    };
    const path = `/api/picker/order/shortages/${item.shortage.id}/response`;
    if (response !== 'cancel_order') {
      return runAction(() => apiRequest('POST', path, request));
    }
    startOwnRelease(orderId);
    return runAction(async () => {
      try {
        await apiRequest('POST', path, request);
      } catch (error) {
        cancelOwnRelease();
        throw error;
      }
      finishOwnRelease(orderId, `El cliente canceló el pedido #${orderId}.`);
    });
  }

  /**
   * Registra una llamada sin respuesta (REQUISITOS 7.5). Como la respuesta del cliente, envía el
   * último evento del caso: un doble toque no suma dos intentos. Devuelve el error, o null.
   */
  async function handleNoAnswer(item: PickerOrderItem): Promise<string | null> {
    if (!item.shortage) {
      return null;
    }
    const path = `/api/picker/order/shortages/${item.shortage.id}/no-answer`;
    const lastEventId = item.shortage.lastEventId;
    return runAction(() => apiRequest('POST', path, { lastEventId }));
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
        onReportShortage={handleReportShortage}
        onRecordCall={handleRecordCall}
        onNoAnswer={handleNoAnswer}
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
          {/* El aviso del pedido anterior se ve también sobre el siguiente, hasta confirmarlo. */}
          {order && releasedOrder && (
            <p className={styles.success} role="status">
              {releasedOrder.message}
            </p>
          )}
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
          {releasedOrder.message}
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
