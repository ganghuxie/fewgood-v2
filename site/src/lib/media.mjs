import mediaManifest from '../data/media_manifest.json';

export function withBase(path, basePrefix = '') {
  const raw = String(path || '').trim();
  if (!raw) return '';
  const normalizedBase = String(basePrefix || '').replace(/\/$/, '');
  if (!normalizedBase || !raw.startsWith('/')) return raw;
  return raw.startsWith(`${normalizedBase}/`) ? raw : `${normalizedBase}${raw}`;
}

export function localThumbFor(videoId, basePrefix = '') {
  if (!videoId) return '';
  return withBase(mediaManifest?.thumbs?.[videoId] || '', basePrefix);
}

export function localAvatarFor(channelId, basePrefix = '') {
  if (!channelId) return '';
  return withBase(mediaManifest?.avatars?.[channelId] || '', basePrefix);
}

export function withLocalMedia(video, basePrefix = '') {
  if (!video || typeof video !== 'object') return video;
  const localThumb = localThumbFor(video.id, basePrefix) || withBase(video.local_thumb || '', basePrefix);
  return localThumb ? { ...video, local_thumb: localThumb } : video;
}

export function withLocalChannel(channel, basePrefix = '') {
  if (!channel || typeof channel !== 'object') return channel;
  const localThumbnail = localAvatarFor(channel.id, basePrefix) || withBase(channel.local_thumbnail || '', basePrefix);
  return localThumbnail ? { ...channel, local_thumbnail: localThumbnail } : channel;
}
