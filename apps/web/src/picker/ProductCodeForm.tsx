// Marcado por código: el picker ingresa a mano el código del producto y se suma una unidad
// (REQUISITOS 6). El escaneo con la cámara llega en la etapa 3 (REQUISITOS 10).
import type { PickerOrder, PickerOrderItem } from '@pickflow/shared';
import { useState, type FormEvent } from 'react';
import { findItemByCode, isItemResolved } from './orderProgress.ts';
import styles from './PickerPage.module.css';

type ProductCodeFormProps = {
  order: PickerOrder;
  savingItemIds: ReadonlySet<number>;
  /** Mientras se cierra el pedido no se aceptan marcas. */
  isDisabled: boolean;
  onChangeQuantity: (item: PickerOrderItem, pickedQuantity: number) => void;
};

export function ProductCodeForm({
  order,
  savingItemIds,
  isDisabled,
  onChangeQuantity,
}: ProductCodeFormProps) {
  const [productCode, setProductCode] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [lastMarkedItemId, setLastMarkedItemId] = useState<number | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProblem(null);
    setLastMarkedItemId(null);
    const code = productCode.trim();
    if (code === '') {
      return;
    }

    const item = findItemByCode(order, code);
    if (!item) {
      setProblem(`El código ${code} no está en este pedido`);
      return;
    }
    if (item.pickedQuantity === item.quantity) {
      setProblem(`Ya tienes todas las unidades de ${item.productName}`);
      return;
    }
    // Igual que en su fila: sobre un producto decidido por el cliente no se marcan más unidades.
    if (isItemResolved(item)) {
      setProblem(`El cliente ya decidió sobre ${item.productName}`);
      return;
    }
    if (savingItemIds.has(item.id)) {
      setProblem(`Espera: se está guardando ${item.productName}`);
      return;
    }

    onChangeQuantity(item, item.pickedQuantity + 1);
    setLastMarkedItemId(item.id);
    setProductCode('');
  }

  // Se muestra la cantidad actual del producto marcado, no la que se envió: si el guardado falla y
  // la cantidad vuelve a la anterior, aquí también se ve la anterior (REQUISITOS 9).
  const lastMarkedItem = order.sections
    .flatMap((section) => section.items)
    .find((item) => item.id === lastMarkedItemId);
  const feedback = lastMarkedItem
    ? `${lastMarkedItem.productName}: ${lastMarkedItem.pickedQuantity} de ${lastMarkedItem.quantity}`
    : problem;

  return (
    <form className={styles.codeForm} onSubmit={handleSubmit}>
      {feedback && (
        <p className={styles.codeFeedback} role="status">
          {feedback}
        </p>
      )}
      <div className={styles.codeRow}>
        {/* Los códigos de barras y los códigos internos son numéricos: se abre el teclado numérico. */}
        <input
          className={styles.codeInput}
          value={productCode}
          onChange={(event) => setProductCode(event.target.value)}
          inputMode="numeric"
          autoComplete="off"
          placeholder="Código del producto"
          aria-label="Código del producto"
        />
        <button className="button" type="submit" disabled={isDisabled}>
          Marcar
        </button>
      </div>
    </form>
  );
}
