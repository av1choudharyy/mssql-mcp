import { z } from 'zod';

export const executeSqlSchema = z.object({
  query: z.string().min(1, 'query is required'),
  dbKey: z.string().optional(),
});

export const tableSchemaInputSchema = z.object({
  table: z.string().min(1, 'table is required'),
  dbKey: z.string().optional(),
});

export const listTablesInputSchema = z.object({
  dbKey: z.string().optional(),
  schema: z.string().optional(),
});

export type ExecuteSqlInput = z.infer<typeof executeSqlSchema>;
export type TableSchemaInput = z.infer<typeof tableSchemaInputSchema>;
export type ListTablesInput = z.infer<typeof listTablesInputSchema>;
