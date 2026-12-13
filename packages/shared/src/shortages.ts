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
  'no_answer',
  'customer_decided',
  'expert_omitted',
  'order_cancelled',
] as const;

export type ShortageStatus = (typeof SHORTAGE_STATUSES)[number];

/** Nombre de cada estado para mostrar al usuario (REQUISITOS 7.7). */
export const SHORTAGE_STATUS_LABELS: Record<ShortageStatus, string> = {
  warehouse_search: 'buscando en almacén',
  found: 'encontrado',
  expert_review: 'en evaluación del experto',
  customer_call: 'llamada al cliente autorizada',
  no_answer: 'sin respuesta del cliente',
  customer_decided: 'decidido por el cliente',
  expert_omitted: 'omitido por el experto',
  order_cancelled: 'cerrado porque se canceló el pedido',
};

/** Estados de un caso todavía sin resolver: un producto tiene como máximo uno (REQUISITOS 7.1). */
export const OPEN_SHORTAGE_STATUSES: readonly ShortageStatus[] = [
  'warehouse_search',
  'expert_review',
  'customer_call',
  'no_answer',
];

type ShortageTransition = { from: ShortageStatus; to: ShortageStatus; role: Role };

// Cada fila corresponde a una fila de la tabla de REQUISITOS 7.7. El área de apoyo agrega sus filas
// cuando llega.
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
  { from: 'no_answer', to: 'found', role: 'picker' },
  // El picker registra la respuesta del cliente a la llamada (REQUISITOS 7.4).
  { from: 'customer_call', to: 'customer_decided', role: 'picker' },
  // El cliente no contesta (REQUISITOS 7.5): el picker registra cada intento y, al último, el caso
  // vuelve al experto, que autoriza omitir o sigue esperando con nuevos intentos.
  { from: 'customer_call', to: 'no_answer', role: 'picker' },
  { from: 'no_answer', to: 'expert_omitted', role: 'expert' },
  { from: 'no_answer', to: 'customer_call', role: 'expert' },
  // Si el cliente cancela todo el pedido, los demás casos abiertos del pedido se cierran.
  { from: 'warehouse_search', to: 'order_cancelled', role: 'picker' },
  { from: 'expert_review', to: 'order_cancelled', role: 'picker' },
  { from: 'customer_call', to: 'order_cancelled', role: 'picker' },
  { from: 'no_answer', to: 'order_cancelled', role: 'picker' },
];

/** Lo que el experto puede decidir en esta etapa (REQUISITOS 7.3). */
export const EXPERT_DECISIONS = ['continue_search', 'authorize_call'] as const;

export type ExpertDecision = (typeof EXPERT_DECISIONS)[number];

/** Estado al que lleva cada decisión del experto. */
export const EXPERT_DECISION_STATUSES: Record<ExpertDecision, ShortageStatus> = {
  continue_search: 'warehouse_search',
  authorize_call: 'customer_call',
};

/** Intentos de llamada antes de devolver el caso al experto (REQUISITOS 7.5). */
export const CALL_ATTEMPTS_LIMIT = 3;

/**
 * Lo que el experto decide cuando el cliente no contesta (REQUISITOS 7.5). Nunca se sustituye sin
 * el cliente, y omitir requiere esta autorización: no pasa solo al acabarse el tiempo.
 */
export const NO_ANSWER_DECISIONS = ['authorize_omit', 'keep_waiting'] as const;

export type NoAnswerDecision = (typeof NO_ANSWER_DECISIONS)[number];

/** Estado al que lleva cada decisión: seguir esperando da al picker nuevos intentos. */
export const NO_ANSWER_DECISION_STATUSES: Record<NoAnswerDecision, ShortageStatus> = {
  authorize_omit: 'expert_omitted',
  keep_waiting: 'customer_call',
};

/** Lo que el cliente puede responder en la llamada (REQUISITOS 7.4). */
export const CUSTOMER_RESPONSES = [
  'accept_available',
  'omit',
  'substitute',
  'add_product',
  'cancel_order',
] as const;

export type CustomerResponse = (typeof CUSTOMER_RESPONSES)[number];

export const CUSTOMER_RESPONSE_LABELS: Record<CustomerResponse, string> = {
  accept_available: 'Acepta lo disponible',
  omit: 'Omitir el producto',
  substitute: 'Sustituir por otro producto',
  add_product: 'Acepta lo disponible y agrega otro producto',
  cancel_order: 'Cancelar todo el pedido',
};

/** Respuestas que suman un producto nuevo al pedido: el picker indica su código y cantidad. */
export const RESPONSES_WITH_NEW_PRODUCT: readonly CustomerResponse[] = [
  'substitute',
  'add_product',
];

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
