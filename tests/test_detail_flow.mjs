import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildCommunityViews,
  buildOutline,
  cleanBlurb,
  cleanHighlightText,
  durationTier,
  durationTierKey,
  durationBadgeParts,
  formatClock,
  formatCompactViews,
  formatDurationWithTier,
  renderDurationBadgeHtml,
  isForeignLanguageVideo,
  parseDescriptionChapters,
} from '../site/src/lib/detail-flow.mjs';
import { videoMetaHtml } from '../site/src/lib/format.mjs';
import { card as myspaceCard } from '../site/src/lib/myspace-card.mjs';

// Duration formatting & tiers
assert.equal(formatClock(0), '0:00');
assert.equal(formatClock(905), '15:05');
assert.equal(formatClock(1224), '20:24');
assert.equal(formatClock(5377), '1:29:37');

assert.equal(durationTier(0), '');
assert.equal(durationTier(905), '速看');
assert.equal(durationTier(1199), '速看');
assert.equal(durationTier(1200), '深度');
assert.equal(durationTier(3599), '深度');
assert.equal(durationTier(3600), '长谈');

assert.equal(formatDurationWithTier(905), '15:05 · 速看');
assert.equal(formatDurationWithTier(1224), '20:24 · 深度');
assert.equal(formatDurationWithTier(5377), '1:29:37 · 长谈');
assert.equal(formatDurationWithTier(0), '0:00');

assert.equal(durationTierKey(0), '');
assert.equal(durationTierKey(905), 'quick');
assert.equal(durationTierKey(1199), 'quick');
assert.equal(durationTierKey(1200), 'deep');
assert.equal(durationTierKey(3599), 'deep');
assert.equal(durationTierKey(3600), 'long');
assert.deepEqual(durationBadgeParts(1224), {
  clock: '20:24',
  tier: '深度',
  tierKey: 'deep',
  label: '20:24 · 深度',
});
assert.equal(renderDurationBadgeHtml(0, { hideZero: true }), '');
assert.equal(
  renderDurationBadgeHtml(905),
  '<span class="duration" data-tier="quick" aria-label="15:05 · 速看"><span class="duration-clock">15:05</span><span class="duration-tier">速看</span></span>',
);
assert.equal(
  renderDurationBadgeHtml(3600, { className: 'sr-duration', hideZero: true }),
  '<span class="sr-duration" data-tier="long" aria-label="1:00:00 · 长谈"><span class="duration-clock">1:00:00</span><span class="duration-tier">长谈</span></span>',
);

// Compact views
assert.equal(formatCompactViews(0), '');
assert.equal(formatCompactViews(undefined), '');
assert.equal(formatCompactViews(850), '850观看');
assert.equal(formatCompactViews(212997), '21.3万观看');
assert.equal(formatCompactViews(2000261), '200万观看');
assert.equal(formatCompactViews(125000000), '1.3亿观看');
assert.ok(!formatCompactViews(212997).includes('次观看'));
assert.ok(!formatCompactViews(212997).includes(' '));

// Blurb cleaning & highlight text
assert.equal(cleanBlurb('短句推荐语。'), '短句推荐语。');
assert.equal(
  cleanBlurb('Dex Horthy 借 Slop Code Bench 数据阐述软件工厂的12'),
  'Dex Horthy 借 Slop Code Bench 数据阐述软件工厂的12…',
);
assert.equal(cleanHighlightText('05:31 · 软件工厂的原则'), '软件工厂的原则');

// Meta formatting: views + time vs community span fallback
const regularMeta = videoMetaHtml({
  channel: 'AI Engineer',
  views: 212997,
  publishedAt: new Date().toISOString(),
});
assert.ok(regularMeta.includes('AI Engineer'));
assert.ok(regularMeta.includes('21.3万观看'));
assert.ok(regularMeta.includes('今天'));

const communityMeta = videoMetaHtml({
  channel: 'UCTV',
  spanDays: 6144,
  publishedAt: '2009-07-31T00:04:24Z',
});
assert.ok(communityMeta.includes('UCTV'));
assert.ok(communityMeta.includes('跨 17 年'));
assert.ok(!communityMeta.includes('观看'));

// Chapter parsing
const syntheticChapters = parseDescriptionChapters(`
Intro text
0:00 - Opening
[1:30] Deep dive
1:02:05: Final wrap up
99:00:00 Impossible
0:00 - Duplicate
`, 4000);
assert.deepEqual(syntheticChapters, [
  { start: 0, text: 'Opening' },
  { start: 90, text: 'Deep dive' },
  { start: 3725, text: 'Final wrap up' },
]);
assert.deepEqual(parseDescriptionChapters('0:00 Only one item', 600), []);

// Real data integration checks
const readData = name => JSON.parse(fs.readFileSync(new URL(`../site/src/data/${name}`, import.meta.url), 'utf8'));
const aiVideos = readData('ai.json').videos || [];
const picksVideos = readData('picks.json').videos || [];
const communityVideos = readData('videos.json').videos || [];
const zhMap = readData('zh.json').videos || {};

const sugarVideo = [...picksVideos, ...communityVideos].find(v => v.id === 'dBnniua6-oM');
assert.ok(sugarVideo);
const sugarOutline = buildOutline(sugarVideo, zhMap[sugarVideo.id]);
assert.equal(sugarOutline.mode, 'highlights');
assert.equal(sugarOutline.label, '核心看点');
assert.ok(sugarOutline.items.length >= 3);

const sugarViews = buildCommunityViews(sugarVideo, zhMap[sugarVideo.id]);
assert.equal(sugarViews.mode, 'comments');
assert.ok(sugarViews.items.some(item => item.isLong));

const factoryVideo = aiVideos.find(v => v.id === '-NFMsM2y0Vk');
assert.ok(factoryVideo);
const factoryOutline = buildOutline(factoryVideo, zhMap[factoryVideo.id]);
assert.equal(factoryOutline.mode, 'chapters');
assert.equal(factoryOutline.label, '章节目录');
assert.ok(factoryOutline.items.length >= 10);

// Quote fallback when no zh comments
const quoteViews = buildCommunityViews({
  quotes: [{ author: 'ca', text: 'Great talk on computer science', url: 'https://news.ycombinator.com/item?id=1' }],
}, {});
assert.equal(quoteViews.mode, 'quotes');
assert.equal(quoteViews.items[0].meta, 'HN · ca');

// Foreign language detection
assert.equal(isForeignLanguageVideo({ default_audio_language: 'en', title: 'Test' }), true);
assert.equal(isForeignLanguageVideo({ default_audio_language: 'zh-CN', title: '中文播客' }), false);
assert.equal(isForeignLanguageVideo({ title: 'English Only Title' }), true);
assert.equal(isForeignLanguageVideo({ title: '纯粹的中文标题' }), false);

// Existing site/detail contract assertions (mirrored from test_site.py)
const detail = fs.readFileSync(new URL('../site/src/pages/v/[id].astro', import.meta.url), 'utf8');
const player = fs.readFileSync(new URL('../site/src/scripts/watch-player.js', import.meta.url), 'utf8');
const watchActions = fs.readFileSync(new URL('../site/src/scripts/watch-detail.js', import.meta.url), 'utf8');
assert.ok(watchActions.includes("playButton.addEventListener('click', () => startPlayback())"));
assert.ok(detail.includes('https://www.youtube.com/watch?v=${video.id}'));
assert.ok(detail.includes('在 YouTube 打开'));
assert.ok(!detail.includes('localStorage'));
assert.ok(!detail.includes('youtube-nocookie.com'));
assert.ok(player.includes('function playWatchVideo(id, title, start)'));
assert.ok(player.includes("params.set('start', String(start))"));
assert.ok(player.includes('playback.player.seekTo(start, true)'));
assert.match(watchActions, /if \(more\.open\) more\.close\(\);\s+startPlayback\(start\);/);
const readingBrief = detail.split('<div class="reading-brief">')[1].split('{hasOutline && hasViews')[0];
assert.match(readingBrief, /renderTutorialDetailHtml\(video\)/);
const { accountProfile } = await import('../site/src/lib/account-profile.mjs');
const testEmail = 'fixture@example.invalid';
const testAvatar = 'https://example.invalid/current-google-avatar.png';
assert.deepEqual(accountProfile({
  email: testEmail,
  app_metadata: { provider: 'google' },
  user_metadata: { full_name: '测试账号', avatar_url: 'https://example.invalid/old-avatar.png' },
  identities: [{ provider: 'google', identity_data: { picture: testAvatar } }],
}), { signedIn: true, name: '测试账号', email: testEmail, initial: '测', avatarSrc: testAvatar });
assert.equal(accountProfile({ email: testEmail, user_metadata: { avatar_url: 'javascript:alert(1)' } }).avatarSrc, '');
assert.equal(accountProfile({ email: testEmail, user_metadata: { name: testEmail } }).name, 'fixture');
for (const rel of [
  '../site/src/components/VideoPage.astro',
  '../site/src/pages/v/[id].astro',
  '../site/src/lib/myspace-card.mjs',
  '../site/src/pages/channel/[id].astro',
  '../site/src/pages/following.astro',
  '../site/src/pages/search.astro',
]) {
  const src = fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
  assert.ok(!src.includes(' 次观看'), rel);
  assert.ok(!src.includes(' 位订阅者'), rel);
}

const cardBase = { id: 'abcdefghijk', title: 'A test video', channel: 'OpenAI', duration_seconds: 125 };
const regularCard = myspaceCard({ ...cardBase, view_count: 123456, published_at: new Date().toISOString() }, '/v/abcdefghijk/');
assert.equal((regularCard.match(/OpenAI/g) || []).length, 2);
assert.ok(regularCard.includes('video-meta-channel">OpenAI'));
assert.ok(regularCard.includes('video-meta-time">今天'));
assert.ok(!regularCard.includes('次观看'));
const classicCard = myspaceCard({ ...cardBase, community_classic: true, recommenders: 198 }, '/v/abcdefghijk/');
assert.ok(classicCard.includes('HN 198 人推荐'));
assert.ok(classicCard.includes('2:05 · 速看'));
assert.ok(classicCard.includes('data-tier="quick"'));
assert.ok(classicCard.includes('<span class="duration-clock">2:05</span>'));
assert.ok(classicCard.includes('<span class="duration-tier">速看</span>'));
assert.ok(classicCard.indexOf('HN 198 人推荐') < classicCard.indexOf('class="duration"'));
const zhCard = myspaceCard({ ...cardBase, view_count: 1, published_at: new Date().toISOString() }, '/v/abcdefghijk/', { title_zh: '中文标题', blurb_zh: '中文简介' });
assert.ok(zhCard.includes('<h2 class="video-title">中文标题</h2>'));
assert.ok(!zhCard.includes('<p class="zh-blurb">中文简介</p>'));

console.log('detail flow tests ok', {
  sugarHighlights: sugarOutline.items.length,
  sugarComments: sugarViews.items.length,
  factoryChapters: factoryOutline.items.length,
});
