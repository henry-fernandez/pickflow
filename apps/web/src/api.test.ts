import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiRequest, setUnauthorizedHandler } from './api.ts';

// Reemplaza fetch por una función que siempre devuelve la respuesta indicada.
function mockFetch(response: Response): void {
  vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(response));
}

afterEach(() => {
  vi.unstubAllGlobals();
  setUnauthorizedHandler(() => {});
});

describe('apiRequest', () => {
  it('devuelve el JSON de una respuesta correcta', async () => {
    mockFetch(Response.json({ id: 1 }));
    expect(await apiRequest('GET', '/api/algo')).toEqual({ id: 1 });
  });

  it('devuelve undefined en una respuesta 204', async () => {
    mockFetch(new Response(null, { status: 204 }));
    expect(await apiRequest('POST', '/api/algo')).toBeUndefined();
  });

  it('envía el cuerpo como JSON', async () => {
    mockFetch(new Response(null, { status: 204 }));
    await apiRequest('POST', '/api/algo', { pickerId: 2 });
    expect(fetch).toHaveBeenCalledWith('/api/algo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"pickerId":2}',
    });
  });

  it('lanza ApiError con el mensaje de la API', async () => {
    mockFetch(Response.json({ error: 'Faltan unidades por recoger' }, { status: 409 }));
    await expect(apiRequest('POST', '/api/algo')).rejects.toEqual(
      new ApiError(409, 'Faltan unidades por recoger'),
    );
  });

  it('incluye el código del error cuando la API lo envía', async () => {
    mockFetch(
      Response.json(
        { error: 'Hay pedidos pendientes de ventanas anteriores', code: 'EARLIER_WINDOW_PENDING' },
        { status: 409 },
      ),
    );
    await expect(apiRequest('POST', '/api/algo')).rejects.toMatchObject({
      status: 409,
      code: 'EARLIER_WINDOW_PENDING',
    });
  });

  it('usa un mensaje genérico si la respuesta de error no es JSON', async () => {
    mockFetch(new Response('Bad Gateway', { status: 502 }));
    await expect(apiRequest('GET', '/api/algo')).rejects.toThrow('No se pudo completar la acción');
  });

  it('avisa cuando la sesión ya no es válida (401)', async () => {
    const onUnauthorized = vi.fn<() => void>();
    setUnauthorizedHandler(onUnauthorized);
    mockFetch(Response.json({ error: 'Inicia sesión para continuar' }, { status: 401 }));
    await expect(apiRequest('GET', '/api/algo')).rejects.toThrow(ApiError);
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });
});
