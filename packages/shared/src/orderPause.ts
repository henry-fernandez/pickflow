// Motivos para pausar un pedido (REQUISITOS 6.2). Se guardan como código en la base y se muestran
// con su texto en español.

export const PAUSE_REASONS = [
  'pre_picking',
  'waiting_perishables',
  'pending_shortage',
  'other',
] as const;

export type PauseReason = (typeof PAUSE_REASONS)[number];

export const PAUSE_REASON_LABELS: Record<PauseReason, string> = {
  pre_picking: 'Pre-picking',
  waiting_perishables: 'Esperando perecibles',
  pending_shortage: 'Faltante pendiente',
  other: 'Otro',
};
