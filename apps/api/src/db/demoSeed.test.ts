import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestPool } from '../testing/testDatabase.ts';
import { getUpcomingWindowStarts, seedDemoData } from './demoSeed.ts';
import { runMigrations } from './migrations.ts';

const pool = createTestPool();
afterAll(() => pool.end());

describe('runMigrations', () => {
  it('no vuelve a aplicar migraciones que ya están aplicadas', async () => {
    expect(await runMigrations(pool)).toEqual([]);
  });
});

describe('seedDemoData', () => {
  // 10:00 en Lima: quedan ventanas desde las 11:00 (la de 10:00 ya pasó su hora límite).
  const now = new Date('2026-12-10T10:00:00-05:00');
  beforeAll(() => seedDemoData(pool, 'clave-demo', now));

  it('crea los usuarios de los cinco roles', async () => {
    const result = await pool.query<{ role: string }>(
      'SELECT DISTINCT role FROM users ORDER BY role',
    );
    expect(result.rows.map((row) => row.role)).toEqual([
      'dispatcher',
      'expert',
      'picker',
      'support_area',
      'warehouse_clerk',
    ]);
  });

  it('crea pedidos pendientes, sin picker y con productos', async () => {
    const result = await pool.query<{ status: string; picker_id: number | null; items: string }>(
      `SELECT status, picker_id, (SELECT count(*) FROM order_items WHERE order_id = orders.id) AS items
       FROM orders`,
    );
    expect(result.rows.length).toBeGreaterThan(0);
    for (const order of result.rows) {
      expect(order.status).toBe('pending');
      expect(order.picker_id).toBeNull();
      expect(Number(order.items)).toBeGreaterThanOrEqual(5);
    }
  });

  it('solo usa ventanas cuya hora límite todavía no pasó', async () => {
    const result = await pool.query<{ first_window: Date }>(
      'SELECT min(window_start) AS first_window FROM orders',
    );
    expect(result.rows[0]!.first_window).toEqual(new Date('2026-12-10T11:00:00-05:00'));
  });

  it('reemplaza los datos anteriores al volver a ejecutarse', async () => {
    await seedDemoData(pool, 'clave-demo', now);
    const result = await pool.query<{ count: string }>('SELECT count(*) FROM users');
    expect(Number(result.rows[0]!.count)).toBe(8);
  });
});

describe('getUpcomingWindowStarts', () => {
  it('usa las ventanas de mañana cuando ya no queda ninguna hoy', () => {
    // 22:30 en Lima: la última ventana (22:00) cerró a las 21:45.
    const windows = getUpcomingWindowStarts(new Date('2026-12-10T22:30:00-05:00'));
    expect(windows[0]).toEqual(new Date('2026-12-11T07:00:00-05:00'));
    expect(windows).toHaveLength(16);
  });
});

describe('restricciones del esquema', () => {
  it('rechaza una ventana que no empieza en punto', async () => {
    await expect(
      pool.query(
        `INSERT INTO orders (customer_name, customer_phone, window_start)
         VALUES ('Cliente', '900', '2026-12-10T10:30:00-05:00')`,
      ),
    ).rejects.toThrow(/window_start_is_valid_hour/);
  });

  it('no permite dos pedidos activos para el mismo picker', async () => {
    const assign = `UPDATE orders SET status = 'assigned', picker_id = 2
                    WHERE id = (SELECT min(id) FROM orders WHERE status = 'pending')`;
    await pool.query(assign);
    await expect(pool.query(assign)).rejects.toThrow(/one_active_order_per_picker/);
  });

  it('no permite recoger más unidades de las pedidas', async () => {
    await expect(
      pool.query('UPDATE order_items SET picked_quantity = quantity + 1 WHERE id = 1'),
    ).rejects.toThrow(/picked_quantity_in_range/);
  });
});
