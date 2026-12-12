// Pedidos pendientes y pausados, ordenados por hora límite (REQUISITOS 5). En cada fila el
// asignador elige un picker libre y asigna el pedido; con un pausado, eso lo reanuda (REQUISITOS 6.2).
import {
  formatStoreTime,
  PAUSE_REASON_LABELS,
  type PendingOrder,
  type PickerSummary,
} from '@pickflow/shared';
import { useState } from 'react';
import { Countdown } from '../components/Countdown.tsx';
import { ProgressBar } from '../components/ProgressBar.tsx';
import { formatWindow } from '../time.ts';
import styles from './DispatcherPage.module.css';

type PendingOrdersTableProps = {
  orders: PendingOrder[];
  freePickers: PickerSummary[];
  now: Date;
  isBusy: boolean;
  onAssign: (order: PendingOrder, pickerId: number) => void;
};

export function PendingOrdersTable({
  orders,
  freePickers,
  now,
  isBusy,
  onAssign,
}: PendingOrdersTableProps) {
  if (orders.length === 0) {
    return <p className={styles.empty}>No hay pedidos pendientes.</p>;
  }

  return (
    <div className={styles.tableWrapper}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Pedido</th>
            <th>Ventana</th>
            <th>Hora límite</th>
            <th>Queda</th>
            <th>Productos</th>
            <th>Avance</th>
            <th>Asignar a</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <PendingOrderRow
              key={order.id}
              order={order}
              freePickers={freePickers}
              now={now}
              isBusy={isBusy}
              onAssign={onAssign}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

type PendingOrderRowProps = Omit<PendingOrdersTableProps, 'orders'> & { order: PendingOrder };

function PendingOrderRow({ order, freePickers, now, isBusy, onAssign }: PendingOrderRowProps) {
  const [selectedPickerId, setSelectedPickerId] = useState('');
  const selectionIsFree = freePickers.some((picker) => String(picker.id) === selectedPickerId);

  // Si el picker elegido dejó de estar libre (lo asignó otra persona), se borra la elección. Si solo
  // se ocultara, reaparecería sola cuando el picker vuelva a estar libre. React permite actualizar
  // el estado durante el render cuando depende de props que cambiaron.
  if (selectedPickerId !== '' && !selectionIsFree) {
    setSelectedPickerId('');
  }

  return (
    <tr>
      <td>
        #{order.id} · {order.customerName}
        {order.pause && (
          <span className={styles.pauseInfo}>
            <span className={styles.pausedBadge}>
              Pausado · {PAUSE_REASON_LABELS[order.pause.reason]}
            </span>
            <span className={styles.pauseDetail}>
              por {order.pause.pausedByName}
              {order.pause.comment && ` · «${order.pause.comment}»`}
            </span>
          </span>
        )}
        {order.openShortages > 0 && (
          <span className={styles.shortageBadge}>
            {order.openShortages === 1 ? '1 faltante' : `${order.openShortages} faltantes`}
          </span>
        )}
      </td>
      <td>{formatWindow(order.windowStart)}</td>
      <td>{formatStoreTime(new Date(order.closingDeadline))}</td>
      <td>
        <Countdown closingDeadline={order.closingDeadline} now={now} />
      </td>
      <td>
        {order.productCount}
        {order.isLarge && <span className={styles.largeBadge}>Grande</span>}
      </td>
      <td>
        <ProgressBar done={order.pickedUnits} total={order.totalUnits} />
      </td>
      <td>
        <span className={styles.assignControls}>
          <select
            className={styles.select}
            value={selectedPickerId}
            onChange={(event) => setSelectedPickerId(event.target.value)}
            aria-label={`Picker para el pedido ${order.id}`}
            disabled={freePickers.length === 0}
          >
            <option value="">
              {freePickers.length === 0 ? 'Sin pickers libres' : 'Elegir picker'}
            </option>
            {freePickers.map((picker) => (
              <option key={picker.id} value={picker.id}>
                {picker.displayName}
              </option>
            ))}
          </select>
          <button
            className="button button-primary"
            type="button"
            disabled={isBusy || !selectionIsFree}
            onClick={() => onAssign(order, Number(selectedPickerId))}
          >
            Asignar
          </button>
        </span>
      </td>
    </tr>
  );
}
