import { track } from './analytics.js';
import { MYSPACE_KEY, MAX_ACTIVE_COLUMNS, TOPIC_GROUPS, TOPIC_LABELS_FALLBACK, defaultState, validateState, topicColumnId, isTopicColumn } from '../lib/myspace-schema.mjs';
import { MYSPACE_SOURCES } from '../lib/brand.mjs';
import { templateToColumns } from '../lib/template-columns.mjs';
import { card as videoCard } from '../lib/myspace-card.mjs';
import { relativePublishedTime } from '../lib/format.mjs';
import { paintTopicChip } from '../lib/topic-labels.mjs';
import { showPrompt } from './prompts.js';
import { navigate } from 'astro:transitions/client';
import { onPage } from './page-lifecycle.js';

const enabled = String(import.meta.env.PUBLIC_ALPHA_MYSPACE ?? 'true').toLowerCase() !== 'false';
const LAST_TAB_KEY = 'fewgood:lastTab';
const MYSPACE_PREVIEW_LIMIT = 4;
const MYSPACE_TOPIC_EXPANDED_LIMIT = 12;
// 保持管理订阅栏目的无障碍文案：aria-label="管理订阅栏目" title="管理订阅栏目"
const feedSourceById = new Map(MYSPACE_SOURCES.map(source => [source.id, source]));
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

onPage(signal => {
const shell = document.querySelector('[data-header-mode-switch]') || document.querySelector('[data-alpha-myspace]');
const explore = document.querySelector('[data-explore-view]');
const space = document.querySelector('[data-myspace-view]');

if (enabled && shell && explore && space) {
  const header = document.querySelector('.site-header');
  const chipbar = header?.querySelector('.chipbar');
  header?.classList.add('alpha-video-header');
  shell.hidden = false;
  const base = (document.querySelector('main')?.dataset.base || '').replace(/\/$/, '');
  const normalizedPath = location.pathname.replace(/\/+$/, '') || '/';
  const normalizedBase = base || '/';
  const isHomePath = normalizedPath === normalizedBase;
  const fetchJSON = path => fetch(`${base}${path}`, { cache: 'no-cache' }).then(response => response.ok ? response.json() : Promise.reject(new Error(path))).catch(() => null);

  let state = null;
  let catalog = [];
  let topics = [];
  const topicsById = new Map();
  let pool = [];
  const poolById = new Map();
  let myspaceFeedVideos = [];
  let musicVideos = [];
  const topicPoolById = new Map();
  const zhById = new Map();
  const channelsById = new Map();
  let audioItems = [];
  let templates = [];
  let mode = 'explore';
  let dataLoaded = false;
  let topicCatalog = null;
  let selectedColumnId = null;
  const expandedTopics = new Set();
  const openEditorGroups = new Set();

  const sourceFor = column => {
    if (isTopicColumn(column)) {
      const id = column.topic_id || column.source;
      const topic = topicsById.get(id);
      return { id, label: column.label || topic?.name_zh || TOPIC_LABELS_FALLBACK[id] || column.source, kind: 'topic', section: 'topic' };
    }
    return feedSourceById.get(column.source) || { id: column.source, label: column.source, section: column.source };
  };
  const columnLabel = column => sourceFor(column).label;
  const feedHrefFor = column => {
    switch (column.source) {
      case 'picks': return `${base}/?mode=explore`;
      case 'ai': return `${base}/ai/`;
      case 'tutorials': return `${base}/tutorials/`;
      case 'community:people': return `${base}/community/`;
      case 'community:newest': return `${base}/community/newest/`;
      case 'podcast': return `${base}/podcast/`;
      case 'audio-podcast': return `${base}/audio-podcast/`;
      default: return `${base}/`;
    }
  };
  const load = () => {
    try {
      const stored = JSON.parse(localStorage.getItem(MYSPACE_KEY) || 'null');
      return validateState(stored, MYSPACE_SOURCES, topicCatalog) || defaultState(topics);
    } catch {
      return defaultState(topics);
    }
  };
  const save = current => {
    const checked = validateState(current, MYSPACE_SOURCES, topicCatalog);
    if (!checked) return false;
    try { localStorage.setItem(MYSPACE_KEY, JSON.stringify(checked)); } catch { return false; }
    track('myspace_save', { active_columns: checked.columns.filter(column => column.enabled).length });
    return true;
  };
  const activeColumns = () => (state?.columns || []).filter(column => column.enabled);
  const currentSignature = () => activeColumns().map(column => column.id).join(',');
  const templateSignature = template => templateToColumns(template, MYSPACE_SOURCES, topics).slice(0, MAX_ACTIVE_COLUMNS).map(column => column.id).join(',');

  const withBasePath = value => (value && value.startsWith('/') && base && !value.startsWith(`${base}/`)) ? `${base}${value}` : value;

  function card(video, column) {
    const from = isTopicColumn(column) ? column.id : column.source === 'tutorials' ? 'tutorials' : '';
    const href = `${base}/v/${encodeURIComponent(video.id)}/${from ? `?from=${encodeURIComponent(from)}` : ''}`;
    const channel = channelsById.get(video.channel_id);
    const channelThumb = video.channel_thumbnail || channel?.local_thumbnail || channel?.thumbnail || '';
    const localThumb = withBasePath(video.local_thumb || '');
    const enriched = {
      ...video,
      ...(localThumb ? { local_thumb: localThumb } : {}),
      ...(channelThumb ? { channel_thumbnail: withBasePath(channelThumb) } : {}),
    };
    return videoCard(enriched, href, zhById.get(video.id) || null);
  }
  function audioCard(item) {
    const href = withBasePath(item.href || '/audio-podcast/');
    const coverSrc = item.cover || item.cover_original || '';
    const coverOriginal = item.cover_original || coverSrc;
    const srcsetAttr = item.cover_srcset
      ? ` srcset="${esc(item.cover_srcset)}" sizes="(min-width: 1200px) 25vw, (min-width: 900px) 33vw, (min-width: 600px) 50vw, 100vw"`
      : '';
    const imgHtml = coverSrc
      ? `<img class="myspace-audio-cover" referrerpolicy="no-referrer" loading="lazy" src="${esc(coverSrc)}"${srcsetAttr} data-cover-original="${esc(coverOriginal)}" alt="${esc(item.show_name)} 官方封面" onerror="const original=this.dataset.coverOriginal;if(original && this.getAttribute('src') !== original){this.removeAttribute('srcset');this.src=original;}else{this.hidden=true;}">`
      : '';
    const metaParts = [
      item.show_name ? `<span class="video-meta-channel">${esc(item.show_name)}</span>` : '',
      item.published_at ? `<span class="video-meta-time">${esc(relativePublishedTime(item.published_at))}</span>` : '',
      item.sponsored_flag ? '<span>含赞助</span>' : '',
    ].filter(Boolean).join('<span class="video-meta-separator" aria-hidden="true">·</span>');
    return `<article class="video-card myspace-audio-card"><a class="card-link" href="${esc(href)}"><div class="myspace-audio-thumb"><span class="thumb-fallback" aria-hidden="true"><span class="thumb-fallback-channel">${esc(item.category || '音频播客')}</span><strong class="thumb-fallback-title">${esc(item.show_name || item.title)}</strong></span>${imgHtml}<span class="myspace-audio-cat">${esc(item.category || '音频播客')}</span>${item.duration_display ? `<span class="myspace-audio-dur">${esc(item.duration_display)}</span>` : ''}</div><div class="myspace-audio-info"><h2 class="video-title">${esc(item.title)}</h2><p class="video-meta">${metaParts}</p></div></a></article>`;
  }
  function matching(videos, column) {
    if (isTopicColumn(column)) {
      const topicId = column.topic_id || column.source;
      if (topicId === 'live-music') {
        if (musicVideos.length) return musicVideos;
        return catalog.filter(video => Array.isArray(video.sections) && video.sections.includes('music'));
      }
      const topic = topicsById.get(topicId);
      const matched = [];
      const seen = new Set();
      for (const id of topic?.video_ids || []) {
        if (!id || seen.has(id)) continue;
        const item = topicPoolById.get(id);
        if (item) {
          seen.add(id);
          matched.push(item);
        }
      }
      for (const video of myspaceFeedVideos) {
        if (!video?.id || seen.has(video.id)) continue;
        if (Array.isArray(video.myspace_topics) && video.myspace_topics.includes(topicId)) {
          seen.add(video.id);
          matched.push(topicPoolById.get(video.id) || video);
        }
      }
      return matched;
    }
    const source = feedSourceById.get(column.source);
    if (!source) return [];
    const results = videos.filter(video => Array.isArray(video.sections) && video.sections.includes(source.section));
    if (source.id === 'community:newest') return results.sort((a, b) => Date.parse(b.selected_at || 0) - Date.parse(a.selected_at || 0));
    if (source.section === 'community') return results.sort((a, b) => (b.recommenders || 0) - (a.recommenders || 0) || (b.months || 0) - (a.months || 0));
    return results.sort((a, b) => (b.view_count || 0) - (a.view_count || 0));
  }

  // Keep global second-row navigation stable; only toggle active state for "精选" on home.
  const picksNavLink = chipbar?.querySelector('a[data-nav-picks]');
  const syncChipbarState = () => {
    if (!isHomePath || !picksNavLink) return;
    picksNavLink.classList.toggle('active', mode === 'explore');
  };
  picksNavLink?.addEventListener('click', event => {
    if (!isHomePath || mode !== 'myspace' || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setMode('explore');
    track('mode_switch', { mode: 'explore' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  const subscribedTopicIds = () => new Set((state?.columns || []).filter(isTopicColumn).map(column => column.topic_id || column.source));
  const subscribeTopic = topicId => {
    if (!state || !topicId || !topicsById.has(topicId)) return false;
    if (subscribedTopicIds().has(topicId)) return false;
    if (activeColumns().length >= MAX_ACTIVE_COLUMNS) return false;
    const topic = topicsById.get(topicId);
    state.columns.push({ id: topicColumnId(topicId), source: topicId, kind: 'topic', topic_id: topicId, label: topic?.name_zh || topicId, enabled: true });
    if (!save(state)) { state.columns.pop(); return false; }
    render();
    paintTopicChips();
    if (activeColumns().length === 3) showPrompt('这 3 个订阅栏目目前只存在这台电脑的浏览器里。注册后换手机也能看。', { ttl: 0 });
    return true;
  };

  const persist = keepEditor => { if (save(state)) render(keepEditor); };

  const addSubscription = value => {
    if (!value) return;
    if (value.startsWith('topic:')) {
      const topicId = value.slice('topic:'.length);
      const topic = topicsById.get(topicId);
      if (!topic) return;
      const canEnable = activeColumns().length < MAX_ACTIVE_COLUMNS;
      state.columns.push({ id: topicColumnId(topicId), source: topicId, kind: 'topic', topic_id: topicId, label: topic.name_zh || topicId, enabled: canEnable });
      if (activeColumns().length === 3) showPrompt('这 3 个订阅栏目目前只存在这台电脑的浏览器里。注册后换手机也能看。', { ttl: 0 });
      persist(true);
      if (!canEnable) renderEditor(true);
      paintTopicChips();
      return;
    }
    if (state.columns.some(column => !isTopicColumn(column) && column.source === value)) return;
    if (state.columns.length >= MYSPACE_SOURCES.length + topics.length) return;
    const canEnable = activeColumns().length < MAX_ACTIVE_COLUMNS;
    state.columns.push({ id: value, source: value, kind: 'feed', topic_id: null, label: null, enabled: canEnable });
    if (activeColumns().length === 3) showPrompt('这 3 个订阅栏目目前只存在这台电脑的浏览器里。注册后换手机也能看。', { ttl: 0 });
    persist(true);
    if (!canEnable) renderEditor(true);
  };

  const renderEditor = (limitWarning = false) => {
    const dialog = space.querySelector('[data-myspace-editor]');
    if (!dialog || !state) return;
    const activeCount = activeColumns().length;
    const sig = currentSignature();
    const subscribedTopics = new Set(
      state.columns.filter(isTopicColumn).map(column => column.topic_id || column.source),
    );
    const availableTopics = topics.filter(topic => !subscribedTopics.has(topic.id));
    const brainOrder = new Set(TOPIC_GROUPS.brain);
    const lifestyleOrder = new Set(TOPIC_GROUPS.lifestyle);
    const toTopicItem = topic => ({ value: `topic:${topic.id}`, label: topic.name_zh });
    const brainItems = TOPIC_GROUPS.brain
      .map(id => availableTopics.find(topic => topic.id === id))
      .filter(Boolean)
      .map(toTopicItem);
    const lifestyleItems = TOPIC_GROUPS.lifestyle
      .map(id => availableTopics.find(topic => topic.id === id))
      .filter(Boolean)
      .map(toTopicItem);
    const extraItems = availableTopics
      .filter(topic => !brainOrder.has(topic.id) && !lifestyleOrder.has(topic.id))
      .map(toTopicItem);
    const feedItems = MYSPACE_SOURCES
      .filter(source => !state.columns.some(column => !isTopicColumn(column) && column.source === source.id))
      .map(source => ({ value: source.id, label: source.label }));
    const groups = [
      { key: 'feeds', label: '全站分类', items: feedItems },
      { key: 'brain', label: '干货脑洞', items: brainItems },
      { key: 'lifestyle', label: '生活湿润', items: lifestyleItems },
      { key: 'extra', label: '更多主题', items: extraItems },
    ].filter(group => group.items.length > 0);
    const presetsHtml = templates.length
      ? `<div class="myspace-editor-presets"><span class="myspace-control-label">兴趣预设：</span>${templates.map(template => `<button type="button" class="myspace-template-btn${sig === templateSignature(template) ? ' is-active' : ''}" data-template="${esc(template.id)}">${esc(template.name_zh)}</button>`).join('')}</div>`
      : '';
    const accordionHtml = groups.length
      ? `<div class="myspace-add-section" aria-label="添加订阅栏目"><p class="myspace-add-heading">添加更多栏目</p><div class="myspace-accordion">${groups.map(group => {
          const isOpen = openEditorGroups.has(group.key);
          return `<div class="myspace-acc-group" data-acc-group="${esc(group.key)}"><button type="button" class="myspace-acc-head" data-acc-toggle="${esc(group.key)}" aria-expanded="${isOpen ? 'true' : 'false'}"><span class="myspace-acc-title">${esc(group.label)}</span><span class="myspace-acc-meta">${group.items.length} 项</span><span class="myspace-acc-arrow" aria-hidden="true">▾</span></button><div class="myspace-acc-body"${isOpen ? '' : ' hidden'}>${group.items.map(item => `<div class="myspace-acc-item"><span>${esc(item.label)}</span><button type="button" class="myspace-acc-add" data-add-item="${esc(item.value)}">+ 添加</button></div>`).join('')}</div></div>`;
        }).join('')}</div></div>`
      : '';
    dialog.innerHTML = `<div class="myspace-editor-inner"><div class="myspace-editor-title"><h2>管理订阅栏目</h2><button class="myspace-editor-close" type="button" data-editor-close aria-label="关闭">×</button></div><p class="myspace-editor-note">已启用 <strong>${activeCount} / ${MAX_ACTIVE_COLUMNS}</strong> 个栏目，按下列顺序显示在顶部。</p>${presetsHtml}${limitWarning ? `<p class="myspace-editor-warn" role="alert">最多同时显示 ${MAX_ACTIVE_COLUMNS} 个栏目，请先取消勾选其他栏目后再开启。</p>` : ''}${state.columns.map((column, index) => `<div class="myspace-row"><label><input type="checkbox" data-enable="${esc(column.id)}" ${column.enabled ? 'checked' : ''} aria-label="显示 ${esc(columnLabel(column))}"></label><span class="myspace-row-name">${esc(columnLabel(column))}</span><button type="button" data-up="${esc(column.id)}" ${index === 0 ? 'disabled' : ''} aria-label="上移">↑</button><button type="button" data-down="${esc(column.id)}" ${index === state.columns.length - 1 ? 'disabled' : ''} aria-label="下移">↓</button><button type="button" data-remove="${esc(column.id)}" aria-label="移除">×</button></div>`).join('')}${accordionHtml}</div>`;
    dialog.querySelector('[data-editor-close]')?.addEventListener('click', () => dialog.close());
    dialog.querySelectorAll('[data-template]').forEach(button => button.addEventListener('click', () => {
      const template = templates.find(item => item.id === button.dataset.template);
      if (!template) return;
      const columns = templateToColumns(template, MYSPACE_SOURCES, topics).slice(0, MAX_ACTIVE_COLUMNS);
      if (!columns.length) return;
      state.columns = columns;
      selectedColumnId = columns[0].id;
      expandedTopics.clear();
      save(state);
      render(true);
    }));
    dialog.querySelectorAll('[data-enable]').forEach(input => input.addEventListener('change', () => {
      const column = state.columns.find(item => item.id === input.dataset.enable);
      if (!column) return;
      if (input.checked && activeColumns().length >= MAX_ACTIVE_COLUMNS) {
        input.checked = false;
        renderEditor(true);
        return;
      }
      column.enabled = input.checked;
      persist(true);
    }));
    dialog.querySelectorAll('[data-up],[data-down]').forEach(button => button.addEventListener('click', () => {
      const id = button.dataset.up || button.dataset.down;
      const index = state.columns.findIndex(item => item.id === id);
      const target = button.dataset.up ? index - 1 : index + 1;
      if (index >= 0 && state.columns[target]) [state.columns[index], state.columns[target]] = [state.columns[target], state.columns[index]];
      persist(true);
    }));
    dialog.querySelectorAll('[data-remove]').forEach(button => button.addEventListener('click', () => {
      state.columns = state.columns.filter(column => column.id !== button.dataset.remove);
      if (!state.columns.length) state = defaultState(topics);
      persist(true);
    }));
    dialog.querySelectorAll('[data-acc-toggle]').forEach(button => button.addEventListener('click', () => {
      const key = button.dataset.accToggle;
      const body = button.closest('[data-acc-group]')?.querySelector('.myspace-acc-body');
      const nextOpen = !openEditorGroups.has(key);
      if (nextOpen) openEditorGroups.add(key);
      else openEditorGroups.delete(key);
      button.setAttribute('aria-expanded', String(nextOpen));
      if (body) body.hidden = !nextOpen;
    }));
    dialog.querySelectorAll('[data-add-item]').forEach(button => button.addEventListener('click', () => {
      addSubscription(button.dataset.addItem);
    }));
  };

  const renderToolbar = () => {
    const host = space.querySelector('[data-myspace-toolbar]');
    if (!host || !state) return;
    const active = activeColumns();
    if (!active.some(column => column.id === selectedColumnId)) selectedColumnId = active[0]?.id ?? null;
    host.innerHTML = `<div class="myspace-toolbar">
      <div class="myspace-toolbar-head">
        <div class="myspace-toolbar-copy">
          <strong class="myspace-toolbar-title">按兴趣，订阅内容栏目</strong>
          <span class="myspace-toolbar-sub">每栏精选 4 条</span>
        </div>
        <button type="button" class="myspace-manage-btn" data-myspace-manage aria-label="管理订阅栏目" title="管理订阅栏目">管理栏目（${active.length}/${MAX_ACTIVE_COLUMNS}）</button>
      </div>
      ${active.length ? `<div class="myspace-tabs" role="group" aria-label="已订阅栏目">${active.map(column => `<button type="button" class="myspace-tab" aria-pressed="${column.id === selectedColumnId}" data-myspace-tab="${esc(column.id)}">${esc(columnLabel(column))}</button>`).join('')}</div>` : ''}
    </div>`;

    host.querySelector('[data-myspace-manage]')?.addEventListener('click', () => {
      renderEditor();
      space.querySelector('[data-myspace-editor]')?.showModal();
    });

    const tabs = host.querySelectorAll('[data-myspace-tab]');
    tabs.forEach(tab => tab.addEventListener('click', () => {
      if (selectedColumnId === tab.dataset.myspaceTab) return;
      selectedColumnId = tab.dataset.myspaceTab;
      tabs.forEach(item => item.setAttribute('aria-pressed', String(item === tab)));
      renderColumns();
    }));
  };

  const renderColumns = () => {
    const host = space.querySelector('[data-myspace-columns]');
    if (!host) return;
    if (!dataLoaded) {
      host.innerHTML = '<p class="myspace-loading">正在读取现有内容池…</p>';
      return;
    }
    const selected = activeColumns().find(column => column.id === selectedColumnId);
    if (!selected) {
      host.innerHTML = '<div class="myspace-empty"><p>当前没有启用的订阅栏目。</p><button type="button" class="myspace-manage-btn" data-myspace-empty-manage>去挑选栏目</button></div>';
      host.querySelector('[data-myspace-empty-manage]')?.addEventListener('click', () => {
        renderEditor();
        space.querySelector('[data-myspace-editor]')?.showModal();
      });
      return;
    }

    host.innerHTML = renderColumn(selected);

    function renderColumn(column) {
      if (column.source === 'audio-podcast') {
        const picks = audioItems.slice(0, MYSPACE_PREVIEW_LIMIT);
        const href = feedHrefFor(column);
        const actionHtml = `<a class="myspace-column-more" href="${esc(href)}">查看全部 →</a>`;
        return `<section class="myspace-column" data-myspace-column="${esc(column.id)}"><div class="myspace-column-head"><h2>${esc(columnLabel(column))}</h2><span class="myspace-column-rule" aria-hidden="true"></span>${actionHtml}</div>${picks.length ? `<div class="video-grid">${picks.map(item => audioCard(item)).join('')}</div>` : '<p class="myspace-loading">暂时没有可用的音频播客单集。</p>'}</section>`;
      }
      const isTopic = isTopicColumn(column);
      const matched = matching(isTopic ? pool : catalog, column);
      const isExpanded = isTopic && expandedTopics.has(column.id);
      const limit = isExpanded ? MYSPACE_TOPIC_EXPANDED_LIMIT : MYSPACE_PREVIEW_LIMIT;
      const videos = matched.slice(0, limit);
      let actionHtml = '';
      if (isTopic) {
        if (matched.length > MYSPACE_PREVIEW_LIMIT) {
          actionHtml = `<button type="button" class="myspace-column-more" data-topic-expand="${esc(column.id)}" aria-expanded="${isExpanded ? 'true' : 'false'}">${isExpanded ? '收起' : `展开更多（共 ${matched.length} 条）`}</button>`;
        }
      } else {
        const href = feedHrefFor(column);
        actionHtml = `<a class="myspace-column-more" href="${esc(href)}"${column.source === 'picks' ? ' data-switch-explore' : ''}>查看全部 →</a>`;
      }
      return `<section class="myspace-column" data-myspace-column="${esc(column.id)}"><div class="myspace-column-head"><h2>${esc(columnLabel(column))}</h2><span class="myspace-column-rule" aria-hidden="true"></span>${actionHtml}</div>${videos.length ? `<div class="video-grid">${videos.map(video => card(video, column)).join('')}</div>` : '<p class="myspace-loading">该栏目暂时没有匹配视频。</p>'}</section>`;
    }

    host.querySelectorAll('[data-topic-expand]').forEach(button => button.addEventListener('click', () => {
      const id = button.dataset.topicExpand;
      if (expandedTopics.has(id)) expandedTopics.delete(id);
      else expandedTopics.add(id);
      renderColumns();
    }));

    host.querySelectorAll('[data-switch-explore]').forEach(link => link.addEventListener('click', event => {
      if (!isHomePath || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      setMode('explore');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }));
  };

  const paintTopicChips = () => {
    const subscribed = subscribedTopicIds();
    document.querySelectorAll('.topic-chip[data-topic-subscribe]').forEach(button => {
      const id = button.dataset.topicSubscribe;
      const active = subscribed.has(id);
      paintTopicChip(button, active, button.dataset.topicName);
    });
    document.querySelectorAll('.hot-topics-row [data-topic-subscribe]').forEach(button => button.classList.toggle('is-subscribed', subscribed.has(button.dataset.topicSubscribe)));
  };

  const renderHotTopics = () => {
    const host = document.querySelector('[data-hot-topics]');
    if (!host) return;
    const hot = topics.filter(topic => Number(topic.added_last_24h) > 0).sort((a, b) => Number(b.added_last_24h) - Number(a.added_last_24h)).slice(0, 8);
    host.hidden = !hot.length;
    if (!hot.length) return;
    host.innerHTML = `<h2>热门栏目</h2><div class="hot-topics-row">${hot.map(topic => `<button type="button" data-topic-subscribe="${esc(topic.id)}" data-topic-name="${esc(topic.name_zh)}">${esc(topic.name_zh)} <span>今日新增 ${Number(topic.added_last_24h)} 条</span></button>`).join('')}</div>`;
    paintTopicChips();
  };

  const render = (keepEditor = false) => {
    space.innerHTML = `<div class="myspace-toolbar-sticky" data-myspace-toolbar></div><dialog class="myspace-editor" data-myspace-editor aria-label="管理订阅栏目"></dialog><div class="myspace-columns" data-myspace-columns><p class="myspace-loading">正在读取现有内容池…</p></div>`;
    renderToolbar();
    renderColumns();
    if (keepEditor) {
      renderEditor();
      space.querySelector('[data-myspace-editor]')?.showModal();
    }
  };

  const modeButtons = () => [...document.querySelectorAll('[data-mode]')];
  const closeSidebar = () => {
    document.body.classList.remove('sidebar-open');
    document.body.classList.add('sidebar-collapsed');
    document.querySelectorAll('.menu-toggle').forEach(btn => btn.setAttribute('aria-expanded', 'false'));
    document.dispatchEvent(new CustomEvent('fewgood:sidebar-state', { detail: { open: false } }));
  };

  const setMode = (next, { persist: shouldPersist = true } = {}) => {
    mode = next;
    const mine = mode === 'myspace';
    explore.hidden = mine;
    space.hidden = !mine;
    document.body.classList.toggle('is-myspace', mine);
    modeButtons().forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
    if (shouldPersist && isHomePath) {
      try { localStorage.setItem(LAST_TAB_KEY, mode); } catch { /* private browsing */ }
    }
    syncChipbarState();
    if (mine) render();
  };

  modeButtons().forEach(button => button.addEventListener('click', () => {
    closeSidebar();
    const next = button.dataset.mode;
    if (!isHomePath && next === 'myspace') {
      try { localStorage.setItem(LAST_TAB_KEY, 'myspace'); } catch { /* private browsing */ }
      track('mode_switch', { mode: next });
      navigate(`${base}/?mode=myspace`);
      return;
    }
    if (!isHomePath && next === 'explore' && button.closest('[data-mobile-bottom-nav]')) {
      try { localStorage.setItem(LAST_TAB_KEY, 'explore'); } catch { /* private browsing */ }
      track('mode_switch', { mode: 'explore' });
      navigate(`${base}/?mode=explore`);
      return;
    }
    if (next === mode) return;
    setMode(next);
    track('mode_switch', { mode: next });
  }));

  document.querySelectorAll('[data-switch-myspace]').forEach(button => button.addEventListener('click', () => {
    setMode('myspace');
    track('mode_switch', { mode: 'myspace' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }));

  document.addEventListener('click', event => {
    const chip = event.target.closest('[data-topic-subscribe]');
    if (!chip) return;
    event.preventDefault();
    event.stopPropagation();
    subscribeTopic(chip.dataset.topicSubscribe);
  }, { signal });
  document.addEventListener('fewgood:subscribe-topic', event => subscribeTopic(event.detail?.topicId), { signal });

  const params = new URLSearchParams(location.search);
  const requestedMode = params.get('mode');
  const initialMode = !isHomePath
    ? 'explore'
    : ((requestedMode === 'explore' || requestedMode === 'myspace')
        ? requestedMode
        : (localStorage.getItem(LAST_TAB_KEY) === 'myspace' ? 'myspace' : 'explore'));
  state = load();
  setMode(initialMode, { persist: isHomePath && (requestedMode === 'explore' || requestedMode === 'myspace') });
  document.documentElement.removeAttribute('data-initial-mode');
  document.addEventListener('fewgood:myspace-merged', () => {
    state = load();
    if (mode === 'myspace') render(space.querySelector('[data-myspace-editor]')?.open);
    paintTopicChips();
  }, { signal });

  (async () => {
    const [topicsPayload, poolPayload, myspaceFeedPayload, musicPayload, templatesPayload, catalogPayload, zhPayload, channelsPayload, audioPayload] = await Promise.all([
      fetchJSON('/topics.json'), fetchJSON('/hn_pool.json'), fetchJSON('/myspace_feed.json'), fetchJSON('/music.json'), fetchJSON('/templates.json'), fetchJSON('/catalog.json'), fetchJSON('/zh.json'), fetchJSON('/channels.json'), fetchJSON('/myspace-audio.json'),
    ]);
    if (signal.aborted) return;
    topicCatalog = Array.isArray(topicsPayload?.topics) ? topicsPayload.topics : null;
    topics = topicCatalog || [];
    topics.forEach(topic => topicsById.set(topic.id, topic));
    pool = poolPayload?.videos || [];
    pool.forEach(video => {
      poolById.set(video.id, video);
      topicPoolById.set(video.id, video);
    });
    myspaceFeedVideos = myspaceFeedPayload?.videos || [];
    myspaceFeedVideos.forEach(video => {
      if (!video?.id) return;
      const prior = topicPoolById.get(video.id);
      if (!prior || (Number(video.duration_seconds) || 0) > (Number(prior.duration_seconds) || 0)) {
        topicPoolById.set(video.id, { ...prior, ...video });
      }
    });
    musicVideos = musicPayload?.videos || [];
    musicVideos.forEach(video => {
      if (video?.id) topicPoolById.set(video.id, { ...topicPoolById.get(video.id), ...video });
    });
    templates = topicCatalog ? templatesPayload?.templates || [] : [];
    catalog = Array.isArray(catalogPayload) ? catalogPayload : [];
    catalog.forEach(video => {
      if (video?.id && !topicPoolById.has(video.id)) topicPoolById.set(video.id, video);
    });
    Object.entries(zhPayload?.videos || {}).forEach(([id, entry]) => zhById.set(id, entry));
    (channelsPayload?.channels || []).forEach(channel => channelsById.set(channel.id, channel));
    audioItems = audioPayload?.items || [];
    dataLoaded = true;
    state = load();

    if (mode === 'myspace') {
      render(space.querySelector('[data-myspace-editor]')?.open);
      if (params.get('manage') === '1') {
        renderEditor();
        const editor = space.querySelector('[data-myspace-editor]');
        if (editor && !editor.open) editor.showModal();
      }
    }
    renderHotTopics();
    paintTopicChips();
  })();
}
});
