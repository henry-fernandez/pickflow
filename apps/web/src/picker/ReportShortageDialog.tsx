// Diálogo para reportar un faltante (REQUISITOS 7.1). La cantidad pedida, lo ya marcado y el stock
// del sistema los completa la API; el picker solo dice por qué falta el producto.
import {
  SHORTAGE_REASON_LABELS,
  SHORTAGE_REASONS,
  type PickerOrderItem,
  type ShortageReason,
} from '@pickflow/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import styles from '../components/Dialog.module.css';

type ReportShortageDialogProps = {
  item: PickerOrderItem;
  onReport: (reason: ShortageReason) => void;
  onCancel: () => void;
};

export function ReportShortageDialog({ item, onReport, onCancel }: ReportShortageDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState<ShortageReason | null>(null);
  const missingUnits = item.quantity - item.pickedQuantity;

  // showModal abre el diálogo por encima de la página; solo existe en el elemento ya montado.
  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (reason) {
      onReport(reason);
    }
  }

  return (
    <dialog ref={dialogRef} className={styles.dialog} onCancel={onCancel}>
      <form onSubmit={handleSubmit}>
        <h2 className={styles.title}>Reportar faltante</h2>
        <p className={styles.description}>
          {item.productName}: marcaste {item.pickedQuantity} de {item.quantity}, faltan{' '}
          {missingUnits}. Si encontraste más, márcalas antes de reportar. El almacenero lo buscará.
        </p>

        <fieldset className={styles.reasonList}>
          <legend>¿Por qué falta?</legend>
          {SHORTAGE_REASONS.map((option) => (
            <label key={option} className={styles.reasonOption}>
              <input
                type="radio"
                name="reason"
                value={option}
                checked={reason === option}
                onChange={() => setReason(option)}
              />
              {SHORTAGE_REASON_LABELS[option]}
            </label>
          ))}
        </fieldset>

        <div className={styles.actions}>
          <button className={`button ${styles.actionButton}`} type="button" onClick={onCancel}>
            Cancelar
          </button>
          <button
            className={`button button-primary ${styles.actionButton}`}
            type="submit"
            disabled={reason === null}
          >
            Reportar
          </button>
        </div>
      </form>
    </dialog>
  );
}
