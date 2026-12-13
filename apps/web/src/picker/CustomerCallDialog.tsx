// Diálogo para registrar la llamada al cliente por un faltante (REQUISITOS 7.4). Muestra a quién
// llamar y qué informarle; el picker elige lo que respondió el cliente y, si pidió un sustituto u
// otro producto, ingresa su código y cantidad. Si el cliente no contesta, lo registra como un
// intento (REQUISITOS 7.5). La llamada en sí ocurre fuera de la app.
import {
  CALL_ATTEMPTS_LIMIT,
  CUSTOMER_RESPONSE_LABELS,
  CUSTOMER_RESPONSES,
  NEW_PRODUCT_MAX_QUANTITY,
  RESPONSES_WITH_NEW_PRODUCT,
  type CustomerResponse,
  type NewProductInput,
  type PickerOrder,
  type PickerOrderItem,
} from '@pickflow/shared';
import { useEffect, useRef, useState, type FormEvent, type SyntheticEvent } from 'react';
import styles from '../components/Dialog.module.css';

type CustomerCallDialogProps = {
  order: PickerOrder;
  item: PickerOrderItem;
  /**
   * Guarda la respuesta junto con las unidades que se le informaron al cliente; devuelve el error
   * de la API, o null si se guardó.
   */
  onRecord: (
    response: CustomerResponse,
    newProduct: NewProductInput | null,
    shownPickedQuantity: number,
  ) => Promise<string | null>;
  /** Registra una llamada sin respuesta; devuelve el error de la API, o null si se guardó. */
  onNoAnswer: () => Promise<string | null>;
  onCancel: () => void;
};

export function CustomerCallDialog({
  order,
  item,
  onRecord,
  onNoAnswer,
  onCancel,
}: CustomerCallDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [response, setResponse] = useState<CustomerResponse | null>(null);
  const [productCode, setProductCode] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Las unidades que se le informan al cliente quedan fijas al abrir el diálogo. Si el pedido se
  // recarga con otra cantidad, el picker debe informarle la nueva y volver a elegir la respuesta:
  // el cliente decide sobre lo que oyó (REQUISITOS 7.4).
  const [informedQuantity, setInformedQuantity] = useState(item.pickedQuantity);
  const hasQuantityChanged = item.pickedQuantity !== informedQuantity;
  const needsNewProduct = response !== null && RESPONSES_WITH_NEW_PRODUCT.includes(response);
  const newProduct = needsNewProduct ? readNewProduct(productCode, quantity) : null;
  const canRecord =
    response !== null &&
    (!needsNewProduct || newProduct !== null) &&
    !hasQuantityChanged &&
    !isSaving;

  // showModal abre el diálogo por encima de la página; solo existe en el elemento ya montado.
  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  // Si la API rechaza lo registrado, el diálogo sigue abierto con lo elegido y muestra el motivo.
  async function save(action: () => Promise<string | null>) {
    setError(null);
    setIsSaving(true);
    setError(await action());
    setIsSaving(false);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (response && canRecord) {
      void save(() => onRecord(response, newProduct, informedQuantity));
    }
  }

  // Mientras se guarda, nada cambia en el diálogo: así muestra la respuesta que se está registrando.
  function handleEscape(event: SyntheticEvent) {
    if (isSaving) {
      event.preventDefault();
      return;
    }
    onCancel();
  }

  function handleQuantityInformed() {
    setInformedQuantity(item.pickedQuantity);
    setResponse(null);
    setError(null);
  }

  return (
    <dialog ref={dialogRef} className={styles.dialog} onCancel={handleEscape}>
      <form onSubmit={handleSubmit}>
        <h2 className={styles.title}>Llamar al cliente</h2>
        <p className={styles.description}>
          Llama a {order.customerName} al{' '}
          <a href={`tel:${order.customerPhone}`}>{order.customerPhone}</a> y cuéntale que{' '}
          {describeShortage(item.productName, informedQuantity, item.quantity)}.
        </p>

        {hasQuantityChanged && (
          <div className={styles.notice} role="alert">
            <p>
              Las unidades recogidas cambiaron: ahora{' '}
              {describeShortage(item.productName, item.pickedQuantity, item.quantity)}. Infórmale al
              cliente la cantidad nueva y vuelve a elegir su respuesta.
            </p>
            <button
              className="button"
              type="button"
              onClick={handleQuantityInformed}
              disabled={isSaving}
            >
              Ya le informé
            </button>
          </div>
        )}

        <NoAnswerAttempt
          callAttempts={item.shortage?.callAttempts ?? 0}
          isDisabled={isSaving}
          onNoAnswer={() => void save(onNoAnswer)}
        />

        <fieldset className={styles.reasonList} disabled={isSaving}>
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
                disabled={isSaving}
                value={productCode}
                onChange={(event) => setProductCode(event.target.value)}
                autoComplete="off"
              />
            </label>
            <label className={styles.commentLabel}>
              Cantidad
              <input
                className={styles.commentInput}
                disabled={isSaving}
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

        {/* Si las unidades cambiaron, el aviso de arriba ya explica el rechazo de la API. */}
        {error && !hasQuantityChanged && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        <div className={styles.actions}>
          <button
            className={`button ${styles.actionButton}`}
            type="button"
            onClick={onCancel}
            disabled={isSaving}
          >
            Volver
          </button>
          <button
            className={`button button-primary ${styles.actionButton}`}
            type="submit"
            disabled={!canRecord}
          >
            {isSaving ? 'Registrando…' : 'Registrar'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

type NoAnswerAttemptProps = {
  callAttempts: number;
  isDisabled: boolean;
  onNoAnswer: () => void;
};

/**
 * Registro de una llamada sin respuesta (REQUISITOS 7.5). Avisa antes del último intento que, si
 * tampoco contesta, el caso vuelve al experto: nada se sustituye ni se omite sin el cliente.
 */
function NoAnswerAttempt({ callAttempts, isDisabled, onNoAnswer }: NoAnswerAttemptProps) {
  const attempt = callAttempts + 1;
  const isLastAttempt = attempt === CALL_ATTEMPTS_LIMIT;
  return (
    <div className={styles.noAnswer}>
      <p>
        ¿No contesta? Registra el intento {attempt} de {CALL_ATTEMPTS_LIMIT}.
        {isLastAttempt && ' Es el último: el caso vuelve al experto.'}
      </p>
      <button className="button" type="button" disabled={isDisabled} onClick={onNoAnswer}>
        No contesta
      </button>
    </div>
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

/** Qué le informa el picker al cliente: por ejemplo, «solo hay 3 de 5 unidades». */
function describeShortage(productName: string, pickedQuantity: number, quantity: number): string {
  return pickedQuantity === 0
    ? `no hay ${productName}`
    : `de ${productName} solo hay ${pickedQuantity} de ${quantity} unidades`;
}
