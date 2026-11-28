import picks from '../data/picks.json';
import ai from '../data/ai.json';
import podcast from '../data/podcast.json';
import community from '../data/videos.json';
import zhData from '../data/zh.json';
import { SITE_NAME } from '../lib/brand.mjs';
import { cleanBlurb, formatDurationWithTier } from '../lib/detail-flow.mjs';
import { humanizeRecommendSpan, shouldShowWhy } from '../lib/format.mjs';
import { buildHomeSections } from '../lib/home-sections.mjs';
import { buildRssItemDescription, buildRssXml } from '../lib/rss.mjs';
import { SHARE_ORIGIN, shareUrlFor } from '../lib/share.mjs';

const MAX_ITEMS = 30;

export function GET() {
  const siteOrigin = (import.meta.env.SITE || SHARE_ORIGIN).replace(/\/$/, '');
  const basePrefix = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  const siteLink = `${siteOrigin}${basePrefix}/`;
  const feedUrl = `${siteOrigin}${basePrefix}/rss.xml`;
  const zhMap = zhData.videos || {};
  const home = buildHomeSections({ picks, ai, podcast, community });

  const ordered = [];
  const seen = new Set();
  const pushVideo = video => {
    if (!video?.id || seen.has(video.id) || ordered.length >= MAX_ITEMS) return;
    seen.add(video.id);
    ordered.push(video);
  };

  for (const video of home.weeklyPicks.videos) pushVideo(video);
  for (const video of home.communityPicks.videos) pushVideo(video);
  for (const video of picks.videos || []) pushVideo(video);

  const items = ordered.map(video => {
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
      pubDate: video.selected_at || video.published_at || picks.generated_at,
      description,
    };
  });

  const xml = buildRssXml({
    title: `${SITE_NAME} 全站精选`,
    description: '少而精，只看值得花时间的好内容 · 每日 AI / 科技 / 视频播客与 HN 社区高赞精选',
    siteLink,
    feedUrl,
    items,
    updatedAt: picks.generated_at,
  });

  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
}
