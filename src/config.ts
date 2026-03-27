import { execFileSync } from 'child_process';
import * as dotenv from 'dotenv';

dotenv.config();

export interface DbConfig {
  server: string;
  port?: number;
  user?: string;
  password?: string;
  trustedConnection: boolean;
  driver: string;
}

export type DbConfigs = Record<string, DbConfig>;

function detectDriver(): string {
  try {
    const out = execFileSync(
      'reg',
      ['query', 'HKLM\\SOFTWARE\\ODBC\\ODBCINST.INI\\ODBC Drivers'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
    const drivers = out
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.startsWith('ODBC Driver') && l.includes('for SQL Server'))
      .map((l) => l.replace(/\s+REG_SZ.*/, '').trim());
    drivers.sort((a, b) => {
      const ver = (s: string) => parseInt(s.match(/\d+/)?.[0] ?? '0', 10);
      return ver(b) - ver(a);
    });
    if (drivers.length > 0) return drivers[0];
  } catch { /* fall through */ }
  throw new Error(
    'No SQL Server ODBC driver found. Install "ODBC Driver 17 for SQL Server" or "ODBC Driver 18 for SQL Server".',
  );
}

function buildConfig(key: string, server: string, prefix: string, detectedDriver: string): DbConfig {
  const user = process.env[`${prefix}USER`];
  const password = process.env[`${prefix}PASSWORD`];
  const driver = process.env[`${prefix}DRIVER`] ?? process.env.MSSQL_DRIVER ?? detectedDriver;

  if ((user && !password) || (!user && password)) {
    throw new Error(`"${key}": ${prefix}USER and ${prefix}PASSWORD must both be set for SQL auth.`);
  }

  const hasSqlAuth = !!(user && password);

  if (!hasSqlAuth && !driver) {
    throw new Error(
      `"${key}": provide either ${prefix}USER + ${prefix}PASSWORD (SQL auth) or MSSQL_DRIVER (Windows auth).`,
    );
  }

  return {
    server,
    port: process.env[`${prefix}PORT`] ? parseInt(process.env[`${prefix}PORT`]!, 10) : undefined,
    user: hasSqlAuth ? user : undefined,
    password: hasSqlAuth ? password : undefined,
    trustedConnection: !hasSqlAuth,
    driver,
  };
}

export function loadDbConfigs(): DbConfigs {
  const detectedDriver = detectDriver();

  const multiKeys = Object.keys(process.env).flatMap((k) => {
    const m = k.match(/^MSSQL_(.+)_SERVER$/);
    return m ? [m[1]] : [];
  });

  if (multiKeys.length > 0) {
    const configs: DbConfigs = {};
    for (const key of multiKeys) {
      const prefix = `MSSQL_${key}_`;
      configs[key.toLowerCase()] = buildConfig(key.toLowerCase(), process.env[`${prefix}SERVER`]!, prefix, detectedDriver);
    }
    return configs;
  }

  const server = process.env.MSSQL_SERVER;
  if (!server) throw new Error('MSSQL_SERVER is required.');

  return { default: buildConfig('default', server, 'MSSQL_', detectedDriver) };
}
