import { describe, it, expect, vi, beforeEach } from 'vitest';
import { listTables, getTableSchema } from '../src/tools/schema';
import type { DbConfigs } from '../src/config/index';

vi.mock('../src/db/pool', () => ({
  getPool: vi.fn(),
  evictPool: vi.fn(),
}));

import { getPool } from '../src/db/pool';

const configs: DbConfigs = {
  maindb: {
    server: 'localhost',
    database: 'testdb',
    user: 'sa',
    password: 'pass',
    options: { encrypt: false, trustServerCertificate: true, trustedConnection: false },
    connectionTimeout: 30000,
    requestTimeout: 30000,
    pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
  },
};

function mockPoolWith(rows: Record<string, unknown>[]) {
  const mockRequest = {
    input: vi.fn().mockReturnThis(),
    query: vi.fn().mockResolvedValue({ recordset: rows }),
  };
  vi.mocked(getPool).mockResolvedValue({ request: () => mockRequest } as any);
  return mockRequest;
}

beforeEach(() => vi.clearAllMocks());

describe('listTables', () => {
  it('returns table list without schema filter', async () => {
    mockPoolWith([
      { schema_name: 'dbo', table_name: 'users', row_count: 10 },
    ]);
    const result = await listTables(configs, 'maindb');
    expect(result).toEqual([{ schema_name: 'dbo', table_name: 'users', row_count: 10 }]);
  });

  it('passes schema filter as SQL input', async () => {
    const req = mockPoolWith([]);
    await listTables(configs, 'maindb', 'dbo');
    expect(req.input).toHaveBeenCalledWith('schema', expect.anything(), 'dbo');
  });
});

describe('getTableSchema', () => {
  it('returns column definitions', async () => {
    mockPoolWith([
      {
        column_name: 'id',
        data_type: 'int',
        is_nullable: 'NO',
        max_length: null,
        default_value: null,
        is_primary_key: 1,
      },
    ]);
    const result = await getTableSchema(configs, 'users', 'maindb');
    expect(result[0].column_name).toBe('id');
    expect(result[0].is_primary_key).toBe(1);
  });

  it('handles schema-qualified table name', async () => {
    const req = mockPoolWith([]);
    await getTableSchema(configs, 'dbo.orders', 'maindb');
    expect(req.input).toHaveBeenCalledWith('schema', expect.anything(), 'dbo');
    expect(req.input).toHaveBeenCalledWith('table', expect.anything(), 'orders');
  });
});
