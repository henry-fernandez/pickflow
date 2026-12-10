# PickFlow — Instrucciones para agentes

## 1. Contexto

PickFlow es una aplicación web para coordinar el armado de pedidos online en un supermercado: asignación, picking y resolución de faltantes entre picker, asignador, almacenero, experto y área de apoyo.

- `README.md`: propósito y estado del proyecto.
- `docs/REQUISITOS.md`: roles, flujos, reglas del negocio y etapas. Es la fuente de verdad del comportamiento.
- No mencionar en el código, los datos ni la documentación el nombre de ninguna empresa ni de sus sistemas reales.

## 2. Objetivo del autor

Es un proyecto de portafolio de un estudiante. Además de funcionar, **el autor debe poder entender y explicar cada parte del código en una entrevista**. Por eso:

- Priorizar soluciones simples, legibles y convencionales sobre soluciones ingeniosas.
- Evitar abstracciones, patrones o dependencias que el proyecto no necesite todavía.
- Al terminar una tarea, explicar brevemente qué se hizo y por qué, en lenguaje claro.

## 3. Autoría y Git

- **No hacer commits, merges, push ni rebase.** El autor revisa los cambios y hace los commits él mismo.
- No agregar líneas `Co-Authored-By` ni ninguna otra atribución en archivos, commits o pull requests.
- No crear ramas ni modificar la configuración de Git.

## 4. Stack

| Parte              | Tecnología                                                                                            |
| ------------------ | ----------------------------------------------------------------------------------------------------- |
| Lenguaje           | TypeScript en todo el proyecto                                                                        |
| Frontend           | React con Vite                                                                                        |
| Backend            | Node.js con Express                                                                                   |
| Base de datos      | PostgreSQL                                                                                            |
| Tiempo real        | Socket.IO                                                                                             |
| Pruebas            | Vitest                                                                                                |
| Gestor de paquetes | pnpm, con un monorepo de dos aplicaciones (`apps/web` y `apps/api`) y un paquete de tipos compartidos |

Estructura: `apps/api` (API), `apps/web` (frontend) y `packages/shared` (tipos y reglas del negocio usados por ambos). PostgreSQL corre en Docker (`docker-compose.yml`) y las credenciales están en `.env`, que nunca se sube a Git.

Comandos de verificación, desde la raíz: `pnpm typecheck`, `pnpm test`, `pnpm lint` y `pnpm format:check`. Los mismos se ejecutan en GitHub Actions en cada push y pull request.

Las librerías concretas (acceso a datos, validación, componentes de interfaz) se deciden al empezar cada etapa y se registran en el README. No agregar dependencias sin explicar por qué hacen falta.

## 5. Flujo de trabajo

### Antes de implementar

- Leer las secciones de `docs/REQUISITOS.md` relacionadas con la tarea.
- Trabajar solo dentro de la etapa actual del proyecto (sección 10 de los requisitos).
- Para cambios grandes o que afecten la estructura, el modelo de datos o un flujo, presentar un plan breve y esperar aprobación.

### Durante la implementación

- Cambios pequeños y verificables.
- Validar en el backend toda regla del negocio, aunque el frontend también la valide.
- Las transiciones de estado de un faltante se validan en un solo lugar del backend.

### Después de implementar

- Ejecutar las pruebas y el chequeo de tipos.
- Informar qué cambió, cómo se verificó y qué quedó pendiente.
- No continuar con otra tarea sin que el autor lo pida.

## 6. Legibilidad del código

El código debe poder leerlo y entenderlo cualquier persona que abra el repositorio, incluido un reclutador que no conoce el proyecto.

### Idioma

| Elemento                                                  | Idioma  |
| --------------------------------------------------------- | ------- |
| Nombres de variables, funciones, tipos, archivos y tablas | Inglés  |
| Comentarios en el código                                  | Español |
| Textos de la interfaz, documentación y mensajes de commit | Español |

Los términos del negocio se traducen siempre igual en el código: pedido = `order`, faltante = `shortage`, ventana horaria = `time window`, hora límite de cierre = `closing deadline`, asignador = `dispatcher`, almacenero = `warehouse clerk`, experto = `expert`, área de apoyo = `support area`. Si aparece un término nuevo, se agrega a esta lista.

### Escritura

- Nombres descriptivos y completos: `closingDeadline`, no `cd` ni `deadline2`.
- Funciones cortas que hagan una sola cosa; si una función necesita un comentario para separar sus partes, probablemente deben ser varias funciones.
- Preferir código directo y explícito sobre trucos compactos.
- Seguir el estilo del formateador y del linter del proyecto.

### Comentarios útiles

- Explicar el **porqué**, no el qué: la decisión, la regla del negocio o el caso borde que no es obvio al leer el código.
- Cuando el código aplica una regla del negocio, citar su sección en `docs/REQUISITOS.md`. Ejemplo: `// Nunca se sustituye sin autorización del cliente (REQUISITOS 7.5).`
- No comentar lo evidente (`// incrementa el contador`) ni dejar código comentado.
- Cada módulo empieza con un comentario breve que dice qué responsabilidad tiene.

## 7. Reglas del negocio que no se pueden romper

- Nunca se sustituye un producto sin la autorización del cliente.
- Un producto solo se omite por decisión del cliente o con autorización del experto; nunca de forma automática.
- La hora límite de cierre es 15 minutos antes del inicio de la ventana horaria.
- Ninguna acción del picker se pierde: cada una se guarda en el momento.
- Toda acción sobre un faltante queda en su historial con usuario y hora.
