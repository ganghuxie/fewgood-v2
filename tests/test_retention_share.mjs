import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildRssItemDescription,
  buildRssXml,
  escapeXml,
  formatRfc822Date,
} from '../site/src/lib/rss.mjs';
import {
  buildPosterModel,
  sanitizePosterFilename,
  wrapPosterLines,
} from '../site/src/lib/share-poster.mjs';
import {
  shareIntents,
  shareUrlForPath,
} from '../site/src/lib/share.mjs';

const readText = rel => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');

// 1. RSS helpers
assert.equal(escapeXml('A & B <tag> "hi" \'ok\''), 'A &amp; B &lt;tag&gt; &quot;hi&quot; &apos;ok&apos;');

const isoDate = formatRfc822Date('2026-11-27T05:06:26Z');
assert.ok(isoDate.endsWith('GMT'), isoDate);
assert.ok(isoDate.includes('2026'), isoDate);

const unixSecDate = formatRfc822Date(1794238253);
assert.ok(unixSecDate.endsWith('GMT'), unixSecDate);
assert.equal(new Date(unixSecDate).getUTCFullYear(), 2026);

const desc = buildRssItemDescription({
  channel: 'AI Engineer',
  durationLabel: '20:24 · 深度',
  recommenders: 19,
  spanText: '跨 2 年',
  blurb: '一句话导读内容。',
});
assert.ok(desc.includes('频道：AI Engineer'));
assert.ok(desc.includes('时长：20:24 · 深度'));
assert.ok(desc.includes('HN 19 人推荐（跨 2 年）'));
assert.ok(desc.includes('一句话导读内容。'));

const xml = buildRssXml({
  title: 'fewgood. 全站精选',
  description: '精选长视频',
  siteLink: 'https://fewgood.io/',
  feedUrl: 'https://fewgood.io/rss.xml',
  updatedAt: '2026-11-27T05:06:26Z',
  items: [
    {
      title: '测试 & 视频 <1>',
      link: 'https://fewgood.io/v/abc123/',
      guid: 'https://fewgood.io/v/abc123/',
      pubDate: 1794238253,
      description: desc,
    },
  ],
});
assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
assert.ok(xml.includes('<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">'));
assert.ok(xml.includes('<atom:link href="https://fewgood.io/rss.xml" rel="self" type="application/rss+xml" />'));
assert.ok(xml.includes('<title>测试 &amp; 视频 &lt;1&gt;</title>'));
assert.ok(xml.includes('<link>https://fewgood.io/v/abc123/</link>'));

// 2. Share poster pure helpers (with optional blurb)
const posterWithHn = buildPosterModel({
  id: 'dBnniua6-oM',
  title: '糖：苦涩的真相',
  blurb: '  加州大学教授拆解果糖代谢机制，\n说明糖分如何影响慢性病。  ',
  channel: 'University of California Television (UCTV)',
  durationLabel: '1:29:37 · 长谈',
  recommenders: 198,
  thumb: 'https://i.ytimg.com/vi/dBnniua6-oM/hqdefault.jpg',
  url: 'https://fewgood.io/v/dBnniua6-oM/',
});
assert.equal(posterWithHn.hnBadge, 'HN 198 人推荐');
assert.equal(posterWithHn.blurb, '加州大学教授拆解果糖代谢机制， 说明糖分如何影响慢性病。');
assert.equal(posterWithHn.metaLine, 'University of California Television (UCTV) · 1:29:37 · 长谈');
assert.equal(posterWithHn.filename, 'fewgood-dBnniua6-oM.png');

const posterPlain = buildPosterModel({
  id: '-NFMsM2y0Vk',
  title: '软件工厂的原则',
  channel: 'AI Engineer',
  durationLabel: '20:24 · 深度',
  recommenders: 0,
  thumb: 'https://i.ytimg.com/vi/-NFMsM2y0Vk/hqdefault.jpg',
  url: 'https://fewgood.io/v/-NFMsM2y0Vk/',
});
assert.equal(posterPlain.hnBadge, '');
assert.equal(sanitizePosterFilename('../bad?id'), 'fewgood-badid.png');

const wrapped = wrapPosterLines(
  '这是一个非常长的中文与 English 混合标题，用来测试策展分享海报在三行截断时不会溢出卡片边界',
  26,
  3,
);
assert.equal(wrapped.length, 3);
assert.ok(wrapped[2].endsWith('…'));

const audioUrl = shareUrlForPath('/audio-podcast/zhang-xiao-jun/ep1/');
assert.equal(audioUrl, 'https://fewgood.io/audio-podcast/zhang-xiao-jun/ep1/');
const audioIntents = shareIntents({
  id: 'audio-zhang-xiao-jun-ep1',
  title: '测试单集',
  url: audioUrl,
});
assert.ok(audioIntents.length >= 5);
for (const intent of audioIntents) {
  assert.ok(intent.href.includes(encodeURIComponent(audioUrl)), `${intent.key} missing encoded audio url`);
}

const longHashedId = `audio-zhang-xiao-jun-ep-${'a'.repeat(64)}`;
const audioPoster = buildPosterModel({
  id: longHashedId,
  title: '160. 齐俊元第二次创业的 4 小时访谈',
  blurb: '今天的嘉宾是连续创业者齐俊元。',
  channel: '张小珺Jùn｜商业访谈录',
  durationLabel: '4:31:47 · 长谈',
  thumb: 'https://image.xyzcdn.net/FsvaQLquC8NJA0UzMuFAYKFUXfPe.png?imageView2/2/w/640',
  thumbFallback: 'https://image.xyzcdn.net/FsvaQLquC8NJA0UzMuFAYKFUXfPe.png',
  coverMode: 'square',
  mastheadLabel: '精选音频播客',
  url: audioUrl,
});
assert.equal(audioPoster.coverMode, 'square');
assert.equal(audioPoster.mastheadLabel, '精选音频播客');
assert.ok(audioPoster.filename.length <= 60, `filename too long: ${audioPoster.filename}`);
assert.ok(audioPoster.filename.endsWith('.png'));

const audioEpisodePage = readText('../site/src/components/AudioPodcastEpisodePage.astro');
assert.ok(audioEpisodePage.includes('data-share'));
assert.ok(audioEpisodePage.includes('data-share-url'));
assert.ok(audioEpisodePage.includes("'data-share-cover-mode': 'square'"));
assert.ok(audioEpisodePage.includes('initShareModal'));

const audioLayout = readText('../site/src/components/AudioPodcastLayout.astro');
assert.ok(audioLayout.includes('-webkit-line-clamp:3'));
assert.ok(audioLayout.includes('.audio-share-button'));

// 3. Source contracts across Layout, About, Detail, Share Modal, AuthMenu
const layout = readText('../site/src/components/Layout.astro');
assert.ok(layout.includes('type="application/rss+xml"'));
assert.ok(layout.includes('/rss.xml'));
assert.ok(layout.includes('/community/rss.xml'));
assert.ok(!layout.includes('>RSS</a>'));
assert.ok(layout.includes('MOBILE_TAGLINE'));
assert.ok(layout.includes('site-footer-desktop'));
assert.ok(layout.includes('site-footer-mobile'));

const about = readText('../site/src/pages/about.astro');
assert.ok(!about.includes('id="rss"'));
assert.ok(!about.includes('data-rss-copy'));

const detail = readText('../site/src/pages/v/[id].astro');
assert.ok(detail.includes('data-share-channel='));
assert.ok(detail.includes('data-share-blurb='));
assert.ok(detail.includes('data-share-duration='));
assert.ok(detail.includes('data-share-hn='));
assert.ok(detail.includes('data-share-thumb='));
assert.ok(detail.includes('immersive={true}'));

const brand = readText('../site/src/lib/brand.mjs');
assert.ok(brand.includes("export const TAGLINE = 'a few good videos · 只看好内容';"));
assert.ok(brand.includes("export const MOBILE_TAGLINE = 'a few good videos · 只看好内容';"));

const shareModal = readText('../site/src/scripts/share-modal.js');
assert.ok(shareModal.includes("from 'uqr'"));
assert.ok(shareModal.includes('renderSVG'));
assert.ok(shareModal.includes('保存图片'));
assert.ok(shareModal.includes('复制链接'));
assert.ok(shareModal.includes('data-poster-blurb'));
assert.ok(shareModal.includes('扫码观看二维码'));
assert.ok(!shareModal.includes('微信扫码分享'));
assert.ok(shareModal.includes('data-share-poster'));
assert.ok(shareModal.includes("track('share_open'"));
assert.ok(shareModal.includes("track('share_copy_link'"));
assert.ok(shareModal.includes("track('share_download_poster'"));

const authMenu = readText('../site/src/components/AuthMenu.astro');
assert.ok(authMenu.includes('登录后可跨设备同步收藏、稍后再看与我的空间。'));
assert.ok(!authMenu.includes('本设备'));

// 4. Built RSS XML assertions when dist exists
const mainRssPath = new URL('../site/dist/rss.xml', import.meta.url);
const communityRssPath = new URL('../site/dist/community/rss.xml', import.meta.url);
if (fs.existsSync(mainRssPath) && fs.existsSync(communityRssPath)) {
  const mainXml = fs.readFileSync(mainRssPath, 'utf8');
  const communityXml = fs.readFileSync(communityRssPath, 'utf8');
  assert.ok(mainXml.includes('<channel>'));
  assert.ok(mainXml.includes('<item>'));
  assert.ok(mainXml.includes('https://fewgood.io/v/'));
  assert.ok(!mainXml.includes('Invalid Date'));

  assert.ok(communityXml.includes('<channel>'));
  assert.ok(communityXml.includes('<item>'));
  assert.ok(communityXml.includes('HN '));
  assert.ok(!communityXml.includes('Invalid Date'));
}

console.log('retention & share tests ok');
