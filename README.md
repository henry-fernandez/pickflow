# PickFlow

Aplicación web para coordinar el armado de pedidos online en un supermercado: el picker arma el pedido desde su celular, y cuando falta un producto, el caso pasa por el almacén, el experto y el cliente sin salir de la app.

> **Estado:** en diseño. Los requisitos están en [docs/REQUISITOS.md](docs/REQUISITOS.md).

## Por qué existe

Trabajé como picker en un supermercado con pedidos online. Usé dos aplicaciones de picking distintas y vi de cerca dónde se perdía el tiempo:

- La lista del pedido no siempre estaba agrupada por sección, así que se iba y volvía por la tienda.
- Un toque equivocado podía borrar el progreso del pedido.
- **Cuando faltaba un producto, la coordinación se hacía por WhatsApp y llamadas entre cinco personas.** El pedido quedaba detenido, nadie veía en qué paso estaba y no quedaba registro.

PickFlow nace de esas observaciones.

## Qué hace

- **Picker:** pedido agrupado por secciones y en orden de recorrido, progreso que nunca se pierde y cuenta regresiva hasta la hora límite del pedido.
- **Faltantes como casos con estados:** reporte, búsqueda en almacén, evaluación del experto, llamada al cliente y cierre, con notificaciones en tiempo real e historial completo.
- **Apoyo a la decisión del experto:** stock, último ingreso, ritmo de ventas y una sugerencia de diagnóstico (posible stock ficticio, mercadería aún en paleta o faltante real).
- **Asignador:** asignación de pedidos y seguimiento en tiempo real del estado y las ventanas horarias.

## Stack

TypeScript · React · Node.js (Express) · PostgreSQL · Socket.IO · Vitest · Oxlint

## Desarrollo local

Requisitos: Node.js 24 o superior, pnpm y Docker.

```
pnpm install
copy .env.example .env      # en Linux o macOS: cp .env.example .env
pnpm db:up                  # levanta PostgreSQL en Docker
pnpm db:migrate             # crea las tablas
pnpm db:seed                # carga usuarios, catálogo y pedidos de demostración
pnpm dev                    # API en http://localhost:3000 y web en http://localhost:5173
```

Antes del primer `pnpm db:up`, cambia la contraseña en `.env` (en `POSTGRES_PASSWORD`, `DATABASE_URL` y `TEST_DATABASE_URL`).

| Comando                       | Qué hace                                           |
| ----------------------------- | -------------------------------------------------- |
| `pnpm dev`                    | Inicia la API y el frontend con recarga automática |
| `pnpm test`                   | Ejecuta las pruebas de todos los paquetes          |
| `pnpm typecheck`              | Revisa los tipos de TypeScript                     |
| `pnpm lint`                   | Busca errores probables en el código con Oxlint    |
| `pnpm format`                 | Da formato al código con Prettier                  |
| `pnpm db:up` / `pnpm db:down` | Inicia o detiene la base de datos                  |
| `pnpm db:migrate`             | Aplica las migraciones pendientes                  |
| `pnpm db:seed`                | Borra los datos y carga los de demostración        |

### Estructura

```
apps/
├── api/        API en Node.js con Express
└── web/        Frontend en React con Vite
packages/
└── shared/     Tipos y reglas del negocio compartidos
docs/           Requisitos del proyecto
```

## Etapas

1. Pedido del picker: cuentas, asignación, lista por secciones y progreso persistente.
2. Flujo de faltantes con los cinco roles y tiempo real.
3. Escaneo de códigos de barras, buscador del catálogo y pedidos con apoyo.

Los datos de demostración son ficticios.

## Licencia

[MIT](LICENSE)
