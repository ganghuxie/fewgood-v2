import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { parseFragment } from '../site/node_modules/parse5/dist/index.js';
import { card } from '../site/src/lib/myspace-card.mjs';

function runScript(name, context) {
  const source = readFileSync(new URL(`../site/src/scripts/${name}.js`, import.meta.url), 'utf8');
  runInNewContext(source.replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, ''), context);
}

test('the watch-later button is outside the video link and handles clicks in capture', () => {
  const id = 'fixture-id';
  const article = parseFragment(card({ id, title: 'Fixture', channel: 'Channel' }, `/v/${id}/`)).childNodes[0];
  const [link, button] = article.childNodes;
  assert.equal(link.nodeName, 'a');
  assert.equal(button.nodeName, 'button');
  assert.ok(button.attrs.some(({ name }) => name === 'data-watch-later'));

  const queue = [];
  const attributes = {};
  const action = { dataset: { id, title: 'Fixture' }, setAttribute(name, value) { attributes[name] = value; } };
  let handler;
  runScript('search-watch-later', {
    KEYS: { watchLater: 'queue' },
    has: (key, videoId) => queue.some(item => item.key === key && item.id === videoId),
    toggleVideo: (key, snapshot) => queue.push({ key, ...snapshot }),
    Element: class {},
    MutationObserver: class { observe() {} },
    document: {
      addEventListener(name, callback, options) {
        if (name !== 'click') return;
        assert.equal(options.capture, true);
        handler = callback;
      },
      createElement: () => ({ dataset: {} }),
      head: { append() {} },
    },
  });
  const navigate = clicked => {
    let stopped = false;
    let prevented = false;
    handler({
      target: { closest: () => clicked === button ? action : null },
      preventDefault() { prevented = true; },
      stopPropagation() { stopped = true; },
    });
    if (clicked === button) assert.ok(prevented && stopped);
    return !prevented && !stopped && clicked.nodeName === 'a';
  };
  assert.equal(navigate(button), false);
  assert.equal(navigate(button), false);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].id, id);
  assert.equal(attributes['aria-pressed'], 'true');
  assert.equal(navigate(link), true);
});

const storageKey = 'fewgood:miniplayer:v1';
const detailUrl = 'http://localhost/v/fixture-id/?from=tutorials';

class PlayerElement extends EventTarget {
  attributes = new Set();
  dataset = {};
  style = { setProperty() {} };
  isConnected = true;
  append(frame) { this.frame = frame; }
  removeAttribute(name) { this.attributes.delete(name); }
  hasAttribute(name) { return this.attributes.has(name); }
  toggleAttribute(name, enabled) {
    if (enabled) this.attributes.add(name);
    else this.removeAttribute(name);
  }
  getBoundingClientRect() { return { width: 200, height: 112, left: 10, top: 10 }; }
  getClientRects() { return [this.getBoundingClientRect()]; }
}

function mountPlayer(storage, { detail = false, mobile = true } = {}) {
  const host = new PlayerElement();
  const media = new PlayerElement();
  const open = new PlayerElement();
  const close = new PlayerElement();
  const stage = detail ? new PlayerElement() : null;
  if (stage) stage.dataset.videoId = 'fixture-id';
  const document = new EventTarget();
  const window = new EventTarget();
  let events;
  let time = 0;
  let tick;
  host.querySelector = selector => ({ '[data-watch-player-media]': media, '[data-watch-player-open]': open, '[data-watch-player-close]': close })[selector];
  document.querySelector = selector => selector === '[data-watch-player]' ? host : stage;
  document.documentElement = { dataset: {} };
  document.createElement = () => ({ remove() { delete media.frame; } });
  window.setInterval = callback => { tick = callback; };
  window.YT = { Player: class {
    constructor(frame, options) { events = options.events; }
    getCurrentTime() { return time; }
  } };
  runScript('watch-player', {
    document, window, URL, URLSearchParams,
    location: new URL(detail ? detailUrl : 'http://localhost/'),
    sessionStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
    matchMedia: () => Object.assign(new EventTarget(), { matches: mobile }),
    ResizeObserver: class { observe() {} disconnect() {} },
    swapFunctions: {},
    track() {},
  });
  document.dispatchEvent(new Event('astro:page-load'));
  return { host, media, open, close, stage, window, tick, setTime(value) { time = value; }, get events() { return events; } };
}

test('mobile list reload restores position, exposes native controls and clears on close', () => {
  const storage = new Map([[storageKey, JSON.stringify({ id: 'fixture-id', title: 'Fixture', href: detailUrl, currentTime: 73.25 })]]);
  const { host, media, open, close, window, tick } = mountPlayer(storage);
  assert.equal(host.hidden, false);
  assert.equal(host.hasAttribute('data-mini'), true);
  assert.equal(host.hasAttribute('data-native-controls'), true);
  assert.equal(media.inert, false);
  assert.equal(open.href, detailUrl);
  const params = new URL(media.frame.src).searchParams;
  assert.equal(params.get('start'), '73');
  assert.equal(params.get('autoplay'), '1');
  assert.equal(params.has('mute'), false);
  close.dispatchEvent(new Event('click'));
  window.dispatchEvent(new Event('pagehide'));
  tick();
  assert.equal(storage.has(storageKey), false);
  assert.equal(mountPlayer(storage).host.hidden, true);
});

test('progress is saved on pagehide, detail reload expands, and mini playback ending clears storage', async () => {
  const storage = new Map([[storageKey, JSON.stringify({ id: 'fixture-id', title: 'Fixture', href: detailUrl, currentTime: 21 })]]);
  const list = mountPlayer(storage);
  await Promise.resolve();
  list.events.onReady();
  list.setTime(39.75);
  list.events.onStateChange({ data: 1 });
  assert.equal(list.media.inert, true);
  list.events.onAutoplayBlocked();
  assert.equal(list.media.inert, false);
  list.setTime(42.5);
  list.window.dispatchEvent(new Event('pagehide'));
  assert.equal(JSON.parse(storage.get(storageKey)).currentTime, 42.5);
  const detail = mountPlayer(storage, { detail: true });
  assert.equal(detail.stage.hasAttribute('data-playing'), true);
  assert.equal(detail.host.hasAttribute('data-mini'), false);
  assert.equal(new URL(detail.media.frame.src).searchParams.get('start'), '42');
  assert.equal(mountPlayer(storage, { mobile: false }).host.hidden, true);
  list.events.onStateChange({ data: 0 });
  assert.equal(storage.has(storageKey), false);
  assert.equal(list.host.hidden, true);
});
