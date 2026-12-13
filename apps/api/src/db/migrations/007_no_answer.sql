-- Cliente que no contesta (REQUISITOS 7.5): tras los intentos de llamada sin respuesta, el caso
-- espera al experto, que autoriza omitir el producto o sigue esperando. Los intentos y las
-- decisiones quedan en shortage_events, como el resto del historial.

-- Nuevos estados del faltante (REQUISITOS 7.7): uno abierto, sin respuesta del cliente, y uno
-- cerrado, omitido por el experto.
ALTER TABLE shortages DROP CONSTRAINT shortages_status_check;
ALTER TABLE shortages ADD CONSTRAINT shortages_status_check
  CHECK (status IN (
    'warehouse_search', 'found', 'expert_review', 'customer_call', 'no_answer',
    'customer_decided', 'expert_omitted', 'order_cancelled'
  ));

-- Un caso sin respuesta del cliente sigue abierto: el producto no admite otro faltante.
DROP INDEX one_open_shortage_per_item;
CREATE UNIQUE INDEX one_open_shortage_per_item
  ON shortages (order_item_id)
  WHERE status IN ('warehouse_search', 'expert_review', 'customer_call', 'no_answer');
