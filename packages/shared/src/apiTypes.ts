// Forma de las respuestas de la API que usa el frontend.
// Las fechas viajan como texto ISO 8601, porque JSON no tiene un tipo de fecha.
import type { PauseReason } from './orderPause.ts';
import type { OrderStatus } from './orderStatus.ts';

/** Respuesta de error de la API. `code` aparece solo en los casos que el frontend trata aparte. */
export type ApiErrorBody = { error: string; code?: string };

/** La API pide confirmar antes de asignar si quedan ventanas anteriores pendientes (REQUISITOS 5). */
export const EARLIER_WINDOW_PENDING = 'EARLIER_WINDOW_PENDING';

/**
 * Pedido que espera asignación en la lista del asignador: pendiente o pausado (REQUISITOS 5 y 6.2).
 * El avance importa en los pausados, que conservan lo recogido.
 */
export type PendingOrder = {
  id: number;
  customerName: string;
  status: 'pending' | 'paused';
  windowStart: string;
  closingDeadline: string;
  productCount: number;
  isLarge: boolean;
  pickedUnits: number;
  totalUnits: number;
  /** Datos de la última pausa y quién la hizo (picker o asignador); null si está pendiente. */
  pause: { reason: PauseReason; comment: string | null; pausedByName: string } | null;
};

/** Pedido con picker que el asignador sigue: asignado, en armado o cerrado hoy. */
export type TrackedOrder = {
  id: number;
  customerName: string;
  status: OrderStatus;
  pickerId: number;
  pickerName: string;
  windowStart: string;
  closingDeadline: string;
  closedAt: string | null;
  pickedUnits: number;
  totalUnits: number;
  isBurned: boolean;
};

/** Producto del pedido tal como lo ve el picker. */
export type PickerOrderItem = {
  id: number;
  productCode: string;
  productName: string;
  quantity: number;
  pickedQuantity: number;
};

/** Sección de la tienda con los productos del pedido que hay que recoger en ella. */
export type PickerOrderSection = {
  name: string;
  items: PickerOrderItem[];
};

/**
 * Pedido activo del picker. Las secciones vienen en orden de recorrido de la tienda y los
 * productos, por nombre dentro de cada sección (REQUISITOS 6).
 */
export type PickerOrder = {
  id: number;
  customerName: string;
  status: OrderStatus;
  windowStart: string;
  closingDeadline: string;
  sections: PickerOrderSection[];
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
