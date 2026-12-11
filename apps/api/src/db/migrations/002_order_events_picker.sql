-- Guarda en el historial a qué picker afectó cada cambio de estado. Al desasignar un pedido,
-- orders.picker_id vuelve a NULL; sin esta columna no quedaría registro de quién lo tenía
-- (REQUISITOS 6.1). Los eventos anteriores a esta migración quedan con NULL.
ALTER TABLE order_events ADD COLUMN picker_id integer REFERENCES users (id);
