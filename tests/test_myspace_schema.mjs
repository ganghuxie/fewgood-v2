import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MYSPACE_SOURCES } from '../site/src/lib/brand.mjs';
import {
  DEFAULT_COLUMNS,
  LEGACY_TOPIC_MIGRATION,
  TOPIC_GROUPS,
  defaultState,
  mergeColumns,
  topicColumnId,
  validateState,
} from '../site/src/lib/myspace-schema.mjs';
import { templateToColumns, templateColumnsReady } from '../site/src/lib/template-columns.mjs';

const sources = [
  { id: 'picks' },
  { id: 'trending' },
  { id: 'ai' },
  { id: 'podcast' },
  { id: 'audio-podcast' },
  { id: 'music' },
  { id: 'community:people' },
  { id: 'community:newest' },
];
const topics = [
  { id: 'business-investing', name_zh: '商业与投资', video_ids: Array.from({ length: 8 }, (_, i) => `bi${i}`) },
  { id: 'maker', name_zh: '极客造物', video_ids: Array.from({ length: 8 }, (_, i) => `mk${i}`) },
  { id: 'curiosity-science', name_zh: '好奇心实验室', video_ids: Array.from({ length: 8 }, (_, i) => `cs${i}`) },
  { id: 'how-things-work', name_zh: '万物原理', video_ids: Array.from({ length: 8 }, (_, i) => `htw${i}`) },
  { id: 'tech-history', name_zh: '科技史话', video_ids: Array.from({ length: 8 }, (_, i) => `th${i}`) },
  { id: 'world-lens', name_zh: '世界观察', video_ids: Array.from({ length: 8 }, (_, i) => `wl${i}`) },
  { id: 'documentary', name_zh: '精选纪录片', video_ids: Array.from({ length: 8 }, (_, i) => `doc${i}`) },
  { id: 'ninth-art', name_zh: '第九艺术', video_ids: Array.from({ length: 8 }, (_, i) => `na${i}`) },
  { id: 'comedy-talk', name_zh: '脱口秀与喜剧', video_ids: Array.from({ length: 8 }, (_, i) => `ct${i}`) },
  { id: 'wanderlust', name_zh: '漫游世界', video_ids: Array.from({ length: 8 }, (_, i) => `wl2_${i}`) },
  { id: 'nature-wild', name_zh: '自然与荒野', video_ids: Array.from({ length: 8 }, (_, i) => `nw${i}`) },
  { id: 'live-music', name_zh: '音乐现场', video_ids: Array.from({ length: 8 }, (_, i) => `lm${i}`) },
];

assert.equal(TOPIC_GROUPS.brain.length, 5);
assert.equal(TOPIC_GROUPS.lifestyle.length, 7);
assert.ok(TOPIC_GROUPS.lifestyle.includes('comedy-talk'));
assert.equal(DEFAULT_COLUMNS.length, 5);

const validatedDefault = validateState(defaultState(topics), sources, topics);
assert.equal(validatedDefault.columns.length, 5);
assert.deepEqual(
  validatedDefault.columns.map(column => column.id),
  ['ai', 'topic:business-investing', 'topic:maker', 'topic:wanderlust', 'topic:comedy-talk'],
);
assert.equal(validateState({ version: 3, columns: [] }, sources, topics), null);
assert.equal(validateState({ version: 1, columns: [{ id: 'bad', source: 'bad', enabled: true }] }, sources, topics), null);
assert.equal(validateState({ version: 1, columns: Array.from({ length: 6 }, (_, i) => ({ id: String(i), source: 'trending', enabled: true })) }, sources, topics), null);

// v1 stays backward compatible and is migrated to v2.
const migrated = validateState({ version: 1, columns: [{ id: 'trending', source: 'trending', enabled: true }] }, sources, topics);
assert.equal(migrated.version, 2);
assert.equal(migrated.columns[0].kind, 'feed');

// Topic columns validate with a known topic.
const topicColumn = { id: topicColumnId('maker'), source: 'maker', kind: 'topic', topic_id: 'maker', label: '极客造物', enabled: true };
const withTopic = validateState({ version: 2, columns: [topicColumn] }, sources, topics);
assert.equal(withTopic.columns[0].label, '极客造物');
assert.equal(validateState({ version: 2, columns: [topicColumn] }, sources, []), null);

// Legacy topics migrate smoothly and collapse duplicates cleanly; retired topics drop safely.
assert.equal(LEGACY_TOPIC_MIGRATION.science, 'curiosity-science');
const legacyMixed = validateState({
  version: 2,
  columns: [
    { id: 'topic:science', source: 'science', kind: 'topic', topic_id: 'science', label: '科技科普', enabled: true },
    { id: 'topic:math', source: 'math', kind: 'topic', topic_id: 'math', label: '数学与可视化', enabled: true },
    { id: 'topic:clojure', source: 'clojure', kind: 'topic', topic_id: 'clojure', label: '函数式编程', enabled: true },
    { id: 'topic:commentary', source: 'commentary', kind: 'topic', topic_id: 'commentary', label: '深度评论', enabled: true },
  ],
}, sources, topics);
assert.deepEqual(legacyMixed.columns.map(c => c.id), ['topic:curiosity-science', 'topic:world-lens']);
assert.deepEqual(legacyMixed.columns.map(c => c.label), ['好奇心实验室', '世界观察']);

// When every stored column was retired, validateState returns null so caller falls back to new defaults.
assert.equal(validateState({
  version: 2,
  columns: [
    { id: 'topic:clojure', source: 'clojure', kind: 'topic', topic_id: 'clojure', label: '函数式编程', enabled: true },
    { id: 'topic:cpp', source: 'cpp', kind: 'topic', topic_id: 'cpp', label: 'C++ 与系统编程', enabled: true },
    { id: 'topic:mit', source: 'mit', kind: 'topic', topic_id: 'mit', label: '高校公开课', enabled: true },
  ],
}, sources, topics), null);

// Merge semantics.
assert.deepEqual(mergeColumns([], [{ id: 'a', label: 'Cloud', enabled: true }]), [{ id: 'a', label: 'Cloud', enabled: true }]);
assert.deepEqual(mergeColumns([{ id: 'a', label: 'Local', enabled: true }], []), [{ id: 'a', label: 'Local', enabled: true }]);
assert.deepEqual(mergeColumns([{ id: 'a', label: 'Local', enabled: true }, { id: 'b', label: 'LocalB', enabled: true }], [{ id: 'a', label: 'Cloud', enabled: false }, { id: 'c', label: 'CloudC', enabled: true }]), [
  { id: 'a', label: 'Local', enabled: true },
  { id: 'b', label: 'LocalB', enabled: true },
  { id: 'c', label: 'CloudC', enabled: true },
]);

// Templates can mix live feed columns with topic columns and audio-podcast.
const templateSources = [
  { id: 'ai', section: 'ai' },
  { id: 'podcast', section: 'podcast' },
  { id: 'audio-podcast', section: 'audio-podcast' },
];
const mixedTemplate = {
  columns: [
    { kind: 'feed', source: 'ai' },
    { kind: 'topic', topic_id: 'business-investing' },
    { kind: 'feed', source: 'audio-podcast' },
  ],
};
const applied = templateToColumns(mixedTemplate, templateSources, topics);
assert.deepEqual(applied.map(column => [column.kind, column.id, column.source, column.label]), [
  ['feed', 'ai', 'ai', null],
  ['topic', 'topic:business-investing', 'business-investing', '商业与投资'],
  ['feed', 'audio-podcast', 'audio-podcast', null],
]);
assert.equal(validateState({ version: 2, columns: applied }, sources, topics).columns.length, 3);

// Readiness requires six topic videos, six catalog videos in video feed sections, and >=1 audio item for audio-podcast.
const aiCatalog = Array.from({ length: 6 }, (_, i) => ({ id: `v${i}`, sections: ['ai'] }));
assert.equal(templateColumnsReady(mixedTemplate, templateSources, topics, aiCatalog, [{ id: 'ep1' }]), true);
assert.equal(templateColumnsReady(mixedTemplate, templateSources, topics, aiCatalog, []), false);
assert.equal(templateColumnsReady(mixedTemplate, templateSources, topics, aiCatalog.slice(0, 5), [{ id: 'ep1' }]), false);

const readData = name => JSON.parse(readFileSync(new URL(`../site/src/data/${name}.json`, import.meta.url), 'utf8'));
const aiBusiness = readData('templates').templates.find(template => template.id === 'ai-business');
const presetTopics = readData('topics').topics;
const aiBusinessColumns = templateToColumns(aiBusiness, MYSPACE_SOURCES, presetTopics);
assert.deepEqual(aiBusinessColumns.map(column => column.id), [
  'ai', 'topic:business-investing', 'podcast', 'topic:world-lens', 'tutorials',
]);
const tutorialColumn = aiBusinessColumns.at(-1);
assert.deepEqual(tutorialColumn, { id: 'tutorials', source: 'tutorials', kind: 'feed', topic_id: null, label: null, enabled: true });
assert.deepEqual(validateState({ version: 2, columns: aiBusinessColumns }, MYSPACE_SOURCES, presetTopics)?.columns, aiBusinessColumns);
assert.deepEqual(validateState({ version: 2, columns: aiBusinessColumns }, MYSPACE_SOURCES, null)?.columns, aiBusinessColumns);
assert.equal(templateColumnsReady(aiBusiness, MYSPACE_SOURCES, presetTopics, readData('catalog')), true);

// Audio podcast feed column validates cleanly.
const withAudio = validateState({ version: 2, columns: [{ id: 'audio-podcast', source: 'audio-podcast', kind: 'feed', topic_id: null, label: null, enabled: true }] }, sources, topics);
assert.equal(withAudio.columns[0].source, 'audio-podcast');

console.log('myspace schema ok');
