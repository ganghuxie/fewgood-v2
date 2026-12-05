export const MYSPACE_KEY = 'youtuber:myspace:v1';
export const MYSPACE_VERSION = 2;
export const MAX_ACTIVE_COLUMNS = 5;

export const TOPIC_GROUPS = {
  brain: ['business-investing', 'maker', 'curiosity-science', 'how-things-work', 'tech-history'],
  lifestyle: ['world-lens', 'documentary', 'ninth-art', 'comedy-talk', 'wanderlust', 'nature-wild', 'live-music'],
};

export const TOPIC_LABELS_FALLBACK = {
  'business-investing': '商业与投资',
  maker: '极客造物',
  'curiosity-science': '好奇心实验室',
  'how-things-work': '万物原理',
  'tech-history': '科技史话',
  'world-lens': '世界观察',
  documentary: '精选纪录片',
  'ninth-art': '第九艺术',
  'comedy-talk': '脱口秀与喜剧',
  wanderlust: '漫游世界',
  'nature-wild': '自然与荒野',
  'live-music': '音乐现场',
};

export const LEGACY_TOPIC_MIGRATION = {
  startups: 'business-investing',
  science: 'curiosity-science',
  climate: 'curiosity-science',
  math: 'curiosity-science',
  'tech-review': 'how-things-work',
  'computing-history': 'tech-history',
  pioneers: 'tech-history',
  commentary: 'world-lens',
  'game-dev': 'ninth-art',
  games: 'ninth-art',
};

export const DEFAULT_COLUMNS = [
  { kind: 'feed', source: 'ai' },
  { kind: 'topic', topic_id: 'business-investing', label: '商业与投资' },
  { kind: 'topic', topic_id: 'maker', label: '极客造物' },
  { kind: 'topic', topic_id: 'wanderlust', label: '漫游世界' },
  { kind: 'topic', topic_id: 'comedy-talk', label: '脱口秀与喜剧' },
];

export const topicColumnId = topicId => `topic:${topicId}`;
export const isTopicColumn = column => column?.kind === 'topic' || Boolean(column?.topic_id);

export function defaultState(topics = []) {
  const topicById = new Map((topics || []).map(topic => [topic.id, topic]));
  return {
    version: MYSPACE_VERSION,
    columns: DEFAULT_COLUMNS.map(def => {
      if (def.kind === 'topic') {
        const tid = def.topic_id;
        return {
          id: topicColumnId(tid),
          source: tid,
          kind: 'topic',
          topic_id: tid,
          label: topicById.get(tid)?.name_zh || def.label || TOPIC_LABELS_FALLBACK[tid] || tid,
          enabled: true,
        };
      }
      return { id: def.source, source: def.source, kind: 'feed', topic_id: null, label: null, enabled: true };
    }),
  };
}

function normalizeColumn(column, sources, topicById) {
  if (!column || typeof column.id !== 'string' || typeof column.source !== 'string' || typeof column.enabled !== 'boolean') {
    return { column: null, migrated: false, malformed: true };
  }
  const sourceIds = new Set(sources.map(source => source.id));
  const wantsTopic = column.kind === 'topic' || column.topic_id;
  if (wantsTopic) {
    const rawTopicId = column.topic_id || column.source;
    if (column.source !== rawTopicId || column.id !== topicColumnId(rawTopicId)) {
      return { column: null, migrated: false, malformed: true };
    }
    let resolvedId = rawTopicId;
    let migrated = false;
    if (topicById && !topicById.has(resolvedId)) {
      const targetId = LEGACY_TOPIC_MIGRATION[rawTopicId];
      if (!targetId || !topicById.has(targetId)) {
        return { column: null, migrated: true, malformed: false };
      }
      resolvedId = targetId;
      migrated = true;
    }
    const topic = topicById?.get(resolvedId);
    const label = topic?.name_zh
      || (migrated ? TOPIC_LABELS_FALLBACK[resolvedId] : null)
      || (typeof column.label === 'string' ? column.label : null);
    return {
      column: {
        id: topicColumnId(resolvedId),
        source: resolvedId,
        kind: 'topic',
        topic_id: resolvedId,
        label,
        enabled: column.enabled,
      },
      migrated,
      malformed: false,
    };
  }
  if (!sourceIds.has(column.source)) {
    return { column: null, migrated: true, malformed: false };
  }
  return {
    column: {
      id: column.id,
      source: column.source,
      kind: 'feed',
      topic_id: null,
      label: null,
      enabled: column.enabled,
    },
    migrated: false,
    malformed: false,
  };
}

export function validateState(value, sources, topics = []) {
  if (!value || !Array.isArray(value.columns) || !Array.isArray(sources)) return null;
  if (value.version !== 1 && value.version !== MYSPACE_VERSION) return null;
  // A null catalog means topic membership cannot be checked yet.
  const topicById = topics === null ? null : new Map(topics.map(topic => [topic.id, topic]));
  const seen = new Set();
  const columns = [];
  let hadLegacyChange = false;
  for (const column of value.columns) {
    let result;
    if (value.version === 1) {
      // v1 states force id === source and only knew the old feeds.
      if (!column || typeof column.id !== 'string' || typeof column.source !== 'string' || typeof column.enabled !== 'boolean') return null;
      if (column.id !== column.source) return null;
      result = normalizeColumn({ ...column, kind: 'feed' }, sources, topicById);
    } else {
      result = normalizeColumn(column, sources, topicById);
    }
    if (result.malformed) return null;
    if (result.migrated) hadLegacyChange = true;
    if (!result.column) continue;
    if (seen.has(result.column.id)) {
      if (result.migrated || hadLegacyChange) continue;
      return null;
    }
    seen.add(result.column.id);
    columns.push(result.column);
  }
  const activeCount = columns.filter(column => column.enabled).length;
  if (!columns.length || activeCount > MAX_ACTIVE_COLUMNS) return null;
  if (hadLegacyChange && activeCount === 0) return null;
  return { version: MYSPACE_VERSION, columns };
}

export function mergeColumns(local, cloud) {
  if (!Array.isArray(local) || !local.length) return Array.isArray(cloud) ? cloud.map(column => ({ ...column })) : [];
  if (!Array.isArray(cloud) || !cloud.length) return local.map(column => ({ ...column }));
  const merged = [];
  const seen = new Set();
  for (const column of local) {
    if (!column || seen.has(column.id)) continue;
    seen.add(column.id);
    merged.push({ ...column });
  }
  for (const column of cloud) {
    if (!column || seen.has(column.id)) continue;
    seen.add(column.id);
    merged.push({ ...column });
  }
  return merged;
}
