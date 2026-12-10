// Aplicación Express: rutas y middlewares. Se separa de index.ts para poder probarla sin abrir un puerto.
import express from 'express';

export function createApp(checkDatabase: () => Promise<boolean>) {
  const app = express();
  app.use(express.json());

  // Estado del servicio: lo usa el frontend para mostrar si la API y la base están disponibles.
  app.get('/api/health', async (_req, res) => {
    const database = await checkDatabase();
    res.status(database ? 200 : 503).json({ api: 'ok', database: database ? 'ok' : 'unavailable' });
  });

  return app;
}
