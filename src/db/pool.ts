import sql from 'mssql/msnodesqlv8';
import type { DbConfig } from '../config/index';

const pools = new Map<string, sql.ConnectionPool>();

export async function getPool(
  dbKey: string,
  config: DbConfig,
): Promise<sql.ConnectionPool> {
  const existing = pools.get(dbKey);
  if (existing) return existing;

  const pool = new sql.ConnectionPool(config as sql.config);
  try {
    await pool.connect();
    pools.set(dbKey, pool);
    return pool;
  } catch (err) {
    await pool.close().catch(() => {});
    throw err;
  }
}

export function evictPool(dbKey: string): void {
  const pool = pools.get(dbKey);
  if (!pool) return;
  pool.close().catch(() => {});
  pools.delete(dbKey);
}

export function clearAllPools(): void {
  for (const [key, pool] of pools.entries()) {
    pool.close().catch(() => {});
    pools.delete(key);
  }
}
