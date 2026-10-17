import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { db } from '../db/client';
import * as schema from '../db/schema';
import { discordIdFromPlaceholderEmail, placeholderEmail } from './discordIdentity';

const cookieDomain = process.env.COOKIE_DOMAIN;

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  basePath: '/api/auth',
  trustedOrigins: process.env.FRONTEND_ORIGIN ? [process.env.FRONTEND_ORIGIN] : [],
  database: drizzleAdapter(db, { provider: 'pg', schema }),
  socialProviders: {
    discord: {
      clientId: process.env.DISCORD_CLIENT_ID ?? '',
      clientSecret: process.env.DISCORD_CLIENT_SECRET ?? '',
      // Default scopes are identify + email; we request identify only.
      disableDefaultScope: true,
      scope: ['identify'],
      mapProfileToUser: (profile) => ({ email: placeholderEmail(profile.id) }),
    },
  },
  user: {
    additionalFields: {
      discordId: { type: 'string', required: false, input: false },
      banned: { type: 'boolean', required: false, defaultValue: false, input: false },
      banReason: { type: 'string', required: false, input: false },
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => ({
          data: { ...user, discordId: discordIdFromPlaceholderEmail(user.email) },
        }),
      },
    },
  },
  advanced: {
    defaultCookieAttributes: {
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      ...(cookieDomain ? { domain: cookieDomain } : {}),
    },
  },
});
