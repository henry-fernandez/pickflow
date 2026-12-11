import { describe, expect, it } from 'vitest';
import { createSerialRefresh } from './useSerialRefresh.ts';

/** Carga de prueba que no termina hasta que la prueba la libera, para simular una red lenta. */
function createControlledLoad(results: boolean[] = []) {
  const pending: (() => void)[] = [];
  let calls = 0;
  const load = () => {
    const result = results[calls] ?? true;
    calls += 1;
    return new Promise<boolean>((resolve) => pending.push(() => resolve(result)));
  };
  // Libera la carga en curso y deja que el bucle siga con la siguiente, si la hay.
  const finishCurrent = async () => {
    pending.shift()?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return { load, finishCurrent, getCalls: () => calls };
}

describe('createSerialRefresh', () => {
  it('junta los avisos que llegan durante una carga en una sola carga más', async () => {
    const { load, finishCurrent, getCalls } = createControlledLoad();
    const refresh = createSerialRefresh(load);

    const first = refresh();
    void refresh();
    void refresh();
    void refresh();
    expect(getCalls()).toBe(1);

    await finishCurrent();
    expect(getCalls()).toBe(2);
    await finishCurrent();
    await first;
    expect(getCalls()).toBe(2);
  });

  it('quien espera la promesa recibe los datos de la carga que pidió', async () => {
    const { load, finishCurrent } = createControlledLoad();
    const refresh = createSerialRefresh(load);

    void refresh();
    let isDone = false;
    const second = refresh().then(() => {
      isDone = true;
    });

    await finishCurrent();
    expect(isDone).toBe(false);
    await finishCurrent();
    await second;
    expect(isDone).toBe(true);
  });

  it('vuelve a cargar si la respuesta se descartó', async () => {
    const { load, finishCurrent, getCalls } = createControlledLoad([false, true]);
    const refresh = createSerialRefresh(load);

    const done = refresh();
    await finishCurrent();
    expect(getCalls()).toBe(2);
    await finishCurrent();
    await done;
    expect(getCalls()).toBe(2);
  });
});
