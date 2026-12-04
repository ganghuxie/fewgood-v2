const MAX_SITEMAP_URLS = 50000;

export function xmlEscape(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&apos;',
  }[char]));
}

export function normalizeLastmod(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

export function buildSitemapXml(entries = []) {
  const seen = new Set();
  const rows = [];

  for (const entry of entries) {
    const loc = String(entry?.loc ?? '').trim();
    if (!loc || seen.has(loc)) continue;
    seen.add(loc);

    const parts = [`    <loc>${xmlEscape(loc)}</loc>`];
    const lastmod = normalizeLastmod(entry?.lastmod);
    if (lastmod) parts.push(`    <lastmod>${xmlEscape(lastmod)}</lastmod>`);

    const changefreq = String(entry?.changefreq ?? '').trim();
    if (changefreq) parts.push(`    <changefreq>${xmlEscape(changefreq)}</changefreq>`);

    const priority = entry?.priority !== undefined && entry?.priority !== null
      ? String(entry.priority).trim()
      : '';
    if (priority) parts.push(`    <priority>${xmlEscape(priority)}</priority>`);

    rows.push(`  <url>\n${parts.join('\n')}\n  </url>`);
    if (rows.length >= MAX_SITEMAP_URLS) break;
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...rows,
    '</urlset>',
    '',
  ].join('\n');
}
