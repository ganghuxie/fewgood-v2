const SUBTITLE_HINT_STORAGE_KEY = 'fewgood:subtitleHintDismissed';

export function focusPlayerAndHighlight(detail, button, stage) {
  detail.querySelectorAll('[data-seek]').forEach(item => {
    const active = item === button;
    item.classList.toggle('is-active', active);
    if (active) item.setAttribute('aria-current', 'true');
    else item.removeAttribute('aria-current');
  });

  const rect = stage.getBoundingClientRect();
  const topMargin = parseFloat(getComputedStyle(stage).scrollMarginTop) || 0;
  if (rect.top < topMargin || rect.bottom > window.innerHeight) {
    window.scrollTo({
      top: window.scrollY + rect.top - topMargin,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }
}

function initTabs(container) {
  const tabs = [...container.querySelectorAll('[data-reading-tab]')];
  const reading = container.closest('.detail-reading');
  if (!tabs.length || !reading) return;
  const panels = [...reading.querySelectorAll('[data-reading-panel]')];

  const activate = targetName => {
    tabs.forEach(tab => {
      const selected = tab.dataset.readingTab === targetName;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    panels.forEach(panel => {
      panel.hidden = panel.dataset.readingPanel !== targetName;
    });
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activate(tab.dataset.readingTab));
    tab.addEventListener('keydown', event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const offset = event.key === 'ArrowRight' ? 1 : -1;
      const next = tabs[(index + offset + tabs.length) % tabs.length];
      activate(next.dataset.readingTab);
      next.focus();
    });
  });
}

function initCommentToggles(root) {
  root.querySelectorAll('[data-comment-toggle]').forEach(button => {
    button.addEventListener('click', () => {
      const card = button.closest('.comment');
      if (!card) return;
      const expanded = card.classList.toggle('is-expanded');
      button.textContent = expanded ? '收起' : '展开全文';
      button.setAttribute('aria-expanded', String(expanded));
    });
  });
}

function initSubtitleHint(root) {
  const hint = root.querySelector('[data-subtitle-widget]');
  if (!hint) return;
  const steps = hint.querySelector('[data-subtitle-steps]');
  const toggle = hint.querySelector('[data-subtitle-toggle]');
  const reopen = root.querySelector('[data-subtitle-reopen]');
  const setExpanded = expanded => {
    steps.hidden = !expanded;
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.textContent = expanded ? '收起指引' : '查看 3 步开启指引';
  };
  const setDismissed = dismissed => {
    hint.hidden = dismissed;
    reopen.hidden = !dismissed;
    if (dismissed) setExpanded(false);
  };
  try { setDismissed(localStorage.getItem(SUBTITLE_HINT_STORAGE_KEY) === '1'); } catch {}

  toggle.addEventListener('click', () => setExpanded(steps.hidden));
  hint.querySelector('[data-subtitle-dismiss]').addEventListener('click', () => {
    try { localStorage.setItem(SUBTITLE_HINT_STORAGE_KEY, '1'); } catch {}
    setDismissed(true);
    reopen.focus();
  });
  reopen.addEventListener('click', () => {
    try { localStorage.removeItem(SUBTITLE_HINT_STORAGE_KEY); } catch {}
    setDismissed(false);
    setExpanded(true);
    toggle.focus();
  });
}

function initReadingCollapse(root) {
  const workspace = root.querySelector('.detail-workspace');
  const collapse = root.querySelector('[data-reading-collapse]');
  const expandBar = root.querySelector('[data-reading-expand-bar]');
  const expand = root.querySelector('[data-reading-expand]');
  const setCollapsed = collapsed => {
    workspace.classList.toggle('is-reading-collapsed', collapsed);
    expandBar.hidden = !collapsed;
    collapse.setAttribute('aria-expanded', String(!collapsed));
    (collapsed ? expand : collapse).focus();
  };
  collapse.addEventListener('click', () => setCollapsed(true));
  expand.addEventListener('click', () => setCollapsed(false));
}

export function initDetailFlow(root = document) {
  root.querySelectorAll('[data-reading-tabs]').forEach(initTabs);
  initCommentToggles(root);
  initSubtitleHint(root);
  initReadingCollapse(root);
}
