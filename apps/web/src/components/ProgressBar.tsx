// Barra de avance de un pedido en unidades recogidas sobre el total.
import styles from './ProgressBar.module.css';

export function ProgressBar({ done, total }: { done: number; total: number }) {
  // Sin unidades por recoger (por ejemplo, el cliente omitió el único producto) no queda nada
  // pendiente: la barra se ve llena. Con max 0, el navegador la mostraría vacía.
  if (total === 0) {
    return (
      <span className={styles.progress}>
        <progress className={styles.bar} value={1} max={1} />
        <span className={styles.text}>Sin unidades</span>
      </span>
    );
  }
  return (
    <span className={styles.progress}>
      <progress className={styles.bar} value={done} max={total} />
      <span className={styles.text}>
        {done}/{total} u.
      </span>
    </span>
  );
}
