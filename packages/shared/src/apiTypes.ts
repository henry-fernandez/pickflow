// Forma de las respuestas de la API que usa el frontend.
// Las fechas viajan como texto ISO 8601, porque JSON no tiene un tipo de fecha.
import type { OrderStatus } from './orderStatus.ts';

/** Pedido pendiente en la lista del asignador (REQUISITOS 5). */
export type PendingOrder = {
  id: number;
  customerName: string;
  windowStart: string;
  closingDeadline: string;
  productCount: number;
  isLarge: boolean;
};

/** Pedido con picker que el asignador sigue: asignado, en armado o cerrado hoy. */
export type TrackedOrder = {
  id: number;
  customerName: string;
  status: OrderStatus;
  pickerName: string;
  windowStart: string;
  closingDeadline: string;
  closedAt: string | null;
  pickedUnits: number;
  totalUnits: number;
  isBurned: boolean;
};

/** Picker con su pedido activo, si tiene uno. Sin pedido activo, está libre (REQUISITOS 5). */
export type PickerSummary = {
  id: number;
  displayName: string;
  activeOrder: {
    id: number;
    status: OrderStatus;
    pickedUnits: number;
    totalUnits: number;
  } | null;
};
