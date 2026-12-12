// Reinicia la base con datos de demostración: usuarios, catálogo y pedidos pendientes del día.
import {
  FIRST_WINDOW_HOUR,
  LARGE_ORDER_MIN_PRODUCTS,
  LAST_WINDOW_HOUR,
  getClosingDeadline,
  getStoreDate,
  getWindowStart,
} from '@pickflow/shared';
import type pg from 'pg';
import { hashPassword } from '../auth/password.ts';
import { demoCustomerNames, demoSections, demoUsers } from './demoData.ts';
import { withTransaction } from './transaction.ts';

const ORDERS_PER_WINDOW = 3;
const LARGE_ORDER_PROBABILITY = 0.2;
const ZERO_STOCK_PROBABILITY = 0.15;
// Reparto de los datos del producto, para que la demo tenga los tres diagnósticos del experto
// (REQUISITOS 7.3): productos que no se venden hace semanas y productos con un ingreso reciente.
const STALE_PRODUCT_PROBABILITY = 0.15;
const RECENT_RECEIPT_PROBABILITY = 0.2;
const HOUR_MS = 60 * 60 * 1000;

export async function seedDemoData(pool: pg.Pool, demoPassword: string, now: Date): Promise<void> {
  const passwordHash = await hashPassword(demoPassword);
  await withTransaction(pool, async (client) => {
    await deleteAllData(client);
    await insertUsers(client, passwordHash);
    const productIds = await insertCatalog(client, now);
    await insertOrders(client, productIds, now);
  });
}

async function deleteAllData(client: pg.PoolClient): Promise<void> {
  // RESTART IDENTITY vuelve a numerar los ids desde 1, para que la demo sea predecible.
  await client.query(`
    TRUNCATE shortage_events, shortages, order_events, order_items, orders, sessions, products,
      sections, users
    RESTART IDENTITY
  `);
}

async function insertUsers(client: pg.PoolClient, passwordHash: string): Promise<void> {
  for (const user of demoUsers) {
    await client.query(
      'INSERT INTO users (username, display_name, role, password_hash) VALUES ($1, $2, $3, $4)',
      [user.username, user.displayName, user.role, passwordHash],
    );
  }
}

/** Inserta secciones y productos, y devuelve los ids de los productos. */
async function insertCatalog(client: pg.PoolClient, now: Date): Promise<number[]> {
  const productIds: number[] = [];
  for (const [index, section] of demoSections.entries()) {
    const sectionResult = await client.query<{ id: number }>(
      'INSERT INTO sections (name, route_order) VALUES ($1, $2) RETURNING id',
      [section.name, index + 1],
    );
    const sectionId = sectionResult.rows[0]!.id;

    for (const productName of section.products) {
      const product = makeProductData(now);
      const productResult = await client.query<{ id: number }>(
        `INSERT INTO products (code, name, section_id, system_stock, last_receipt_at,
                               last_receipt_quantity, last_sale_at, daily_sales)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [
          makeProductCode(productIds.length + 1),
          productName,
          sectionId,
          product.systemStock,
          product.lastReceiptAt,
          product.lastReceiptQuantity,
          product.lastSaleAt,
          product.dailySales,
        ],
      );
      productIds.push(productResult.rows[0]!.id);
    }
  }
  return productIds;
}

type ProductData = {
  systemStock: number;
  lastReceiptAt: Date;
  lastReceiptQuantity: number;
  lastSaleAt: Date;
  dailySales: number;
};

/**
 * Stock, último ingreso y ventas inventados, con fechas relativas a `now`. Hay tres perfiles:
 * productos con stock que no se venden hace semanas, productos con un ingreso de los últimos días
 * y productos con ventas normales. Algunos quedan con stock 0, para que haya faltantes con y sin
 * stock registrado.
 */
function makeProductData(now: Date): ProductData {
  const lastReceiptQuantity = randomInteger(6, 48);
  const profile = Math.random();
  if (profile < STALE_PRODUCT_PROBABILITY) {
    return {
      systemStock: randomInteger(3, 30),
      lastReceiptAt: hoursAgo(now, randomInteger(30 * 24, 90 * 24)),
      lastReceiptQuantity,
      lastSaleAt: hoursAgo(now, randomInteger(15 * 24, 60 * 24)),
      dailySales: 0,
    };
  }
  const isRecentReceipt = profile < STALE_PRODUCT_PROBABILITY + RECENT_RECEIPT_PROBABILITY;
  return {
    systemStock: Math.random() < ZERO_STOCK_PROBABILITY ? 0 : randomInteger(1, 40),
    // Un ingreso reciente cae dentro de los últimos 3 días; uno normal, entre 5 y 30 días atrás.
    lastReceiptAt: isRecentReceipt
      ? hoursAgo(now, randomInteger(1, 3 * 24 - 1))
      : hoursAgo(now, randomInteger(5 * 24, 30 * 24)),
    lastReceiptQuantity,
    lastSaleAt: hoursAgo(now, randomInteger(1, 48)),
    dailySales: randomInteger(5, 200) / 10,
  };
}

function hoursAgo(now: Date, hours: number): Date {
  return new Date(now.getTime() - hours * HOUR_MS);
}

/** Código de 13 dígitos con forma de código de barras; es inventado. */
function makeProductCode(productNumber: number): string {
  return `775${String(productNumber).padStart(10, '0')}`;
}

async function insertOrders(client: pg.PoolClient, productIds: number[], now: Date): Promise<void> {
  const windowStarts = getUpcomingWindowStarts(now);

  for (const [index, customerName] of demoCustomerNames.entries()) {
    // Se reparten de a tres por ventana, empezando por la más próxima.
    const windowIndex = Math.min(Math.floor(index / ORDERS_PER_WINDOW), windowStarts.length - 1);
    const orderResult = await client.query<{ id: number }>(
      `INSERT INTO orders (customer_name, customer_phone, window_start)
       VALUES ($1, $2, $3) RETURNING id`,
      [customerName, makePhoneNumber(index), windowStarts[windowIndex]],
    );
    await insertOrderItems(client, orderResult.rows[0]!.id, productIds);
  }
}

/**
 * Ventanas de hoy cuya hora límite todavía no pasó. Si ya no queda ninguna (de noche),
 * se usan las de mañana, para que la demo siempre tenga pedidos que asignar.
 */
export function getUpcomingWindowStarts(now: Date): Date[] {
  const today = getStoreDate(now);
  const upcomingToday = getWindowStartsOfDay(today).filter(
    (windowStart) => getClosingDeadline(windowStart) > now,
  );
  if (upcomingToday.length > 0) {
    return upcomingToday;
  }
  const tomorrow = getStoreDate(new Date(now.getTime() + 24 * 60 * 60_000));
  return getWindowStartsOfDay(tomorrow);
}

function getWindowStartsOfDay(storeDate: string): Date[] {
  const windowStarts: Date[] = [];
  for (let hour = FIRST_WINDOW_HOUR; hour <= LAST_WINDOW_HOUR; hour++) {
    windowStarts.push(getWindowStart(storeDate, hour));
  }
  return windowStarts;
}

/** Teléfono visiblemente ficticio (900 000 0XX). */
function makePhoneNumber(index: number): string {
  return `900 000 ${String(index).padStart(3, '0')}`;
}

async function insertOrderItems(
  client: pg.PoolClient,
  orderId: number,
  productIds: number[],
): Promise<void> {
  // Algunos pedidos son grandes (REQUISITOS 4) para que la marca de pedido grande se vea.
  const productCount =
    Math.random() < LARGE_ORDER_PROBABILITY
      ? randomInteger(LARGE_ORDER_MIN_PRODUCTS, 40)
      : randomInteger(5, 25);

  for (const productId of pickRandomItems(productIds, productCount)) {
    // La mayoría de los productos se piden de a una unidad.
    const quantity = Math.random() < 0.6 ? 1 : randomInteger(2, 5);
    await client.query(
      'INSERT INTO order_items (order_id, product_id, quantity) VALUES ($1, $2, $3)',
      [orderId, productId, quantity],
    );
  }
}

/** Número entero al azar entre min y max, ambos incluidos. */
function randomInteger(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/** Elige `count` elementos distintos al azar: baraja una copia y toma los primeros. */
function pickRandomItems<T>(items: T[], count: number): T[] {
  // Barajado de Fisher-Yates: cada orden posible tiene la misma probabilidad.
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = randomInteger(0, i);
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }
  return shuffled.slice(0, count);
}
