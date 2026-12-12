// Diálogo para registrar la llamada al cliente por un faltante (REQUISITOS 7.4). Muestra a quién
// llamar y qué informarle; el picker elige lo que respondió el cliente y, si pidió un sustituto u
// otro producto, ingresa su código y cantidad. La llamada en sí ocurre fuera de la app.
import {
  CUSTOMER_RESPONSE_LABELS,
  CUSTOMER_RESPONSES,
  NEW_PRODUCT_MAX_QUANTITY,
  RESPONSES_WITH_NEW_PRODUCT,
  type CustomerResponse,
  type NewProductInput,
  type PickerOrder,
  type PickerOrderItem,
} from '@pickflow/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import styles from '../components/Dialog.module.css';

type CustomerCallDialogProps = {
  order: PickerOrder;
  item: PickerOrderItem;
  onRecord: (response: CustomerResponse, newProduct: NewProductInput | null) => void;
  onCancel: () => void;
};

export function CustomerCallDialog({ order, item, onRecord, onCancel }: CustomerCallDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [response, setResponse] = useState<CustomerResponse | null>(null);
  const [productCode, setProductCode] = useState('');
  const [quantity, setQuantity] = useState('1');
  const needsNewProduct = response !== null && RESPONSES_WITH_NEW_PRODUCT.includes(response);
  const newProduct = needsNewProduct ? readNewProduct(productCode, quantity) : null;
  const canRecord = response !== null && (!needsNewProduct || newProduct !== null);

  // showModal abre el diálogo por encima de la página; solo existe en el elemento ya montado.
  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (response && canRecord) {
      onRecord(response, newProduct);
    }
  }

  return (
    <dialog ref={dialogRef} className={styles.dialog} onCancel={onCancel}>
      <form onSubmit={handleSubmit}>
        <h2 className={styles.title}>Llamar al cliente</h2>
        <p className={styles.description}>
          Llama a {order.customerName} al{' '}
          <a href={`tel:${order.customerPhone}`}>{order.customerPhone}</a> y cuéntale que{' '}
          {describeShortage(item)}.
        </p>

        <fieldset className={styles.reasonList}>
          <legend>¿Qué respondió el cliente?</legend>
          {CUSTOMER_RESPONSES.map((option) => (
            <label key={option} className={styles.reasonOption}>
              <input
                type="radio"
                name="response"
                value={option}
                checked={response === option}
                onChange={() => setResponse(option)}
              />
              {CUSTOMER_RESPONSE_LABELS[option]}
            </label>
          ))}
        </fieldset>

        {needsNewProduct && (
          <div className={styles.fieldRow}>
            <label className={styles.commentLabel}>
              Código del producto nuevo
              <input
                className={styles.commentInput}
                value={productCode}
                onChange={(event) => setProductCode(event.target.value)}
                autoComplete="off"
              />
            </label>
            <label className={styles.commentLabel}>
              Cantidad
              <input
                className={styles.commentInput}
                type="number"
                inputMode="numeric"
                min={1}
                max={NEW_PRODUCT_MAX_QUANTITY}
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
              />
            </label>
          </div>
        )}

        {response === 'cancel_order' && (
          <p className={styles.notice}>
            Se cancela todo el pedido #{order.id} y quedas libre. Devuelve al estante lo que
            recogiste.
          </p>
        )}

        <div className={styles.actions}>
          <button className={`button ${styles.actionButton}`} type="button" onClick={onCancel}>
            Volver
          </button>
          <button
            className={`button button-primary ${styles.actionButton}`}
            type="submit"
            disabled={!canRecord}
          >
            Registrar
          </button>
        </div>
      </form>
    </dialog>
  );
}

/**
 * Producto nuevo con los datos del formulario, o null si están incompletos. Que el código exista en
 * el catálogo y no esté ya en el pedido lo revisa la API.
 */
function readNewProduct(productCode: string, quantity: string): NewProductInput | null {
  const code = productCode.trim();
  const amount = Number(quantity);
  const isValidAmount =
    Number.isInteger(amount) && amount >= 1 && amount <= NEW_PRODUCT_MAX_QUANTITY;
  return code !== '' && isValidAmount ? { productCode: code, quantity: amount } : null;
}

/** Qué le informa el picker al cliente: por ejemplo, «solo había 3 de las 5 unidades». */
function describeShortage(item: PickerOrderItem): string {
  return item.pickedQuantity === 0
    ? `no hay ${item.productName}`
    : `de ${item.productName} solo hay ${item.pickedQuantity} de ${item.quantity} unidades`;
}
