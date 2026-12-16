const isWideUnit = codePoint => (
  (codePoint >= 0x2e80 && codePoint <= 0x9fff)
  || (codePoint >= 0xf900 && codePoint <= 0xfaff)
  || (codePoint >= 0xff00 && codePoint <= 0xffef)
  || codePoint >= 0x1f300
);

const charUnits = ch => {
  const code = ch.codePointAt(0) || 0;
  return isWideUnit(code) ? 2 : 1;
};

export function sanitizePosterFilename(id) {
  const clean = String(id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return `fewgood-${clean || 'share'}.png`;
}

export function buildPosterModel({
  id = '',
  title = '',
  blurb = '',
  channel = '',
  durationLabel = '',
  recommenders = 0,
  thumb = '',
  thumbFallback = '',
  coverMode = 'wide',
  mastheadLabel = '深度长视频策展',
  url = '',
} = {}) {
  const cleanTitle = String(title || '').trim() || 'fewgood. 精选长视频';
  const cleanBlurbText = String(blurb || '').replace(/\s+/g, ' ').trim();
  const cleanChannel = String(channel || '').trim();
  const cleanDuration = String(durationLabel || '').trim();
  const recCount = Number(recommenders) || 0;
  return {
    id: String(id || '').trim(),
    title: cleanTitle,
    blurb: cleanBlurbText,
    channel: cleanChannel,
    durationLabel: cleanDuration,
    metaLine: [cleanChannel, cleanDuration].filter(Boolean).join(' · '),
    hnBadge: recCount > 0 ? `HN ${recCount} 人推荐` : '',
    thumb: String(thumb || '').trim(),
    thumbFallback: String(thumbFallback || '').trim(),
    coverMode: coverMode === 'square' ? 'square' : 'wide',
    mastheadLabel: String(mastheadLabel || '深度长视频策展').trim(),
    url: String(url || '').trim(),
    brand: 'fewgood.',
    tagline: '只看值得花时间的好内容',
    filename: sanitizePosterFilename(id),
  };
}

export function wrapPosterLines(text, maxUnits = 30, maxLines = 3) {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim();
  if (!normalized || maxUnits <= 2 || maxLines <= 0) return [];

  const lines = [];
  let current = '';
  let currentUnits = 0;
  const chars = [...normalized];

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    if (!current && ch === ' ') continue;
    const units = charUnits(ch);
    if (currentUnits + units > maxUnits && current) {
      let splitAt = -1;
      if (ch !== ' ' && /[A-Za-z0-9]/.test(ch)) {
        const lastSpace = current.lastIndexOf(' ');
        if (lastSpace > Math.floor(current.length * 0.4)) splitAt = lastSpace;
      }
      if (splitAt > 0) {
        const head = current.slice(0, splitAt).trimEnd();
        const tail = current.slice(splitAt + 1);
        lines.push(head);
        current = tail + ch;
        currentUnits = [...current].reduce((sum, item) => sum + charUnits(item), 0);
      } else {
        lines.push(current.trimEnd());
        current = ch === ' ' ? '' : ch;
        currentUnits = current ? units : 0;
      }
      if (lines.length === maxLines) {
        const lastIdx = maxLines - 1;
        const base = lines[lastIdx];
        const trimmed = [...base];
        while (trimmed.length > 1 && trimmed.reduce((s, c) => s + charUnits(c), 0) + 2 > maxUnits) {
          trimmed.pop();
        }
        lines[lastIdx] = `${trimmed.join('').trimEnd()}…`;
        return lines;
      }
    } else {
      current += ch;
      currentUnits += units;
    }
  }

  if (current.trim()) lines.push(current.trim());
  return lines.slice(0, maxLines);
}
