import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock mssql/msnodesqlv8 before importing pool
vi.mock('mssql/msnodesqlv8', () => {
  const mockPool = {
    connect: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    request: vi.fn(),
  };
  return { default: { ConnectionPool: vi.fn(() => mockPool) }, ConnectionPool: vi.fn(() => mockPool) };
});

import sql from 'mssql/msnodesqlv8';
import { getPool, evictPool, clearAllPools } from '../src/db/pool';
import type { DbConfig } from '../src/config/index';

const mockConfig: DbConfig = {
  server: 'localhost',
  database: 'testdb',
  options: { encrypt: false, trustServerCertificate: true, trustedConnection: false },
  user: 'sa',
  password: 'pass',
  connectionTimeout: 30000,
  requestTimeout: 30000,
  pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
};

beforeEach(() => {
  clearAllPools();
  vi.clearAllMocks();
  // Re-apply mock for each test
  const mockPool = {
    connect: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    request: vi.fn(),
  };
  vi.mocked(sql.ConnectionPool).mockImplementation(() => mockPool as any);
});

describe('getPool', () => {
  it('creates a new pool on first call', async () => {
    const pool = await getPool('maindb', mockConfig);
    expect(sql.ConnectionPool).toHaveBeenCalledWith(mockConfig);
    expect(pool.connect).toHaveBeenCalled();
  });

  it('returns the same pool on second call', async () => {
    const pool1 = await getPool('maindb', mockConfig);
    const pool2 = await getPool('maindb', mockConfig);
    expect(pool1).toBe(pool2);
    expect(sql.ConnectionPool).toHaveBeenCalledTimes(1);
  });

  it('closes pool and throws if connect fails', async () => {
    const mockPool = {
      connect: vi.fn().mockRejectedValue(new Error('connect failed')),
      close: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(sql.ConnectionPool).mockImplementation(() => mockPool as any);
    await expect(getPool('maindb', mockConfig)).rejects.toThrow('connect failed');
    expect(mockPool.close).toHaveBeenCalled();
  });
});

describe('evictPool', () => {
  it('removes pool from cache and closes it', async () => {
    const pool = await getPool('maindb', mockConfig);
    evictPool('maindb');
    // Getting pool again creates a new one
    await getPool('maindb', mockConfig);
    expect(sql.ConnectionPool).toHaveBeenCalledTimes(2);
    expect(pool.close).toHaveBeenCalled();
  });

  it('does nothing for unknown key', () => {
    expect(() => evictPool('nonexistent')).not.toThrow();
  });
});
