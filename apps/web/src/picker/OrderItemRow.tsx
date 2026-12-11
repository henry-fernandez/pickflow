// Un producto del pedido con sus botones para marcar unidades: quitar una, agregar una o todas.
// El marcado es por unidades, "3 de 5" (REQUISITOS 6).
import type { PickerOrderItem } from '@pickflow/shared';
import styles from './PickerPage.module.css';

type OrderItemRowProps = {
  item: PickerOrderItem;
  // Los botones se desactivan mientras se guarda un cambio del producto (así los cambios llegan a
  // la API de uno en uno y en orden) y mientras se cierra el pedido.
  isDisabled: boolean;
  onChangeQuantity: (item: PickerOrderItem, pickedQuantity: number) => void;
};

export function OrderItemRow({ item, isDisabled, onChangeQuantity }: OrderItemRowProps) {
  const isComplete = item.pickedQuantity === item.quantity;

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
    </li>
  );
}
