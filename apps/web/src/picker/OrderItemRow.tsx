// Un producto del pedido con sus botones para marcar unidades: quitar una, agregar una o todas.
// El marcado es por unidades, "3 de 5" (REQUISITOS 6). Si falta, se reporta desde aquí y se ve en
// qué va el caso (REQUISITOS 7.1).
import { OPEN_SHORTAGE_STATUSES, type PickerOrderItem } from '@pickflow/shared';
import styles from './PickerPage.module.css';

const SHORTAGE_MESSAGES = {
  warehouse_search: 'Faltante: el almacenero lo está buscando…',
  found: 'Encontrado en el almacén: el almacenero te lo entrega.',
  expert_review: 'No se encontró en el almacén: lo evalúa el experto.',
  customer_call: 'El experto autorizó llamar al cliente.',
} as const;

type OrderItemRowProps = {
  item: PickerOrderItem;
  // Los botones se desactivan mientras se guarda un cambio del producto (así los cambios llegan a
  // la API de uno en uno y en orden) y mientras se cierra el pedido.
  isDisabled: boolean;
  onChangeQuantity: (item: PickerOrderItem, pickedQuantity: number) => void;
  onReportShortage: (item: PickerOrderItem) => void;
};

export function OrderItemRow({
  item,
  isDisabled,
  onChangeQuantity,
  onReportShortage,
}: OrderItemRowProps) {
  const isComplete = item.pickedQuantity === item.quantity;
  const hasOpenShortage =
    item.shortage !== null && OPEN_SHORTAGE_STATUSES.includes(item.shortage.status);
  // Un caso encontrado deja de mostrarse cuando el picker ya marcó todas las unidades, o si las
  // encontró él mismo: no hay nada que esperar del almacén.
  const isSettled =
    item.shortage?.status === 'found' && (isComplete || item.shortage.foundByPicker);
  const shortageMessage =
    item.shortage && !isSettled ? SHORTAGE_MESSAGES[item.shortage.status] : null;

  return (
    <li className={isComplete ? `${styles.item} ${styles.itemComplete}` : styles.item}>
      <div className={styles.itemInfo}>
        <span className={styles.itemName}>{item.productName}</span>
        <span className={styles.itemCode}>{item.productCode}</span>
      </div>

      <div className={styles.itemControls}>
        <button
          className={`button ${styles.stepButton}`}
          type="button"
          aria-label={`Quitar una unidad de ${item.productName}`}
          disabled={isDisabled || item.pickedQuantity === 0}
          onClick={() => onChangeQuantity(item, item.pickedQuantity - 1)}
        >
          −
        </button>
        <span className={styles.itemCount}>
          {item.pickedQuantity} de {item.quantity}
        </span>
        <button
          className={`button ${styles.stepButton}`}
          type="button"
          aria-label={`Agregar una unidad de ${item.productName}`}
          disabled={isDisabled || isComplete}
          onClick={() => onChangeQuantity(item, item.pickedQuantity + 1)}
        >
          +
        </button>
        <button
          className="button"
          type="button"
          aria-label={`Marcar todas las unidades de ${item.productName}`}
          disabled={isDisabled || isComplete}
          onClick={() => onChangeQuantity(item, item.quantity)}
        >
          Todas
        </button>
      </div>

      {(shortageMessage || !isComplete) && (
        <div className={styles.shortageRow}>
          <span
            className={
              item.shortage?.status === 'found' ? styles.shortageFound : styles.shortageStatus
            }
            role="status"
          >
            {shortageMessage}
          </span>
          {!isComplete && !hasOpenShortage && (
            <button
              className="button"
              type="button"
              aria-label={`Reportar faltante de ${item.productName}`}
              disabled={isDisabled}
              onClick={() => onReportShortage(item)}
            >
              Faltante
            </button>
          )}
        </div>
      )}
    </li>
  );
}
