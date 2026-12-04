const API_HOST = 'us.i.posthog.com';
const ASSET_HOST = 'us-assets.i.posthog.com';
const OPTIONAL_PREFIX = '/fg-pulse';

function isAllowedOrigin(origin) {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    return (
      parsed.hostname === 'fewgood.io'
      || parsed.hostname === 'www.fewgood.io'
      || parsed.hostname.endsWith('.pages.dev')
    );
  } catch {
    return false;
  }
}

function corsHeadersFor(origin) {
  if (!isAllowedOrigin(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

export default {
  async fetch(request) {
    const origin = request.headers.get('origin') || '';
    const cors = corsHeadersFor(origin);

    if (request.method.toUpperCase() === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);
    let pathname = url.pathname;
    if (pathname === OPTIONAL_PREFIX) {
      pathname = '/';
    } else if (pathname.startsWith(`${OPTIONAL_PREFIX}/`)) {
      pathname = pathname.slice(OPTIONAL_PREFIX.length);
    }

    const isStatic = pathname.startsWith('/static/');
    const targetHost = isStatic ? ASSET_HOST : API_HOST;
    const targetUrl = `https://${targetHost}${pathname}${url.search}`;

    const headers = new Headers(request.headers);
    headers.set('host', targetHost);
    headers.delete('cookie');
    headers.delete('cf-worker');
    headers.delete('x-forwarded-host');

    const method = request.method.toUpperCase();
    const init = { method, headers };
    if (method !== 'GET' && method !== 'HEAD') {
      init.body = request.body;
    }

    const upstream = await fetch(targetUrl, init);
    const responseHeaders = new Headers(upstream.headers);
    responseHeaders.delete('set-cookie');
    for (const [k, v] of Object.entries(cors)) {
      responseHeaders.set(k, v);
    }

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });
  },
};
