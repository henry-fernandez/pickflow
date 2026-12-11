-- Pausar un pedido (REQUISITOS 6.2): nuevo estado 'paused' y datos de la pausa en el historial.

ALTER TABLE orders DROP CONSTRAINT orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check
  CHECK (status IN ('pending', 'assigned', 'picking', 'paused', 'closed'));

-- Al pausar, el picker queda libre: el pedido pausado no tiene picker, igual que uno pendiente.
ALTER TABLE orders DROP CONSTRAINT picker_matches_status;
ALTER TABLE orders ADD CONSTRAINT picker_matches_status
  CHECK ((status IN ('pending', 'paused')) = (picker_id IS NULL));

-- Motivo, comentario y avance al pausar. Solo los usan los eventos 'paused'; en los demás quedan
-- en NULL. El avance registra cuántas unidades armó el picker que pausó, así se sabe qué parte
-- armó cada picker cuando otro lo reanuda (REQUISITOS 6.1).
ALTER TABLE order_events
  ADD COLUMN pause_reason text
    CHECK (pause_reason IN ('pre_picking', 'waiting_perishables', 'pending_shortage', 'other')),
  ADD COLUMN pause_comment text,
  ADD COLUMN picked_units integer,
  ADD COLUMN total_units integer;
