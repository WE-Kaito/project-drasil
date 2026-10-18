import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { env } from '../env';
import * as schema from './schema';

// The pool connects lazily on the first query; importing this module opens no connection.
export const pool = new Pool({
  connectionString: env.databaseUrl,
  idleTimeoutMillis: 30_000,
  keepAlive: true,
  max: 10,
});

// Neon closes idle connections (auto-suspend, pooler idle timeout). pg.Pool then emits 'error'
// for the idle client; without a listener Node treats it as unhandled and kills the process.
pool.on('error', (err) =>
  console.error('pg pool: idle client error (connection will be recycled)', err.message),
);

export const db = drizzle(pool, { schema });
