import test from 'node:test';
import assert from 'node:assert/strict';

import { formatSourceBadge, renderSourceBadgeHtml, quoteSourceMeta } from '../site/src/lib/source-badge.mjs';
import { buildCommunityViews } from '../site/src/lib/detail-flow.mjs';
import { card } from '../site/src/lib/myspace-card.mjs';

test('formatSourceBadge handles HN, Lobste.rs, consensus, university, and plain videos', () => {
  assert.deepEqual(
    formatSourceBadge({ id: 'v1', recommenders: 63, community_sources: ['hn', 'lobsters'], lobsters_score: 42 }),
    { text: 'HN + Lobste.rs 共识', kind: 'consensus' },
  );
  assert.deepEqual(
    formatSourceBadge({ id: 'v2', recommenders: 0, community_sources: ['lobsters'], lobsters_score: 28 }),
    { text: 'Lobste.rs 28 赞', kind: 'community' },
  );
  assert.deepEqual(
    formatSourceBadge({ id: 'v3', recommenders: 198, community_classic: true }),
    { text: 'HN 198 人推荐', kind: 'community' },
  );
  assert.deepEqual(
    formatSourceBadge({ id: 'v4', community_classic: true }, { isCommunity: true }),
    { text: '社区精选', kind: 'community' },
  );
  assert.deepEqual(
    formatSourceBadge({ id: 'v5', source_group: 'university', source_badge: '高校公开课' }),
    { text: '高校公开课', kind: 'origin' },
  );
  assert.equal(formatSourceBadge({ id: 'v6', title: 'Regular AI Video' }), null);
});

test('renderSourceBadgeHtml and myspace card output honest badge classes and escape HTML', () => {
  const uniCard = card(
    { id: 'abcdefghijk', title: 'MIT Lecture', channel: 'MIT OpenCourseWare', duration_seconds: 2400, source_badge: '高校公开课', source_group: 'university' },
    '/v/abcdefghijk/',
  );
  assert.ok(uniCard.includes('<span class="source-origin-badge">高校公开课</span>'));
  assert.ok(!uniCard.includes('community-classic-badge'));

  const consensusHtml = renderSourceBadgeHtml({
    recommenders: 50,
    community_sources: ['hn', 'lobsters'],
    lobsters_score: 19,
  });
  assert.equal(consensusHtml, '<span class="community-classic-badge">HN + Lobste.rs 共识</span>');
});

test('quoteSourceMeta and buildCommunityViews distinguish HN and Lobste.rs quotes', () => {
  assert.deepEqual(
    quoteSourceMeta({ source: 'lobsters', author: 'andy_p', url: 'https://lobste.rs/s/lb0002/cmu' }),
    { meta: 'Lobste.rs · andy_p', linkLabel: 'Lobste.rs 原帖 ↗' },
  );
  assert.deepEqual(
    quoteSourceMeta({ author: 'ca', url: 'https://news.ycombinator.com/item?id=1' }),
    { meta: 'HN · ca', linkLabel: 'HN 原帖 ↗' },
  );

  const views = buildCommunityViews({
    quotes: [
      { source: 'lobsters', author: 'andy_p', text: 'Great systems lecture.', url: 'https://lobste.rs/s/lb0002/cmu' },
      { author: 'ca', text: 'Classic HN pick.', url: 'https://news.ycombinator.com/item?id=1' },
    ],
  }, null);
  assert.equal(views.items[0].meta, 'Lobste.rs · andy_p');
  assert.equal(views.items[0].sourceLabel, 'Lobste.rs 原帖 ↗');
  assert.equal(views.items[1].meta, 'HN · ca');
  assert.equal(views.items[1].sourceLabel, 'HN 原帖 ↗');
});
