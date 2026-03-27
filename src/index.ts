#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { loadDbConfigs } from './config/index';
import { executeSql } from './tools/execute';
import { listTables, getTableSchema } from './tools/schema';
import { listDatabases } from './tools/databases';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyFn = (...args: any[]) => unknown;

(async () => {
  let dbConfigs;
  try {
    dbConfigs = loadDbConfigs();
  } catch (err) {
    process.stderr.write(`[mssql-mcp] Configuration error: ${(err as Error).message}\n`);
    process.exit(1);
  }

  const server = new McpServer({
    name: 'mssql-mcp',
    version: '1.0.0',
  });

  // Type alias needed: Zod 3.25 inferred types are incompatible with MCP SDK's
  // server.tool() generic overload. Safe at runtime — SDK accepts plain ZodRawShape.
  const tool = server.tool.bind(server) as AnyFn;

  tool(
    'execute_sql',
    'Execute a SQL query on a configured SQL Server database',
    {
      query: z.string().min(1).describe('The SQL query to execute'),
      dbKey: z.string().optional().describe(
        `Database key to use. Available: ${Object.keys(dbConfigs).join(', ')}. Omit for default.`,
      ),
    },
    async ({ query, dbKey }: { query: string; dbKey?: string }) => {
      try {
        const result = await executeSql(dbConfigs!, query, dbKey);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (err) {
        return { content: [{ type: 'text', text: `Error: ${(err as Error).message}` }], isError: true };
      }
    },
  );

  tool(
    'list_tables',
    'List all user tables in a configured SQL Server database',
    {
      dbKey: z.string().optional().describe('Database key. Omit for default.'),
      schema: z.string().optional().describe('Filter by schema name (e.g. dbo)'),
    },
    async ({ dbKey, schema }: { dbKey?: string; schema?: string }) => {
      try {
        const result = await listTables(dbConfigs!, dbKey, schema);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (err) {
        return { content: [{ type: 'text', text: `Error: ${(err as Error).message}` }], isError: true };
      }
    },
  );

  tool(
    'get_table_schema',
    'Get column definitions for a SQL Server table',
    {
      table: z.string().min(1).describe('Table name, optionally schema-qualified as schema.table (e.g. dbo.Orders). Three-part names (db.schema.table) are not supported.'),
      dbKey: z.string().optional().describe('Database key. Omit for default.'),
    },
    async ({ table, dbKey }: { table: string; dbKey?: string }) => {
      try {
        const result = await getTableSchema(dbConfigs!, table, dbKey);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (err) {
        return { content: [{ type: 'text', text: `Error: ${(err as Error).message}` }], isError: true };
      }
    },
  );

  tool(
    'list_databases',
    'List all configured SQL Server databases and their connection info',
    {},
    async () => {
      const result = listDatabases(dbConfigs!);
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    },
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
})();
