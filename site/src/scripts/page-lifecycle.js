// Astro loads each bundled module once, even when its page is revisited.
export function onPage(mount) {
  let scope;
  document.addEventListener('astro:page-load', () => {
    if (scope && !scope.signal.aborted) return;
    scope = new AbortController();
    document.addEventListener('astro:before-swap', () => scope.abort(), { once: true });
    mount(scope.signal);
  });
}
