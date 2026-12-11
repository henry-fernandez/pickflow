// Barra de avance de un pedido en unidades recogidas sobre el total.
import styles from './ProgressBar.module.css';

export function ProgressBar({ done, total }: { done: number; total: number }) {
  return (
    <span className={styles.progress}>
      <progress className={styles.bar} value={done} max={total} />
      <span className={styles.text}>
        {done}/{total} u.
      </span>
    </span>
  );
}
