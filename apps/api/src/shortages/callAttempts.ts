// Llamadas sin respuesta de la ronda actual de un faltante (REQUISITOS 7.5). Lo usan el registro
// de intentos y las vistas del picker y del experto, para contarlos siempre igual.

/**
 * Parte FROM ... WHERE de una consulta sobre las llamadas sin respuesta de la ronda actual de un
 * caso (la fila `shortages` de la consulta externa). La ronda empieza cuando el experto autoriza
 * llamar o decide seguir esperando: así seguir esperando da al picker nuevos intentos. Un caso que
 * nunca llegó a la llamada no tiene ronda ni intentos.
 */
export const CURRENT_ROUND_CALL_ATTEMPTS = `FROM shortage_events AS attempts
  WHERE attempts.shortage_id = shortages.id
    AND attempts.type = 'no_answer'
    AND attempts.id > (
      SELECT max(round_start.id) FROM shortage_events AS round_start
      WHERE round_start.shortage_id = shortages.id
        AND round_start.type IN ('authorize_call', 'keep_waiting')
    )`;
