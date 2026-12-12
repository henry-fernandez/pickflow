// Panel del asignador (REQUISITOS 5): pickers libres y ocupados, pedidos pendientes para asignar
// y seguimiento de los pedidos en curso. Se usa en una computadora.
import {
  EARLIER_WINDOW_PENDING,
  type PauseReason,
  type PendingOrder,
  type TrackedOrder,
} from '@pickflow/shared';
import { useState } from 'react';
import { ApiError, apiRequest } from '../api.ts';
import { AppHeader } from '../components/AppHeader.tsx';
import { PauseOrderDialog } from '../components/PauseOrderDialog.tsx';
import { useNow } from '../components/useNow.ts';
import styles from './DispatcherPage.module.css';
import { PendingOrdersTable } from './PendingOrdersTable.tsx';
import { PickerList } from './PickerList.tsx';
import { TrackingTable } from './TrackingTable.tsx';
import { useDispatcherData } from './useDispatcherData.ts';

const EARLIER_WINDOW_WARNING =
  'Hay pedidos pendientes de ventanas anteriores. ¿Asignar este pedido de todas formas?';

/**
 * Si quedan ventanas anteriores pendientes, la API pide confirmación. Se avisa al asignador y,
 * si decide seguir, se repite la asignación confirmada (REQUISITOS 5). Lo decide la API, y no
 * esta pantalla, porque sus datos pueden tener unos segundos de atraso.
 */
async function assignWithWarning(orderId: number, pickerId: number) {
  const path = `/api/dispatcher/orders/${orderId}/assign`;
  try {
    await apiRequest('POST', path, { pickerId });
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== EARLIER_WINDOW_PENDING) {
      throw error;
    }
    if (window.confirm(EARLIER_WINDOW_WARNING)) {
      await apiRequest('POST', path, { pickerId, confirmEarlierWindow: true });
    }
  }
}

export function DispatcherPage() {
  const { data, loadError, isConnectionLost, refresh } = useDispatcherData();
  const now = useNow();
  const [actionError, setActionError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [orderToPause, setOrderToPause] = useState<TrackedOrder | null>(null);

  /** Ejecuta una acción y, salga bien o mal, recarga los datos para mostrar el estado real. */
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

  function handleAssign(order: PendingOrder, pickerId: number) {
    void runAction(() => assignWithWarning(order.id, pickerId));
  }

  // Se envía el picker que muestra la pantalla: si el pedido cambió de manos mientras tanto, la API
  // lo rechaza en vez de quitárselo a otro picker.
  function handleUnassign(order: TrackedOrder) {
    void runAction(() =>
      apiRequest('POST', `/api/dispatcher/orders/${order.id}/unassign`, {
        pickerId: order.pickerId,
      }),
    );
  }

  function handlePause(order: TrackedOrder, reason: PauseReason, comment: string) {
    setOrderToPause(null);
    void runAction(() =>
      apiRequest('POST', `/api/dispatcher/orders/${order.id}/pause`, {
        pickerId: order.pickerId,
        reason,
        comment,
      }),
    );
  }

  return (
    <>
      <AppHeader />
      <main className={styles.page}>
        {loadError && (
          <p className={styles.errorBanner} role="alert">
            {loadError}. Se reintentará en unos segundos.
          </p>
        )}
        {isConnectionLost && (
          <p className={styles.errorBanner} role="status">
            Sin conexión en tiempo real. Reconectando…
          </p>
        )}
        {actionError && (
          <p className={styles.errorBanner} role="alert">
            {actionError}
          </p>
        )}

        {!data ? (
          <p className="page-message">Cargando pedidos…</p>
        ) : (
          <div className={styles.layout}>
            <section className={styles.panel}>
              <h2 className={styles.panelTitle}>Pickers</h2>
              <PickerList pickers={data.pickers} />
            </section>

            <div className={styles.mainColumn}>
              {/* Seguimiento va primero: es corto y muestra los pedidos en riesgo de quemarse. */}
              <section className={styles.panel}>
                <h2 className={styles.panelTitle}>Seguimiento</h2>
                <TrackingTable
                  orders={data.trackedOrders}
                  now={now}
                  isBusy={isBusy}
                  onUnassign={handleUnassign}
                  onPause={setOrderToPause}
                />
              </section>

              <section className={styles.panel}>
                <h2 className={styles.panelTitle}>
                  Pendientes <span className={styles.count}>{data.pendingOrders.length}</span>
                </h2>
                <PendingOrdersTable
                  orders={data.pendingOrders}
                  freePickers={data.pickers.filter((picker) => picker.activeOrder === null)}
                  now={now}
                  isBusy={isBusy}
                  onAssign={handleAssign}
                />
              </section>
            </div>
          </div>
        )}
      </main>

      {orderToPause && (
        <PauseOrderDialog
          orderId={orderToPause.id}
          description={`${orderToPause.pickerName} recibirá un aviso al instante. Lo recogido se conserva y el pedido vuelve a pendientes para reasignarlo.`}
          onCancel={() => setOrderToPause(null)}
          onPause={(reason, comment) => handlePause(orderToPause, reason, comment)}
        />
      )}
    </>
  );
}
