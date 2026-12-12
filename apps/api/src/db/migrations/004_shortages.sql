-- Faltantes (REQUISITOS 7.1 y 7.2): stock del sistema de cada producto, los casos de faltante y su
-- historial.

-- Stock que el sistema cree que hay. Puede no coincidir con el estante: de eso trata un faltante.
ALTER TABLE products ADD COLUMN system_stock integer NOT NULL DEFAULT 0 CHECK (system_stock >= 0);

-- Un caso por cada reporte del picker. La cantidad pedida, las unidades encontradas y el stock se
-- copian al reportar, para que el caso no cambie si después cambian el pedido o el producto.
CREATE TABLE shortages (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id integer NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  order_item_id integer NOT NULL REFERENCES order_items (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'warehouse_search'
    CHECK (status IN ('warehouse_search', 'found', 'expert_review')),
  reason text NOT NULL CHECK (reason IN ('not_enough_on_shelf', 'expired_or_damaged')),
  requested_quantity integer NOT NULL CHECK (requested_quantity > 0),
  found_units integer NOT NULL CHECK (found_units >= 0 AND found_units < requested_quantity),
  system_stock integer NOT NULL,
  reported_by integer NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

-- Un producto tiene como máximo un faltante abierto a la vez (REQUISITOS 7.1).
CREATE UNIQUE INDEX one_open_shortage_per_item
  ON shortages (order_item_id)
  WHERE status IN ('warehouse_search', 'expert_review');

CREATE INDEX shortages_status_idx ON shortages (status);

-- Historial del caso: cada acción con usuario y hora (AGENTS 7).
CREATE TABLE shortage_events (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  shortage_id integer NOT NULL REFERENCES shortages (id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users (id),
  type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX shortage_events_shortage_id_idx ON shortage_events (shortage_id);
