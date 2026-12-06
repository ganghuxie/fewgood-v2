import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

function loadAuthSessionHelpers() {
  const source = readFileSync(new URL('../site/src/scripts/auth-session.js', import.meta.url), 'utf8');
  const context = {
    accountProfile: () => ({ signedIn: false, name: '', email: '', initial: '', avatarSrc: '' }),
    identify: () => {},
    reset: () => {},
    getSupabase: () => null,
    supabaseEnabled: false,
    startSync: () => {},
    window: {},
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    document: { dispatchEvent() {} },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
    console,
  };
  runInNewContext(source.replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, ''), context);
  return context;
}

test('friendlyAuthError guides login instead of password reset when email is already registered', () => {
  const { friendlyAuthError } = loadAuthSessionHelpers();
  const registeredMsg = friendlyAuthError({ message: 'User already registered' });
  assert.equal(registeredMsg, '该邮箱已注册，请直接点击「登录」');
  assert.ok(!registeredMsg.includes('忘记密码'));

  const invalidMsg = friendlyAuthError({ message: 'Invalid login credentials' });
  assert.ok(invalidMsg.includes('邮箱或密码有误'));
  assert.ok(!invalidMsg.includes('忘记密码'));

  assert.equal(friendlyAuthError({ message: 'Email not confirmed' }), '请先去邮箱点击确认链接后再登录');
  assert.equal(friendlyAuthError({ message: 'Password should be at least 6 characters' }), '密码至少需要 6 位');
  assert.equal(friendlyAuthError({ message: 'TypeError: Failed to fetch' }), '网络连接失败，请检查网络后重试');
});

test('me.astro and AuthMenu.astro submit login on Enter and sync session via auth-session.js', () => {
  const me = readFileSync(new URL('../site/src/pages/me.astro', import.meta.url), 'utf8');
  const auth = readFileSync(new URL('../site/src/components/AuthMenu.astro', import.meta.url), 'utf8');

  for (const source of [me, auth]) {
    assert.ok(source.includes('type="button" data-auth-action="signup"'));
    assert.ok(source.includes('type="submit" data-auth-action="login"'));
    assert.ok(!source.includes('type="submit" data-auth-action="signup"'));
    assert.ok(source.includes('novalidate'));
  }
  assert.ok(me.includes('initAuthSession'));
  assert.ok(me.includes('publishAuthSession'));
});

test('detail snapshot stores Chinese titles and watch-later uses filled clock icon', () => {
  const detail = readFileSync(new URL('../site/src/pages/v/[id].astro', import.meta.url), 'utf8');
  assert.ok(detail.includes('const snapshot = (section, video) =>'));
  assert.ok(detail.includes('data-video-json={JSON.stringify(snapshot(section, video))}'));

  const watchLaterSource = readFileSync(new URL('../site/src/scripts/search-watch-later.js', import.meta.url), 'utf8');
  assert.ok(!watchLaterSource.includes('m5 12 4 4L19 6'));
  assert.ok(watchLaterSource.includes('fill="currentColor"'));
});
