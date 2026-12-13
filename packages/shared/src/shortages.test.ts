import { describe, expect, it } from 'vitest';
import { canShortageTransition } from './shortages.ts';

describe('canShortageTransition', () => {
  it('permite al almacenero responder encontrado o no encontrado', () => {
    expect(canShortageTransition('warehouse_search', 'found', 'warehouse_clerk')).toBe(true);
    expect(canShortageTransition('warehouse_search', 'expert_review', 'warehouse_clerk')).toBe(
      true,
    );
  });

  it('rechaza la respuesta si la da otro rol', () => {
    expect(canShortageTransition('warehouse_search', 'expert_review', 'picker')).toBe(false);
    expect(canShortageTransition('warehouse_search', 'found', 'dispatcher')).toBe(false);
  });

  it('el picker cierra un caso abierto al completar el producto', () => {
    expect(canShortageTransition('warehouse_search', 'found', 'picker')).toBe(true);
    expect(canShortageTransition('expert_review', 'found', 'picker')).toBe(true);
    expect(canShortageTransition('customer_call', 'found', 'picker')).toBe(true);
  });

  it('el experto puede pedir seguir buscando o autorizar la llamada', () => {
    expect(canShortageTransition('expert_review', 'warehouse_search', 'expert')).toBe(true);
    expect(canShortageTransition('expert_review', 'customer_call', 'expert')).toBe(true);
    expect(canShortageTransition('warehouse_search', 'customer_call', 'expert')).toBe(false);
    expect(canShortageTransition('expert_review', 'customer_call', 'warehouse_clerk')).toBe(false);
  });

  it('no permite cambiar un caso ya encontrado', () => {
    expect(canShortageTransition('found', 'expert_review', 'warehouse_clerk')).toBe(false);
  });

  it('no permite volver a responder un caso que ya pasó al experto', () => {
    expect(canShortageTransition('expert_review', 'found', 'warehouse_clerk')).toBe(false);
  });

  it('solo el picker registra la respuesta del cliente, y solo con la llamada autorizada', () => {
    expect(canShortageTransition('customer_call', 'customer_decided', 'picker')).toBe(true);
    expect(canShortageTransition('expert_review', 'customer_decided', 'picker')).toBe(false);
    expect(canShortageTransition('customer_call', 'customer_decided', 'expert')).toBe(false);
  });

  it('un caso decidido por el cliente o cerrado por cancelación no cambia más', () => {
    expect(canShortageTransition('customer_decided', 'found', 'picker')).toBe(false);
    expect(canShortageTransition('order_cancelled', 'warehouse_search', 'expert')).toBe(false);
  });

  it('el picker pasa al experto un cliente que no contesta, solo desde la llamada', () => {
    expect(canShortageTransition('customer_call', 'no_answer', 'picker')).toBe(true);
    expect(canShortageTransition('expert_review', 'no_answer', 'picker')).toBe(false);
    expect(canShortageTransition('customer_call', 'no_answer', 'expert')).toBe(false);
  });

  it('con un cliente que no contesta, el experto omite o sigue esperando; nadie más', () => {
    expect(canShortageTransition('no_answer', 'expert_omitted', 'expert')).toBe(true);
    expect(canShortageTransition('no_answer', 'customer_call', 'expert')).toBe(true);
    expect(canShortageTransition('no_answer', 'expert_omitted', 'picker')).toBe(false);
    expect(canShortageTransition('no_answer', 'customer_decided', 'picker')).toBe(false);
    expect(canShortageTransition('customer_call', 'expert_omitted', 'expert')).toBe(false);
  });

  it('un caso omitido por el experto no cambia más', () => {
    expect(canShortageTransition('expert_omitted', 'customer_call', 'expert')).toBe(false);
    expect(canShortageTransition('expert_omitted', 'found', 'picker')).toBe(false);
  });
});
