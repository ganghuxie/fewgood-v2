import picks from '../data/picks.json';
import trending from '../data/trending.json';
import ai from '../data/ai.json';
import podcast from '../data/podcast.json';
import music from '../data/music.json';
import tutorials from '../data/tutorials.json';
import community from '../data/videos.json';
import catalog from '../data/catalog.json';
import hnPool from '../data/hn_pool.json';
import myspaceFeed from '../data/myspace_feed.json';
import channelsData from '../data/channels.json';
import { episodeEntries, loadAudioPodcastData } from '../lib/audio-podcast.mjs';
import { buildSitemapXml } from '../lib/sitemap.mjs';

export function GET() {
  const siteOrigin = (import.meta.env.SITE || 'https://fewgood.io').replace(/\/$/, '');
  const basePrefix = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  const absUrl = pathname => {
    const normalized = pathname.startsWith('/') ? pathname : `/${pathname}`;
    const full = `${siteOrigin}${basePrefix}${normalized}`.replace(/([^:]\/)\/+/g, '$1');
    return full.endsWith('/') ? full : `${full}/`;
  };

  const generatedAt = picks.generated_at || '';
  const entries = [];
  const seenLocs = new Set();
  const pushEntry = (pathname, meta = {}) => {
    const loc = absUrl(pathname);
    if (seenLocs.has(loc)) return;
    seenLocs.add(loc);
    entries.push({ loc, ...meta });
  };

  pushEntry('/', { lastmod: generatedAt, changefreq: 'daily', priority: '1.0' });
  for (const path of ['/ai/', '/tutorials/', '/community/', '/community/newest/', '/podcast/', '/audio-podcast/', '/trending/', '/music/']) {
    pushEntry(path, { lastmod: generatedAt, changefreq: 'daily', priority: '0.9' });
  }
  pushEntry('/about/', { lastmod: generatedAt, changefreq: 'monthly', priority: '0.5' });

  const audioData = loadAudioPodcastData();
  for (const show of audioData.shows || []) {
    if (!show?.slug) continue;
    const latestEp = episodeEntries(show)[0];
    pushEntry(`/audio-podcast/${show.slug}/`, {
      lastmod: latestEp?.episode?.published_at_utc || latestEp?.episode?.published_at || audioData.generated_at || generatedAt,
      changefreq: 'weekly',
      priority: '0.8',
    });
    for (const { episode, id } of episodeEntries(show)) {
      pushEntry(`/audio-podcast/${show.slug}/${id}/`, {
        lastmod: episode?.published_at_utc || episode?.published_at || generatedAt,
        changefreq: 'monthly',
        priority: '0.6',
      });
    }
  }

  const videoFeeds = [
    picks.videos,
    ai.videos,
    podcast.videos,
    community.videos,
    trending.videos,
    music.videos,
    tutorials.videos,
    catalog,
    hnPool.videos,
    myspaceFeed.videos,
  ];
  for (const list of videoFeeds) {
    for (const video of list || []) {
      if (!video?.id) continue;
      pushEntry(`/v/${video.id}/`, {
        lastmod: video.selected_at || video.published_at || generatedAt,
        changefreq: 'weekly',
        priority: '0.7',
      });
    }
  }

  const channelIds = new Set();
  for (const channel of channelsData.channels || []) {
    if (channel?.id) channelIds.add(channel.id);
  }
  for (const video of [...(catalog || []), ...(hnPool.videos || []), ...(myspaceFeed.videos || [])]) {
    if (video?.channel_id) channelIds.add(video.channel_id);
  }
  for (const channelId of channelIds) {
    pushEntry(`/channel/${channelId}/`, {
      lastmod: generatedAt,
      changefreq: 'weekly',
      priority: '0.6',
    });
  }

  const xml = buildSitemapXml(entries);
  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}
