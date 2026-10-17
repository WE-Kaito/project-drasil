import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { env } from '../env';
import * as schema from './schema';

// The pool connects lazily on the first query; importing this module opens no connection.
export const pool = new Pool({ connectionString: env.databaseUrl });
export const db = drizzle(pool, { schema });
