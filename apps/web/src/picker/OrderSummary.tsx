// Encabezado del pedido del picker: número, cliente, ventana, cuenta regresiva y avance.
// La cuenta regresiva se ve en todo momento mientras se arma el pedido (REQUISITOS 6).
import type { PickerOrder } from '@pickflow/shared';
import { Countdown } from '../components/Countdown.tsx';
import { ProgressBar } from '../components/ProgressBar.tsx';
import { formatWindow } from '../time.ts';
import { countOrderUnits } from './orderProgress.ts';
import styles from './PickerPage.module.css';

export function OrderSummary({ order, now }: { order: PickerOrder; now: Date }) {
  const units = countOrderUnits(order);

  return (
    <div className={styles.summary}>
      <div className={styles.summaryRow}>
        <span className={styles.summaryTitle}>
          Pedido #{order.id} · {order.customerName}
        </span>
        <span className={styles.summaryCountdown}>
          <Countdown closingDeadline={order.closingDeadline} now={now} />
        </span>
      </div>
      <div className={styles.summaryRow}>
        <span className={styles.muted}>Ventana {formatWindow(order.windowStart)}</span>
        <ProgressBar done={units.picked} total={units.total} />
      </div>
    </div>
  );
}
