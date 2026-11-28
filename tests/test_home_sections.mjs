import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  WEEKLY_PICKS_LIMIT,
  COMMUNITY_PICKS_LIMIT,
  buildHomeSections,
  formatDurationHours,
} from '../site/src/lib/home-sections.mjs';

// Duration formatting
assert.equal(formatDurationHours(0), '');
assert.equal(formatDurationHours(45 * 60), '约 45 分钟');
assert.equal(formatDurationHours(60 * 60), '约 1 小时');
assert.equal(formatDurationHours(95 * 60), '约 1.5 小时');
assert.equal(formatDurationHours(315 * 60), '约 5.5 小时');

// Synthetic partition & backfill
const synth = buildHomeSections({
  picks: [
    { id: 'c1', source: 'community', community_classic: true, duration_seconds: 3600, recommenders: 120 },
    { id: 'a1', source: 'ai', channel_id: 'ch-a1', duration_seconds: 1200 },
    { id: 'p1', source: 'podcast', channel_id: 'ch-p1', duration_seconds: 2400 },
    { id: 'a2', source: 'ai', channel_id: 'ch-a2', duration_seconds: 1800 },
  ],
  ai: [
    { id: 'a1', channel_id: 'ch-a1', duration_seconds: 1200 },
    { id: 'a3', channel_id: 'ch-a3', duration_seconds: 1500 },
    { id: 'a4', channel_id: 'ch-a4', duration_seconds: 1500 },
    { id: 'a5', channel_id: 'ch-a5', duration_seconds: 1500 },
  ],
  podcast: [
    { id: 'p1', channel_id: 'ch-p1', duration_seconds: 2400 },
    { id: 'p2', channel_id: 'ch-p2', duration_seconds: 3000 },
    { id: 'p3', channel_id: 'ch-p3', duration_seconds: 3000 },
  ],
  community: [
    { id: 'c1', recommenders: 120, duration_seconds: 3600 },
    { id: 'c2', recommenders: 90, duration_seconds: 1800 },
    { id: 'c3', recommenders: 80, duration_seconds: 2400 },
    { id: 'c4', recommenders: 70, duration_seconds: 1200 },
    { id: 'c5', recommenders: 60, duration_seconds: 1200 },
  ],
});

assert.equal(synth.weeklyPicks.count, WEEKLY_PICKS_LIMIT);
assert.equal(synth.communityPicks.count, COMMUNITY_PICKS_LIMIT);
assert.equal(synth.totalCount, 12);
assert.ok(synth.weeklyPicks.videos.every(v => v.source !== 'community'));
assert.deepEqual(synth.communityPicks.videos.map(v => v.id), ['c1', 'c2', 'c3', 'c4']);

// Real site data check
const readData = name => JSON.parse(fs.readFileSync(new URL(`../site/src/data/${name}`, import.meta.url), 'utf8'));
const live = buildHomeSections({
  picks: readData('picks.json'),
  ai: readData('ai.json'),
  podcast: readData('podcast.json'),
  community: readData('videos.json'),
});

assert.equal(live.weeklyPicks.count, 8);
assert.equal(live.communityPicks.count, 4);
assert.equal(new Set([...live.weeklyPicks.videos, ...live.communityPicks.videos].map(v => v.id)).size, 12);
assert.ok(live.weeklyPicks.durationText.startsWith('约 '));
assert.ok(live.communityPicks.durationText.startsWith('约 '));

console.log('home sections ok', {
  weekly: `${live.weeklyPicks.count} (${live.weeklyPicks.durationText})`,
  community: `${live.communityPicks.count} (${live.communityPicks.durationText})`,
});
