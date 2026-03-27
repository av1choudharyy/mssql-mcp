import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { loadDbConfigs } from '../src/config/index';

const ENV_BACKUP: Record<string, string | undefined> = {};
const MSSQL_KEYS = [
  'MSSQL_SERVER', 'MSSQL_PORT', 'MSSQL_DATABASE', 'MSSQL_USER', 'MSSQL_PASSWORD',
  'MSSQL_TRUSTED_CONNECTION', 'MSSQL_ENCRYPT', 'MSSQL_TRUST_SERVER_CERTIFICATE',
  'MSSQL_MAINDB_SERVER', 'MSSQL_MAINDB_DATABASE', 'MSSQL_MAINDB_USER', 'MSSQL_MAINDB_PASSWORD',
  'MSSQL_MAINDB_TRUSTED_CONNECTION',
  'MSSQL_REPORTDB_SERVER', 'MSSQL_REPORTDB_DATABASE', 'MSSQL_REPORTDB_TRUSTED_CONNECTION',
];

beforeEach(() => {
  MSSQL_KEYS.forEach(k => {
    ENV_BACKUP[k] = process.env[k];
    delete process.env[k];
  });
});

afterEach(() => {
  MSSQL_KEYS.forEach(k => {
    if (ENV_BACKUP[k] === undefined) delete process.env[k];
    else process.env[k] = ENV_BACKUP[k];
  });
});

describe('loadDbConfigs — single SQL auth', () => {
  it('loads single SQL auth config', () => {
    process.env.MSSQL_SERVER = 'myserver';
    process.env.MSSQL_DATABASE = 'mydb';
    process.env.MSSQL_USER = 'sa';
    process.env.MSSQL_PASSWORD = 'secret';
    const configs = loadDbConfigs();
    expect(Object.keys(configs)).toEqual(['maindb']);
    expect(configs.maindb.server).toBe('myserver');
    expect(configs.maindb.database).toBe('mydb');
    expect(configs.maindb.user).toBe('sa');
    expect(configs.maindb.password).toBe('secret');
    expect(configs.maindb.options.trustedConnection).toBe(false);
  });
});

describe('loadDbConfigs — single Windows auth', () => {
  it('loads single Windows auth config without user/password', () => {
    process.env.MSSQL_SERVER = 'winserver';
    process.env.MSSQL_DATABASE = 'windb';
    process.env.MSSQL_TRUSTED_CONNECTION = 'true';
    const configs = loadDbConfigs();
    expect(configs.maindb.options.trustedConnection).toBe(true);
    expect(configs.maindb.user).toBeUndefined();
    expect(configs.maindb.password).toBeUndefined();
  });
});

describe('loadDbConfigs — multi db', () => {
  it('loads multiple databases', () => {
    process.env.MSSQL_MAINDB_SERVER = 'server1';
    process.env.MSSQL_MAINDB_DATABASE = 'main';
    process.env.MSSQL_MAINDB_USER = 'sa';
    process.env.MSSQL_MAINDB_PASSWORD = 'pass';
    process.env.MSSQL_REPORTDB_SERVER = 'server2';
    process.env.MSSQL_REPORTDB_DATABASE = 'report';
    process.env.MSSQL_REPORTDB_TRUSTED_CONNECTION = 'true';
    const configs = loadDbConfigs();
    expect(configs.maindb.user).toBe('sa');
    expect(configs.reportdb.options.trustedConnection).toBe(true);
    expect(configs.reportdb.user).toBeUndefined();
  });
});

describe('loadDbConfigs — errors', () => {
  it('throws when no config is found', () => {
    expect(() => loadDbConfigs()).toThrow('No database configuration found');
  });

  it('throws when SQL auth is missing password', () => {
    process.env.MSSQL_SERVER = 'srv';
    process.env.MSSQL_DATABASE = 'db';
    process.env.MSSQL_USER = 'sa';
    expect(() => loadDbConfigs()).toThrow();
  });
});
