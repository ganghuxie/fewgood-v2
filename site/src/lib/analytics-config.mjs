export const DEFAULT_POSTHOG_HOST = 'https://us.i.posthog.com';
export const DEFAULT_POSTHOG_UI_HOST = 'https://us.posthog.com';
export const CLOUDFLARE_PROXY_PATH = '/fg-pulse';

export function resolvePostHogConfig({
  envHost = '',
  explicitEnvHost = '',
  isCloudflarePages = false,
  baseUrl = '/',
  uiHost = DEFAULT_POSTHOG_UI_HOST,
} = {}) {
  const basePrefix = String(baseUrl || '/').replace(/\/$/, '');
  const override = String(explicitEnvHost || '').trim();
  const fromEnv = String(envHost || '').trim();

  let apiHost = '';
  if (override) {
    apiHost = override;
  } else if (isCloudflarePages) {
    apiHost = `${basePrefix}${CLOUDFLARE_PROXY_PATH}`;
  } else if (fromEnv) {
    apiHost = fromEnv;
  } else {
    apiHost = DEFAULT_POSTHOG_HOST;
  }

  const isDirectPostHog = /^https?:\/\/[^/]*\.posthog\.com(?:\/|$)/i.test(apiHost);
  return isDirectPostHog ? { api_host: apiHost } : { api_host: apiHost, ui_host: uiHost };
}
