// Diálogo para pausar un pedido (REQUISITOS 6.2): se elige un motivo de la lista y se puede agregar
// un comentario. Lo usan el picker, en su pedido, y el asignador, en el panel. Se usa el elemento
// <dialog> del navegador, que ya resuelve el fondo oscurecido, el foco y la tecla Escape.
import {
  PAUSE_COMMENT_MAX_LENGTH,
  PAUSE_REASON_LABELS,
  PAUSE_REASONS,
  type PauseReason,
} from '@pickflow/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import styles from './PauseOrderDialog.module.css';

type PauseOrderDialogProps = {
  orderId: number;
  /** Qué pasará al pausar, dicho a quien pausa. */
  description: string;
  /** Aviso destacado, por ejemplo la cadena de frío para el picker. */
  notice?: string;
  onPause: (reason: PauseReason, comment: string) => void;
  onCancel: () => void;
};

export function PauseOrderDialog({
  orderId,
  description,
  notice,
  onPause,
  onCancel,
}: PauseOrderDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState<PauseReason | null>(null);
  const [comment, setComment] = useState('');

  // showModal abre el diálogo por encima de la página; solo existe en el elemento ya montado.
  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (reason) {
      onPause(reason, comment);
    }
  }

  return (
    // onCancel lo dispara la tecla Escape o el botón Atrás del celular.
    <dialog ref={dialogRef} className={styles.dialog} onCancel={onCancel}>
      <form onSubmit={handleSubmit}>
        <h2 className={styles.title}>Pausar pedido #{orderId}</h2>
        <p className={styles.description}>{description}</p>

        <fieldset className={styles.reasonList}>
          <legend>Motivo</legend>
          {PAUSE_REASONS.map((option) => (
            <label key={option} className={styles.reasonOption}>
              <input
                type="radio"
                name="reason"
                value={option}
                checked={reason === option}
                onChange={() => setReason(option)}
              />
              {PAUSE_REASON_LABELS[option]}
            </label>
          ))}
        </fieldset>

        <label className={styles.commentLabel}>
          Comentario (opcional)
          <textarea
            className={styles.commentInput}
            value={comment}
            maxLength={PAUSE_COMMENT_MAX_LENGTH}
            rows={2}
            onChange={(event) => setComment(event.target.value)}
          />
        </label>

        {notice && <p className={styles.notice}>{notice}</p>}

        <div className={styles.actions}>
          <button className={`button ${styles.actionButton}`} type="button" onClick={onCancel}>
            Cancelar
          </button>
          <button
            className={`button button-primary ${styles.actionButton}`}
            type="submit"
            disabled={reason === null}
          >
            Pausar
          </button>
        </div>
      </form>
    </dialog>
  );
}
