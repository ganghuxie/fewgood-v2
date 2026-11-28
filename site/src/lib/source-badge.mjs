export function formatSourceBadge(video, { isCommunity = false } = {}) {
  if (!video || typeof video !== 'object') return null;

  const sources = Array.isArray(video.community_sources)
    ? video.community_sources.map(item => String(item || '').trim().toLowerCase()).filter(Boolean)
    : [];
  const hasHn = sources.includes('hn') || Number(video.recommenders) > 0;
  const lobstersScore = Number(video.lobsters_score) || 0;
  const hasLobsters = sources.includes('lobsters') || lobstersScore > 0;

  if (hasHn && hasLobsters) {
    return { text: 'HN + Lobste.rs 共识', kind: 'consensus' };
  }
  if (hasLobsters) {
    return {
      text: lobstersScore > 0 ? `Lobste.rs ${lobstersScore} 赞` : 'Lobste.rs 推荐',
      kind: 'community',
    };
  }
  if (isCommunity || video.community_classic) {
    const rec = Number(video.recommenders) || 0;
    return {
      text: rec > 0 ? `HN ${rec} 人推荐` : '社区精选',
      kind: 'community',
    };
  }
  if (video.source_badge || video.source_group === 'university') {
    return {
      text: String(video.source_badge || '高校公开课'),
      kind: 'origin',
    };
  }
  return null;
}

const escHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

export function renderSourceBadgeHtml(video, { isCommunity = false } = {}) {
  const badge = formatSourceBadge(video, { isCommunity });
  if (!badge) return '';
  const cls = badge.kind === 'origin' ? 'source-origin-badge' : 'community-classic-badge';
  return `<span class="${cls}">${escHtml(badge.text)}</span>`;
}

export function quoteSourceMeta(quote) {
  const author = String(quote?.author ?? '').trim();
  const url = String(quote?.url ?? '').trim();
  const source = String(quote?.source ?? '').trim().toLowerCase();
  const isLobsters = source === 'lobsters' || url.toLowerCase().includes('lobste.rs');
  if (isLobsters) {
    return {
      meta: author ? `Lobste.rs · ${author}` : 'Lobste.rs 社区推荐',
      linkLabel: 'Lobste.rs 原帖 ↗',
    };
  }
  return {
    meta: author ? `HN · ${author}` : 'HN 社区推荐',
    linkLabel: 'HN 原帖 ↗',
  };
}
