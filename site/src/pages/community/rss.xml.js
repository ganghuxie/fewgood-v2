import community from '../../data/videos.json';
import zhData from '../../data/zh.json';
import { SITE_NAME } from '../../lib/brand.mjs';
import { cleanBlurb, formatDurationWithTier } from '../../lib/detail-flow.mjs';
import { humanizeRecommendSpan, shouldShowWhy } from '../../lib/format.mjs';
import { sortVideos } from '../../lib/pagination.mjs';
import { buildRssItemDescription, buildRssXml } from '../../lib/rss.mjs';
import { SHARE_ORIGIN, shareUrlFor } from '../../lib/share.mjs';

const MAX_ITEMS = 30;

export function GET() {
  const siteOrigin = (import.meta.env.SITE || SHARE_ORIGIN).replace(/\/$/, '');
  const basePrefix = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  const siteLink = `${siteOrigin}${basePrefix}/community/`;
  const feedUrl = `${siteOrigin}${basePrefix}/community/rss.xml`;
  const zhMap = zhData.videos || {};
  const generatedAt = community.summary?.generated_at || '';
  const selected = sortVideos(community.videos || [], 'community', 'newest').slice(0, MAX_ITEMS);

  const items = selected.map(video => {
    const zh = zhMap[video.id] || {};
    const title = String(zh.title_zh || video.title || '').trim();
    const link = shareUrlFor(video.id);
    const description = buildRssItemDescription({
      channel: video.channel,
      durationLabel: video.duration_seconds > 0 ? formatDurationWithTier(video.duration_seconds) : '',
      recommenders: video.recommenders,
      spanText: humanizeRecommendSpan(video.span_days),
      blurb: cleanBlurb(zh.blurb_zh),
      whyGood: shouldShowWhy(video) ? video.why_good : '',
    });
    return {
      title,
      link,
      guid: link,
      pubDate: video.selected_at || video.last || video.published_at || generatedAt,
      description,
    };
  });

  const xml = buildRssXml({
    title: `${SITE_NAME} HN 社区推荐`,
    description: '来自 Hacker News 社区长期反复推荐的高赞长视频与经典演讲（按最新入选排序）',
    siteLink,
    feedUrl,
    items,
    updatedAt: generatedAt,
  });

  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
}
