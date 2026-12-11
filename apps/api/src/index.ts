// Punto de entrada de la API: crea la aplicación y la pone a escuchar.
import { createApp } from './app.ts';
import { config } from './config.ts';
import { isDatabaseUp } from './db/pool.ts';

const app = createApp(isDatabaseUp);

app.listen(config.port, () => {
  console.log(`API de PickFlow en http://localhost:${config.port}`);
});
