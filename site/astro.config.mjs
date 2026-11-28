import { defineConfig } from 'astro/config';

const configuredSite = (process.env.PUBLIC_SITE ?? 'https://fewgood.io').trim() || 'https://fewgood.io';
const configuredBase = (process.env.PUBLIC_BASE ?? '/').trim() || '/';
const base = configuredBase === '/'
  ? ''
  : configuredBase.replace(/\/+$/, '');

export default defineConfig({
  site: configuredSite,
  base,
  output: 'static',
  build: { format: 'directory' },
  trailingSlash: 'always',
});
