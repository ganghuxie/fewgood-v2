export function accountProfile(account) {
  if (!account) return { signedIn: false, name: '', email: '', initial: '', avatarSrc: '' };
  const metadata = account.user_metadata || {};
  const provider = account.app_metadata?.provider;
  const identities = Array.isArray(account.identities) ? account.identities : [];
  const preferred = identities.find(identity => identity.provider === provider) ||
    identities.find(identity => identity.provider === 'google');
  const profiles = [preferred?.identity_data, metadata, ...identities.map(identity => identity.identity_data)];
  const values = profiles.flatMap(profile => [profile?.picture, profile?.avatar_url]);
  const avatarSrc = values.find(value => typeof value === 'string' && /^https?:\/\//i.test(value.trim()))?.trim() || '';
  const email = account.email || '';
  const name = [metadata.full_name, metadata.name, preferred?.identity_data?.full_name, preferred?.identity_data?.name]
    .find(value => typeof value === 'string' && value.trim() && !value.includes('@'))?.trim() || email.split('@')[0] || '已登录用户';
  return { signedIn: true, name, email, initial: [...name][0]?.toUpperCase() || '?', avatarSrc };
}
