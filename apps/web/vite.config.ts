// Configuración de Vite. En desarrollo, las rutas /api y la conexión de tiempo real (/socket.io) se
// reenvían a la API, así la web y la API comparten origen y la cookie de sesión viaja sola.
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
      // ws: true reenvía también las conexiones WebSocket.
      '/socket.io': { target: 'http://localhost:3000', ws: true },
    },
  },
});
