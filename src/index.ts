#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import sql from 'mssql';
import { z } from 'zod';
import { loadDbConfigs, type DbConfig, type DbConfigs } from './config';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyFn = (...args: any[]) => unknown;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function errMsg(err: unknown): string {
  if (err == null) return String(err);
  if (Array.isArray(err)) return err.map(errMsg).join('; ');
  if (typeof err !== 'object') return String(err);
  const e = err as any;
  // mssql passes the raw ODBC object as .message — recurse if it's not a string
  const msg = typeof e.message === 'string' ? e.message : e.message ? errMsg(e.message) : '';
  const parts: string[] = [];
  if (msg) parts.push(msg);
  if (e.code) parts.push(`code=${e.code}`);
  if (e.sqlstate ?? e.sqlState) parts.push(`sqlstate=${e.sqlstate ?? e.sqlState}`);
  if (e.originalError) parts.push(`cause: ${errMsg(e.originalError)}`);
  if (!parts.length) {
    // last resort: dump all non-stack keys
    const keys = Object.getOwnPropertyNames(e).filter(k => k !== 'stack');
    return keys.map(k => `${k}=${String(e[k])}`).join(', ') || 'unknown error';
  }
  return parts.join(', ');
}

// --- Connection pool ---

const pools = new Map<string, sql.ConnectionPool>();
const pending = new Map<string, Promise<sql.ConnectionPool>>();

async function getPool(key: string, config: DbConfig): Promise<sql.ConnectionPool> {
  if (pools.has(key)) return pools.get(key)!;
  if (pending.has(key)) return pending.get(key)!;

  const promise = (async () => {
    let pool: sql.ConnectionPool;
    if (config.trustedConnection) {
      // Windows auth: use msnodesqlv8 native ODBC driver (Windows only)
      const { default: sqlNative } = await import('mssql/msnodesqlv8');
      const srv = config.port ? `${config.server},${config.port}` : config.server;
      const connectionString = `Driver={${config.driver}};Server={${srv}};Trusted_Connection=Yes;Encrypt=No;TrustServerCertificate=Yes`;
      pool = new sqlNative.ConnectionPool({ connectionString } as unknown as sql.config) as unknown as sql.ConnectionPool;
    } else {
      // SQL auth: use tedious (cross-platform, no native binary needed)
      pool = new sql.ConnectionPool({
        server: config.server,
        port: config.port,
        user: config.user,
        password: config.password,
        options: { trustServerCertificate: true, encrypt: false },
      });
    }
    pool.on('error', () => {}); // prevent unhandled error events from crashing
    try {
      await pool.connect();
      pools.set(key, pool);
      return pool;
    } catch (err) {
      process.stderr.write(`[mssql-mcp] pool.connect failed for "${key}": ${JSON.stringify(err, Object.getOwnPropertyNames(err instanceof Object ? err : {}))}\n`);
      await pool.close().catch(() => {});
      throw err;
    } finally {
      pending.delete(key);
    }
  })();

  pending.set(key, promise);
  return promise;
}

function evict(key: string): void {
  pools.get(key)?.close().catch(() => {});
  pools.delete(key);
  pending.delete(key);
}

async function poolFor(dbConfigs: DbConfigs, dbKey?: string): Promise<sql.ConnectionPool> {
  const key = dbKey ?? Object.keys(dbConfigs)[0];
  if (!dbConfigs[key]) {
    throw new Error(`Unknown dbKey "${key}". Available: ${Object.keys(dbConfigs).join(', ')}`);
  }
  try {
    return await getPool(key, dbConfigs[key]);
  } catch (err) {
    evict(key);
    throw new Error(`Failed to connect to "${key}": ${errMsg(err)}`);
  }
}

// --- Server ---

(async () => {
  let dbConfigs: DbConfigs;
  try {
    dbConfigs = loadDbConfigs();
  } catch (err) {
    process.stderr.write(`[mssql-mcp] Config error: ${errMsg(err)}\n`);
    process.exit(1);
  }

  const server = new McpServer({ name: 'mssql-mcp', version: '1.0.0' });
  const tool = server.tool.bind(server) as AnyFn;

  const keys = Object.keys(dbConfigs);
  const dbKeySchema = keys.length > 1
    ? { dbKey: z.string().optional().describe(`Server key. Available: ${keys.join(', ')}.`) }
    : {};

  tool(
    'execute_sql',
    'Execute a SQL query on a configured SQL Server database',
    {
      query: z.string().min(1).describe('The SQL query to execute'),
      ...dbKeySchema,
    },
    async ({ query, dbKey }: { query: string; dbKey?: string }) => {
      try {
        const pool = await poolFor(dbConfigs, dbKey);
        const result = await pool.request().query(query);
        const data = result.recordset !== undefined
          ? { rows: result.recordset }
          : { rowsAffected: result.rowsAffected[0] ?? 0 };
        return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
      } catch (err) {
        return { content: [{ type: 'text', text: `Error: ${errMsg(err)}` }], isError: true };
      }
    },
  );

  tool(
    'list_tables',
    'List all user tables in a SQL Server database',
    {
      ...dbKeySchema,
      schema: z.string().optional().describe('Filter by schema name (e.g. dbo)'),
    },
    async ({ dbKey, schema }: { dbKey?: string; schema?: string }) => {
      try {
        const pool = await poolFor(dbConfigs, dbKey);
        const req = pool.request();
        let query = `
          SELECT s.name AS schema_name, t.name AS table_name, SUM(p.rows) AS row_count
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
        return { content: [{ type: 'text', text: JSON.stringify(result.recordset, null, 2) }] };
      } catch (err) {
        return { content: [{ type: 'text', text: `Error: ${errMsg(err)}` }], isError: true };
      }
    },
  );

  tool(
    'get_table_schema',
    'Get column definitions for a SQL Server table',
    {
      table: z.string().min(1).describe('Table name, optionally schema-qualified (e.g. dbo.Orders or Orders)'),
      ...dbKeySchema,
    },
    async ({ table, dbKey }: { table: string; dbKey?: string }) => {
      try {
        const pool = await poolFor(dbConfigs, dbKey);
        let schemaName = 'dbo';
        let tableName = table;
        if (table.includes('.')) {
          const parts = table.split('.');
          if (parts.length !== 2 || !parts[0] || !parts[1]) {
            throw new Error(`Invalid table format "${table}". Use "TableName" or "schema.TableName".`);
          }
          schemaName = parts[0];
          tableName = parts[1];
        }
        const req = pool.request();
        req.input('schema', sql.NVarChar, schemaName);
        req.input('table', sql.NVarChar, tableName);
        const result = await req.query(`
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
            ON ic.object_id = t.object_id AND ic.column_id = c.column_id
            AND ic.index_id = (SELECT i.index_id FROM sys.indexes i WHERE i.object_id = t.object_id AND i.is_primary_key = 1)
          WHERE s.name = @schema AND t.name = @table
          ORDER BY c.column_id
        `);
        return { content: [{ type: 'text', text: JSON.stringify(result.recordset, null, 2) }] };
      } catch (err) {
        return { content: [{ type: 'text', text: `Error: ${errMsg(err)}` }], isError: true };
      }
    },
  );

  tool(
    'list_databases',
    'List all configured SQL Server databases',
    {},
    async () => {
      const result = Object.entries(dbConfigs).map(([key, c]) => ({
        key,
        server: `${c.server}${c.port ? `:${c.port}` : ''}`,
        auth: c.trustedConnection ? 'windows' : `sql:${c.user}`,
      }));
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    },
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
})();
