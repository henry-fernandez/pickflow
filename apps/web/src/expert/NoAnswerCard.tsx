// Tarjeta de un faltante cuyo cliente no contesta (REQUISITOS 7.5): las llamadas sin respuesta y
// la decisión del experto, autorizar omitir el producto o seguir esperando. Seguir esperando vale
// aunque el pedido ya pasó su hora límite: nada se omite solo al acabarse el tiempo.
import {
  NO_ANSWER_DECISIONS,
  formatStoreTime,
  type ExpertShortage,
  type NoAnswerDecision,
} from '@pickflow/shared';
import { useState } from 'react';
import { Countdown } from '../components/Countdown.tsx';
import styles from './ExpertPage.module.css';

const DECISION_LABELS: Record<NoAnswerDecision, string> = {
  keep_waiting: 'Seguir esperando',
  authorize_omit: 'Autorizar omitir',
};

type NoAnswerCardProps = {
  shortage: ExpertShortage;
  now: Date;
  isBusy: boolean;
  onDecide: (decision: NoAnswerDecision, comment: string) => void;
};

export function NoAnswerCard({ shortage, now, isBusy, onDecide }: NoAnswerCardProps) {
  const [comment, setComment] = useState('');
  const commentId = `no-answer-comment-${shortage.id}`;

  return (
    <li className={styles.card}>
      <div className={styles.cardHeader}>
        <div>
          <span className={styles.productName}>{shortage.productName}</span>
          <span className={styles.detail}>
            {' '}
            · {shortage.sectionName} · <span className={styles.code}>{shortage.productCode}</span>
          </span>
        </div>
        <Countdown closingDeadline={shortage.closingDeadline} now={now} />
      </div>
      <p className={styles.missing}>
        Recogidas {shortage.pickedQuantity} de {shortage.requestedQuantity} · El cliente no contesta
      </p>
      <p className={styles.detail}>
        Pedido #{shortage.orderId} · {shortage.pickerName ?? 'pausado, sin picker'}
      </p>

      <p className={styles.attempts}>
        Llamadas sin respuesta:{' '}
        {shortage.callAttempts.map((attempt) => formatStoreTime(new Date(attempt))).join(', ')}
      </p>
      <p className={styles.detail}>
        Seguir esperando devuelve el caso al picker con nuevos intentos de llamada. Omitir quita el
        producto del pedido: nunca se sustituye sin el cliente.
      </p>

      <label className={styles.commentLabel} htmlFor={commentId}>
        Comentario para el historial (opcional)
      </label>
      <input
        id={commentId}
        className={styles.commentInput}
        type="text"
        maxLength={200}
        placeholder="Por ejemplo: pedido de cliente frecuente, esperar su respuesta"
        value={comment}
        onChange={(event) => setComment(event.target.value)}
      />

      <div className={styles.actions}>
        {NO_ANSWER_DECISIONS.map((decision) => (
          <button
            key={decision}
            className={decision === 'keep_waiting' ? 'button button-primary' : 'button'}
            type="button"
            disabled={isBusy}
            onClick={() => onDecide(decision, comment)}
          >
            {DECISION_LABELS[decision]}
          </button>
        ))}
      </div>
    </li>
  );
}
