import { episodePath, loadAudioPodcastData, sortRecentSelection } from '../lib/audio-podcast.mjs';
import { CARD_COVER_WIDTHS, coverDisplayUrl, coverSrcset } from '../lib/audio-podcast-covers.mjs';

const EXCLUDED_CATEGORIES = new Set(['搞笑', '生活']);
const MAX_ITEMS = 12;

export function GET() {
  const data = loadAudioPodcastData();
  const shows = (data.shows || []).filter(show => !EXCLUDED_CATEGORIES.has(show.category));
  const bySlug = new Map(shows.map(show => [show.slug, show]));
  const recent = sortRecentSelection(data.recent_selection?.items || [])
    .filter(item => bySlug.has(item.show_slug))
    .slice(0, MAX_ITEMS);

  const items = recent.map(({ show_slug, show_name, episode }) => {
    const show = bySlug.get(show_slug);
    const coverUrl = episode.cover_url || show?.feed?.cover_url || '';
    return {
      id: episode.episode_id || episode.guid || '',
      title: episode.title || '',
      show_slug,
      show_name: show_name || show?.display_name || '',
      category: show?.category || '',
      href: episodePath(show, episode, ''),
      cover: coverUrl ? coverDisplayUrl(coverUrl, { width: 640 }) : '',
      cover_original: coverUrl,
      cover_srcset: coverUrl ? (coverSrcset(coverUrl, CARD_COVER_WIDTHS) || '') : '',
      duration_display: episode.duration_display || '',
      duration_seconds: episode.duration_seconds ?? null,
      published_at: episode.published_at_utc || episode.published_at || '',
      sponsored_flag: Boolean(episode.sponsored_flag),
    };
  });

  return new Response(
    JSON.stringify({ generated_at: data.generated_at || '', items }),
    { headers: { 'Content-Type': 'application/json; charset=utf-8' } },
  );
}
