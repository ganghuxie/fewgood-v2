import { KEYS, addHistory, has, toggleChannel, toggleFavorite, toggleVideo } from './library.js';
import { initShareModal } from './share-modal.js';
import { track } from './analytics.js';
import { focusPlayerAndHighlight, initDetailFlow } from './detail-flow.js';
import { mobileWatch, playWatchVideo, syncWatchPlayer } from './watch-player.js';

export function initWatchDetail(signal) {
  const sections = [...document.querySelectorAll('.detail[data-source]')];
  if (!sections.length) return;
  const source = new URLSearchParams(location.search).get('from');
  const detail = sections.find(item => item.dataset.source === source) || sections[0];
  sections.forEach(item => { item.hidden = item !== detail; });
  syncWatchPlayer();
  const snapshot = JSON.parse(detail.dataset.videoJson);
  const stage = detail.querySelector('[data-watch-stage]');
  const pinned = detail.querySelector('[data-watch-pinned]');
  const playButton = stage.querySelector('[data-player-load]');
  const more = detail.querySelector('[data-watch-sheet]');
  const subtitle = detail.querySelector('[data-subtitle-sheet]');
  const reading = detail.querySelector('[data-watch-reading]');
  const readingColumn = detail.querySelector('[data-reading-column]');
  const readingSlot = more.querySelector('[data-reading-sheet-slot]');
  const dialogs = [more, subtitle];
  const closeSheets = () => dialogs.forEach(dialog => dialog.close());
  const placeReading = () => {
    const container = mobileWatch.matches ? readingSlot : readingColumn;
    if (!mobileWatch.matches) closeSheets();
    if (reading.parentElement !== container) container.append(reading);
  };
  mobileWatch.addEventListener('change', placeReading, { signal });
  signal.addEventListener('abort', closeSheets, { once: true });
  placeReading();

  const positionSheet = dialog => {
    dialog.style.setProperty('--sheet-top', `${Math.max(0, pinned.getBoundingClientRect().bottom)}px`);
  };
  const openSheet = dialog => {
    if (!mobileWatch.matches || dialog.open) return;
    positionSheet(dialog);
    dialog.showModal();
  };
  window.addEventListener('resize', () => {
    dialogs.filter(dialog => dialog.open).forEach(positionSheet);
  }, { signal });
  detail.querySelector('[data-watch-more]').addEventListener('click', () => openSheet(more));
  detail.querySelector('[data-subtitle-open]').addEventListener('click', () => openSheet(subtitle));
  initShareModal(detail);
  initDetailFlow(detail);

  const controls = [...detail.querySelectorAll('[data-library-toggle]')];
  const follow = detail.querySelector('[data-follow-channel]');
  const paint = () => {
    controls.forEach(button => {
      const key = button.dataset.libraryToggle;
      const selected = has(KEYS[key], snapshot.id);
      const label = key === 'favorites' ? (selected ? '已收藏' : '收藏') : (selected ? '已加入稍后观看' : '稍后观看');
      button.setAttribute('aria-pressed', String(selected));
      button.setAttribute('aria-label', label);
      button.title = label;
      button.querySelector('[data-action-label]').textContent = label;
    });
    if (follow) {
      const selected = has(KEYS.following, snapshot.channelId);
      follow.textContent = selected ? '已关注' : '关注';
      follow.setAttribute('aria-pressed', String(selected));
      follow.classList.toggle('is-following', selected);
    }
  };
  controls.forEach(button => button.addEventListener('click', () => {
    const key = button.dataset.libraryToggle;
    if (key === 'favorites') toggleFavorite(snapshot, source?.startsWith('topic:') ? { from_topic_id: source.slice(6) } : {});
    else toggleVideo(KEYS[key], snapshot);
    paint();
  }));
  follow?.addEventListener('click', () => {
    toggleChannel({ id: snapshot.channelId, title: snapshot.channel, thumbnail: snapshot.avatar });
    paint();
  });
  document.addEventListener('youtuber:library-change', paint, { signal });
  window.addEventListener('storage', paint, { signal });
  paint();

  const startPlayback = start => {
    playWatchVideo(snapshot.id, playButton.getAttribute('aria-label'), start);
    track('play_embed', { video_id: snapshot.id });
  };
  playButton.addEventListener('click', () => startPlayback());
  detail.querySelectorAll('[data-seek]').forEach(button => button.addEventListener('click', () => {
    const start = Math.floor(Number(button.dataset.seek));
    if (more.open) more.close();
    startPlayback(start);
    focusPlayerAndHighlight(detail, button, stage);
    track('zh_highlight_click', { video_id: snapshot.id, t: start });
  }));
  addHistory(snapshot);
}
