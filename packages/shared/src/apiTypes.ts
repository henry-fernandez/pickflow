// Forma de las respuestas de la API que usa el frontend.
// Las fechas viajan como texto ISO 8601, porque JSON no tiene un tipo de fecha.
import type { Diagnosis } from './diagnosis.ts';
import type { PauseReason } from './orderPause.ts';
import type { CustomerResponse, ShortageReason, ShortageStatus } from './shortages.ts';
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
  /** Faltantes sin resolver: un pedido pausado puede tener uno esperando (REQUISITOS 6.2). */
  openShortages: number;
  /** Datos de la última pausa y quién la hizo (picker o asignador); null si está pendiente. */
  pause: { reason: PauseReason; comment: string | null; pausedByName: string } | null;
};

/** Pedido con picker que el asignador sigue: asignado, en armado, o cerrado o cancelado hoy. */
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
  /** Faltantes sin resolver del pedido (REQUISITOS 7.6). */
  openShortages: number;
};

/** Producto del pedido tal como lo ve el picker. */
export type PickerOrderItem = {
  id: number;
  productCode: string;
  productName: string;
  quantity: number;
  pickedQuantity: number;
  /** Último faltante reportado de este producto en el pedido, o null si no tiene. */
  shortage: PickerItemShortage | null;
  /** Si el producto llegó al pedido por la llamada de un faltante: sustituto o agregado. */
  addedByCustomer: { response: 'substitute' | 'add_product'; originalProductName: string } | null;
};

/** Estado del último faltante de un producto, tal como lo ve el picker. */
export type PickerItemShortage = {
  id: number;
  status: ShortageStatus;
  reason: ShortageReason;
  foundByPicker: boolean;
  /** Lo que respondió el cliente en la llamada; null mientras no responda (REQUISITOS 7.4). */
  customerResponse: CustomerResponse | null;
  /**
   * Llamadas sin respuesta desde que se autorizó llamar o el experto decidió seguir esperando
   * (REQUISITOS 7.5).
   */
  callAttempts: number;
  /** Último evento del historial: la respuesta del cliente lo envía para probar que es de esta ronda. */
  lastEventId: number;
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
  /** Para la llamada por un faltante (REQUISITOS 7.4). */
  customerPhone: string;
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

/**
 * Faltante que el almacenero debe buscar (REQUISITOS 7.2). Se ordenan por la hora límite del
 * pedido: el más urgente primero.
 */
export type WarehouseShortage = {
  id: number;
  orderId: number;
  /** Picker que tiene ahora el pedido, a quien se entrega lo encontrado; null si está pausado. */
  pickerName: string | null;
  productName: string;
  productCode: string;
  sectionName: string;
  reason: ShortageReason;
  requestedQuantity: number;
  /** Unidades que el picker había marcado al reportar. */
  foundUnits: number;
  /** Unidades marcadas ahora: el picker pudo encontrar más después de reportar. */
  pickedQuantity: number;
  systemStock: number;
  closingDeadline: string;
  reportedAt: string;
  /** Comentario del experto si el caso volvió a buscarse por su decisión; null si no. */
  expertComment: string | null;
  /** true si el experto pidió seguir buscando: es al menos la segunda búsqueda. */
  isRepeatSearch: boolean;
  /** Último evento del historial: la respuesta lo devuelve para probar que es de esta ronda. */
  lastEventId: number;
};

/**
 * Faltante que espera la decisión del experto, con los datos del producto: uno que el almacén no
 * encontró (REQUISITOS 7.3) o uno cuyo cliente no contesta (REQUISITOS 7.5).
 */
export type ExpertShortage = {
  id: number;
  status: 'expert_review' | 'no_answer';
  /** Horas de las llamadas sin respuesta de la última ronda; vacío si el caso viene del almacén. */
  callAttempts: string[];
  orderId: number;
  /** Picker que tiene ahora el pedido; null si está pausado. */
  pickerName: string | null;
  productName: string;
  productCode: string;
  sectionName: string;
  reason: ShortageReason;
  requestedQuantity: number;
  pickedQuantity: number;
  systemStock: number;
  lastReceiptAt: string | null;
  lastReceiptQuantity: number | null;
  lastSaleAt: string | null;
  /** null si no hay datos de ventas. */
  dailySales: number | null;
  diagnosis: Diagnosis;
  closingDeadline: string;
  /** Último evento del historial: la decisión lo devuelve para probar que es de esta ronda. */
  lastEventId: number;
};
