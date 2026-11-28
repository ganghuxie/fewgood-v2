export const WEEKLY_PICKS_LIMIT = 8;
export const COMMUNITY_PICKS_LIMIT = 4;

const listOf = feed => (Array.isArray(feed) ? feed : Array.isArray(feed?.videos) ? feed.videos : []);

const isCommunityEntry = video => Boolean(video && (video.source === 'community' || video.community_classic));

export function formatDurationHours(totalSeconds) {
  const seconds = Number(totalSeconds) || 0;
  if (seconds <= 0) return '';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `约 ${Math.max(1, minutes)} 分钟`;
  const halfHours = Math.round(minutes / 30) / 2;
  const label = Number.isInteger(halfHours) ? String(halfHours) : halfHours.toFixed(1);
  return `约 ${label} 小时`;
}

export function sumDurationSeconds(videos) {
  return (videos || []).reduce((sum, video) => sum + Math.max(0, Number(video?.duration_seconds) || 0), 0);
}

function summarizeSection(videos) {
  const totalSeconds = sumDurationSeconds(videos);
  return {
    videos,
    count: videos.length,
    totalSeconds,
    durationText: formatDurationHours(totalSeconds),
  };
}

/**
 * Partition homepage content into two bounded editorial sections:
 * 1. weeklyPicks: 8 recent AI & podcast videos (2 full rows on 4-col desktop)
 * 2. communityPicks: 4 HN community classic videos (1 full row on 4-col desktop)
 */
export function buildHomeSections({ picks = [], ai = [], podcast = [], community = [] } = {}) {
  const pickList = listOf(picks);
  const aiList = listOf(ai);
  const podcastList = listOf(podcast);
  const communityList = listOf(community);

  const weekly = [];
  const weeklyIds = new Set();
  const pushWeekly = (video, fallbackSource) => {
    if (!video?.id || weeklyIds.has(video.id) || weekly.length >= WEEKLY_PICKS_LIMIT) return false;
    weeklyIds.add(video.id);
    weekly.push(video.source ? video : { ...video, source: fallbackSource });
    return true;
  };

  for (const video of pickList) {
    if (!isCommunityEntry(video)) pushWeekly(video, video.source || 'ai');
  }

  // Backfill up to WEEKLY_PICKS_LIMIT while keeping AI & video podcast balanced.
  if (weekly.length < WEEKLY_PICKS_LIMIT) {
    const aiCount = weekly.filter(v => v.source === 'ai').length;
    const podcastCount = weekly.filter(v => v.source === 'podcast').length;
    const queues = podcastCount < aiCount
      ? [
          { items: podcastList, source: 'podcast', idx: 0 },
          { items: aiList, source: 'ai', idx: 0 },
        ]
      : [
          { items: aiList, source: 'ai', idx: 0 },
          { items: podcastList, source: 'podcast', idx: 0 },
        ];
    const usedChannels = new Set(weekly.map(v => v.channel_id).filter(Boolean));
    let progressed = true;
    while (weekly.length < WEEKLY_PICKS_LIMIT && progressed) {
      progressed = false;
      for (const queue of queues) {
        if (weekly.length >= WEEKLY_PICKS_LIMIT) break;
        // Prefer an unseen channel first; fall back to any unseen video if needed.
        let picked = false;
        for (let i = queue.idx; i < queue.items.length; i += 1) {
          const candidate = queue.items[i];
          if (!candidate?.id || weeklyIds.has(candidate.id)) continue;
          if (candidate.channel_id && usedChannels.has(candidate.channel_id)) continue;
          if (pushWeekly(candidate, queue.source)) {
            if (candidate.channel_id) usedChannels.add(candidate.channel_id);
            queue.idx = i + 1;
            picked = true;
            progressed = true;
            break;
          }
        }
        if (!picked) {
          for (let i = 0; i < queue.items.length; i += 1) {
            const candidate = queue.items[i];
            if (!candidate?.id || weeklyIds.has(candidate.id)) continue;
            if (pushWeekly(candidate, queue.source)) {
              if (candidate.channel_id) usedChannels.add(candidate.channel_id);
              picked = true;
              progressed = true;
              break;
            }
          }
        }
      }
    }
  }

  const communitySelected = [];
  const communityIds = new Set();
  const pushCommunity = video => {
    if (!video?.id || communityIds.has(video.id) || weeklyIds.has(video.id) || communitySelected.length >= COMMUNITY_PICKS_LIMIT) return false;
    communityIds.add(video.id);
    communitySelected.push({ ...video, source: 'community', community_classic: true });
    return true;
  };

  for (const video of pickList) {
    if (isCommunityEntry(video)) pushCommunity(video);
  }

  if (communitySelected.length < COMMUNITY_PICKS_LIMIT) {
    const sortedCommunity = [...communityList].sort(
      (a, b) => (Number(b.recommenders) || 0) - (Number(a.recommenders) || 0)
        || (Number(b.months) || 0) - (Number(a.months) || 0)
        || String(a.id || '').localeCompare(String(b.id || '')),
    );
    for (const video of sortedCommunity) {
      pushCommunity(video);
      if (communitySelected.length >= COMMUNITY_PICKS_LIMIT) break;
    }
  }

  const weeklyPicks = summarizeSection(weekly);
  const communityPicks = summarizeSection(communitySelected);
  const totalSeconds = weeklyPicks.totalSeconds + communityPicks.totalSeconds;

  return {
    weeklyPicks,
    communityPicks,
    totalCount: weeklyPicks.count + communityPicks.count,
    totalSeconds,
    totalDurationText: formatDurationHours(totalSeconds),
  };
}
