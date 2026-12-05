const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

export function tutorialFacts(video) {
  if (!video || (!video.tool && !video.tool_label && !video.source_type && !video.freshness)) return null;
  const freshness = video.freshness === 'outdated' ? '可能过时' : video.freshness === 'current' ? '当前' : '';
  const xSource = typeof video.x_source === 'string' && video.x_source.startsWith('http') ? video.x_source : '';
  return {
    tool: video.tool_label || video.tool || '',
    sourceType: video.source_type || '',
    freshness,
    freshnessKind: video.freshness === 'outdated' ? 'stale' : 'fresh',
    blurb: video.zh?.blurb_zh || video.blurb_zh || '',
    regionNote: video.region_note || '',
    xSource,
  };
}

function pillsHtml(facts, { includeXLink = false } = {}) {
  const pills = [];
  if (facts.tool) pills.push(`<span class="tutorial-pill tool">${esc(facts.tool)}</span>`);
  if (facts.sourceType) pills.push(`<span class="tutorial-pill source">${esc(facts.sourceType)}</span>`);
  if (facts.freshness) pills.push(`<span class="tutorial-pill ${facts.freshnessKind}">${esc(facts.freshness)}</span>`);
  if (facts.xSource) {
    pills.push(includeXLink
      ? `<a class="tutorial-pill x tutorial-x" href="${esc(facts.xSource)}" target="_blank" rel="noopener noreferrer">X 来源帖</a>`
      : '<span class="tutorial-pill x">来自 X</span>');
  }
  return pills.join('');
}

export function renderTutorialCardExtra(video) {
  const facts = tutorialFacts(video);
  if (!facts) return '';
  const blurb = facts.blurb ? `<p class="tutorial-blurb">${esc(facts.blurb)}</p>` : '';
  const region = facts.regionNote ? '<p class="tutorial-region">可能有地区限制</p>' : '';
  return `<div class="tutorial-card-extra"><p class="tutorial-pills">${pillsHtml(facts)}</p>${blurb}${region}</div>`;
}

export function renderTutorialDetailHtml(video) {
  const facts = tutorialFacts(video);
  if (!facts) return '';
  const region = facts.regionNote ? `<p class="tutorial-region">${esc(facts.regionNote)}</p>` : '';
  return `<div class="tutorial-pills">${pillsHtml(facts, { includeXLink: true })}</div>${region}`;
}
