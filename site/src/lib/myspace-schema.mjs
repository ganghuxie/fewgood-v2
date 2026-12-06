export const MYSPACE_KEY = 'youtuber:myspace:v1';
export const MYSPACE_VERSION = 2;
export const MAX_ACTIVE_COLUMNS = 5;

export const TOPIC_GROUPS = {
  brain: ['maker', 'curiosity-science', 'how-things-work', 'tech-history'],
  lifestyle: ['wanderlust', 'nature-wild', 'live-music', 'comedy-talk', 'ninth-art', 'documentary'],
};

export const isManualTopic = id => TOPIC_GROUPS.brain.includes(id) || TOPIC_GROUPS.lifestyle.includes(id);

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

export const topicColumnId = topicId => `topic:${topicId}`;
export const isTopicColumn = column => column?.kind === 'topic' || Boolean(column?.topic_id);

export function defaultState() {
  return { version: MYSPACE_VERSION, columns: [] };
}

const legacyCommunitySources = new Set(['community:people', 'community:newest']);

function normalizeColumn(column, sourceIds, topicById) {
  if (!column || typeof column.id !== 'string' || typeof column.source !== 'string' || typeof column.enabled !== 'boolean') {
    return { column: null, migrated: false, malformed: true };
  }
  const wantsTopic = column.kind === 'topic' || column.topic_id;
  if (wantsTopic) {
    const rawTopicId = column.topic_id || column.source;
    if (column.source !== rawTopicId || column.id !== topicColumnId(rawTopicId)) {
      return { column: null, migrated: false, malformed: true };
    }
    let resolvedId = rawTopicId;
    let migrated = false;
    if (!topicById?.has(resolvedId) && LEGACY_TOPIC_MIGRATION[rawTopicId]) {
      resolvedId = LEGACY_TOPIC_MIGRATION[rawTopicId];
      migrated = true;
    }
    if (topicById && !topicById.has(resolvedId) && !Object.hasOwn(TOPIC_LABELS_FALLBACK, resolvedId)) {
      return { column: null, migrated: true, malformed: false };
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
  const migrated = legacyCommunitySources.has(column.source);
  const source = migrated ? 'community' : column.source;
  if (!sourceIds.has(source)) {
    return { column: null, migrated: true, malformed: false };
  }
  return {
    column: {
      id: migrated ? source : column.id,
      source,
      kind: 'feed',
      topic_id: null,
      label: null,
      enabled: column.enabled,
    },
    migrated,
    malformed: false,
  };
}

export function validateState(value, sources, topics = []) {
  if (!value || !Array.isArray(value.columns) || !Array.isArray(sources)) return null;
  if (value.version !== 1 && value.version !== MYSPACE_VERSION) return null;
  // A null catalog means topic membership cannot be checked yet.
  const topicById = topics === null ? null : new Map(topics.map(topic => [topic.id, topic]));
  const sourceIds = new Set(sources.map(source => source.id));
  const seen = new Map();
  for (const column of value.columns) {
    let result;
    if (value.version === 1) {
      // v1 states force id === source and only knew the old feeds.
      if (!column || typeof column.id !== 'string' || typeof column.source !== 'string' || typeof column.enabled !== 'boolean') return null;
      if (column.id !== column.source) return null;
      result = normalizeColumn({ ...column, kind: 'feed' }, sourceIds, topicById);
    } else {
      result = normalizeColumn(column, sourceIds, topicById);
    }
    if (result.malformed) return null;
    if (!result.column) continue;
    const prior = seen.get(result.column.id);
    if (prior) {
      if (!prior.migrated && !result.migrated) return null;
      // A canonical community row may reflect a later explicit disable.
      if (result.column.source === 'community' && prior.migrated !== result.migrated) {
        if (prior.migrated) seen.set(result.column.id, result);
      } else {
        prior.column.enabled ||= result.column.enabled;
      }
    } else {
      seen.set(result.column.id, result);
    }
  }
  let activeCount = 0;
  const columns = [...seen.values()].map(({ column }) => {
    if (column.enabled && ++activeCount > MAX_ACTIVE_COLUMNS) column.enabled = false;
    return column;
  });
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
