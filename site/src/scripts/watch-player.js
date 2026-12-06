import { swapFunctions } from 'astro:transitions/client';
import { track } from './analytics.js';

const host = document.querySelector('[data-watch-player]');
const media = host.querySelector('[data-watch-player-media]');
const open = host.querySelector('[data-watch-player-open]');
const sessionKey = 'fewgood:miniplayer:v1';
export const mobileWatch = matchMedia('(max-width: 767px)');
const observing = new ResizeObserver(positionPlayer);
let playback;
let stage;
let apiPromise;
let restorePending = true;

// Keep the mobile iframe attached to the same body so navigation can minimize
// it without reloading playback. The desktop iframe belongs to the outgoing page.
document.addEventListener('astro:before-swap', event => {
  const next = event.newDocument;
  savePlayback();
  if (!mobileWatch.matches || !next.querySelector('[data-watch-player]')) stopPlayback();
  if (!next.querySelector('[data-watch-player]')) return;
  event.swap = () => {
    swapFunctions.deselectScripts(next);
    swapFunctions.swapRootAttributes(next);
    for (const node of document.head.querySelectorAll('[data-astro-transition-persist]')) {
      if (!node.matches('[data-watch-runtime]')) continue;
      next.head.append(node.cloneNode(false));
    }
    swapFunctions.swapHeadElements(next);
    const body = document.body;
    for (const attr of [...body.attributes]) body.removeAttribute(attr.name);
    for (const attr of next.body.attributes) body.setAttribute(attr.name, attr.value);
    next.querySelector('[data-watch-player]').remove();
    const pwa = body.querySelector('[data-pwa-install]');
    if (pwa) next.querySelector('[data-pwa-install]')?.replaceWith(pwa);
    for (const node of [...body.childNodes]) {
      if (node !== host && !node.matches?.('[data-share-modal-root]')) node.remove();
    }
    body.append(...next.body.childNodes);
  };
});

function positionPlayer() {
  if (!mobileWatch.matches || host.hidden) return;
  if (host.hasAttribute('data-mini')) {
    host.style.setProperty('--mini-scale', String(host.getBoundingClientRect().width / 384));
    return;
  }
  if (!stage?.isConnected || !stage.getClientRects().length) return;
  const rect = stage.getBoundingClientRect();
  host.style.setProperty('--player-top', `${rect.top}px`);
  host.style.setProperty('--player-left', `${rect.left}px`);
  host.style.setProperty('--player-width', `${rect.width}px`);
  host.style.setProperty('--player-height', `${rect.height}px`);
}

function stopPlayback() {
  const previous = playback;
  playback = undefined;
  if (previous?.mobile) clearSavedPlayback();
  previous?.player?.destroy?.();
  previous?.frame.remove();
  stage?.removeAttribute('data-playing');
  host.hidden = true;
  host.removeAttribute('data-mini');
  host.removeAttribute('data-native-controls');
}

function clearSavedPlayback() {
  try { sessionStorage.removeItem(sessionKey); } catch {}
}

function savePlayback() {
  if (!playback?.mobile || playback.ended) return;
  if (playback.started) {
    const time = playback.player?.getCurrentTime?.();
    if (Number.isFinite(time) && time >= 0) playback.currentTime = time;
  }
  const { id, title, href, currentTime } = playback;
  try { sessionStorage.setItem(sessionKey, JSON.stringify({ id, title, href, currentTime })); } catch {}
}

function restorePlayback() {
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem(sessionKey));
    if (!saved) return;
    const { id, title, href, currentTime } = saved;
    const base = document.documentElement.dataset.base || '';
    const url = new URL(href, location.origin);
    if (!id || typeof id !== 'string' || typeof title !== 'string' ||
        url.origin !== location.origin || url.pathname.replace(/\/$/, '') !== `${base}/v/${encodeURIComponent(id)}` ||
        !Number.isFinite(currentTime) || currentTime < 0) {
      clearSavedPlayback();
      return;
    }
  } catch {
    clearSavedPlayback();
    return;
  }
  const { id, title, currentTime, href } = saved;
  startPlayback(id, title, Math.floor(currentTime), href, true);
}

function renderPlayer() {
  const nextStage = document.querySelector('.detail:not([hidden]) [data-watch-stage]');
  if (stage !== nextStage) {
    observing.disconnect();
    stage?.removeAttribute('data-playing');
    stage = nextStage;
  }
  if (stage && mobileWatch.matches) observing.observe(stage);
  const expanded = playback && stage?.dataset.videoId === playback.id;
  if (playback?.ended && !expanded) stopPlayback();
  const floating = Boolean(playback?.mobile && mobileWatch.matches);
  const mini = floating && !expanded;
  const nativeControls = mini && playback.nativeControls;
  stage?.toggleAttribute('data-playing', Boolean(expanded));
  host.hidden = !floating;
  host.toggleAttribute('data-mini', mini);
  host.toggleAttribute('data-native-controls', Boolean(nativeControls));
  media.inert = mini && !nativeControls;
  if (!floating) return;
  if (expanded) playback.href = location.href;
  else open.href = playback.href;
  positionPlayer();
  savePlayback();
}

function playerApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!apiPromise) {
    apiPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.dataset.watchRuntime = '';
      script.dataset.astroTransitionPersist = 'youtube-api';
      window.onYouTubeIframeAPIReady = () => resolve(window.YT);
      script.addEventListener('error', reject, { once: true });
      document.head.append(script);
    }).catch(() => { apiPromise = undefined; });
  }
  return apiPromise;
}

export function playWatchVideo(id, title, start) {
  if (stage?.dataset.videoId !== id || !stage.isConnected) return false;
  if (playback?.id === id) {
    if (start === undefined) return false;
    if (playback.ready) {
      playback.player.seekTo(start, true);
      playback.player.playVideo();
      return true;
    }
  }
  startPlayback(id, title, start);
  return true;
}

function startPlayback(id, title, start, href = location.href, restored = false) {
  restorePending = false;
  stopPlayback();
  const frame = document.createElement('iframe');
  const params = new URLSearchParams({
    autoplay: '1', playsinline: '1', enablejsapi: '1', origin: location.origin,
    rel: '0', cc_load_policy: '1', cc_lang_pref: 'zh-Hans', hl: 'zh-CN',
  });
  if (start !== undefined) params.set('start', String(start));
  frame.src = `https://www.youtube.com/embed/${encodeURIComponent(id)}?${params}`;
  frame.title = title;
  frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
  frame.allowFullscreen = true;
  const current = { id, title, href, currentTime: start ?? 0, frame, mobile: mobileWatch.matches, nativeControls: restored };
  playback = current;
  (current.mobile ? media : stage).append(frame);
  renderPlayer();
  playerApi().then(YT => {
    if (!YT?.Player || playback !== current) return;
    current.player = new YT.Player(frame, {
      events: {
        onReady: () => { current.ready = true; },
        onAutoplayBlocked: () => {
          if (playback !== current) return;
          current.nativeControls = true;
          renderPlayer();
        },
        onStateChange: event => {
          if (playback !== current) return;
          if (event.data === 1) {
            current.started = true;
            current.ended = false;
            current.nativeControls = false;
            renderPlayer();
          }
          if (event.data === 0) {
            current.ended = true;
            if (current.mobile) clearSavedPlayback();
            if (host.hasAttribute('data-mini')) stopPlayback();
            track('player_ended', { video_id: id });
          }
        },
      },
    });
  });
}

export function syncWatchPlayer() {
  renderPlayer();
  if (!restorePending || !mobileWatch.matches) return;
  // Detail sections are initially hidden until watch-detail chooses the source.
  if (!stage && document.querySelector('.detail [data-watch-stage]')) return;
  restorePending = false;
  if (!playback) restorePlayback();
}

host.querySelector('[data-watch-player-close]').addEventListener('click', stopPlayback);
mobileWatch.addEventListener('change', () => {
  const previous = playback;
  const resume = previous && previous.mobile !== mobileWatch.matches && stage?.dataset.videoId === previous.id;
  const start = resume ? Math.floor(previous.player?.getCurrentTime?.() || 0) : undefined;
  if (previous && previous.mobile !== mobileWatch.matches) stopPlayback();
  observing.disconnect();
  syncWatchPlayer();
  if (resume) playWatchVideo(previous.id, previous.frame.title, start);
});
document.addEventListener('astro:page-load', syncWatchPlayer);
window.setInterval(savePlayback, 5000);
window.addEventListener('pagehide', savePlayback);
window.addEventListener('beforeunload', savePlayback);
window.addEventListener('scroll', positionPlayer, { passive: true });
window.addEventListener('resize', positionPlayer);
