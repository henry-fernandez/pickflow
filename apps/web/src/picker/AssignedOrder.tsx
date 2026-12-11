// Pedido recién asignado: el picker lo revisa y lo confirma para empezar a armarlo (REQUISITOS 6).
import { formatStoreTime, isLargeOrder, type PickerOrder } from '@pickflow/shared';
import { countOrderUnits } from './orderProgress.ts';
import styles from './PickerPage.module.css';

type AssignedOrderProps = {
  order: PickerOrder;
  isBusy: boolean;
  onConfirm: () => void;
};

export function AssignedOrder({ order, isBusy, onConfirm }: AssignedOrderProps) {
  const productCount = order.sections.reduce((count, section) => count + section.items.length, 0);
  const units = countOrderUnits(order);

  return (
    <>
      <section className={styles.card}>
        <h1 className={styles.cardTitle}>Tienes un pedido nuevo</h1>
        <p>
          {productCount} productos · {units.total} unidades
          {isLargeOrder(productCount) && <span className={styles.largeBadge}>Grande</span>}
        </p>
        <p className={styles.muted}>
          Hora límite de cierre: {formatStoreTime(new Date(order.closingDeadline))}
        </p>
      </section>

      {/* La acción principal va abajo, al alcance del pulgar (REQUISITOS 9). */}
      <div className={styles.actionBar}>
        <button
          className={`button button-primary ${styles.actionButton}`}
          type="button"
          onClick={onConfirm}
          disabled={isBusy}
        >
          Confirmar pedido
        </button>
      </div>
    </>
  );
}
