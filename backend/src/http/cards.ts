import { Hono } from 'hono';
import { compress } from 'hono/compress';
import { requireSession, type SessionVariables } from '../auth/middleware';
import { getCardsJson, getEtag } from '../cards/cardStore';

/** True when an If-None-Match header lists the ETag (weak or strong, or `*`). */
function matches(ifNoneMatch: string | undefined, etag: string) {
  if (!ifNoneMatch) return false;
  return ifNoneMatch
    .split(',')
    .map((tag) => tag.trim().replace(/^W\//, ''))
    .some((tag) => tag === '*' || tag === `"${etag}"`);
}

export const cardRoutes = new Hono<{ Variables: SessionVariables }>();

cardRoutes.use(requireSession);
// gzip/deflate via the global CompressionStream (Node ≥ 18); compress weakens the ETag to W/"…".
cardRoutes.use(compress());

cardRoutes.get('/', (c) => {
  const json = getCardsJson();
  const etag = getEtag();
  if (json === null || etag === null) return c.json({ error: 'cards_unavailable' }, 503);
  c.header('ETag', `"${etag}"`);
  c.header('Cache-Control', 'private, max-age=3600');
  if (matches(c.req.header('If-None-Match'), etag)) return c.body(null, 304);
  c.header('Content-Type', 'application/json; charset=UTF-8');
  return c.body(json);
});
