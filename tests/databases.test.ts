import { describe, it, expect } from 'vitest';
import { listDatabases } from '../src/tools/databases';
import type { DbConfigs } from '../src/config/index';

const configs: DbConfigs = {
  maindb: {
    server: 'server1',
    database: 'main',
    user: 'sa',
    password: 'pass',
    options: { encrypt: false, trustServerCertificate: true, trustedConnection: false },
    connectionTimeout: 30000,
    requestTimeout: 30000,
    pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
  },
  reportdb: {
    server: 'server2',
    database: 'report',
    options: { encrypt: false, trustServerCertificate: true, trustedConnection: true },
    connectionTimeout: 30000,
    requestTimeout: 30000,
    pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
  },
};

describe('listDatabases', () => {
  it('returns info for all configured databases', () => {
    const result = listDatabases(configs);
    expect(result).toHaveLength(2);
  });

  it('shows sql auth_type for SQL auth config', () => {
    const result = listDatabases(configs);
    const main = result.find((r) => r.key === 'maindb')!;
    expect(main.auth_type).toBe('sql');
    expect(main.server).toBe('server1');
    expect(main.database).toBe('main');
  });

  it('shows windows auth_type for trusted connection', () => {
    const result = listDatabases(configs);
    const report = result.find((r) => r.key === 'reportdb')!;
    expect(report.auth_type).toBe('windows');
    expect(report.user).toBeUndefined();
  });
});
