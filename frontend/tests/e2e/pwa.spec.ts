import { expect, test } from '@playwright/test';
import { APP_BACKGROUND, webManifest } from '../../src/pwa/manifest';

// The Playwright web server is `vite dev`, where vite-plugin-pwa emits neither the manifest nor a
// service worker (devOptions off, ADR-056). This spec checks the static PWA pieces (head tags,
// manifest data the build emits, icon files) and that dev runs without a service worker. The
// built worker (precache, /api never cached, update prompt) was verified against `vite preview`.

/** Width and height from a PNG's IHDR chunk. */
function pngSize(buf: Buffer) {
  expect(buf.subarray(1, 4).toString('latin1')).toBe('PNG');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

test('index.html carries the install and icon tags', async ({ request }) => {
  const html = await (await request.get('/')).text();
  expect(html).toContain(`<meta name="theme-color" content="${APP_BACKGROUND}" />`);
  // tabs: the small hand-drawn tab icon only (installs use the manifest / apple-touch icons)
  expect(html).toContain(
    '<link rel="icon" href="/pwa/favicon-32.png" type="image/png" sizes="32x32" />',
  );
  expect(html.match(/rel="icon"/g)).toHaveLength(1);
  expect(html).not.toContain('favicon.svg');
  expect(html).toContain('<link rel="apple-touch-icon" href="/pwa/apple-touch-icon.png" />');
  expect(html).toContain('<meta name="mobile-web-app-capable" content="yes" />');
  expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes" />');
  expect(html).toContain('<meta name="apple-mobile-web-app-status-bar-style" content="black" />');
});

test('manifest data is installable: standalone, dark, 192 + 512 + maskable icons', () => {
  expect(webManifest).toMatchObject({
    name: 'Project Drasil',
    short_name: 'Drasil',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: APP_BACKGROUND,
    background_color: APP_BACKGROUND,
  });
  expect(webManifest).not.toHaveProperty('orientation');
  const sizes = webManifest.icons.map((i) => `${i.sizes} ${'purpose' in i ? i.purpose : 'any'}`);
  expect(sizes).toEqual(['192x192 any', '512x512 any', '512x512 maskable']);
});

test('every icon file exists with its declared size', async ({ request }) => {
  const icons = [
    ...webManifest.icons.map((i) => ({ src: i.src, size: Number(i.sizes.split('x')[0]) })),
    { src: '/pwa/apple-touch-icon.png', size: 180 },
    { src: '/pwa/favicon-32.png', size: 32 },
  ];
  for (const { src, size } of icons) {
    const res = await request.get(src);
    expect(res.status(), src).toBe(200);
    expect(res.headers()['content-type'], src).toContain('image/png');
    expect(pngSize(await res.body()), src).toEqual({ width: size, height: size });
  }
  // the source pictures are not shipped (dev answers an unknown path with the app shell)
  for (const gone of ['project-drasil-icon.png', 'project-drasil-tabicon.png', 'favicon.svg']) {
    const res = await request.get(`/pwa/${gone}`);
    expect(res.headers()['content-type'] ?? '', gone).not.toContain('image/');
  }
});

test('vite dev registers no service worker and shows no update toast', async ({ page }) => {
  await page.route('**/api/me', (route) => route.fulfill({ status: 401, body: '' }));
  await page.goto('/login');
  await page.waitForLoadState('networkidle');
  // String expression: the e2e tsconfig has no DOM lib.
  const registrations = await page.evaluate(
    'navigator.serviceWorker.getRegistrations().then((r) => r.length)',
  );
  expect(registrations).toBe(0);
  await expect(page.getByText('New version available')).toHaveCount(0);
});
