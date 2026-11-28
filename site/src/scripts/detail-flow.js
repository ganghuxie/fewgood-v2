const SUBTITLE_HINT_STORAGE_KEY = 'fewgood:subtitleHintDismissed';

function isSubtitleHintDismissed() {
  try {
    return localStorage.getItem(SUBTITLE_HINT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function setSubtitleHintDismissed(dismissed) {
  try {
    if (dismissed) localStorage.setItem(SUBTITLE_HINT_STORAGE_KEY, '1');
    else localStorage.removeItem(SUBTITLE_HINT_STORAGE_KEY);
  } catch {
    // Ignore storage errors in private browsing or restricted frames.
  }
}

export function focusPlayerAndHighlight(detail, button) {
  if (!detail) return;
  detail.querySelectorAll('[data-seek]').forEach(item => {
    const active = item === button;
    item.classList.toggle('is-active', active);
    if (active) item.setAttribute('aria-current', 'true');
    else item.removeAttribute('aria-current');
  });

  const player = detail.querySelector('.player');
  if (!player || typeof player.getBoundingClientRect !== 'function') return;
  const rect = player.getBoundingClientRect();
  if (rect.top < 72 || rect.bottom > window.innerHeight) {
    player.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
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
  const dismissedInitially = isSubtitleHintDismissed();
  root.querySelectorAll('[data-subtitle-widget]').forEach(widget => {
    const detail = widget.closest('.detail');
    const banner = widget.querySelector('[data-subtitle-banner]');
    const steps = widget.querySelector('[data-subtitle-steps]');
    const toggle = widget.querySelector('[data-subtitle-toggle]');
    const dismiss = widget.querySelector('[data-subtitle-dismiss]');
    const reopen = detail?.querySelector('[data-subtitle-reopen]');

    const applyDismissed = dismissed => {
      widget.hidden = dismissed;
      if (banner) banner.hidden = dismissed;
      if (steps && dismissed) {
        steps.hidden = true;
        if (toggle) {
          toggle.setAttribute('aria-expanded', 'false');
          toggle.textContent = '查看 3 步开启指引';
        }
      }
      if (reopen) reopen.hidden = !dismissed;
    };

    applyDismissed(dismissedInitially);

    toggle?.addEventListener('click', () => {
      if (!steps) return;
      const open = steps.hidden;
      steps.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      toggle.textContent = open ? '收起指引' : '查看 3 步开启指引';
    });

    dismiss?.addEventListener('click', () => {
      setSubtitleHintDismissed(true);
      applyDismissed(true);
    });

    reopen?.addEventListener('click', () => {
      setSubtitleHintDismissed(false);
      applyDismissed(false);
      if (steps) {
        steps.hidden = false;
        if (toggle) {
          toggle.setAttribute('aria-expanded', 'true');
          toggle.textContent = '收起指引';
        }
      }
    });
  });
}

function initReadingCollapse(root) {
  root.querySelectorAll('.detail-workspace').forEach(workspace => {
    const reading = workspace.querySelector('.detail-reading');
    const collapse = workspace.querySelector('[data-reading-collapse]');
    const expandBar = workspace.querySelector('[data-reading-expand-bar]');
    const expand = workspace.querySelector('[data-reading-expand]');
    if (!reading || !collapse || !expandBar || !expand) return;

    const setCollapsed = collapsed => {
      workspace.classList.toggle('is-reading-collapsed', collapsed);
      reading.hidden = collapsed;
      expandBar.hidden = !collapsed;
      collapse.setAttribute('aria-expanded', String(!collapsed));
    };

    collapse.addEventListener('click', () => {
      setCollapsed(true);
      expand.focus();
    });

    expand.addEventListener('click', () => {
      setCollapsed(false);
      collapse.focus();
    });
  });
}

export function initDetailFlow(root = document) {
  root.querySelectorAll('[data-reading-tabs]').forEach(initTabs);
  initCommentToggles(root);
  initSubtitleHint(root);
  initReadingCollapse(root);
}
