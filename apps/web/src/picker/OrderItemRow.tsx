// Un producto del pedido con sus botones para marcar unidades: quitar una, agregar una o todas.
// El marcado es por unidades, "3 de 5" (REQUISITOS 6). Si falta, se reporta desde aquí, se ve en
// qué va el caso (REQUISITOS 7.1) y, con la llamada autorizada, se registra la respuesta del
// cliente o que no contesta (REQUISITOS 7.4 y 7.5).
import {
  CALL_ATTEMPTS_LIMIT,
  OPEN_SHORTAGE_STATUSES,
  type PickerOrderItem,
} from '@pickflow/shared';
import { isItemResolved, isResolvedByDecision } from './orderProgress.ts';
import styles from './PickerPage.module.css';

type OrderItemRowProps = {
  item: PickerOrderItem;
  // Los botones se desactivan mientras se guarda un cambio del producto (así los cambios llegan a
  // la API de uno en uno y en orden) y mientras se cierra el pedido.
  isDisabled: boolean;
  onChangeQuantity: (item: PickerOrderItem, pickedQuantity: number) => void;
  onReportShortage: (item: PickerOrderItem) => void;
  onRecordCall: (item: PickerOrderItem) => void;
};

export function OrderItemRow({
  item,
  isDisabled,
  onChangeQuantity,
  onReportShortage,
  onRecordCall,
}: OrderItemRowProps) {
  const isResolved = isItemResolved(item);
  // Lo que se decidió ya no se cambia marcando unidades; la API también lo rechaza.
  const isDecided = isResolvedByDecision(item);
  const hasOpenShortage =
    item.shortage !== null && OPEN_SHORTAGE_STATUSES.includes(item.shortage.status);
  const shortageMessage = describeShortage(item);

  return (
    <li className={isResolved ? `${styles.item} ${styles.itemComplete}` : styles.item}>
      <div className={styles.itemInfo}>
        <span className={styles.itemName}>{item.productName}</span>
        <span className={styles.itemCode}>{item.productCode}</span>
        {item.addedByCustomer && (
          <span className={styles.itemOrigin}>
            {item.addedByCustomer.response === 'substitute'
              ? `Sustituye a ${item.addedByCustomer.originalProductName}`
              : `Agregado por el cliente al llamarlo por ${item.addedByCustomer.originalProductName}`}
          </span>
        )}
      </div>

      <div className={styles.itemControls}>
        <button
          className={`button ${styles.stepButton}`}
          type="button"
          aria-label={`Quitar una unidad de ${item.productName}`}
          disabled={isDisabled || isDecided || item.pickedQuantity === 0}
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
          disabled={isDisabled || isResolved}
          onClick={() => onChangeQuantity(item, item.pickedQuantity + 1)}
        >
          +
        </button>
        <button
          className="button"
          type="button"
          aria-label={`Marcar todas las unidades de ${item.productName}`}
          disabled={isDisabled || isResolved}
          onClick={() => onChangeQuantity(item, item.quantity)}
        >
          Todas
        </button>
      </div>

      {(shortageMessage || !isResolved) && (
        <div className={styles.shortageRow}>
          <span
            className={
              item.shortage?.status === 'found' ? styles.shortageFound : styles.shortageStatus
            }
            role="status"
          >
            {shortageMessage}
          </span>
          {item.shortage?.status === 'customer_call' && (
            <button
              className="button button-primary"
              type="button"
              aria-label={`Registrar la llamada al cliente por ${item.productName}`}
              disabled={isDisabled}
              onClick={() => onRecordCall(item)}
            >
              Registrar llamada
            </button>
          )}
          {!isResolved && !hasOpenShortage && (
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

/** Mensaje sobre el faltante del producto, o null si no hay nada que mostrar. */
function describeShortage(item: PickerOrderItem): string | null {
  const { shortage } = item;
  if (!shortage) {
    return null;
  }
  switch (shortage.status) {
    case 'warehouse_search':
      return 'Faltante: el almacenero lo está buscando…';
    case 'found':
      // Deja de mostrarse cuando el picker ya marcó todas las unidades, o si las encontró él mismo:
      // no hay nada que esperar del almacén.
      return item.pickedQuantity === item.quantity || shortage.foundByPicker
        ? null
        : 'Encontrado en el almacén: el almacenero te lo entrega.';
    case 'expert_review':
      return 'No se encontró en el almacén: lo evalúa el experto.';
    case 'customer_call':
      return shortage.callAttempts === 0
        ? 'El experto autorizó llamar al cliente.'
        : `El cliente no contestó (${shortage.callAttempts} de ${CALL_ATTEMPTS_LIMIT} intentos): vuelve a llamarlo.`;
    case 'no_answer':
      return `El cliente no contestó ${CALL_ATTEMPTS_LIMIT} veces: el experto decide si omitirlo o seguir esperando.`;
    case 'customer_decided':
      return describeCustomerDecision(item);
    case 'expert_omitted':
      return item.pickedQuantity > 0
        ? 'El experto autorizó omitirlo: devuelve al estante las unidades recogidas.'
        : 'El experto autorizó omitir el producto.';
    case 'order_cancelled':
      return null;
  }
}

/** Qué decidió el cliente y qué hace el picker con lo que ya recogió (REQUISITOS 7.4). */
function describeCustomerDecision(item: PickerOrderItem): string | null {
  const picked = `${item.pickedQuantity} de ${item.quantity}`;
  switch (item.shortage?.customerResponse) {
    case 'accept_available':
      return `El cliente acepta ${picked}.`;
    case 'omit':
      return item.pickedQuantity > 0
        ? 'El cliente omitió el producto: devuelve al estante las unidades recogidas.'
        : 'El cliente omitió el producto.';
    case 'substitute':
      return item.pickedQuantity > 0
        ? `Se entregan ${picked} y el sustituto que eligió el cliente.`
        : 'Se entrega el sustituto que eligió el cliente.';
    case 'add_product':
      return `El cliente acepta ${picked} y agregó otro producto.`;
    default:
      return null;
  }
}
