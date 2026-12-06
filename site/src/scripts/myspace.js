import { track } from './analytics.js';
import { MYSPACE_KEY, MAX_ACTIVE_COLUMNS, TOPIC_GROUPS, TOPIC_LABELS_FALLBACK, defaultState, validateState, topicColumnId, isTopicColumn, isManualTopic } from '../lib/myspace-schema.mjs';
import { COMMUNITY_SUBSOURCES, EXPLORE_SOURCES, MYSPACE_SOURCES } from '../lib/brand.mjs';
import { templateToColumns } from '../lib/template-columns.mjs';
import { card as videoCard } from '../lib/myspace-card.mjs';
import { paintTopicChip } from '../lib/topic-labels.mjs';
import { showPrompt } from './prompts.js';
import { navigate } from 'astro:transitions/client';
import { onPage } from './page-lifecycle.js';
import { sortVideos } from '../lib/pagination.mjs';
import presets from '../data/templates.json';

const enabled = String(import.meta.env.PUBLIC_ALPHA_MYSPACE ?? 'true').toLowerCase() !== 'false';
const LAST_TAB_KEY = 'fewgood:lastTab';
const feedSourceById = new Map(MYSPACE_SOURCES.map(source => [source.id, source]));
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const fallbackTopics = Object.entries(TOPIC_LABELS_FALLBACK).map(([id, name_zh]) => ({ id, name_zh }));

onPage(signal => {
  const explore = document.querySelector('[data-explore-view]');
  const space = document.querySelector('[data-myspace-view]');
  if (!enabled || !explore || !space) return;

  const header = document.querySelector('.site-header');
  header?.classList.add('alpha-video-header');
  const exploreBar = document.querySelector('[data-explore-chipbar]');
  const spaceBar = document.querySelector('[data-myspace-chipbar]');
  const columnTabs = spaceBar?.querySelector('nav');
  const toolbar = space.querySelector('[data-myspace-toolbar]');
  const editor = space.querySelector('[data-myspace-editor]');
  const columnsHost = space.querySelector('[data-myspace-columns]');
  const audio = space.querySelector('[data-myspace-audio]');
  const feedOrder = JSON.parse(space.querySelector('[data-myspace-feed-order]')?.textContent || '{}');
  const base = (document.querySelector('main')?.dataset.base || '').replace(/\/$/, '');
  const isHomePath = (location.pathname.replace(/\/+$/, '') || '/') === (base || '/');
  const params = new URLSearchParams(location.search);
  const fetchJSON = path => fetch(`${base}${path}`, { cache: 'no-cache', signal })
    .then(response => response.ok ? response.json() : null).catch(() => null);

  let state;
  let topics = [];
  let topicCatalog = null;
  let catalog = [];
  let catalogById = new Map();
  let topicPoolById = new Map();
  let myspaceFeedVideos = [];
  let musicVideos = [];
  let zh = {};
  let channelsById = new Map();
  let mode = 'explore';
  let selectedColumnId = null;
  let communitySort = 'people';
  let dataLoaded = false;

  const openEditorGroups = new Set();
  const topicsById = new Map(fallbackTopics.map(topic => [topic.id, topic]));
  const activeColumns = () => state.columns.filter(column => column.enabled);
  const topicLabel = id => topicsById.get(id)?.name_zh || id;
  const columnLabel = column => isTopicColumn(column)
    ? column.label || topicLabel(column.topic_id || column.source)
    : feedSourceById.get(column.source)?.label || column.source;
  const withBasePath = value => value?.startsWith('/') && base && !value.startsWith(`${base}/`) ? `${base}${value}` : value;

  function load() {
    try {
      return validateState(JSON.parse(localStorage.getItem(MYSPACE_KEY)), MYSPACE_SOURCES, topicCatalog) || defaultState();
    } catch {
      return defaultState();
    }
  }

  function save(columns, selectedId = selectedColumnId) {
    const checked = validateState({ ...state, columns }, MYSPACE_SOURCES, topicCatalog);
    if (!checked) return false;
    try { localStorage.setItem(MYSPACE_KEY, JSON.stringify(checked)); } catch { return false; }
    state = checked;
    selectedColumnId = selectedId;
    track('myspace_save', { active_columns: activeColumns().length });
    render();
    paintTopicChips();
    return true;
  }

  function card(video, column) {
    const section = isTopicColumn(column) ? 'topic' : column.source;
    const from = section === 'topic' ? column.id : section === 'tutorials' ? 'tutorials' : '';
    const href = `${base}/v/${encodeURIComponent(video.id)}/${from ? `?from=${encodeURIComponent(from)}` : ''}`;
    const channel = channelsById.get(video.channel_id);
    return videoCard({
      ...video,
      local_thumb: withBasePath(video.local_thumb),
      channel_thumbnail: withBasePath(video.channel_thumbnail || channel?.local_thumbnail || channel?.thumbnail),
    }, href, zh[video.id] || null, { section });
  }

  function matching(column) {
    if (!isTopicColumn(column)) {
      const source = column.source;
      const key = source === 'community' && communitySort === 'newest' ? 'communityNewest' : source;
      if (feedOrder[key]) return feedOrder[key].map(id => catalogById.get(id)).filter(Boolean);
      return sortVideos(catalog.filter(video => video.sections?.includes(source)), source, communitySort);
    }
    const topicId = column.topic_id || column.source;
    if (topicId === 'live-music') {
      return musicVideos.length ? musicVideos : catalog.filter(video => video.sections?.includes('music'));
    }
    const ids = new Set(topicsById.get(topicId)?.video_ids || []);
    for (const video of myspaceFeedVideos) {
      if (video.id && video.myspace_topics?.includes(topicId)) ids.add(video.id);
    }
    return [...ids].map(id => topicPoolById.get(id)).filter(Boolean);
  }

  function templateColumns(template) {
    return templateToColumns(template, MYSPACE_SOURCES, [...topicsById.values()]).slice(0, MAX_ACTIVE_COLUMNS);
  }

  function presetButtons() {
    const signature = activeColumns().map(column => column.id).join(',');
    return `<div class="myspace-templates">${presets.templates.map(template => {
      const columns = templateColumns(template);
      const selected = signature === columns.map(column => column.id).join(',');
      return `<button type="button" class="myspace-template-btn${selected ? ' is-active' : ''}" data-template="${esc(template.id)}" aria-pressed="${selected}"><strong>${esc(template.name_zh)}</strong></button>`;
    }).join('')}</div>`;
  }

  function applyPreset(id) {
    const template = presets.templates.find(item => item.id === id);
    if (!template) return;
    const columns = templateColumns(template);
    if (save(columns, columns[0]?.id ?? null) && spaceBar) spaceBar.scrollLeft = 0;
  }

  const manualGroups = [
    { key: 'feeds', label: '探索世界', items: EXPLORE_SOURCES.map(source => ({ id: source.id, label: source.label })) },
    { key: 'brain', label: '干货脑洞', items: TOPIC_GROUPS.brain.map(id => ({ id: topicColumnId(id), label: TOPIC_LABELS_FALLBACK[id] })) },
    { key: 'lifestyle', label: '生活湿润', items: TOPIC_GROUPS.lifestyle.map(id => ({ id: topicColumnId(id), label: TOPIC_LABELS_FALLBACK[id] })) },
  ];
  const manualColumnIds = new Set(manualGroups.flatMap(group => group.items.map(item => item.id)));

  function newColumn(id) {
    const topicId = id.startsWith('topic:') ? id.slice(6) : null;
    return { id, source: topicId || id, kind: topicId ? 'topic' : 'feed', topic_id: topicId, label: topicId ? topicLabel(topicId) : null, enabled: true };
  }

  function toggleColumn(id, checked) {
    const existing = state.columns.find(column => column.id === id);
    if (checked && (!manualColumnIds.has(id) || activeColumns().length >= MAX_ACTIVE_COLUMNS)) return false;
    if (!existing && !checked) return false;
    const columns = existing
      ? state.columns.map(column => column.id === id ? { ...column, enabled: checked } : column)
      : [...state.columns, newColumn(id)];
    const saved = save(columns);
    if (saved && checked && activeColumns().length === 3 && !editor.open && !window.__fewgoodAuthState?.signedIn) {
      showPrompt('这 3 个订阅栏目目前只存在当前设备的浏览器里。注册后换手机也能看。', { ttl: 0 });
    }
    return saved;
  }

  function renderEditor() {
    const active = activeColumns();
    const activeIds = new Set(active.map(column => column.id));
    editor.innerHTML = `<div class="myspace-editor-inner">
      <div class="myspace-editor-title"><h2>管理订阅栏目</h2><button class="myspace-editor-close" type="button" data-editor-close aria-label="关闭">×</button></div>
      <section class="myspace-editor-presets">
        <h3>兴趣预设</h3>${presetButtons()}
      </section>
      <p class="myspace-editor-note">已启用 <strong>${active.length} / ${MAX_ACTIVE_COLUMNS}</strong> 个栏目，按下列顺序显示在顶部。</p>
      <p class="myspace-editor-warn" role="alert" hidden>最多同时显示 ${MAX_ACTIVE_COLUMNS} 个栏目，请先取消勾选其他栏目。</p>
      ${active.map((column, index) => `<div class="myspace-row">
        <input type="checkbox" data-enable="${esc(column.id)}" checked aria-label="显示 ${esc(columnLabel(column))}">
        <span class="myspace-row-name">${esc(columnLabel(column))}</span>
        <button type="button" data-up="${esc(column.id)}" ${index === 0 ? 'disabled' : ''} aria-label="上移 ${esc(columnLabel(column))}">↑</button>
        <button type="button" data-down="${esc(column.id)}" ${index === active.length - 1 ? 'disabled' : ''} aria-label="下移 ${esc(columnLabel(column))}">↓</button>
      </div>`).join('')}
      <div class="myspace-add-section"><div class="myspace-accordion">${manualGroups.map(group => `<details class="myspace-acc-group" data-acc-group="${group.key}" ${openEditorGroups.has(group.key) ? 'open' : ''}>
        <summary class="myspace-acc-head">${group.label}</summary>
        <div class="myspace-acc-body">${group.items.map(item => `<label class="myspace-acc-item"><span>${esc(item.label)}</span><input type="checkbox" data-enable="${esc(item.id)}" ${activeIds.has(item.id) ? 'checked' : ''}></label>`).join('')}</div>
      </details>`).join('')}</div></div>
    </div>`;
    editor.querySelectorAll('[data-acc-group]').forEach(group => group.addEventListener('toggle', () => {
      if (group.open) openEditorGroups.add(group.dataset.accGroup);
      else openEditorGroups.delete(group.dataset.accGroup);
    }));
  }

  function openEditor() {
    if (editor.open) return;
    renderEditor();
    editor.showModal();
  }

  editor.addEventListener('change', event => {
    const input = event.target.closest('[data-enable]');
    if (!input) return;
    const inGroup = input.closest('[data-acc-group]');
    if (inGroup) openEditorGroups.add(inGroup.dataset.accGroup);
    if (!toggleColumn(input.dataset.enable, input.checked)) {
      input.checked = !input.checked;
      if (activeColumns().length >= MAX_ACTIVE_COLUMNS) {
        const warn = editor.querySelector('.myspace-editor-warn');
        if (warn) {
          warn.hidden = false;
          warn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }
    } else {
      const next = inGroup
        ? [...editor.querySelectorAll('[data-acc-group][open] [data-enable]')].find(item => item.dataset.enable === input.dataset.enable)
        : editor.querySelector('.myspace-row input');
      (next || editor.querySelector('[data-editor-close]'))?.focus({ preventScroll: true });
    }
  });

  const isEditorBackdrop = event => {
    if (event.target !== editor) return false;
    const { left, right, top, bottom } = editor.getBoundingClientRect();
    return event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom;
  };
  let pressedEditorBackdrop = false;
  editor.addEventListener('pointerdown', event => { pressedEditorBackdrop = isEditorBackdrop(event); });
  editor.addEventListener('click', event => {
    if (pressedEditorBackdrop && isEditorBackdrop(event)) {
      editor.close();
      pressedEditorBackdrop = false;
      return;
    }
    pressedEditorBackdrop = false;
    if (event.target.closest('[data-editor-close]')) editor.close();
    const preset = event.target.closest('[data-template]');
    if (preset) {
      applyPreset(preset.dataset.template);
      editor.querySelector('[data-template][aria-pressed="true"]')?.focus({ preventScroll: true });
    }
    const button = event.target.closest('[data-up], [data-down]');
    if (!button) return;
    const id = button.dataset.up || button.dataset.down;
    const active = activeColumns();
    const neighbor = active[active.findIndex(column => column.id === id) + (button.dataset.up ? -1 : 1)];
    if (!neighbor) return;
    const columns = [...state.columns];
    const from = columns.findIndex(column => column.id === id);
    const to = columns.indexOf(neighbor);
    [columns[from], columns[to]] = [columns[to], columns[from]];
    save(columns);
  });
  editor.addEventListener('close', () => toolbar.querySelector('[data-myspace-manage]')?.focus({ preventScroll: true }));

  function paintTabs() {
    columnTabs?.querySelectorAll('[data-myspace-tab]').forEach(tab => {
      const selected = tab.dataset.myspaceTab === selectedColumnId;
      tab.classList.toggle('active', selected);
      tab.setAttribute('aria-pressed', String(selected));
    });
  }

  function renderTabs() {
    const active = activeColumns();
    if (!active.some(column => column.id === selectedColumnId)) selectedColumnId = active[0]?.id ?? null;
    if (!spaceBar) return;
    spaceBar.hidden = mode !== 'myspace' || !active.length;
    columnTabs.innerHTML = active.map(column => `<button type="button" data-myspace-tab="${esc(column.id)}">${esc(columnLabel(column))}</button>`).join('');
    paintTabs();
  }

  columnTabs?.addEventListener('click', event => {
    const tab = event.target.closest('[data-myspace-tab]');
    if (!tab || tab.dataset.myspaceTab === selectedColumnId) return;
    selectedColumnId = tab.dataset.myspaceTab;
    paintTabs();
    renderColumns();
  });

  toolbar.addEventListener('click', event => {
    if (event.target.closest('[data-myspace-manage]')) openEditor();
    const preset = event.target.closest('[data-template]');
    if (preset) applyPreset(preset.dataset.template);
  });

  function renderColumns() {
    const selected = activeColumns().find(column => column.id === selectedColumnId);
    if (audio) audio.hidden = selected?.source !== 'audio-podcast';
    if (!selected || (selected.source === 'audio-podcast' && audio)) {
      columnsHost.replaceChildren();
      return;
    }
    if (!dataLoaded) {
      columnsHost.innerHTML = '<p class="myspace-loading" role="status">正在读取内容…</p>';
      return;
    }
    const sortControls = selected.source === 'community'
      ? `<nav class="sort-row myspace-community-sort" aria-label="社区排序">${Object.entries(COMMUNITY_SUBSOURCES).map(([id, label]) => `<button type="button" data-community-sort="${id}" aria-pressed="${communitySort === id}">${label}</button>`).join('<i aria-hidden="true"></i>')}</nav>`
      : '';
    const videos = matching(selected);
    columnsHost.innerHTML = `<section class="myspace-column" data-myspace-column="${esc(selected.id)}">${sortControls}${videos.length
      ? `<div class="video-grid">${videos.map(video => card(video, selected)).join('')}</div>`
      : '<p class="myspace-loading">该栏目暂时没有匹配视频。</p>'}</section>`;
  }

  columnsHost.addEventListener('click', event => {
    const sort = event.target.closest('[data-community-sort]')?.dataset.communitySort;
    if (!sort || sort === communitySort) return;
    communitySort = sort;
    renderColumns();
    columnsHost.querySelector('[data-community-sort][aria-pressed="true"]')?.focus({ preventScroll: true });
  });

  function render() {
    if (mode !== 'myspace') return;
    renderTabs();
    toolbar.innerHTML = `<div class="myspace-toolbar">
      <div class="myspace-toolbar-head">
        <h1 class="myspace-toolbar-title">按兴趣，订阅内容栏目</h1>
        <button type="button" class="myspace-manage-btn" data-myspace-manage aria-label="管理订阅栏目" title="管理订阅栏目">管理栏目</button>
      </div>
    </div>`;
    renderColumns();
    if (editor.open) renderEditor();
  }

  const subscribedTopicIds = () => new Set(activeColumns().filter(isTopicColumn).map(column => column.topic_id || column.source));
  function paintTopicChips() {
    const subscribed = subscribedTopicIds();
    document.querySelectorAll('.topic-chip[data-topic-subscribe]').forEach(button => {
      paintTopicChip(button, subscribed.has(button.dataset.topicSubscribe), button.dataset.topicName);
    });
    document.querySelectorAll('.hot-topics-row [data-topic-subscribe]').forEach(button => button.classList.toggle('is-subscribed', subscribed.has(button.dataset.topicSubscribe)));
  }

  function renderHotTopics() {
    const host = document.querySelector('[data-hot-topics]');
    if (!host) return;
    const hot = topics.filter(topic => Number(topic.added_last_24h) > 0)
      .filter(topic => isManualTopic(topic.id)).sort((a, b) => Number(b.added_last_24h) - Number(a.added_last_24h)).slice(0, 8);
    host.hidden = !hot.length;
    if (!hot.length) return;
    host.innerHTML = `<h2>热门栏目</h2><div class="hot-topics-row">${hot.map(topic => `<button type="button" data-topic-subscribe="${esc(topic.id)}" data-topic-name="${esc(topic.name_zh)}">${esc(topic.name_zh)} <span>今日新增 ${Number(topic.added_last_24h)} 条</span></button>`).join('')}</div>`;
  }

  function subscribeTopic(id) {
    if (isManualTopic(id) && !subscribedTopicIds().has(id)) toggleColumn(topicColumnId(id), true);
  }

  const modeButtons = [...document.querySelectorAll('[data-mode]')];
  const closeSidebar = () => {
    document.body.classList.remove('sidebar-open');
    document.body.classList.add('sidebar-collapsed');
    document.querySelectorAll('.menu-toggle').forEach(btn => btn.setAttribute('aria-expanded', 'false'));
    document.dispatchEvent(new CustomEvent('fewgood:sidebar-state', { detail: { open: false } }));
  };

  function setMode(next, { persist = true } = {}) {
    mode = next;
    const mine = mode === 'myspace';
    explore.hidden = mine;
    space.hidden = !mine;
    if (exploreBar) exploreBar.hidden = mine;
    if (spaceBar) spaceBar.hidden = !mine;
    document.body.classList.toggle('is-myspace', mine);
    modeButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
    if (persist && isHomePath) {
      try { localStorage.setItem(LAST_TAB_KEY, mode); } catch { /* private browsing */ }
    }
    if (mine) render();
  }

  modeButtons.forEach(button => button.addEventListener('click', () => {
    closeSidebar();
    const next = button.dataset.mode;
    if (!isHomePath && (next === 'myspace' || button.closest('[data-mobile-bottom-nav]'))) {
      track('mode_switch', { mode: next });
      navigate(`${base}/?mode=${next}`);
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

  let storedMode = 'explore';
  try { storedMode = localStorage.getItem(LAST_TAB_KEY) === 'myspace' ? 'myspace' : 'explore'; } catch { /* private browsing */ }
  const requestedMode = params.get('mode');
  const explicitMode = requestedMode === 'myspace' || requestedMode === 'explore';
  state = load();
  setMode(isHomePath ? (explicitMode ? requestedMode : storedMode) : 'explore', { persist: explicitMode });
  document.documentElement.removeAttribute('data-initial-mode');
  if (mode === 'myspace' && params.get('manage') === '1') openEditor();

  const refreshState = () => {
    state = load();
    render();
    paintTopicChips();
  };
  document.addEventListener('fewgood:myspace-merged', refreshState, { signal });
  window.addEventListener('storage', event => {
    if (event.key === MYSPACE_KEY) refreshState();
  }, { signal });

  (async () => {
    const [topicsPayload, poolPayload, feedPayload, musicPayload, catalogPayload, zhPayload, channelsPayload] = await Promise.all([
      fetchJSON('/topics.json'), fetchJSON('/hn_pool.json'), fetchJSON('/myspace_feed.json'), fetchJSON('/music.json'),
      fetchJSON('/catalog.json'), fetchJSON('/zh.json'), fetchJSON('/channels.json'),
    ]);
    if (signal.aborted) return;
    topics = Array.isArray(topicsPayload?.topics) ? topicsPayload.topics : [];
    topicCatalog = Array.isArray(topicsPayload?.topics) ? topics : null;
    topics.forEach(topic => topicsById.set(topic.id, topic));
    catalog = Array.isArray(catalogPayload) ? catalogPayload : [];
    catalogById = new Map(catalog.map(video => [video.id, video]));
    topicPoolById = new Map((poolPayload?.videos || []).map(video => [video.id, video]));
    myspaceFeedVideos = feedPayload?.videos || [];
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
    catalog.forEach(video => {
      if (video?.id && !topicPoolById.has(video.id)) topicPoolById.set(video.id, video);
    });
    zh = zhPayload?.videos || {};
    channelsById = new Map((channelsPayload?.channels || []).map(channel => [channel.id, channel]));
    dataLoaded = true;
    refreshState();
    renderHotTopics();
    paintTopicChips();
  })();
});
