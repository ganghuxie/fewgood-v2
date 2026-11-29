const DISMISSED_KEY = 'fewgood-pwa-install-dismissed';
const promptBar = document.querySelector('[data-pwa-install]');
const androidButton = document.querySelector('[data-pwa-install-action]');
const closeButton = document.querySelector('[data-pwa-install-close]');
const guide = document.querySelector('[data-pwa-install-guide]');
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// Keep standalone mobile browsers such as MQQBrowser and HuaweiBrowser out of this list.
const isInApp = /MicroMessenger|QQ\/|Weibo|; wv\)|\bGSA\/|Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent);

let deferredPrompt;
const dismissed = () => {
  try { return localStorage.getItem(DISMISSED_KEY) === '1'; } catch { return false; }
};
const hide = () => { if (promptBar) promptBar.hidden = true; };
const dismiss = () => {
  try { localStorage.setItem(DISMISSED_KEY, '1'); } catch {}
  hide();
};
const manualMode = () => isInApp ? 'inapp' : isIOS ? 'ios' : 'manual';
const guideText = () => isInApp
  ? '请先点右上角 …，用系统浏览器打开；再从浏览器菜单选择“添加到桌面”。'
  : isIOS
    ? '请点 Safari 底部分享按钮，再选择“添加到主屏幕”。'
    : '请从浏览器菜单选择“安装应用”或“添加到桌面”。';
const show = (mode, { force = false, expandGuide = false } = {}) => {
  if (!promptBar || isStandalone() || (!force && dismissed())) return;
  if (mode) promptBar.dataset.pwaMode = mode;
  else delete promptBar.dataset.pwaMode;
  promptBar.hidden = false;
  if (guide) { guide.hidden = !expandGuide; if (expandGuide) guide.textContent = guideText(); }
};

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const swUrl = `${import.meta.env.BASE_URL}sw.js`.replace(/\/\/+/g, '/');
    navigator.serviceWorker.register(swUrl).catch(() => {});
  }, { once: true });
}

if (closeButton) closeButton.addEventListener('click', dismiss);
if (androidButton) androidButton.addEventListener('click', async () => {
  if (!deferredPrompt) { show(manualMode(), { force: true, expandGuide: true }); return; }
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  dismiss();
});

document.addEventListener('fewgood:pwa-reopen', () => {
  if (deferredPrompt) show(undefined, { force: true, expandGuide: false });
  else show(manualMode(), { force: true, expandGuide: true });
  promptBar?.scrollIntoView?.({ block: 'nearest' });
});

if (!isStandalone() && !dismissed()) {
  if (isIOS || isInApp) show(manualMode());
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event;
    show();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    hide();
  });
}
