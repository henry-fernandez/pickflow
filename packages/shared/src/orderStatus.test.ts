import { describe, expect, it } from 'vitest';
import { canTransition } from './orderStatus.ts';

describe('canTransition', () => {
  it('permite al asignador asignar y desasignar', () => {
    expect(canTransition('pending', 'assigned', 'dispatcher')).toBe(true);
    expect(canTransition('assigned', 'pending', 'dispatcher')).toBe(true);
  });

  it('permite al picker confirmar y cerrar', () => {
    expect(canTransition('assigned', 'picking', 'picker')).toBe(true);
    expect(canTransition('picking', 'closed', 'picker')).toBe(true);
  });

  it('rechaza saltarse estados', () => {
    expect(canTransition('pending', 'picking', 'picker')).toBe(false);
    expect(canTransition('assigned', 'closed', 'picker')).toBe(false);
  });

  it('rechaza el cambio si lo intenta otro rol', () => {
    expect(canTransition('pending', 'assigned', 'picker')).toBe(false);
    expect(canTransition('picking', 'closed', 'dispatcher')).toBe(false);
  });

  it('no permite desasignar un pedido que ya está en armado', () => {
    expect(canTransition('picking', 'pending', 'dispatcher')).toBe(false);
  });

  it('permite al picker pausar y al asignador reanudar asignando el pedido', () => {
    expect(canTransition('picking', 'paused', 'picker')).toBe(true);
    expect(canTransition('paused', 'assigned', 'dispatcher')).toBe(true);
  });

  it('no permite al asignador pausar ni al picker reanudar', () => {
    expect(canTransition('picking', 'paused', 'dispatcher')).toBe(false);
    expect(canTransition('paused', 'assigned', 'picker')).toBe(false);
  });

  it('solo se pausa un pedido en armado', () => {
    expect(canTransition('assigned', 'paused', 'picker')).toBe(false);
    expect(canTransition('paused', 'picking', 'picker')).toBe(false);
  });

  it('no permite salir de un pedido cerrado', () => {
    expect(canTransition('closed', 'picking', 'picker')).toBe(false);
  });
});
