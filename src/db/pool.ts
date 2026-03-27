import sql from 'mssql/msnodesqlv8';
import type { DbConfig } from '../config/index';

const pools = new Map<string, sql.ConnectionPool>();
const pending = new Map<string, Promise<sql.ConnectionPool>>();

export async function getPool(
  dbKey: string,
  config: DbConfig,
): Promise<sql.ConnectionPool> {
  const existing = pools.get(dbKey);
  if (existing) return existing;

  const inflight = pending.get(dbKey);
  if (inflight) return inflight;

  const promise = (async () => {
    const pool = new sql.ConnectionPool(config as sql.config);
    try {
      await pool.connect();
      pools.set(dbKey, pool);
      return pool;
    } catch (err) {
      await pool.close().catch(() => {});
      throw err;
    } finally {
      pending.delete(dbKey);
    }
  })();

  pending.set(dbKey, promise);
  return promise;
}

export function evictPool(dbKey: string): void {
  const pool = pools.get(dbKey);
  if (pool) {
    pool.close().catch(() => {});
    pools.delete(dbKey);
  }
  pending.delete(dbKey);
}

export function clearAllPools(): void {
  for (const pool of pools.values()) {
    pool.close().catch(() => {});
  }
  pools.clear();
  pending.clear();
}
