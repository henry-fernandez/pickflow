// Pedido en armado: productos agrupados por sección en el orden de recorrido de la tienda
// (REQUISITOS 6). Abajo, al alcance del pulgar, el marcado por código y el botón para cerrar.
import type { PickerOrder, PickerOrderItem } from '@pickflow/shared';
import { countOrderUnits, countUnits } from './orderProgress.ts';
import { OrderItemRow } from './OrderItemRow.tsx';
import { ProductCodeForm } from './ProductCodeForm.tsx';
import styles from './PickerPage.module.css';

type PickingOrderProps = {
  order: PickerOrder;
  savingItemIds: ReadonlySet<number>;
  isBusy: boolean;
  onChangeQuantity: (item: PickerOrderItem, pickedQuantity: number) => void;
  onClose: () => void;
};

export function PickingOrder({
  order,
  savingItemIds,
  isBusy,
  onChangeQuantity,
  onClose,
}: PickingOrderProps) {
  const units = countOrderUnits(order);
  const missingUnits = units.total - units.picked;
  // Con un cambio todavía guardándose no se cierra: la API debe tener primero todas las unidades.
  const canClose = missingUnits === 0 && savingItemIds.size === 0 && !isBusy;

  return (
    <>
      {/* Las secciones llegan de la API ya ordenadas por recorrido de la tienda. */}
      {order.sections.map((section) => {
        const sectionUnits = countUnits(section.items);
        return (
          <section key={section.name} className={styles.section}>
            <h2 className={styles.sectionTitle}>
              {section.name}
              <span className={styles.muted}>
                {sectionUnits.picked}/{sectionUnits.total} u.
              </span>
            </h2>
            <ul className={styles.itemList}>
              {section.items.map((item) => (
                <OrderItemRow
                  key={item.id}
                  item={item}
                  isDisabled={isBusy || savingItemIds.has(item.id)}
                  onChangeQuantity={onChangeQuantity}
                />
              ))}
            </ul>
          </section>
        );
      })}

      <div className={styles.actionBar}>
        <ProductCodeForm
          order={order}
          savingItemIds={savingItemIds}
          isDisabled={isBusy}
          onChangeQuantity={onChangeQuantity}
        />
        <div className={styles.actionRow}>
          <span className={styles.actionHint}>{describeMissingUnits(missingUnits)}</span>
          <button
            className={`button button-primary ${styles.actionButton}`}
            type="button"
            onClick={onClose}
            disabled={!canClose}
          >
            Cerrar pedido
          </button>
        </div>
      </div>
    </>
  );
}

function describeMissingUnits(missingUnits: number): string {
  if (missingUnits === 0) {
    return 'Todo recogido';
  }
  return missingUnits === 1 ? 'Falta 1 unidad' : `Faltan ${missingUnits} unidades`;
}
