// Tiempo real con Socket.IO (REQUISITOS 9): avisa a las pantallas que algo cambió para que vuelvan
// a pedir sus datos a la API. El socket no lleva datos: así los permisos y las consultas viven en
// un solo lugar, la API REST.
import { ORDERS_CHANGED_EVENT, type SessionUser } from '@pickflow/shared';
import cookieParser from 'cookie-parser';
import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type pg from 'pg';
import { Server } from 'socket.io';
import { SESSION_COOKIE } from './auth/middleware.ts';
import { findSessionUser } from './auth/sessions.ts';

/** A quién avisar cuando cambia un pedido. */
export type OrderNotifier = {
  /** Avisa a los asignadores y a los pickers indicados (los afectados por el cambio). */
  ordersChanged(pickerIds: number[]): void;
};

/** No avisa a nadie. Lo usan las pruebas que no necesitan tiempo real. */
export const silentNotifier: OrderNotifier = { ordersChanged: () => {} };

// Cada usuario entra a la sala de su rol; el picker, además, a la suya propia, porque cada picker
// solo debe enterarse de los cambios de su pedido.
const roleRoom = (role: string) => `role:${role}`;
const pickerRoom = (pickerId: number) => `picker:${pickerId}`;

/** Lo que Socket.IO guarda de cada conexión: el usuario de la sesión. */
type SocketData = { user: SessionUser };

// cookie-parser deja las cookies en la petición del handshake, igual que en Express.
type RequestWithCookies = IncomingMessage & { cookies?: Record<string, string> };

/**
 * Crea el servidor de tiempo real, todavía sin unir al servidor HTTP: la aplicación Express necesita
 * el notificador antes de existir, y Socket.IO debe unirse después (ver attachRealtimeServer).
 */
export function createRealtimeServer(pool: pg.Pool): Server {
  const io = new Server<object, object, object, SocketData>();

  // Misma regla que la API: sin una sesión válida no hay conexión.
  io.use(async (socket, next) => {
    const token = (socket.request as RequestWithCookies).cookies?.[SESSION_COOKIE];
    try {
      const user = typeof token === 'string' ? await findSessionUser(pool, token) : null;
      if (!user) {
        next(new Error('Inicia sesión para continuar'));
        return;
      }
      socket.data.user = user;
      next();
    } catch (error) {
      // Si la base no responde, se rechaza la conexión; el cliente reintenta solo.
      console.error(error);
      next(new Error('No se pudo verificar la sesión'));
    }
  });

  io.on('connection', (socket) => {
    const { user } = socket.data;
    void socket.join(roleRoom(user.role));
    if (user.role === 'picker') {
      void socket.join(pickerRoom(user.id));
    }
  });

  return io;
}

/**
 * Une Socket.IO al servidor HTTP que ya tiene la aplicación Express. El orden importa: Socket.IO
 * toma las peticiones a /socket.io y deja pasar las demás solo a los manejadores que ya existían;
 * si Express se agregara después, ambos responderían la misma petición.
 */
export function attachRealtimeServer(io: Server, httpServer: HttpServer): void {
  io.attach(httpServer);
  // Los middlewares de Express sirven en el handshake de Socket.IO; se agregan después de unirlo
  // porque antes no existe io.engine.
  io.engine.use(cookieParser());
}

export function createOrderNotifier(io: Server): OrderNotifier {
  return {
    ordersChanged(pickerIds) {
      const rooms = [roleRoom('dispatcher'), ...pickerIds.map(pickerRoom)];
      io.to(rooms).emit(ORDERS_CHANGED_EVENT);
    },
  };
}
