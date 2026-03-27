import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Mock execFileSync so tests don't hit the registry
vi.mock('child_process', () => ({
  execFileSync: () =>
    'HKEY_LOCAL_MACHINE\\SOFTWARE\\ODBC\\ODBCINST.INI\\ODBC Drivers\n' +
    '    ODBC Driver 17 for SQL Server    REG_SZ    Installed\n' +
    '    ODBC Driver 18 for SQL Server    REG_SZ    Installed\n',
}));

import { loadDbConfigs } from '../src/config';

const KEYS = [
  'MSSQL_SERVER', 'MSSQL_PORT', 'MSSQL_USER', 'MSSQL_PASSWORD', 'MSSQL_DRIVER',
  'MSSQL_MAIN_SERVER', 'MSSQL_MAIN_USER', 'MSSQL_MAIN_PASSWORD',
  'MSSQL_REPORT_SERVER', 'MSSQL_REPORT_USER', 'MSSQL_REPORT_PASSWORD', 'MSSQL_REPORT_DRIVER',
];
const backup: Record<string, string | undefined> = {};

beforeEach(() => { KEYS.forEach(k => { backup[k] = process.env[k]; delete process.env[k]; }); });
afterEach(() => { KEYS.forEach(k => { if (backup[k] === undefined) delete process.env[k]; else process.env[k] = backup[k]; }); });

describe('single mode — Windows auth', () => {
  it('detects driver automatically, uses trustedConnection when no user/password', () => {
    process.env.MSSQL_SERVER = 'myserver';
    const cfg = loadDbConfigs();
    expect(cfg.default.server).toBe('myserver');
    expect(cfg.default.trustedConnection).toBe(true);
    expect(cfg.default.user).toBeUndefined();
    expect(cfg.default.driver).toBe('ODBC Driver 18 for SQL Server');
  });

  it('respects MSSQL_DRIVER override', () => {
    process.env.MSSQL_SERVER = 'myserver';
    process.env.MSSQL_DRIVER = 'ODBC Driver 17 for SQL Server';
    const cfg = loadDbConfigs();
    expect(cfg.default.driver).toBe('ODBC Driver 17 for SQL Server');
  });
});

describe('single mode — SQL auth', () => {
  it('uses SQL auth when user + password are set', () => {
    process.env.MSSQL_SERVER = 'myserver';
    process.env.MSSQL_USER = 'sa';
    process.env.MSSQL_PASSWORD = 'secret';
    const cfg = loadDbConfigs();
    expect(cfg.default.trustedConnection).toBe(false);
    expect(cfg.default.user).toBe('sa');
    expect(cfg.default.password).toBe('secret');
  });

  it('parses optional port', () => {
    process.env.MSSQL_SERVER = 'myserver';
    process.env.MSSQL_USER = 'sa';
    process.env.MSSQL_PASSWORD = 'secret';
    process.env.MSSQL_PORT = '1434';
    const cfg = loadDbConfigs();
    expect(cfg.default.port).toBe(1434);
  });
});

describe('multi mode', () => {
  it('loads multiple servers keyed by name', () => {
    process.env.MSSQL_MAIN_SERVER = 'server1';
    process.env.MSSQL_MAIN_USER = 'sa';
    process.env.MSSQL_MAIN_PASSWORD = 'pass';
    process.env.MSSQL_REPORT_SERVER = 'server2';
    const cfg = loadDbConfigs();
    expect(cfg.main.server).toBe('server1');
    expect(cfg.main.trustedConnection).toBe(false);
    expect(cfg.report.server).toBe('server2');
    expect(cfg.report.trustedConnection).toBe(true);
  });
});

describe('errors', () => {
  it('throws when MSSQL_SERVER is missing in single mode', () => {
    expect(() => loadDbConfigs()).toThrow('MSSQL_SERVER is required');
  });

  it('throws when only username is set without password', () => {
    process.env.MSSQL_SERVER = 'srv';
    process.env.MSSQL_USER = 'sa';
    expect(() => loadDbConfigs()).toThrow();
  });
});
