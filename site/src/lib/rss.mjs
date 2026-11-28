const XML_ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

export function escapeXml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => XML_ESCAPE_MAP[ch]);
}

export function formatRfc822Date(value, fallback = new Date()) {
  if (value !== null && value !== undefined && value !== '') {
    let parsed;
    if (typeof value === 'number' || /^\d+(?:\.\d+)?$/.test(String(value).trim())) {
      const numeric = Number(value);
      if (Number.isFinite(numeric) && numeric > 0) {
        parsed = new Date(numeric >= 1e12 ? numeric : numeric * 1000);
      }
    } else {
      const ms = Date.parse(String(value));
      if (Number.isFinite(ms)) parsed = new Date(ms);
    }
    if (parsed && !Number.isNaN(parsed.getTime())) return parsed.toUTCString();
  }
  const safeFallback = fallback instanceof Date && !Number.isNaN(fallback.getTime()) ? fallback : new Date();
  return safeFallback.toUTCString();
}

export function buildRssItemDescription({
  channel = '',
  durationLabel = '',
  recommenders = 0,
  spanText = '',
  blurb = '',
  whyGood = '',
} = {}) {
  const metaParts = [];
  if (channel) metaParts.push(`频道：${String(channel).trim()}`);
  if (durationLabel) metaParts.push(`时长：${String(durationLabel).trim()}`);
  const recCount = Number(recommenders) || 0;
  if (recCount > 0) {
    metaParts.push(`HN ${recCount} 人推荐${spanText ? `（${spanText}）` : ''}`);
  } else if (spanText) {
    metaParts.push(spanText);
  }

  const lines = [];
  if (metaParts.length) lines.push(metaParts.join(' · '));
  const summary = String(blurb || '').trim() || String(whyGood || '').trim();
  if (summary) lines.push(summary);
  return lines.join('\n');
}

export function buildRssXml({
  title,
  description,
  siteLink,
  feedUrl,
  items = [],
  updatedAt = '',
} = {}) {
  const lastBuildDate = formatRfc822Date(updatedAt);
  const itemBlocks = items.map(item => {
    const itemTitle = escapeXml(item.title || '');
    const itemLink = escapeXml(item.link || '');
    const itemGuid = escapeXml(item.guid || item.link || '');
    const itemPubDate = escapeXml(formatRfc822Date(item.pubDate, new Date(lastBuildDate)));
    const itemDesc = escapeXml(item.description || '');
    return [
      '    <item>',
      `      <title>${itemTitle}</title>`,
      `      <link>${itemLink}</link>`,
      `      <guid isPermaLink="true">${itemGuid}</guid>`,
      `      <pubDate>${itemPubDate}</pubDate>`,
      `      <description>${itemDesc}</description>`,
      '    </item>',
    ].join('\n');
  }).join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    `    <title>${escapeXml(title || '')}</title>`,
    `    <link>${escapeXml(siteLink || '')}</link>`,
    `    <description>${escapeXml(description || '')}</description>`,
    '    <language>zh-CN</language>',
    `    <lastBuildDate>${escapeXml(lastBuildDate)}</lastBuildDate>`,
    `    <atom:link href="${escapeXml(feedUrl || '')}" rel="self" type="application/rss+xml" />`,
    itemBlocks,
    '  </channel>',
    '</rss>',
    '',
  ].filter(Boolean).join('\n');
}
