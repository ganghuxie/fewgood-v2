import { CARD_THUMB_SIZES, renderDurationBadgeHtml, thumbFallbackAttr, thumbFor, thumbSrcset, videoMetaHtml } from './format.mjs';
import { renderSourceBadgeHtml } from './source-badge.mjs';
import { chineseWatchTitle } from './detail-flow.mjs';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

function avatar(video) {
  const name = video.channel || '频道';
  const letter = [...name.trim()][0] || '频';
  let hash = 0; for (const char of name) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  const color = ['#d14b4b', '#b06b2f', '#8a6d1d', '#4f8a3d', '#357a8a', '#5367a6', '#7a5795'][hash % 7];
  const rawThumb = video.channel_thumbnail || video.avatar || '';
  const thumbnail = rawThumb ? String(rawThumb).replace(/=s\d+/, '=s88') : '';
  const fallback = `<span class="channel-avatar channel-avatar-letter" style="background-color:${color}" aria-hidden="true">${esc(letter)}</span>`;
  const img = thumbnail
    ? `<img class="channel-avatar" src="${esc(thumbnail)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.hidden=true;">`
    : '';
  return `<span class="channel-avatar-wrap">${fallback}${img}</span>`;
}

export function card(video, href = '', zh = null, { section } = {}) {
  const zhTitle = zh?.title_zh || video.title_zh || '';
  const title = section === 'tutorials' ? chineseWatchTitle(video, zh) : zhTitle || video.title;
  const isCommunity = section === 'community' || Boolean(video.community_classic) || (section === 'picks' && video.source === 'community');
  const classic = renderSourceBadgeHtml(video, { isCommunity });
  const meta = videoMetaHtml({ channel: video.channel, views: video.view_count, publishedAt: video.published_at, spanDays: video.span_days });
  return `<article class="video-card"><a class="card-link" href="${esc(href)}"><div class="thumbnail"><span class="thumb-fallback" aria-hidden="true"><span class="thumb-fallback-channel">精选视频</span><strong class="thumb-fallback-title">${esc(title)}</strong></span><img loading="lazy" src="${esc(thumbFor(video))}" srcset="${esc(thumbSrcset(video))}" sizes="${CARD_THUMB_SIZES}" ${thumbFallbackAttr(video.id)} alt="">${classic}${renderDurationBadgeHtml(video.duration_seconds, { hideZero: true })}</div><div class="video-info">${avatar(video)}<div class="video-copy"><h2 class="video-title">${esc(title)}</h2><p class="video-meta">${meta}</p></div></div></a><button class="watch-later-action" type="button" data-watch-later data-id="${esc(video.id)}" data-title="${esc(title)}" data-channel="${esc(video.channel)}" data-duration="${Number(video.duration_seconds) || 0}" data-published-at="${esc(video.published_at || '')}" aria-label="添加到稍后观看" aria-pressed="false"></button></article>`;
}
