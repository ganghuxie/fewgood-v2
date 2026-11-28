import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const data = new URL('../data/', import.meta.url);
export function optionalFeed(name, fallback = { videos: [] }) {
  const rel = new URL(`${name}.json`, data);
  if (existsSync(rel)) return JSON.parse(readFileSync(rel, 'utf8'));
  const cwdPath = resolve(process.cwd(), 'src', 'data', `${name}.json`);
  if (existsSync(cwdPath)) return JSON.parse(readFileSync(cwdPath, 'utf8'));
  const sitePath = resolve(process.cwd(), 'site', 'src', 'data', `${name}.json`);
  if (existsSync(sitePath)) return JSON.parse(readFileSync(sitePath, 'utf8'));
  return fallback;
}
