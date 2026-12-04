export const POSTHOG_API_HOST = 'us.i.posthog.com';
export const POSTHOG_ASSET_HOST = 'us-assets.i.posthog.com';
export const DEFAULT_PROXY_PREFIX = '/fg-pulse';

export function resolveUpstreamUrl(
  requestUrl,
  {
    prefix = DEFAULT_PROXY_PREFIX,
    apiHost = POSTHOG_API_HOST,
    assetHost = POSTHOG_ASSET_HOST,
  } = {},
) {
  const url = new URL(requestUrl);
  const normalizedPrefix = String(prefix || '').replace(/\/+$/, '');
  let stripped = url.pathname;

  if (normalizedPrefix) {
    if (url.pathname === normalizedPrefix) {
      stripped = '/';
    } else if (url.pathname.startsWith(`${normalizedPrefix}/`)) {
      stripped = url.pathname.slice(normalizedPrefix.length);
    } else {
      return null;
    }
  }

  const upstreamPath = stripped.startsWith('/') ? stripped : `/${stripped}`;
  const isStatic = upstreamPath.startsWith('/static/');
  const targetHost = isStatic ? assetHost : apiHost;

  return {
    targetUrl: `https://${targetHost}${upstreamPath}${url.search}`,
    targetHost,
    upstreamPath,
    isStatic,
  };
}

export function buildUpstreamHeaders(sourceHeaders, targetHost) {
  const headers = new Headers(sourceHeaders);
  headers.set('host', targetHost);
  headers.delete('cookie');
  headers.delete('cf-worker');
  headers.delete('x-forwarded-host');
  return headers;
}

export function isAllowedOrigin(origin) {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
      return false;
    }
    return (
      parsed.hostname === 'fewgood.io'
      || parsed.hostname === 'www.fewgood.io'
      || parsed.hostname.endsWith('.pages.dev')
      || parsed.hostname === 'localhost'
      || parsed.hostname === '127.0.0.1'
    );
  } catch {
    return false;
  }
}

export function corsHeadersFor(origin) {
  if (!isAllowedOrigin(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

export async function handlePostHogProxy(
  request,
  {
    prefix = DEFAULT_PROXY_PREFIX,
    fetchImpl = fetch,
  } = {},
) {
  const origin = request.headers.get('origin') || '';
  const cors = corsHeadersFor(origin);

  if (request.method.toUpperCase() === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }

  const resolved = resolveUpstreamUrl(request.url, { prefix });
  if (!resolved) {
    return new Response('Not Found', { status: 404 });
  }

  const method = request.method.toUpperCase();
  const upstreamHeaders = buildUpstreamHeaders(request.headers, resolved.targetHost);
  const init = {
    method,
    headers: upstreamHeaders,
  };
  if (method !== 'GET' && method !== 'HEAD') {
    init.body = request.body;
  }

  const upstreamResp = await fetchImpl(resolved.targetUrl, init);
  const responseHeaders = new Headers(upstreamResp.headers);
  responseHeaders.delete('set-cookie');
  for (const [k, v] of Object.entries(cors)) {
    responseHeaders.set(k, v);
  }

  return new Response(upstreamResp.body, {
    status: upstreamResp.status,
    statusText: upstreamResp.statusText,
    headers: responseHeaders,
  });
}
