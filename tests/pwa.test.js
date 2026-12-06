import request from 'supertest';
import { describe, expect, it } from 'vitest';
import app from '../app';

describe('PWA manifest', () => {
  it('is served as application/manifest+json with the install fields', async () => {
    const res = await request(app).get('/manifest.webmanifest');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/manifest\+json/);
    const manifest = JSON.parse(res.text);
    expect(manifest).toMatchObject({
      name: 'Shopping List',
      short_name: 'Shopping',
      start_url: '/',
      scope: '/',
      display: 'standalone',
    });
    expect(manifest.icons.map((i) => i.sizes)).toEqual(['192x192', '512x512', '512x512']);
    expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  });

  it('has every icon answering 200 with a PNG', async () => {
    const manifest = JSON.parse((await request(app).get('/manifest.webmanifest')).text);
    for (const icon of manifest.icons) {
      const res = await request(app).get(icon.src);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/^image\/png/);
    }
  });

  it('links the manifest, theme colour and touch icon from the page', async () => {
    const html = (await request(app).get('/')).text;
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    expect(html).toContain('<meta name="theme-color"');
    expect(html).toContain('<link rel="apple-touch-icon" href="/icons/icon-192.png" />');
  });
});
