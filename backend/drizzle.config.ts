import { defineConfig } from 'drizzle-kit';

// drizzle-kit does not load .env itself; the db:* scripts run it with `node --env-file-if-exists=.env`
// (locally backend/.env; on Railway the service variables are already in the environment).
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL_UNPOOLED! },
});
