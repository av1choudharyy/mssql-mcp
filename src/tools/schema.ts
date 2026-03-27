import sql from 'mssql/msnodesqlv8';
import { getPool, evictPool } from '../db/pool';
import type { DbConfigs } from '../config/index';

export interface ColumnInfo {
  column_name: string;
  data_type: string;
  is_nullable: string;
  max_length: number | null;
  default_value: string | null;
  is_primary_key: number;
}

export interface TableInfo {
  schema_name: string;
  table_name: string;
  row_count: number;
}

async function getPoolForKey(dbConfigs: DbConfigs, dbKey?: string) {
  const key = dbKey ?? Object.keys(dbConfigs)[0];
  const config = dbConfigs[key];
  if (!config) {
    throw new Error(`Unknown dbKey "${dbKey}". Available: ${Object.keys(dbConfigs).join(', ')}`);
  }
  try {
    return { pool: await getPool(key, config), key };
  } catch (err) {
    evictPool(key);
    throw new Error(`Failed to connect to "${key}": ${(err as Error).message}`);
  }
}

export async function listTables(
  dbConfigs: DbConfigs,
  dbKey?: string,
  schema?: string,
): Promise<TableInfo[]> {
  const { pool } = await getPoolForKey(dbConfigs, dbKey);
  const req = pool.request();

  let query = `
    SELECT
      s.name AS schema_name,
      t.name AS table_name,
      SUM(p.rows) AS row_count
    FROM sys.tables t
    INNER JOIN sys.schemas s ON t.schema_id = s.schema_id
    INNER JOIN sys.partitions p ON t.object_id = p.object_id AND p.index_id IN (0, 1)
  `;

  if (schema) {
    req.input('schema', sql.NVarChar, schema);
    query += ' WHERE s.name = @schema';
  }

  query += ' GROUP BY s.name, t.name ORDER BY s.name, t.name';

  const result = await req.query(query);
  return result.recordset as TableInfo[];
}

export async function getTableSchema(
  dbConfigs: DbConfigs,
  table: string,
  dbKey?: string,
): Promise<ColumnInfo[]> {
  const { pool } = await getPoolForKey(dbConfigs, dbKey);

  let schemaName = 'dbo';
  let tableName = table;

  if (table.includes('.')) {
    const parts = table.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new Error(
        `Invalid table name "${table}". Use "table" or "schema.table" format (e.g. "Orders" or "dbo.Orders").`,
      );
    }
    schemaName = parts[0];
    tableName = parts[1];
  }

  const req = pool.request();
  req.input('schema', sql.NVarChar, schemaName);
  req.input('table', sql.NVarChar, tableName);

  const query = `
    SELECT
      c.name AS column_name,
      tp.name AS data_type,
      c.is_nullable,
      CASE WHEN tp.name IN ('nvarchar','varchar','nchar','char') THEN c.max_length ELSE NULL END AS max_length,
      dc.definition AS default_value,
      CASE WHEN ic.column_id IS NOT NULL THEN 1 ELSE 0 END AS is_primary_key
    FROM sys.columns c
    INNER JOIN sys.types tp ON c.user_type_id = tp.user_type_id
    INNER JOIN sys.tables t ON c.object_id = t.object_id
    INNER JOIN sys.schemas s ON t.schema_id = s.schema_id
    LEFT JOIN sys.default_constraints dc ON c.default_object_id = dc.object_id
    LEFT JOIN sys.index_columns ic
      ON ic.object_id = t.object_id
      AND ic.column_id = c.column_id
      AND ic.index_id = (
        SELECT i.index_id FROM sys.indexes i
        WHERE i.object_id = t.object_id AND i.is_primary_key = 1
      )
    WHERE s.name = @schema AND t.name = @table
    ORDER BY c.column_id
  `;

  const result = await req.query(query);
  return result.recordset as ColumnInfo[];
}
