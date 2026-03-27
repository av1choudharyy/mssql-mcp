import { describe, it, expect, vi, beforeEach } from 'vitest';
import { executeSql } from '../src/tools/execute';
import type { DbConfigs } from '../src/config/index';

vi.mock('../src/db/pool', () => ({
  getPool: vi.fn(),
  evictPool: vi.fn(),
}));

import { getPool, evictPool } from '../src/db/pool';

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

beforeEach(() => {
  vi.clearAllMocks();
});

describe('executeSql', () => {
  it('returns rows for a SELECT query', async () => {
    const mockRequest = {
      query: vi.fn().mockResolvedValue({
        recordset: [{ id: 1, name: 'Alice' }],
        recordsets: [],
        rowsAffected: [1],
      }),
    };
    vi.mocked(getPool).mockResolvedValue({ request: () => mockRequest } as any);

    const result = await executeSql(configs, 'SELECT * FROM users', 'maindb');
    expect(result).toEqual({ rows: [{ id: 1, name: 'Alice' }] });
  });

  it('returns rowsAffected for a non-SELECT query', async () => {
    const mockRequest = {
      query: vi.fn().mockResolvedValue({
        recordset: undefined,
        recordsets: [],
        rowsAffected: [5],
      }),
    };
    vi.mocked(getPool).mockResolvedValue({ request: () => mockRequest } as any);

    const result = await executeSql(configs, 'DELETE FROM logs WHERE old=1', 'maindb');
    expect(result).toEqual({ rowsAffected: 5 });
  });

  it('throws for unknown dbKey', async () => {
    await expect(executeSql(configs, 'SELECT 1', 'unknown')).rejects.toThrow('Unknown dbKey "unknown"');
  });

  it('evicts pool and rethrows on connection failure', async () => {
    vi.mocked(getPool).mockRejectedValue(new Error('ODBC connection failed'));
    await expect(executeSql(configs, 'SELECT 1', 'maindb')).rejects.toThrow('Failed to connect');
    expect(evictPool).toHaveBeenCalledWith('maindb');
  });

  it('uses first config key when dbKey not provided', async () => {
    const mockRequest = {
      query: vi.fn().mockResolvedValue({ recordset: [], rowsAffected: [0] }),
    };
    vi.mocked(getPool).mockResolvedValue({ request: () => mockRequest } as any);
    await executeSql(configs, 'SELECT 1');
    expect(getPool).toHaveBeenCalledWith('maindb', configs.maindb);
  });
});
