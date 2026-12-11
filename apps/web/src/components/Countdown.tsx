// Cuenta regresiva hasta la hora límite de cierre (REQUISITOS 6). Si el pedido ya se cerró,
// muestra la hora de cierre; si la hora límite pasó, lo marca como quemado (REQUISITOS 4).
import { formatStoreTime, isBurned } from '@pickflow/shared';
import { formatTimeRemaining } from '../time.ts';
import styles from './Countdown.module.css';

// En el último cuarto de hora la cuenta se resalta para llamar la atención.
const WARNING_THRESHOLD_MS = 15 * 60_000;

type CountdownProps = {
  closingDeadline: string;
  closedAt?: string | null;
  now: Date;
};

export function Countdown({ closingDeadline, closedAt = null, now }: CountdownProps) {
  const deadline = new Date(closingDeadline);
  const closedDate = closedAt ? new Date(closedAt) : null;
  const burned = isBurned(deadline, closedDate, now);

  if (closedDate) {
    return (
      <span className={burned ? styles.burned : styles.onTime}>
        Cerrado {formatStoreTime(closedDate)}
        {burned ? ' · quemado' : ' · a tiempo'}
      </span>
    );
  }

  const remaining = formatTimeRemaining(closingDeadline, now);
  if (remaining === null) {
    return <span className={styles.burned}>Quemado</span>;
  }

  const isNearDeadline = deadline.getTime() - now.getTime() < WARNING_THRESHOLD_MS;
  return <span className={isNearDeadline ? styles.warning : styles.normal}>{remaining}</span>;
}
