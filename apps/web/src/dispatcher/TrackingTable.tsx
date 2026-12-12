// Seguimiento de los pedidos con picker: asignados, en armado y cerrados hoy, con su avance y su
// cuenta regresiva. Un pedido asignado se puede desasignar mientras el picker no lo confirme, y uno
// en armado se puede pausar (REQUISITOS 6.1 y 6.2).
import { ORDER_STATUS_LABELS, type TrackedOrder } from '@pickflow/shared';
import { Countdown } from '../components/Countdown.tsx';
import { ProgressBar } from '../components/ProgressBar.tsx';
import { formatWindow } from '../time.ts';
import styles from './DispatcherPage.module.css';

type TrackingTableProps = {
  orders: TrackedOrder[];
  now: Date;
  isBusy: boolean;
  onUnassign: (order: TrackedOrder) => void;
  onPause: (order: TrackedOrder) => void;
};

export function TrackingTable({ orders, now, isBusy, onUnassign, onPause }: TrackingTableProps) {
  if (orders.length === 0) {
    return <p className={styles.empty}>Todavía no hay pedidos asignados hoy.</p>;
  }

  return (
    <div className={styles.tableWrapper}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Pedido</th>
            <th>Picker</th>
            <th>Ventana</th>
            <th>Estado</th>
            <th>Avance</th>
            <th>Hora límite</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id}>
              <td>
                #{order.id} · {order.customerName}
              </td>
              <td>{order.pickerName}</td>
              <td>{formatWindow(order.windowStart)}</td>
              <td>
                {ORDER_STATUS_LABELS[order.status]}
                {/* Explica por qué un pedido no avanza (REQUISITOS 7.6). */}
                {order.openShortages > 0 && (
                  <span className={styles.shortageBadge}>
                    {order.openShortages === 1 ? '1 faltante' : `${order.openShortages} faltantes`}
                  </span>
                )}
              </td>
              <td>
                <ProgressBar done={order.pickedUnits} total={order.totalUnits} />
              </td>
              <td>
                {/* Un pedido cancelado ya no corre contra su hora límite (REQUISITOS 7.4). */}
                {order.status === 'cancelled' ? (
                  '—'
                ) : (
                  <Countdown
                    closingDeadline={order.closingDeadline}
                    closedAt={order.closedAt}
                    now={now}
                  />
                )}
              </td>
              <td>
                {/* Solo antes de que el picker confirme (REQUISITOS 6.1). */}
                {order.status === 'assigned' && (
                  <button
                    className="button"
                    type="button"
                    disabled={isBusy}
                    onClick={() => onUnassign(order)}
                  >
                    Desasignar
                  </button>
                )}
                {order.status === 'picking' && (
                  <button
                    className="button"
                    type="button"
                    disabled={isBusy}
                    onClick={() => onPause(order)}
                  >
                    Pausar
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
