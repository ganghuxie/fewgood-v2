import { defineConfig } from 'astro/config';

const configuredSite = (process.env.PUBLIC_SITE ?? 'https://fewgood.io').trim() || 'https://fewgood.io';
const configuredBase = (process.env.PUBLIC_BASE ?? '/').trim() || '/';
const isCloudflarePages = process.env.CF_PAGES === '1';
const explicitPosthogHost = (process.env.PUBLIC_POSTHOG_HOST ?? '').trim();
const base = configuredBase === '/'
  ? ''
  : configuredBase.replace(/\/+$/, '');

export default defineConfig({
  site: configuredSite,
  base,
  output: 'static',
  build: { format: 'directory' },
  trailingSlash: 'always',
  vite: {
    define: {
      __FEWGOOD_CF_PAGES__: JSON.stringify(isCloudflarePages),
      __FEWGOOD_EXPLICIT_POSTHOG_HOST__: JSON.stringify(explicitPosthogHost),
    },
  },
});
