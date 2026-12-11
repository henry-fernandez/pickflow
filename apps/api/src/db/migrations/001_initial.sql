-- Esquema inicial de la etapa 1: usuarios, sesiones, catálogo y pedidos.
-- Las horas se guardan como timestamptz (un instante en UTC); se muestran en la hora de la tienda.

CREATE TABLE users (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username text NOT NULL UNIQUE,
  display_name text NOT NULL,
  role text NOT NULL
    CHECK (role IN ('picker', 'dispatcher', 'warehouse_clerk', 'expert', 'support_area')),
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- El id es el hash del token de la cookie, no el token: si alguien lee esta tabla,
-- no obtiene sesiones válidas.
CREATE TABLE sessions (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- route_order define el recorrido de la tienda: la lista del picker se ordena por él (REQUISITOS 6).
CREATE TABLE sections (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE,
  route_order integer NOT NULL UNIQUE
);

CREATE TABLE products (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  section_id integer NOT NULL REFERENCES sections (id)
);

CREATE TABLE orders (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_name text NOT NULL,
  customer_phone text NOT NULL,
  window_start timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'assigned', 'picking', 'closed')),
  picker_id integer REFERENCES users (id),
  assigned_at timestamptz,
  confirmed_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),

  -- Las ventanas empiezan en punto, entre las 07:00 y las 22:00 de la tienda (REQUISITOS 4).
  CONSTRAINT window_start_is_valid_hour CHECK (
    extract(minute FROM window_start AT TIME ZONE 'America/Lima') = 0
    AND extract(second FROM window_start AT TIME ZONE 'America/Lima') = 0
    AND extract(hour FROM window_start AT TIME ZONE 'America/Lima') BETWEEN 7 AND 22
  ),
  -- Solo un pedido pendiente puede no tener picker (REQUISITOS 6.1).
  CONSTRAINT picker_matches_status CHECK ((status = 'pending') = (picker_id IS NULL))
);

-- Un picker tiene como máximo un pedido activo (REQUISITOS 5). La base lo garantiza aunque
-- dos asignadores intenten asignarle un pedido al mismo tiempo.
CREATE UNIQUE INDEX one_active_order_per_picker
  ON orders (picker_id)
  WHERE status IN ('assigned', 'picking');

CREATE INDEX orders_status_idx ON orders (status);

-- picked_quantity se actualiza con cada toque del picker; nunca puede superar lo pedido.
CREATE TABLE order_items (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id integer NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  product_id integer NOT NULL REFERENCES products (id),
  quantity integer NOT NULL CHECK (quantity > 0),
  picked_quantity integer NOT NULL DEFAULT 0,
  updated_at timestamptz,
  updated_by integer REFERENCES users (id),
  UNIQUE (order_id, product_id),
  CONSTRAINT picked_quantity_in_range CHECK (picked_quantity BETWEEN 0 AND quantity)
);

-- Historial del pedido: cada cambio de estado con usuario y hora (REQUISITOS 6.1).
CREATE TABLE order_events (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id integer NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users (id),
  type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX order_events_order_id_idx ON order_events (order_id);
