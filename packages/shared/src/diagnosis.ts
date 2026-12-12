// Diagnóstico sugerido al experto (REQUISITOS 7.3): reglas simples sobre los datos del producto.
// Es solo una sugerencia: la decisión siempre es del experto.

export const DIAGNOSES = ['phantom_stock', 'unloaded_delivery', 'real_shortage'] as const;

export type Diagnosis = (typeof DIAGNOSES)[number];

export const DIAGNOSIS_LABELS: Record<Diagnosis, { diagnosis: string; suggestedAction: string }> = {
  phantom_stock: {
    diagnosis: 'Posible stock ficticio',
    suggestedAction: 'Reportar al área y autorizar la llamada al cliente',
  },
  unloaded_delivery: {
    diagnosis: 'Posible mercadería aún en paleta, sin descargar',
    suggestedAction: 'Seguir buscando y pedir apoyo al área',
  },
  real_shortage: {
    diagnosis: 'Faltante real probable',
    suggestedAction: 'Autorizar la llamada al cliente',
  },
};

/** Sin ventas desde hace este número de días o más, el producto "no se vende desde hace semanas". */
export const NO_SALES_DAYS_FOR_PHANTOM_STOCK = 14;
/** Un ingreso de hace este número de días o menos cuenta como "hoy o hace pocos días". */
export const RECENT_RECEIPT_DAYS = 3;

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

/** Fechas desconocidas (null) significan que no hay datos: la regla que las usa no se aplica. */

export type ProductSignals = {
  systemStock: number;
  lastReceiptAt: Date | null;
  lastSaleAt: Date | null;
};

/** Días completos transcurridos desde `instant` hasta `now`, para mostrar; null si no hay dato. */
export function daysSince(instant: Date | null, now: Date): number | null {
  if (instant === null) {
    return null;
  }
  return Math.floor((now.getTime() - instant.getTime()) / MILLISECONDS_PER_DAY);
}

/**
 * Sugiere un diagnóstico. Las reglas se revisan en orden y gana la primera que se cumple; si no se
 * cumple ninguna, el faltante probablemente es real (REQUISITOS 7.3). Se compara el tiempo exacto
 * transcurrido, sin redondear a días: 3 días y 1 hora ya no es "hace 3 días o menos".
 */
export function suggestDiagnosis(signals: ProductSignals, now: Date): Diagnosis {
  const { systemStock, lastSaleAt, lastReceiptAt } = signals;
  if (
    systemStock > 0 &&
    lastSaleAt !== null &&
    elapsedMilliseconds(lastSaleAt, now) >= NO_SALES_DAYS_FOR_PHANTOM_STOCK * MILLISECONDS_PER_DAY
  ) {
    return 'phantom_stock';
  }
  if (
    lastReceiptAt !== null &&
    elapsedMilliseconds(lastReceiptAt, now) <= RECENT_RECEIPT_DAYS * MILLISECONDS_PER_DAY
  ) {
    return 'unloaded_delivery';
  }
  return 'real_shortage';
}

function elapsedMilliseconds(instant: Date, now: Date): number {
  return now.getTime() - instant.getTime();
}
