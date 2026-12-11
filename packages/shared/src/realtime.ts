// Eventos de tiempo real (REQUISITOS 9). El servidor solo avisa que algo cambió; cada pantalla
// vuelve a pedir sus datos a la API, que sigue siendo la única fuente de los datos.

/** Cambió algún pedido: el asignador y el picker afectado vuelven a pedir lo que muestran. */
export const ORDERS_CHANGED_EVENT = 'orders:changed';
