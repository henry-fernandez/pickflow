# PickFlow

Aplicación web para coordinar el armado de pedidos online en un supermercado: el picker arma el pedido desde su celular, y cuando falta un producto, el caso pasa por el almacén, el experto y el cliente sin salir de la app.

> **Estado:** etapa 1 terminada y desplegada en [pickflow-mru3.onrender.com](https://pickflow-mru3.onrender.com) (usuarios de demostración más abajo; la primera visita puede tardar cerca de un minuto). Etapa 2 en curso: ya se pueden pausar y reanudar pedidos y las pantallas se actualizan en tiempo real. El picker reporta faltantes que el almacenero busca, el experto evalúa los que no se encuentran y, cuando autoriza llamar al cliente, el picker registra su respuesta o que no contesta. Los requisitos están en [docs/REQUISITOS.md](docs/REQUISITOS.md).

## Por qué existe

Trabajé como picker en un supermercado con pedidos online. Usé dos aplicaciones de picking distintas y vi de cerca dónde se perdía el tiempo:

- La lista del pedido no siempre estaba agrupada por sección, así que se iba y volvía por la tienda.
- Un toque equivocado podía borrar el progreso del pedido.
- **Cuando faltaba un producto, la coordinación se hacía por WhatsApp y llamadas entre cinco personas.** El pedido quedaba detenido, nadie veía en qué paso estaba y no quedaba registro.

PickFlow nace de esas observaciones.

## Qué hace

Ya están la pantalla del picker, el panel del asignador, la pausa de pedidos, el tiempo real, el reporte de faltantes con la búsqueda en almacén y la evaluación del experto con su diagnóstico sugerido, y el registro de la llamada al cliente, incluido el cliente que no contesta. El área de apoyo y el comentario automático del caso llegan con el resto de la etapa 2.

- **Picker:** pedido agrupado por secciones y en orden de recorrido, progreso que nunca se pierde y cuenta regresiva hasta la hora límite del pedido.
- **Faltantes como casos con estados:** reporte, búsqueda en almacén, evaluación del experto, llamada al cliente y cierre, con notificaciones en tiempo real e historial completo.
- **Apoyo a la decisión del experto:** stock, último ingreso, ritmo de ventas y una sugerencia de diagnóstico (posible stock ficticio, mercadería aún en paleta o faltante real).
- **Asignador:** asignación de pedidos y seguimiento en tiempo real del estado y las ventanas horarias.

## Stack

TypeScript · React · Node.js (Express) · PostgreSQL · Socket.IO · Vitest · Oxlint

### Librerías y decisiones

| Elección                                     | Para qué                                    | Por qué                                                                                                                                                                                                                                                                 |
| -------------------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pg` con SQL directo                         | Acceso a PostgreSQL                         | Las consultas se leen tal como llegan a la base, sin un ORM que aprender. Las migraciones son archivos `.sql` que aplica un script propio.                                                                                                                              |
| Zod                                          | Validar lo que llega a la API               | Un mismo esquema valida en la API y describe los tipos en el frontend (`packages/shared`).                                                                                                                                                                              |
| `cookie-parser`                              | Leer la cookie de sesión                    | Es el middleware estándar de Express para cookies.                                                                                                                                                                                                                      |
| Sesiones en PostgreSQL y `scrypt`            | Inicio de sesión                            | La cookie solo lleva un token aleatorio; en la base se guarda su hash. Las contraseñas se protegen con `scrypt` de `node:crypto`, sin dependencias.                                                                                                                     |
| `react-router`                               | Una ruta por pantalla y redirección por rol | Es la librería de rutas más usada en React.                                                                                                                                                                                                                             |
| CSS Modules                                  | Estilos                                     | Vienen con Vite: cada componente tiene sus estilos sin choques de nombres y sin otra librería.                                                                                                                                                                          |
| Socket.IO (`socket.io` y `socket.io-client`) | Tiempo real                                 | La API solo avisa "cambiaron los pedidos" y cada pantalla vuelve a pedir sus datos a la API REST. Así los datos y los permisos viven en un solo lugar, y al reconectarse no se pierde ningún cambio. Socket.IO reconecta solo y agrupa a los usuarios en salas por rol. |
| Un solo servidor de Socket.IO                | Límite conocido                             | Cada aviso llega a quienes están conectados al mismo servidor, y el plan gratuito de Render corre uno solo. Para usar varios servidores habría que agregar un adaptador de Socket.IO (con Redis o PostgreSQL) que reenvíe los avisos entre ellos; hoy no hace falta.    |
| Oxlint y Prettier                            | Revisión y formato del código               | Oxlint es rápido y ya soporta TypeScript 7.                                                                                                                                                                                                                             |
| GitHub Actions                               | Integración continua                        | En cada push a `main` y en cada pull request se ejecutan los tipos, las pruebas (con una base PostgreSQL real), el linter y el formato.                                                                                                                                 |
| Render y Neon                                | Despliegue                                  | Ambos tienen plan gratuito sin tarjeta. Render corre un servidor Node permanente (necesario para las conexiones de Socket.IO) y Neon da un PostgreSQL que no caduca.                                                                                                    |

La tienda trabaja en la zona horaria America/Lima: las horas se guardan en UTC y se muestran en hora de la tienda.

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

### Usuarios de demostración

`pnpm db:seed` crea estos usuarios, todos con la contraseña de `DEMO_PASSWORD` en `.env` (por defecto, `demo1234`). También crea un catálogo de 8 secciones y 20 pedidos, tres por ventana horaria desde la primera cuya hora límite no pasó. Si quedan pocas ventanas, los pedidos que sobran van a la última; si ya pasaron todas las horas límite de hoy, se usan las ventanas de mañana. Conviene ejecutarlo justo antes de una demostración.

| Usuario                                    | Rol           | Qué puede hacer hoy                                                          |
| ------------------------------------------ | ------------- | ---------------------------------------------------------------------------- |
| `asignador`                                | Asignador     | Asignar, desasignar y pausar pedidos, y seguir su avance                     |
| `picker1`, `picker2`, `picker3`, `picker4` | Picker        | Confirmar, marcar unidades, reportar faltantes, pausar y cerrar su pedido    |
| `almacenero`                               | Almacenero    | Buscar los faltantes reportados y responder si los encontró                  |
| `experto`                                  | Experto       | Evaluar los faltantes no encontrados: seguir buscando o autorizar la llamada |
| `apoyo`                                    | Área de apoyo | Entra, pero su pantalla llega con un próximo paso de la etapa 2              |

Para probar el flujo completo:

1. Entra como `asignador` en una ventana y asigna un pedido a un picker.
2. Entra como ese picker en una ventana privada o en otro navegador (una ventana normal comparte la sesión del asignador), con la vista de celular de las herramientas de desarrollo.
3. Confirma el pedido, marca algunas unidades y recarga la página: el progreso sigue ahí.
4. Marca todas las unidades (el pedido se cierra cuando cada producto está completo o el cliente decidió sobre su faltante) y ciérralo: el asignador lo ve cerrado al instante, a tiempo o quemado.
5. Para probar la pausa, en otro pedido marca algunas unidades y toca **Pausar**: el pedido vuelve a la lista del asignador con su motivo y su avance, y cualquier picker puede continuarlo. Con un pedido en armado, el picker no puede salir hasta pausarlo o cerrarlo.
6. El asignador también puede pausar un pedido en armado desde **Seguimiento** (por ejemplo, si el picker se fue sin pausarlo): el picker ve el aviso al instante.
7. Para probar un faltante, toca **Faltante** en un producto incompleto y elige el motivo. Entra como `almacenero` en otro navegador: el caso aparece al instante y, al responder **Encontrado** o **No encontrado**, el picker ve el resultado en el producto. El asignador ve en **Seguimiento** cuántos faltantes abiertos tiene el pedido.
8. Si el almacenero responde **No encontrado**, entra como `experto` en otro navegador: ve el caso con el stock, el último ingreso, las ventas y un diagnóstico sugerido. **Seguir buscando** devuelve el caso al almacenero con el comentario del experto; **Autorizar llamada al cliente** deja el caso listo para la llamada.
9. Con la llamada autorizada, el picker ve **Registrar llamada** en el producto, con el nombre y el teléfono del cliente. Elige lo que respondió: aceptar lo disponible, omitir, sustituir o agregar otro producto (con su código y cantidad; el producto nuevo aparece en la lista para recogerlo) o cancelar todo el pedido. Un producto decidido por el cliente ya no frena el cierre del pedido; si el cliente cancela, el picker queda libre y el asignador ve el pedido cancelado.
10. Si el cliente no contesta, en el mismo diálogo toca **No contesta**: cada intento queda registrado. Al tercero, el caso vuelve al experto con las horas de las llamadas, y decide **Autorizar omitir** (el producto se quita del pedido) o **Seguir esperando** (el picker vuelve a tener tres intentos, aunque el pedido ya pasó su hora límite). Nada se sustituye ni se omite solo.

| Comando                       | Qué hace                                                  |
| ----------------------------- | --------------------------------------------------------- |
| `pnpm dev`                    | Inicia la API y el frontend con recarga automática        |
| `pnpm test`                   | Ejecuta las pruebas de todos los paquetes                 |
| `pnpm typecheck`              | Revisa los tipos de TypeScript                            |
| `pnpm lint`                   | Busca errores probables en el código con Oxlint           |
| `pnpm format`                 | Da formato al código con Prettier                         |
| `pnpm format:check`           | Revisa el formato sin cambiar archivos                    |
| `pnpm db:up` / `pnpm db:down` | Inicia o detiene la base de datos                         |
| `pnpm db:migrate`             | Aplica las migraciones pendientes                         |
| `pnpm db:seed`                | Borra los datos y carga los de demostración               |
| `pnpm build`                  | Construye la web para producción                          |
| `pnpm start`                  | Aplica las migraciones e inicia el servidor de producción |

### Estructura

```
apps/
├── api/        API en Node.js con Express
└── web/        Frontend en React con Vite
packages/
└── shared/     Tipos y reglas del negocio compartidos
docs/           Requisitos del proyecto
```

## Despliegue

En producción hay un solo servidor: Express responde las rutas `/api` y además sirve la web ya construida (`apps/web/dist`). Así la web y la API comparten dominio y la cookie de sesión funciona sin configurar CORS. En desarrollo, en cambio, la web la sirve Vite, que reenvía `/api` a la API.

La app se despliega en [Render](https://render.com) (servidor) y [Neon](https://neon.com) (PostgreSQL), ambos en plan gratuito.

1. **Neon:** crear un proyecto y copiar su cadena de conexión.
2. **Render:** crear un _Web Service_ conectado a este repositorio, con:
   - Build command: `pnpm install --frozen-lockfile --prod=false && pnpm build`
   - Start command: `pnpm start`
   - Variables de entorno: `DATABASE_URL` (la de Neon), `NODE_ENV=production` y `NODE_VERSION=24`.
3. **Datos de demostración:** desde la PC, ejecutar el seed contra la base de Neon. Las variables escritas en la terminal tienen prioridad sobre las del archivo `.env`. En PowerShell:

   ```
   $env:DATABASE_URL="<cadena de conexión de Neon>"; $env:DEMO_PASSWORD="<contraseña para la demo>"; pnpm db:seed; Remove-Item Env:DATABASE_URL, Env:DEMO_PASSWORD
   ```

Notas:

- `--prod=false` instala también las dependencias de desarrollo: con `NODE_ENV=production` pnpm las omitiría, y hacen falta Vite para construir la web y `tsx` para ejecutar la API.
- `pnpm start` aplica las migraciones pendientes antes de iniciar, así la base queda al día en cada despliegue.
- En el plan gratuito de Render el servidor se duerme tras 15 minutos sin visitas; la primera visita después tarda cerca de un minuto. Conviene abrir la app un rato antes de una demostración.
- Los pedidos de demostración dependen de la hora en que se cargan, así que antes de una demostración hay que volver a ejecutar el seed.

## Etapas

1. Pedido del picker: cuentas, asignación, lista por secciones y progreso persistente. **Terminada y desplegada.**
2. Pausa de pedidos y tiempo real (**implementados**), y flujo de faltantes con los cinco roles.
3. Escaneo de códigos de barras, buscador del catálogo y pedidos con apoyo.

Los datos de demostración son ficticios.

## Licencia

[MIT](LICENSE)
