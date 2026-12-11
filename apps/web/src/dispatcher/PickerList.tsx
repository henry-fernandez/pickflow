// Lista de pickers: quién está libre y, para los ocupados, el avance de su pedido (REQUISITOS 5).
import { ORDER_STATUS_LABELS, type PickerSummary } from '@pickflow/shared';
import { ProgressBar } from '../components/ProgressBar.tsx';
import styles from './DispatcherPage.module.css';

export function PickerList({ pickers }: { pickers: PickerSummary[] }) {
  return (
    <ul className={styles.pickerList}>
      {pickers.map((picker) => (
        <li key={picker.id} className={styles.pickerItem}>
          <span className={styles.pickerName}>{picker.displayName}</span>
          {picker.activeOrder ? (
            <>
              <span className={styles.muted}>
                Pedido #{picker.activeOrder.id} · {ORDER_STATUS_LABELS[picker.activeOrder.status]}
              </span>
              <ProgressBar
                done={picker.activeOrder.pickedUnits}
                total={picker.activeOrder.totalUnits}
              />
            </>
          ) : (
            <span className={styles.freeBadge}>Libre</span>
          )}
        </li>
      ))}
    </ul>
  );
}
