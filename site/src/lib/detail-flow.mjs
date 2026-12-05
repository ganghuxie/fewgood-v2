import { quoteSourceMeta } from './source-badge.mjs';

export function formatClock(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  if (total <= 0) return '0:00';
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}

export function durationTier(seconds) {
  const total = Number(seconds) || 0;
  if (total <= 0) return '';
  if (total < 1200) return '速看';
  if (total < 3600) return '深度';
  return '长谈';
}

export function formatDurationWithTier(seconds) {
  const total = Number(seconds) || 0;
  if (total <= 0) return '0:00';
  const tier = durationTier(total);
  return tier ? `${formatClock(total)} · ${tier}` : formatClock(total);
}

export function durationTierKey(seconds) {
  const total = Number(seconds) || 0;
  if (total <= 0) return '';
  if (total < 1200) return 'quick';
  if (total < 3600) return 'deep';
  return 'long';
}

export function durationBadgeParts(seconds) {
  return {
    clock: formatClock(seconds),
    tier: durationTier(seconds),
    tierKey: durationTierKey(seconds),
    label: formatDurationWithTier(seconds),
  };
}

export function renderDurationBadgeHtml(seconds, { className = 'duration', hideZero = false } = {}) {
  const total = Number(seconds) || 0;
  if (hideZero && total <= 0) return '';
  const { clock, tier, tierKey, label } = durationBadgeParts(total);
  if (!tierKey) {
    return `<span class="${className}"><span class="duration-clock">${clock}</span></span>`;
  }
  return `<span class="${className}" data-tier="${tierKey}" aria-label="${label}"><span class="duration-clock">${clock}</span><span class="duration-tier">${tier}</span></span>`;
}

export function formatCompactViews(views) {
  const count = Number(views);
  if (!Number.isFinite(count) || count <= 0) return '';
  if (count >= 1e8) {
    return `${(count / 1e8).toFixed(1).replace(/\.0$/, '')}亿观看`;
  }
  if (count >= 1e4) {
    return `${(count / 1e4).toFixed(1).replace(/\.0$/, '')}万观看`;
  }
  return `${Math.round(count).toLocaleString('zh-CN')}观看`;
}

export function cleanBlurb(value) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  if (text.length >= 38 && !/[。！？.!?”」》…]$/.test(text)) {
    return `${text}…`;
  }
  return text;
}

export function cleanHighlightText(text) {
  return String(text ?? '')
    .replace(/^\s*(?:\d{1,2}:)?\d{1,2}:\d{2}\s*[·\-–—:]?\s*/, '')
    .replace(/^\s*\d+(?:\.\d+)?\s+/, '')
    .trim();
}

function parseTimestampToken(hoursPart, minutesPart, secondsPart) {
  const hours = hoursPart ? Number(hoursPart) : 0;
  const minutes = Number(minutesPart);
  const seconds = Number(secondsPart);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || !Number.isFinite(seconds)) return null;
  if (seconds >= 60 || (!hoursPart && minutes >= 120) || (hoursPart && minutes >= 60)) return null;
  return hours * 3600 + minutes * 60 + seconds;
}

export function parseDescriptionChapters(description, durationSeconds = 0) {
  const text = String(description ?? '');
  if (!text.trim()) return [];
  const limit = Number(durationSeconds) || 0;
  const chapters = [];
  const seenStarts = new Set();
  const linePattern = /^\s*(?:\[\s*)?(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:\s*\])?\s*(?:[-–—:|•·]\s*|\s+)(.+?)\s*$/;

  for (const rawLine of text.split(/\r?\n/)) {
    const match = rawLine.match(linePattern);
    if (!match) continue;
    const start = parseTimestampToken(match[1], match[2], match[3]);
    if (start === null) continue;
    if (limit > 0 && start >= limit) continue;
    const label = match[4].replace(/^[-–—:|•·\s]+/, '').trim();
    if (!label || /^[\d:.\s]+$/.test(label) || /^https?:\/\//i.test(label)) continue;
    if (seenStarts.has(start)) continue;
    seenStarts.add(start);
    chapters.push({ start, text: label });
  }

  return chapters.length >= 2 ? chapters : [];
}

export function buildOutline(video, zh) {
  const rawHighlights = Array.isArray(zh?.highlights) ? zh.highlights : [];
  const highlights = [];
  for (const item of rawHighlights) {
    const text = cleanHighlightText(item?.text);
    if (!text || /^[\d:.\s]+$/.test(text)) continue;
    const start = typeof item?.start === 'number' && Number.isFinite(item.start)
      ? Math.max(0, Math.floor(item.start))
      : null;
    highlights.push({ start, text });
  }
  if (highlights.length > 0) {
    return { mode: 'highlights', label: '核心看点', items: highlights };
  }

  const chapters = parseDescriptionChapters(video?.description, video?.duration_seconds);
  if (chapters.length > 0) {
    return { mode: 'chapters', label: '章节目录', items: chapters };
  }

  return { mode: 'none', label: '看点目录', items: [] };
}

export function buildCommunityViews(video, zh) {
  const comments = Array.isArray(zh?.comments_zh) ? zh.comments_zh : [];
  const commentItems = comments
    .map(comment => {
      const text = String(comment?.text_zh ?? '').trim();
      if (!text) return null;
      const likes = Number(comment?.likes);
      const meta = [
        String(comment?.original ?? '').trim(),
        Number.isFinite(likes) && likes > 0 ? `👍 ${likes}` : '',
      ].filter(Boolean).join(' · ');
      return {
        text,
        meta,
        url: '',
        isLong: text.length > 90,
      };
    })
    .filter(Boolean);

  if (commentItems.length > 0) {
    return { mode: 'comments', label: '社区观点', items: commentItems };
  }

  const quotes = Array.isArray(video?.quotes) ? video.quotes : [];
  const quoteItems = quotes
    .map(quote => {
      const text = String(quote?.text ?? '').replace(/\s+/g, ' ').trim();
      if (!text) return null;
      const sourceInfo = quoteSourceMeta(quote);
      return {
        text,
        meta: sourceInfo.meta,
        url: String(quote?.url ?? '').trim(),
        sourceLabel: sourceInfo.linkLabel,
        isLong: text.length > 140,
      };
    })
    .filter(Boolean)
    .slice(0, 3);

  if (quoteItems.length > 0) {
    return { mode: 'quotes', label: '社区观点', items: quoteItems };
  }

  return { mode: 'none', label: '社区观点', items: [] };
}

export function isForeignLanguageVideo(video) {
  const audioLang = String(video?.default_audio_language ?? '').trim().toLowerCase();
  const defaultLang = String(video?.default_language ?? '').trim().toLowerCase();
  if (audioLang.startsWith('zh') || defaultLang.startsWith('zh')) return false;
  if (audioLang || defaultLang) return true;
  const title = String(video?.title ?? '');
  return /[a-zA-Z]/.test(title) && !/[\u4e00-\u9fff]/.test(title);
}

export function chineseWatchTitle(video, zh) {
  return zh?.title_zh || (!isForeignLanguageVideo(video) && /\p{Script=Han}/u.test(video.title) ? video.title : '暂无中文标题');
}
