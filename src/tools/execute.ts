import { getPool, evictPool } from '../db/pool';
import type { DbConfigs } from '../config/index';

export type ExecuteSqlResult =
  | { rows: Record<string, unknown>[] }
  | { rowsAffected: number };

export async function executeSql(
  dbConfigs: DbConfigs,
  query: string,
  dbKey?: string,
): Promise<ExecuteSqlResult> {
  const key = dbKey ?? Object.keys(dbConfigs)[0];
  const config = dbConfigs[key];
  if (!config) {
    throw new Error(
      `Unknown dbKey "${dbKey}". Available: ${Object.keys(dbConfigs).join(', ')}`,
    );
  }

  let pool;
  try {
    pool = await getPool(key, config);
  } catch (err) {
    evictPool(key);
    throw new Error(`Failed to connect to "${key}": ${(err as Error).message}`);
  }

  try {
    const result = await pool.request().query(query);
    if (result.recordset !== undefined) {
      return { rows: result.recordset as Record<string, unknown>[] };
    }
    return { rowsAffected: result.rowsAffected[0] ?? 0 };
  } catch (err) {
    throw new Error(`Query failed on "${key}": ${(err as Error).message}`);
  }
}
