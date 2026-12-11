// Punto de entrada de la API: arma el servidor HTTP con la aplicación y el tiempo real, y lo pone a
// escuchar.
import { createServer } from 'node:http';
import { createApp } from './app.ts';
import { config } from './config.ts';
import { pool } from './db/pool.ts';
import { attachRealtimeServer, createOrderNotifier, createRealtimeServer } from './realtime.ts';

// Express y Socket.IO comparten el mismo servidor HTTP: una sola URL y la misma cookie de sesión.
const io = createRealtimeServer(pool);
const server = createServer(createApp(pool, createOrderNotifier(io)));
attachRealtimeServer(io, server);

server.listen(config.port, () => {
  console.log(`API de PickFlow en http://localhost:${config.port}`);
});
