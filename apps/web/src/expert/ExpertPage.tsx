// Pantalla del experto (REQUISITOS 7.3): los faltantes que no se encontraron en el almacén, con
// los datos del producto y un diagnóstico sugerido. La decisión siempre es del experto. Se usa en
// la computadora (REQUISITOS 3).
import {
  DIAGNOSIS_LABELS,
  SHORTAGE_REASON_LABELS,
  STORE_TIME_ZONE,
  daysSince,
  type ExpertDecision,
  type ExpertShortage,
} from '@pickflow/shared';
import { useState } from 'react';
import { ApiError, apiRequest } from '../api.ts';
import { AppHeader } from '../components/AppHeader.tsx';
import { Countdown } from '../components/Countdown.tsx';
import { useNow } from '../components/useNow.ts';
import { useShortageList } from '../components/useShortageList.ts';
import styles from './ExpertPage.module.css';

const CONFIRM_MESSAGES: Record<ExpertDecision, (shortage: ExpertShortage) => string> = {
  continue_search: (shortage) =>
    `¿Pedir que sigan buscando ${shortage.productName}? El caso vuelve al almacenero.`,
  authorize_call: (shortage) =>
    `¿Autorizar la llamada al cliente por ${shortage.productName}? El picker le informará el faltante.`,
};

export function ExpertPage() {
  const { shortages, loadError, isConnectionLost, refresh } =
    useShortageList<ExpertShortage>('/api/expert/shortages');
  const now = useNow();
  const [actionError, setActionError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  // La decisión no se puede deshacer: se pide confirmación para evitar un clic accidental.
  async function decide(shortage: ExpertShortage, decision: ExpertDecision, comment: string) {
    if (!window.confirm(CONFIRM_MESSAGES[decision](shortage))) {
      return;
    }
    setActionError(null);
    setIsBusy(true);
    try {
      await apiRequest('POST', `/api/expert/shortages/${shortage.id}/decision`, {
        decision,
        comment,
        lastEventId: shortage.lastEventId,
        shownDiagnosis: shortage.diagnosis,
      });
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : 'No se pudo completar la acción');
    } finally {
      await refresh();
      setIsBusy(false);
    }
  }

  return (
    <>
      <AppHeader />
      <main className={styles.page}>
        {loadError && (
          <p className={styles.errorBanner} role="alert">
            {loadError}. Se reintentará en unos segundos.
          </p>
        )}
        {isConnectionLost && (
          <p className={styles.errorBanner} role="status">
            Sin conexión en tiempo real. Reconectando…
          </p>
        )}
        {actionError && (
          <p className={styles.errorBanner} role="alert">
            {actionError}
          </p>
        )}

        <h1 className={styles.title}>
          Faltantes por evaluar{' '}
          {shortages && <span className={styles.count}>{shortages.length}</span>}
        </h1>

        {!shortages ? (
          <p className="page-message">Cargando faltantes…</p>
        ) : shortages.length === 0 ? (
          <p className={styles.empty}>
            No hay faltantes por evaluar. Esta pantalla se actualiza sola cuando el almacenero no
            encuentre un producto.
          </p>
        ) : (
          <ul className={styles.list}>
            {shortages.map((shortage) => (
              // La clave incluye la ronda: si el caso volvió al almacén y regresó, la tarjeta se
              // crea de nuevo y el comentario a medio escribir de la ronda anterior se descarta.
              <ExpertShortageCard
                key={`${shortage.id}-${shortage.lastEventId}`}
                shortage={shortage}
                now={now}
                isBusy={isBusy}
                onDecide={(decision, comment) => void decide(shortage, decision, comment)}
              />
            ))}
          </ul>
        )}
      </main>
    </>
  );
}

type ExpertShortageCardProps = {
  shortage: ExpertShortage;
  now: Date;
  isBusy: boolean;
  onDecide: (decision: ExpertDecision, comment: string) => void;
};

function ExpertShortageCard({ shortage, now, isBusy, onDecide }: ExpertShortageCardProps) {
  const [comment, setComment] = useState('');
  const missingUnits = shortage.requestedQuantity - shortage.pickedQuantity;
  const suggestion = DIAGNOSIS_LABELS[shortage.diagnosis];
  const commentId = `expert-comment-${shortage.id}`;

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
        Faltan {missingUnits} de {shortage.requestedQuantity} ·{' '}
        {SHORTAGE_REASON_LABELS[shortage.reason]}
      </p>
      <p className={styles.detail}>
        Pedido #{shortage.orderId} · {shortage.pickerName ?? 'pausado, sin picker'}
      </p>

      <dl className={styles.signals}>
        <div>
          <dt>Stock del sistema</dt>
          <dd>{shortage.systemStock} u.</dd>
        </div>
        <div>
          <dt>Último ingreso</dt>
          <dd>
            {shortage.lastReceiptAt
              ? `${formatDaysAgo(shortage.lastReceiptAt, now)} · ${shortage.lastReceiptQuantity} u.`
              : 'Sin datos'}
          </dd>
        </div>
        <div>
          <dt>Última venta</dt>
          <dd>{shortage.lastSaleAt ? formatDaysAgo(shortage.lastSaleAt, now) : 'Sin datos'}</dd>
        </div>
        <div>
          <dt>Ventas por día</dt>
          <dd>{formatDailySales(shortage.dailySales)}</dd>
        </div>
      </dl>

      <div className={styles.suggestion}>
        <span className={styles.suggestionLabel}>Diagnóstico sugerido</span>
        <strong>{suggestion.diagnosis}</strong>
        <span>Acción sugerida: {suggestion.suggestedAction}</span>
      </div>

      <label className={styles.commentLabel} htmlFor={commentId}>
        Comentario (opcional)
      </label>
      <input
        id={commentId}
        className={styles.commentInput}
        type="text"
        maxLength={200}
        placeholder="Por ejemplo: revisa la paleta del pasillo 4"
        value={comment}
        onChange={(event) => setComment(event.target.value)}
      />

      <div className={styles.actions}>
        <button
          className="button"
          type="button"
          disabled={isBusy}
          onClick={() => onDecide('continue_search', comment)}
        >
          Seguir buscando
        </button>
        <button
          className="button button-primary"
          type="button"
          disabled={isBusy}
          onClick={() => onDecide('authorize_call', comment)}
        >
          Autorizar llamada al cliente
        </button>
      </div>
    </li>
  );
}

const dateFormatter = new Intl.DateTimeFormat('es-PE', {
  timeZone: STORE_TIME_ZONE,
  day: 'numeric',
  month: 'short',
});

/**
 * Días completos transcurridos, los mismos que usan las reglas del diagnóstico, y la fecha en hora
 * de la tienda (REQUISITOS 4).
 */
function formatDaysAgo(instant: string, now: Date): string {
  const date = new Date(instant);
  const days = daysSince(date, now) ?? 0;
  const relative =
    days === 0 ? 'hace menos de 1 día' : days === 1 ? 'hace 1 día' : `hace ${days} días`;
  return `${relative} (${dateFormatter.format(date)})`;
}

function formatDailySales(dailySales: number | null): string {
  if (dailySales === null) {
    return 'Sin datos';
  }
  return dailySales === 0 ? 'Sin ventas' : `${dailySales.toLocaleString('es-PE')} u.`;
}
