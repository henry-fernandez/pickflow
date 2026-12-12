-- Evaluación del experto (REQUISITOS 7.3): datos del producto para el diagnóstico, el estado de
-- llamada autorizada y el detalle de cada decisión en el historial del caso.

-- Datos que el experto mira para decidir. Son inventados: el proyecto no tiene ventas ni
-- ingresos de mercadería reales (REQUISITOS 9). Quedan en null (sin datos) hasta que el script de
-- demostración los complete: null no es lo mismo que cero ventas.
ALTER TABLE products
  ADD COLUMN last_receipt_at timestamptz,
  ADD COLUMN last_receipt_quantity integer CHECK (last_receipt_quantity > 0),
  ADD COLUMN last_sale_at timestamptz,
  ADD COLUMN daily_sales numeric(5, 1) CHECK (daily_sales >= 0);

-- Nuevo estado: el experto autorizó llamar al cliente (REQUISITOS 7.7).
ALTER TABLE shortages DROP CONSTRAINT shortages_status_check;
ALTER TABLE shortages ADD CONSTRAINT shortages_status_check
  CHECK (status IN ('warehouse_search', 'found', 'expert_review', 'customer_call'));

-- La llamada autorizada también es un caso abierto: sigue habiendo uno solo por producto
-- (REQUISITOS 7.1).
DROP INDEX one_open_shortage_per_item;
CREATE UNIQUE INDEX one_open_shortage_per_item
  ON shortages (order_item_id)
  WHERE status IN ('warehouse_search', 'expert_review', 'customer_call');

-- Detalle de la acción: el comentario de quien la hizo y, en las decisiones del experto, el
-- diagnóstico que la app sugería en ese momento, para saber si lo siguió.
ALTER TABLE shortage_events
  ADD COLUMN comment text,
  ADD COLUMN suggested_diagnosis text
    CHECK (suggested_diagnosis IN ('phantom_stock', 'unloaded_delivery', 'real_shortage'));
