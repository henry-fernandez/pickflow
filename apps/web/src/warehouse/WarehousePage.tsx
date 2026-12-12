// Pantalla del almacenero (REQUISITOS 7.2): los faltantes que debe buscar, el más urgente primero,
// y su respuesta, encontrado o no encontrado. Se usa en el celular (REQUISITOS 9).
import { SHORTAGE_REASON_LABELS, type WarehouseShortage } from '@pickflow/shared';
import { useState } from 'react';
import { ApiError, apiRequest } from '../api.ts';
import { AppHeader } from '../components/AppHeader.tsx';
import { Countdown } from '../components/Countdown.tsx';
import { useNow } from '../components/useNow.ts';
import { useShortageList } from '../components/useShortageList.ts';
import styles from './WarehousePage.module.css';

type Outcome = 'found' | 'not-found';

const CONFIRM_MESSAGES: Record<Outcome, (shortage: WarehouseShortage) => string> = {
  found: (shortage) =>
    shortage.pickerName
      ? `¿Encontraste ${shortage.productName}? Llévaselo a ${shortage.pickerName}.`
      : `¿Encontraste ${shortage.productName}? El pedido está pausado: guárdalo; quien lo retome verá que está en el almacén.`,
  'not-found': (shortage) => `¿No encontraste ${shortage.productName}? El caso pasará al experto.`,
};

export function WarehousePage() {
  const { shortages, loadError, isConnectionLost, refresh } = useShortageList<WarehouseShortage>(
    '/api/warehouse/shortages',
  );
  const now = useNow();
  const [actionError, setActionError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  // La respuesta no se puede deshacer: se pide confirmación para evitar un toque accidental.
  async function respond(shortage: WarehouseShortage, outcome: Outcome) {
    if (!window.confirm(CONFIRM_MESSAGES[outcome](shortage))) {
      return;
    }
    setActionError(null);
    setIsBusy(true);
    try {
      await apiRequest('POST', `/api/warehouse/shortages/${shortage.id}/${outcome}`, {
        lastEventId: shortage.lastEventId,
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
          Faltantes por buscar{' '}
          {shortages && <span className={styles.count}>{shortages.length}</span>}
        </h1>

        {!shortages ? (
          <p className="page-message">Cargando faltantes…</p>
        ) : shortages.length === 0 ? (
          <p className={styles.empty}>
            No hay faltantes por buscar. Esta pantalla se actualiza sola cuando llegue uno.
          </p>
        ) : (
          <ul className={styles.list}>
            {shortages.map((shortage) => (
              <ShortageCard
                key={shortage.id}
                shortage={shortage}
                now={now}
                isBusy={isBusy}
                onRespond={(outcome) => void respond(shortage, outcome)}
              />
            ))}
          </ul>
        )}
      </main>
    </>
  );
}

type ShortageCardProps = {
  shortage: WarehouseShortage;
  now: Date;
  isBusy: boolean;
  onRespond: (outcome: Outcome) => void;
};

function ShortageCard({ shortage, now, isBusy, onRespond }: ShortageCardProps) {
  // Se usan las unidades marcadas ahora: el picker pudo encontrar más después de reportar.
  const missingUnits = shortage.requestedQuantity - shortage.pickedQuantity;

  return (
    <li className={styles.card}>
      <div className={styles.cardHeader}>
        <span className={styles.productName}>{shortage.productName}</span>
        <Countdown closingDeadline={shortage.closingDeadline} now={now} />
      </div>
      <p className={styles.detail}>
        {shortage.sectionName} · <span className={styles.code}>{shortage.productCode}</span>
      </p>
      <p className={styles.missing}>
        Faltan {missingUnits} de {shortage.requestedQuantity} ·{' '}
        {SHORTAGE_REASON_LABELS[shortage.reason]}
      </p>
      <p className={styles.detail}>
        Pedido #{shortage.orderId} · {shortage.pickerName ?? 'pausado, sin picker'} · Stock del
        sistema: {shortage.systemStock}
      </p>
      {/* El caso volvió del experto (REQUISITOS 7.3): su comentario puede decir dónde buscar. */}
      {shortage.isRepeatSearch && (
        <p className={styles.expertNote}>
          El experto pidió seguir buscando
          {shortage.expertComment && `: «${shortage.expertComment}»`}
        </p>
      )}
      <div className={styles.actions}>
        <button
          className={`button ${styles.actionButton}`}
          type="button"
          disabled={isBusy}
          onClick={() => onRespond('not-found')}
        >
          No encontrado
        </button>
        <button
          className={`button button-primary ${styles.actionButton}`}
          type="button"
          disabled={isBusy}
          onClick={() => onRespond('found')}
        >
          Encontrado
        </button>
      </div>
    </li>
  );
}
