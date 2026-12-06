import { KEYS, has, toggleVideo } from './library.js';

export const watchLaterIcon = checked => checked
  ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="currentColor" stroke="none"/><path d="M12 7.5V12l3 2" stroke="#14130f" stroke-width="2.2"/></svg>'
  : '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></svg>';
const snapshot = button => ({ id: button.dataset.id, title: button.dataset.title, channel: button.dataset.channel, duration: Number(button.dataset.duration) || 0, published_at: button.dataset.publishedAt || '' });
const buttonsIn = root => [...(root instanceof Element && root.matches('[data-watch-later]') ? [root] : []), ...(root.querySelectorAll?.('[data-watch-later]') || [])];
const paint = button => {
  const added = has(KEYS.watchLater, button.dataset.id);
  button.innerHTML = `${watchLaterIcon(added)}<span class="watch-later-label">${added ? '已添加' : '稍后观看'}</span>`;
  button.dataset.added = String(added);
  button.setAttribute('aria-label', added ? '已添加到稍后观看' : '添加到稍后观看');
  button.setAttribute('aria-pressed', String(added));
};
document.addEventListener('click', event => {
  const button = event.target.closest?.('[data-watch-later]');
  if (!button) return;
  event.preventDefault(); event.stopPropagation();
  if (has(KEYS.watchLater, button.dataset.id)) return;
  toggleVideo(KEYS.watchLater, snapshot(button));
  // The check is persistent; matching cards repaint through the library event.
  paint(button);
}, { capture: true });
const style = document.createElement('style');
style.textContent = `
  :is(.video-card, .sr-video-card) > .watch-later-action {
    position: absolute;
    inset: 8px var(--watch-later-right, 8px) auto var(--watch-later-left, auto);
    z-index: 4;
    display: flex;
    align-items: center;
    gap: 6px;
    width: 28px;
    height: 28px;
    padding: 0 7px;
    border: 0;
    border-radius: 7px;
    overflow: hidden;
    background: rgb(15 15 15 / .82);
    color: #fff;
    cursor: pointer;
    white-space: nowrap;
    transition: width .16s ease;
  }
  .watch-later-action svg {
    width: 14px;
    height: 14px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .watch-later-label { font-size: 12px; line-height: 1; font-weight: 500; opacity: 0; transition: opacity .1s ease; }
  @media (min-width: 768px) and (hover: hover) {
    :is(.video-card, .sr-video-card) > .watch-later-action { opacity: 0; pointer-events: none; }
    :is(.video-card, .sr-video-card):hover > .watch-later-action,
    :is(.video-card, .sr-video-card) > .watch-later-action:focus { opacity: 1; pointer-events: auto; }
    :is(.video-card, .sr-video-card) > .watch-later-action:is(:hover, :focus-visible) { width: 92px; }
    .watch-later-action:is(:hover, :focus-visible) .watch-later-label { opacity: 1; }
  }
  @media (max-width: 767px), (hover: none) {
    :is(.video-card, .sr-video-card) > .watch-later-action {
      justify-content: center;
      width: 30px;
      height: 30px;
      padding: 0;
      border-radius: 50%;
      opacity: .92;
    }
    .watch-later-action .watch-later-label { display: none; }
  }
`;
style.dataset.watchRuntime = '';
style.dataset.astroTransitionPersist = 'watch-later-style';
document.head.append(style);
const enhance = (root = document) => buttonsIn(root).forEach(paint);
document.addEventListener('youtuber:library-change', () => enhance());
new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => { if (node instanceof Element) enhance(node); }))).observe(document.documentElement, { childList: true, subtree: true });
enhance();
