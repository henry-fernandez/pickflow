// Estados del pedido y transiciones permitidas (REQUISITOS 6.1).
// Es el único lugar donde se definen: la API consulta canTransition antes de cambiar un estado.
import type { Role } from './roles.ts';

export const ORDER_STATUSES = ['pending', 'assigned', 'picking', 'paused', 'closed'] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Nombre de cada estado para mostrar al usuario (REQUISITOS 6.1). */
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'pendiente',
  assigned: 'asignado',
  picking: 'en armado',
  paused: 'pausado',
  closed: 'cerrado',
};

type OrderTransition = { from: OrderStatus; to: OrderStatus; role: Role };

// Cada fila corresponde a una fila de la tabla de REQUISITOS 6.1.
const ORDER_TRANSITIONS: readonly OrderTransition[] = [
  { from: 'pending', to: 'assigned', role: 'dispatcher' },
  { from: 'assigned', to: 'pending', role: 'dispatcher' },
  { from: 'assigned', to: 'picking', role: 'picker' },
  { from: 'picking', to: 'closed', role: 'picker' },
  // Solo el picker pausa su pedido, para que nunca lo pierda sin saberlo; el asignador lo reanuda
  // asignándolo a cualquier picker (REQUISITOS 6.2).
  { from: 'picking', to: 'paused', role: 'picker' },
  { from: 'paused', to: 'assigned', role: 'dispatcher' },
];

/** Indica si un usuario con ese rol puede llevar un pedido del estado `from` al estado `to`. */
export function canTransition(from: OrderStatus, to: OrderStatus, role: Role): boolean {
  return ORDER_TRANSITIONS.some(
    (transition) => transition.from === from && transition.to === to && transition.role === role,
  );
}
