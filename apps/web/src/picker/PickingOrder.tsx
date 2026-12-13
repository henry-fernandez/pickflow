// Pedido en armado: productos agrupados por sección en el orden de recorrido de la tienda
// (REQUISITOS 6), con el reporte de faltantes (REQUISITOS 7.1) y la llamada al cliente (REQUISITOS
// 7.4) en cada producto. Abajo, al alcance del pulgar, el marcado por código y los botones para
// pausar (REQUISITOS 6.2) y cerrar.
import type {
  CustomerResponse,
  NewProductInput,
  PauseReason,
  PickerOrder,
  PickerOrderItem,
  ShortageReason,
} from '@pickflow/shared';
import { useState } from 'react';
import { PauseOrderDialog } from '../components/PauseOrderDialog.tsx';
import { CustomerCallDialog } from './CustomerCallDialog.tsx';
import { countPendingUnits, countUnits } from './orderProgress.ts';
import { OrderItemRow } from './OrderItemRow.tsx';
import { ProductCodeForm } from './ProductCodeForm.tsx';
import { ReportShortageDialog } from './ReportShortageDialog.tsx';
import styles from './PickerPage.module.css';

type PickingOrderProps = {
  order: PickerOrder;
  savingItemIds: ReadonlySet<number>;
  isBusy: boolean;
  onChangeQuantity: (item: PickerOrderItem, pickedQuantity: number) => void;
  onPause: (reason: PauseReason, comment: string) => void;
  onReportShortage: (item: PickerOrderItem, reason: ShortageReason) => void;
  onRecordCall: (
    item: PickerOrderItem,
    response: CustomerResponse,
    newProduct: NewProductInput | null,
    shownPickedQuantity: number,
  ) => Promise<string | null>;
  onNoAnswer: (item: PickerOrderItem) => Promise<string | null>;
  onClose: () => void;
};

export function PickingOrder({
  order,
  savingItemIds,
  isBusy,
  onChangeQuantity,
  onPause,
  onReportShortage,
  onRecordCall,
  onNoAnswer,
  onClose,
}: PickingOrderProps) {
  const [isPauseDialogOpen, setIsPauseDialogOpen] = useState(false);
  const [shortageItem, setShortageItem] = useState<PickerOrderItem | null>(null);
  // El diálogo se abre para un faltante, no para el producto: si ese caso ya no espera la llamada
  // (por ejemplo, otra pestaña la registró), el diálogo se cierra solo, y un caso posterior del
  // mismo producto no lo vuelve a abrir sin que el picker lo pida.
  const [callShortageId, setCallShortageId] = useState<number | null>(null);
  const callItem = order.sections
    .flatMap((section) => section.items)
    .find(
      (item) => item.shortage?.id === callShortageId && item.shortage.status === 'customer_call',
    );
  // No cuentan los productos sobre los que el cliente ya decidió (REQUISITOS 7.4).
  const missingUnits = countPendingUnits(order);
  // Con un cambio todavía guardándose no se cierra: la API debe tener primero todas las unidades.
  const canClose = missingUnits === 0 && savingItemIds.size === 0 && !isBusy;
  // Igual que al cerrar: no se pausa con una marca todavía guardándose, para que el avance que
  // queda en el historial sea el real.
  const canPause = savingItemIds.size === 0 && !isBusy;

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
                  onReportShortage={setShortageItem}
                  onRecordCall={() => setCallShortageId(item.shortage?.id ?? null)}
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
            className={`button ${styles.actionButton} ${styles.pauseButton}`}
            type="button"
            onClick={() => setIsPauseDialogOpen(true)}
            disabled={!canPause}
          >
            Pausar
          </button>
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

      {shortageItem && (
        <ReportShortageDialog
          item={shortageItem}
          onCancel={() => setShortageItem(null)}
          onReport={(reason) => {
            setShortageItem(null);
            onReportShortage(shortageItem, reason);
          }}
        />
      )}

      {callItem && (
        <CustomerCallDialog
          order={order}
          item={callItem}
          onCancel={() => setCallShortageId(null)}
          onRecord={async (response, newProduct, shownPickedQuantity) => {
            // El diálogo sigue abierto hasta que la respuesta se guarda: si la API la rechaza (por
            // ejemplo, un código mal escrito), el picker corrige el dato sin volver a empezar.
            const error = await onRecordCall(callItem, response, newProduct, shownPickedQuantity);
            if (error === null) {
              setCallShortageId(null);
            }
            return error;
          }}
          onNoAnswer={async () => {
            // Con el intento guardado, el picker vuelve a la lista: llamará otra vez más tarde.
            const error = await onNoAnswer(callItem);
            if (error === null) {
              setCallShortageId(null);
            }
            return error;
          }}
        />
      )}

      {isPauseDialogOpen && (
        <PauseOrderDialog
          orderId={order.id}
          description="Lo recogido se conserva y quedas libre para otro pedido. El asignador lo reasignará después."
          notice="Si llevas productos congelados, cuida que no pierdan la cadena de frío durante la pausa."
          onCancel={() => setIsPauseDialogOpen(false)}
          onPause={(reason, comment) => {
            setIsPauseDialogOpen(false);
            onPause(reason, comment);
          }}
        />
      )}
    </>
  );
}

function describeMissingUnits(missingUnits: number): string {
  if (missingUnits === 0) {
    return 'Todo recogido';
  }
  return missingUnits === 1 ? 'Falta 1 unidad' : `Faltan ${missingUnits} unidades`;
}
