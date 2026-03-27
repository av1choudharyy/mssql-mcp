import type { DbConfigs } from '../config/index';

export interface DatabaseInfo {
  key: string;
  server: string;
  port?: number;
  database: string;
  auth_type: 'windows' | 'sql';
  user?: string;
}

export function listDatabases(dbConfigs: DbConfigs): DatabaseInfo[] {
  return Object.entries(dbConfigs).map(([key, config]) => {
    const isWindows = config.options.trustedConnection;
    return {
      key,
      server: config.server,
      port: config.port,
      database: config.database,
      auth_type: isWindows ? 'windows' : 'sql',
      user: isWindows ? undefined : config.user,
    };
  });
}
