import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { buildSitemapXml, normalizeLastmod, xmlEscape } from '../site/src/lib/sitemap.mjs';
import { CLOUDFLARE_PROXY_PATH, DEFAULT_POSTHOG_HOST, DEFAULT_POSTHOG_UI_HOST, resolvePostHogConfig } from '../site/src/lib/analytics-config.mjs';
import { buildUpstreamHeaders, corsHeadersFor, handlePostHogProxy, POSTHOG_API_HOST, POSTHOG_ASSET_HOST, resolveUpstreamUrl } from '../site/src/lib/posthog-proxy.mjs';

const ROOT = process.cwd();
const DIST = resolve(ROOT, 'site/dist');

test('xmlEscape escapes special XML characters', () => {
  assert.equal(xmlEscape('a&b<c>"d"\'e'), 'a&amp;b&lt;c&gt;&quot;d&quot;&apos;e');
});

test('normalizeLastmod formats valid dates to YYYY-MM-DD and rejects invalid ones', () => {
  assert.equal(normalizeLastmod('2026-12-04T08:30:00Z'), '2026-12-04');
  assert.equal(normalizeLastmod('not-a-date'), '');
  assert.equal(normalizeLastmod(''), '');
});

test('buildSitemapXml deduplicates URLs, escapes values, and emits valid urlset', () => {
  const xml = buildSitemapXml([
    { loc: 'https://fewgood.io/', lastmod: '2026-12-04T12:00:00Z', changefreq: 'daily', priority: '1.0' },
    { loc: 'https://fewgood.io/', lastmod: '2026-12-01T00:00:00Z' },
    { loc: 'https://fewgood.io/v/abc&123/', lastmod: 'bad', changefreq: 'weekly', priority: '0.7' },
    { loc: '' },
  ]);

  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.equal(xml.match(/<loc>https:\/\/fewgood\.io\/<\/loc>/g)?.length, 1);
  assert.match(xml, /<lastmod>2026-12-04<\/lastmod>/);
  assert.match(xml, /<loc>https:\/\/fewgood\.io\/v\/abc&amp;123\/<\/loc>/);
  assert.doesNotMatch(xml, /<lastmod>bad<\/lastmod>/);
});

test('resolvePostHogConfig keeps GitHub Pages direct host and switches automatically on Cloudflare Pages', () => {
  assert.deepEqual(
    resolvePostHogConfig({ envHost: DEFAULT_POSTHOG_HOST, isCloudflarePages: false }),
    { api_host: DEFAULT_POSTHOG_HOST },
  );

  assert.deepEqual(
    resolvePostHogConfig({ envHost: DEFAULT_POSTHOG_HOST, isCloudflarePages: true }),
    { api_host: CLOUDFLARE_PROXY_PATH, ui_host: DEFAULT_POSTHOG_UI_HOST },
  );

  assert.deepEqual(
    resolvePostHogConfig({ envHost: DEFAULT_POSTHOG_HOST, isCloudflarePages: true, baseUrl: '/fewgood-v2/' }),
    { api_host: `/fewgood-v2${CLOUDFLARE_PROXY_PATH}`, ui_host: DEFAULT_POSTHOG_UI_HOST },
  );

  assert.deepEqual(
    resolvePostHogConfig({ envHost: DEFAULT_POSTHOG_HOST, explicitEnvHost: 'https://pulse.fewgood.io', isCloudflarePages: false }),
    { api_host: 'https://pulse.fewgood.io', ui_host: DEFAULT_POSTHOG_UI_HOST },
  );
});

test('resolveUpstreamUrl routes static assets and ingest calls to the right PostHog host', () => {
  const staticResolved = resolveUpstreamUrl('https://fewgood.io/fg-pulse/static/array.js?v=1');
  assert.equal(staticResolved.targetUrl, `https://${POSTHOG_ASSET_HOST}/static/array.js?v=1`);
  assert.equal(staticResolved.targetHost, POSTHOG_ASSET_HOST);
  assert.equal(staticResolved.isStatic, true);

  const eventResolved = resolveUpstreamUrl('https://fewgood.io/fg-pulse/e/?ip=1&ver=1.2.3');
  assert.equal(eventResolved.targetUrl, `https://${POSTHOG_API_HOST}/e/?ip=1&ver=1.2.3`);
  assert.equal(eventResolved.targetHost, POSTHOG_API_HOST);
  assert.equal(eventResolved.isStatic, false);

  assert.equal(resolveUpstreamUrl('https://fewgood.io/other/path'), null);
});

test('buildUpstreamHeaders strips cookie and sets target host', () => {
  const src = new Headers({
    cookie: 'session=secret',
    'user-agent': 'TestBrowser/1.0',
    'cf-connecting-ip': '1.2.3.4',
    host: 'fewgood.io',
  });
  const out = buildUpstreamHeaders(src, POSTHOG_API_HOST);
  assert.equal(out.get('host'), POSTHOG_API_HOST);
  assert.equal(out.get('cookie'), null);
  assert.equal(out.get('user-agent'), 'TestBrowser/1.0');
  assert.equal(out.get('cf-connecting-ip'), '1.2.3.4');
});

test('handlePostHogProxy forwards POST body, strips set-cookie, and handles OPTIONS CORS', async () => {
  const optionsResp = await handlePostHogProxy(new Request('https://fewgood.io/fg-pulse/e/', {
    method: 'OPTIONS',
    headers: { origin: 'https://fewgood.io' },
  }));
  assert.equal(optionsResp.status, 204);
  assert.equal(optionsResp.headers.get('access-control-allow-origin'), 'https://fewgood.io');

  let capturedUrl = '';
  let capturedInit = null;
  const mockFetch = async (url, init) => {
    capturedUrl = url;
    capturedInit = init;
    return new Response(JSON.stringify({ status: 1 }), {
      status: 200,
      headers: {
        'content-type': 'application/json',
        'set-cookie': 'ph_cookie=bad; Path=/',
      },
    });
  };

  const postResp = await handlePostHogProxy(
    new Request('https://fewgood.io/fg-pulse/e/?ip=1', {
      method: 'POST',
      headers: {
        origin: 'https://fewgood.io',
        cookie: 'sb_token=private',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ event: 'share_open' }),
    }),
    { fetchImpl: mockFetch },
  );

  assert.equal(capturedUrl, 'https://us.i.posthog.com/e/?ip=1');
  assert.equal(capturedInit.headers.get('host'), 'us.i.posthog.com');
  assert.equal(capturedInit.headers.get('cookie'), null);
  assert.equal(postResp.status, 200);
  assert.equal(postResp.headers.get('set-cookie'), null);
  assert.equal(postResp.headers.get('access-control-allow-origin'), 'https://fewgood.io');
  assert.deepEqual(corsHeadersFor('https://evil.example'), {});
});

test('built SEO artifacts exist and exclude 404/utility canonical leakage', () => {
  assert.equal(existsSync(resolve(DIST, 'robots.txt')), true);
  assert.equal(existsSync(resolve(DIST, 'sitemap.xml')), true);
  assert.equal(existsSync(resolve(DIST, 'index.html')), true);
  assert.equal(existsSync(resolve(DIST, '404.html')), true);
  assert.equal(existsSync(resolve(DIST, 'search/index.html')), true);
  assert.equal(existsSync(resolve(DIST, 'me/index.html')), true);

  const robots = readFileSync(resolve(DIST, 'robots.txt'), 'utf8');
  assert.match(robots, /Sitemap:\s*https:\/\/fewgood\.io\/sitemap\.xml/);
  assert.match(robots, /Disallow:\s*\/search\//);
  assert.match(robots, /Disallow:\s*\/me\//);

  const sitemap = readFileSync(resolve(DIST, 'sitemap.xml'), 'utf8');
  assert.match(sitemap, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(sitemap, /<loc>https:\/\/fewgood\.io\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/fewgood\.io\/ai\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/fewgood\.io\/v\/[^<]+\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/fewgood\.io\/channel\/[^<]+\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/fewgood\.io\/audio-podcast\/[^<]+\/<\/loc>/);
  assert.doesNotMatch(sitemap, /https:\/\/fewgood\.io\/(404|search|favorites|history|watch-later|following|library|me)\//);

  const homeHtml = readFileSync(resolve(DIST, 'index.html'), 'utf8');
  assert.match(homeHtml, /<link rel="canonical" href="https:\/\/fewgood\.io\/"\s*\/?>/);
  assert.match(homeHtml, /application\/ld\+json/);
  assert.match(homeHtml, /"@type":"WebSite"/);

  const notFoundHtml = readFileSync(resolve(DIST, '404.html'), 'utf8');
  assert.match(notFoundHtml, /<meta name="robots" content="noindex, follow"\s*\/?>/);
  assert.doesNotMatch(notFoundHtml, /rel="canonical"/);

  const searchHtml = readFileSync(resolve(DIST, 'search/index.html'), 'utf8');
  assert.match(searchHtml, /<meta name="robots" content="noindex, follow"\s*\/?>/);
  assert.doesNotMatch(searchHtml, /rel="canonical"/);

  const meHtml = readFileSync(resolve(DIST, 'me/index.html'), 'utf8');
  assert.match(meHtml, /<meta name="robots" content="noindex, follow"\s*\/?>/);
  assert.doesNotMatch(meHtml, /rel="canonical"/);
});
