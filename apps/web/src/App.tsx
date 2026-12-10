// Pantalla provisional: comprueba que el frontend, la API y la base de datos se comunican.
import { useEffect, useState } from 'react';
import { CLOSING_MARGIN_MINUTES } from '@pickflow/shared';

type Health = { api: string; database: string } | 'loading' | 'error';

export function App() {
  const [health, setHealth] = useState<Health>('loading');

  useEffect(() => {
    fetch('/api/health')
      .then((response) => response.json() as Promise<{ api: string; database: string }>)
      .then(setHealth)
      .catch(() => setHealth('error'));
  }, []);

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: '2rem' }}>
      <h1>PickFlow</h1>
      {health === 'loading' && <p>Comprobando la API…</p>}
      {health === 'error' && <p>No se pudo conectar con la API. ¿Está corriendo `pnpm dev`?</p>}
      {typeof health === 'object' && (
        <ul>
          <li>API: {health.api}</li>
          <li>Base de datos: {health.database}</li>
        </ul>
      )}
      <p>Margen de cierre antes de la ventana: {CLOSING_MARGIN_MINUTES} minutos.</p>
    </main>
  );
}
