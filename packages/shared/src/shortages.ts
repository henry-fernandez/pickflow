// Faltantes (REQUISITOS 7): motivos del reporte, estados del caso y transiciones permitidas.
// Es el único lugar donde se definen las transiciones: la API consulta canShortageTransition antes
// de cambiar el estado de un faltante (AGENTS 5).
import type { Role } from './roles.ts';

/** Por qué falta el producto (REQUISITOS 7.1). */
export const SHORTAGE_REASONS = ['not_enough_on_shelf', 'expired_or_damaged'] as const;

export type ShortageReason = (typeof SHORTAGE_REASONS)[number];

export const SHORTAGE_REASON_LABELS: Record<ShortageReason, string> = {
  not_enough_on_shelf: 'No hay suficientes en el estante',
  expired_or_damaged: 'Vencidas o dañadas',
};

export const SHORTAGE_STATUSES = [
  'warehouse_search',
  'found',
  'expert_review',
  'customer_call',
] as const;

export type ShortageStatus = (typeof SHORTAGE_STATUSES)[number];

/** Nombre de cada estado para mostrar al usuario (REQUISITOS 7.7). */
export const SHORTAGE_STATUS_LABELS: Record<ShortageStatus, string> = {
  warehouse_search: 'buscando en almacén',
  found: 'encontrado',
  expert_review: 'en evaluación del experto',
  customer_call: 'llamada al cliente autorizada',
};

/** Estados de un caso todavía sin resolver: un producto tiene como máximo uno (REQUISITOS 7.1). */
export const OPEN_SHORTAGE_STATUSES: readonly ShortageStatus[] = [
  'warehouse_search',
  'expert_review',
  'customer_call',
];

type ShortageTransition = { from: ShortageStatus; to: ShortageStatus; role: Role };

// Cada fila corresponde a una fila de la tabla de REQUISITOS 7.7. La llamada al cliente y el área
// de apoyo agregan sus filas cuando llegan.
const SHORTAGE_TRANSITIONS: readonly ShortageTransition[] = [
  { from: 'warehouse_search', to: 'found', role: 'warehouse_clerk' },
  { from: 'warehouse_search', to: 'expert_review', role: 'warehouse_clerk' },
  // Decisiones del experto (REQUISITOS 7.3): seguir buscando o autorizar la llamada al cliente.
  { from: 'expert_review', to: 'warehouse_search', role: 'expert' },
  { from: 'expert_review', to: 'customer_call', role: 'expert' },
  // El picker encontró las unidades por su cuenta y completó el producto: el caso se cierra solo.
  { from: 'warehouse_search', to: 'found', role: 'picker' },
  { from: 'expert_review', to: 'found', role: 'picker' },
  { from: 'customer_call', to: 'found', role: 'picker' },
];

/** Lo que el experto puede decidir en esta etapa (REQUISITOS 7.3). */
export const EXPERT_DECISIONS = ['continue_search', 'authorize_call'] as const;

export type ExpertDecision = (typeof EXPERT_DECISIONS)[number];

/** Estado al que lleva cada decisión del experto. */
export const EXPERT_DECISION_STATUSES: Record<ExpertDecision, ShortageStatus> = {
  continue_search: 'warehouse_search',
  authorize_call: 'customer_call',
};

/** Indica si un usuario con ese rol puede llevar un faltante del estado `from` al estado `to`. */
export function canShortageTransition(
  from: ShortageStatus,
  to: ShortageStatus,
  role: Role,
): boolean {
  return SHORTAGE_TRANSITIONS.some(
    (transition) => transition.from === from && transition.to === to && transition.role === role,
  );
}
