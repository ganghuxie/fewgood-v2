import { accountProfile } from '../lib/account-profile.mjs';
import { identify, reset } from './analytics.js';
import { getSupabase, supabaseEnabled } from './supabase.js';
import { startSync } from './sync.js';

export const AUTH_AVATAR_CACHE_KEY = 'fewgood:authAvatarCache';

let syncStarted = false;

export function ensureSyncStarted() {
  if (!supabaseEnabled || syncStarted) return;
  try {
    startSync();
    syncStarted = true;
  } catch (error) {
    console.warn('Auth sync failed to start', error);
  }
}

export function readCachedAuth() {
  try {
    const cached = JSON.parse(localStorage.getItem(AUTH_AVATAR_CACHE_KEY) || 'null');
    return cached?.signedIn ? cached : null;
  } catch {
    return null;
  }
}

export function friendlyAuthError(error) {
  const original = String(error?.message || '').trim();
  const text = original.toLowerCase();
  if (text.includes('user already registered') || text.includes('already been registered')) {
    return '该邮箱已注册，请直接点击「登录」';
  }
  if (text.includes('invalid login credentials')) {
    return '邮箱或密码有误；如曾用 Google 登录，请点击下方 Google 登录';
  }
  if (text.includes('email not confirmed')) {
    return '请先去邮箱点击确认链接后再登录';
  }
  if (text.includes('password') && (text.includes('6') || text.includes('short') || text.includes('weak'))) {
    return '密码至少需要 6 位';
  }
  if (text.includes('email') && (text.includes('invalid') || text.includes('valid'))) {
    return '邮箱格式不正确';
  }
  if (text.includes('rate limit') || text.includes('too many')) {
    return '操作太频繁，请稍后再试';
  }
  if (text.includes('failed to fetch') || text.includes('network') || text.includes('fetch')) {
    return '网络连接失败，请检查网络后重试';
  }
  return original || '操作失败，请稍后重试';
}

export function publishAuthSession(session) {
  const profile = accountProfile(session?.user);
  window.__fewgoodAuthState = profile;
  try {
    if (profile.signedIn) {
      localStorage.setItem(AUTH_AVATAR_CACHE_KEY, JSON.stringify({
        signedIn: true,
        name: profile.name,
        initial: profile.initial,
        avatarSrc: profile.avatarSrc,
      }));
    } else {
      localStorage.removeItem(AUTH_AVATAR_CACHE_KEY);
    }
  } catch {}
  document.dispatchEvent(new CustomEvent('fewgood:auth-change', { detail: profile }));
  if (profile.signedIn && session?.user?.id) {
    identify(session.user.id);
    ensureSyncStarted();
  }
  return profile;
}

export function initAuthSession(signal, { onSession, onRecovery, onSignedIn, onSignedOut } = {}) {
  if (!supabaseEnabled) {
    publishAuthSession(null);
    onSession?.(null);
    return null;
  }
  const db = getSupabase();
  if (!db) {
    publishAuthSession(null);
    onSession?.(null);
    return null;
  }
  ensureSyncStarted();
  db.auth.getSession()
    .then(({ data }) => {
      if (signal?.aborted) return;
      publishAuthSession(data.session);
      onSession?.(data.session);
    })
    .catch(() => {
      if (signal?.aborted) return;
      publishAuthSession(null);
      onSession?.(null);
    });
  const { data: { subscription } } = db.auth.onAuthStateChange((event, session) => {
    if (signal?.aborted) return;
    publishAuthSession(session);
    if (event === 'PASSWORD_RECOVERY') onRecovery?.();
    if (event === 'SIGNED_IN' && session) onSignedIn?.(session);
    if (event === 'SIGNED_OUT') {
      reset();
      onSignedOut?.();
    }
  });
  signal?.addEventListener('abort', () => subscription.unsubscribe(), { once: true });
  return db;
}
