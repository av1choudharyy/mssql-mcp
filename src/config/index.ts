import { z } from 'zod';
import * as dotenv from 'dotenv';

dotenv.config();

const dbConfigSchema = z
  .object({
    server: z.string().min(1, 'server is required'),
    port: z.number().optional(),
    database: z.string().min(1, 'database is required'),
    user: z.string().optional(),
    password: z.string().optional(),
    options: z.object({
      encrypt: z.boolean(),
      trustServerCertificate: z.boolean(),
      trustedConnection: z.boolean(),
    }),
    connectionTimeout: z.number().default(30000),
    requestTimeout: z.number().default(30000),
    pool: z
      .object({
        max: z.number().default(10),
        min: z.number().default(0),
        idleTimeoutMillis: z.number().default(30000),
      })
      .default({ max: 10, min: 0, idleTimeoutMillis: 30000 }),
  })
  .refine(
    (data) => {
      if (data.options.trustedConnection) return true;
      return !!data.user && !!data.password;
    },
    { message: 'user and password are required unless trustedConnection is true' },
  );

export type DbConfig = z.infer<typeof dbConfigSchema>;
export type DbConfigs = Record<string, DbConfig>;

function boolEnv(value: string | undefined, defaultVal: boolean): boolean {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return defaultVal;
}

function loadSingleConfig(): DbConfigs {
  const trustedConnection = process.env.MSSQL_TRUSTED_CONNECTION === 'true';
  const raw = {
    server: process.env.MSSQL_SERVER ?? 'localhost',
    port: process.env.MSSQL_PORT ? parseInt(process.env.MSSQL_PORT, 10) : undefined,
    database: process.env.MSSQL_DATABASE,
    user: trustedConnection ? undefined : process.env.MSSQL_USER,
    password: trustedConnection ? undefined : process.env.MSSQL_PASSWORD,
    options: {
      encrypt: boolEnv(process.env.MSSQL_ENCRYPT, false),
      trustServerCertificate: boolEnv(process.env.MSSQL_TRUST_SERVER_CERTIFICATE, true),
      trustedConnection,
    },
  };
  return { maindb: dbConfigSchema.parse(raw) };
}

function loadMultiConfig(): DbConfigs {
  const configs: DbConfigs = {};
  const errors: string[] = [];

  for (const [key, value] of Object.entries(process.env)) {
    const match = key.match(/^MSSQL_(.+)_DATABASE$/);
    if (!match) continue;

    const dbKey = match[1].toLowerCase();
    const prefix = `MSSQL_${match[1]}_`;
    const trustedConnection =
      boolEnv(process.env[`${prefix}TRUSTED_CONNECTION`] ?? process.env.MSSQL_TRUSTED_CONNECTION, false);

    const raw = {
      server:
        process.env[`${prefix}SERVER`] ?? process.env.MSSQL_SERVER ?? 'localhost',
      port: process.env[`${prefix}PORT`]
        ? parseInt(process.env[`${prefix}PORT`]!, 10)
        : undefined,
      database: value!,
      user: trustedConnection
        ? undefined
        : (process.env[`${prefix}USER`] ?? process.env.MSSQL_USER),
      password: trustedConnection
        ? undefined
        : (process.env[`${prefix}PASSWORD`] ?? process.env.MSSQL_PASSWORD),
      options: {
        encrypt: boolEnv(
          process.env[`${prefix}ENCRYPT`] ?? process.env.MSSQL_ENCRYPT,
          false,
        ),
        trustServerCertificate: boolEnv(
          process.env[`${prefix}TRUST_SERVER_CERTIFICATE`] ??
            process.env.MSSQL_TRUST_SERVER_CERTIFICATE,
          true,
        ),
        trustedConnection,
      },
    };

    try {
      configs[dbKey] = dbConfigSchema.parse(raw);
    } catch (err) {
      errors.push(`${dbKey}: ${(err as Error).message}`);
    }
  }

  if (Object.keys(configs).length === 0) {
    const detail = errors.length ? ` Errors: ${errors.join('; ')}` : '';
    throw new Error(`No valid database configurations found.${detail}`);
  }

  if (errors.length > 0) {
    console.warn('[mssql-mcp] Config warnings:', errors.join('; '));
  }

  return configs;
}

export function loadDbConfigs(): DbConfigs {
  const hasMulti = Object.keys(process.env).some((k) =>
    /^MSSQL_(.+)_DATABASE$/.test(k),
  );
  if (hasMulti) return loadMultiConfig();
  if (process.env.MSSQL_DATABASE) return loadSingleConfig();
  throw new Error(
    'No database configuration found. Set MSSQL_DATABASE (single mode) or MSSQL_<KEY>_DATABASE (multi mode).',
  );
}
