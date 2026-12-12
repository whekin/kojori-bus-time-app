// Opens the scene page in headless Chrome. Needs Google Chrome; playwright-core comes from package.json here.
import { chromium } from 'playwright-core';

export type Chunk = { x0: number; x1: number; v0: number; v1: number };

export async function stage() {
  const server = Bun.serve({ port: 0, hostname: '127.0.0.1', async fetch(q) {
    const path = new URL(q.url).pathname, file = Bun.file(import.meta.dir + (path === '/' ? '/index.html' : path));
    return (await file.exists()) ? new Response(file, { headers: { 'Cache-Control': 'no-store' } }) : new Response(null, { status: 404 });
  } });
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage();
  page.setDefaultTimeout(0);
  page.on('pageerror', e => console.error('page error:', e.message, e.stack?.slice(0, 400)));
  page.on('console', m => { if (m.type() !== 'log' && !m.text().includes('404')) console.error(m.text().slice(0, 400)); });
  // A broken module never becomes ready, so stop on the first error instead of waiting for ever.
  const broken = new Promise<never>((_, reject) => page.once('pageerror', reject));
  broken.catch(() => {});
  await page.goto(server.url.href);
  await Promise.race([page.waitForFunction('window.ready'), broken]);
  return {
    shot: async (chunk: Chunk, look: string, px: number) => {
      const r = await page.evaluate(([c, l, p]) => (window as any).shot(c, l, p), [chunk, look, px] as const);
      return { ...r, full: Buffer.from(r.full, 'base64'), front: Buffer.from(r.front, 'base64') } as { full: Buffer; front: Buffer; tris: number; trees: number; ms: number };
    },
    call: (fn: string, ...args: unknown[]) => page.evaluate(([f, a]) => (window as any)[f as string](...(a as unknown[])), [fn, args] as const),
    expose: (name: string, fn: (...args: any[]) => unknown) => page.exposeFunction(name, fn),
    close: async () => { await browser.close(); server.stop(true); },
  };
}
