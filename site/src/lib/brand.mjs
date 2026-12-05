export const SITE_NAME = 'fewgood.';
export const TAGLINE = 'a few good videos · 只看好内容';
export const MOBILE_TAGLINE = 'a few good videos · 只看好内容';
export const DIALOG_BRAND = SITE_NAME;
export const MODE_LABELS = { explore: '探索世界', myspace: '我的空间' };
export const SECTION_LABELS = { picks: '精选', trending: '趋势', ai: 'AI前沿', tutorials: '工具教程', podcast: '视频播客', 'audio-podcast': '音频播客', music: '音乐', community: '社区推荐' };
export const COMMUNITY_SUBSOURCES = { people: '最多推荐', newest: '最新入选' };
export const MYSPACE_SOURCES = [
  { id: 'picks', label: SECTION_LABELS.picks, section: 'picks' },
  { id: 'ai', label: SECTION_LABELS.ai, section: 'ai' },
  { id: 'tutorials', label: SECTION_LABELS.tutorials, section: 'tutorials' },
  { id: 'community:people', label: `${SECTION_LABELS.community} · ${COMMUNITY_SUBSOURCES.people}`, section: 'community', sort: 'people' },
  { id: 'community:newest', label: `${SECTION_LABELS.community} · ${COMMUNITY_SUBSOURCES.newest}`, section: 'community', sort: 'newest' },
  { id: 'podcast', label: SECTION_LABELS.podcast, section: 'podcast' },
  { id: 'audio-podcast', label: SECTION_LABELS['audio-podcast'], section: 'audio-podcast' },
];
