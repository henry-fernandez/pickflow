-- Llamada al cliente (REQUISITOS 7.4): la respuesta del cliente cierra el faltante, puede sumar un
-- producto al pedido (sustituto o agregado) o cancelar todo el pedido.

-- Nuevo estado del pedido: el cliente lo canceló. Conserva su picker, para saber quién lo armaba;
-- el índice one_active_order_per_picker no lo cuenta, así el picker queda libre.
ALTER TABLE orders DROP CONSTRAINT orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check
  CHECK (status IN ('pending', 'assigned', 'picking', 'paused', 'closed', 'cancelled'));
ALTER TABLE orders ADD COLUMN cancelled_at timestamptz;

-- Nuevos estados cerrados del faltante (REQUISITOS 7.7): decidido por el cliente, o cerrado porque
-- el cliente canceló el pedido por otro faltante.
ALTER TABLE shortages DROP CONSTRAINT shortages_status_check;
ALTER TABLE shortages ADD CONSTRAINT shortages_status_check
  CHECK (status IN (
    'warehouse_search', 'found', 'expert_review', 'customer_call', 'customer_decided',
    'order_cancelled'
  ));

-- Lo que respondió el cliente. Se guarda en el caso, además del historial, porque define si el
-- producto ya está resuelto: un caso decidido por el cliente siempre tiene su respuesta.
ALTER TABLE shortages
  ADD COLUMN customer_response text
    CHECK (customer_response IN (
      'accept_available', 'omit', 'substitute', 'add_product', 'cancel_order'
    )),
  ADD CONSTRAINT customer_response_matches_status
    CHECK ((status = 'customer_decided') = (customer_response IS NOT NULL));

-- Producto que llegó al pedido por la llamada de un faltante: el sustituto o el que agregó el
-- cliente. Apunta al caso que lo originó; en los productos del pedido original queda en NULL.
ALTER TABLE order_items ADD COLUMN added_by_shortage_id integer REFERENCES shortages (id);
