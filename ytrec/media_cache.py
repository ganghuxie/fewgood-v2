"""Mirror video thumbnails and channel avatars locally for fast, reliable same-origin delivery."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import threading

import requests

from .thumbnails import PLACEHOLDER_MAX_WIDTH, jpeg_dimensions, thumbnail_url

DEFAULT_DATA_ROOT = Path('site/src/data')
DEFAULT_MEDIA_ROOT = Path('site/public/media')
DEFAULT_MANIFEST_PATH = Path('site/src/data/media_manifest.json')
DEFAULT_PUBLIC_MANIFEST_PATH = Path('site/public/media-manifest.json')
VISIBLE_FEEDS = ('picks', 'ai', 'podcast', 'videos', 'editorial', 'music', 'trending', 'catalog', 'tutorials')

_VIDEO_ID_RE = re.compile(r'^[A-Za-z0-9_-]{11}$')
_CHANNEL_ID_RE = re.compile(r'^[A-Za-z0-9_-]+$')
_AVATAR_SIZE_RE = re.compile(r'=s\d+')
_USER_AGENT = (
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) '
    'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
)


def _load_json(path, default):
    try:
        return json.loads(Path(path).read_text(encoding='utf-8'))
    except (OSError, json.JSONDecodeError, TypeError):
        return default


def _write_json(path, payload):
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def _is_valid_image(payload, *, min_thumb_width=0):
    """Return True if bytes look like a real JPEG/PNG/WebP/GIF image."""
    if not isinstance(payload, (bytes, bytearray)) or len(payload) < 200:
        return False
    raw = bytes(payload)
    is_jpeg = raw.startswith(b'\xff\xd8')
    is_png = raw.startswith(b'\x89PNG\r\n\x1a\n')
    is_webp = len(raw) >= 12 and raw[:4] == b'RIFF' and raw[8:12] == b'WEBP'
    is_gif = raw.startswith(b'GIF8')
    if not (is_jpeg or is_png or is_webp or is_gif):
        return False
    if min_thumb_width > 0 and is_jpeg:
        dimensions = jpeg_dimensions(raw)
        if dimensions is not None and dimensions[0] <= min_thumb_width:
            return False
    return True


def collect_video_ids(data_root=DEFAULT_DATA_ROOT, scope='visible', topic_top_n=8):
    """Collect sorted unique 11-char video IDs from visible feeds, topics, and optionally hn_pool."""
    root = Path(data_root)
    ids = set()

    def _add_videos(items):
        for item in items or []:
            if not isinstance(item, dict):
                continue
            vid = str(item.get('id') or '').strip()
            if _VIDEO_ID_RE.fullmatch(vid):
                ids.add(vid)

    for name in VISIBLE_FEEDS:
        payload = _load_json(root / f'{name}.json', None)
        if isinstance(payload, list):
            _add_videos(payload)
        elif isinstance(payload, dict):
            _add_videos(payload.get('videos'))

    topics_payload = _load_json(root / 'topics.json', {})
    if isinstance(topics_payload, dict):
        for topic in topics_payload.get('topics') or []:
            if not isinstance(topic, dict):
                continue
            for raw_id in (topic.get('video_ids') or [])[: max(0, int(topic_top_n))]:
                vid = str(raw_id or '').strip()
                if _VIDEO_ID_RE.fullmatch(vid):
                    ids.add(vid)

    myspace_payload = _load_json(root / 'myspace_feed.json', {})
    if isinstance(myspace_payload, dict):
        if scope == 'all':
            _add_videos(myspace_payload.get('videos'))
        else:
            for raw_ids in (myspace_payload.get('topics') or {}).values():
                for raw_id in (raw_ids or [])[: max(0, int(topic_top_n))]:
                    vid = str(raw_id or '').strip()
                    if _VIDEO_ID_RE.fullmatch(vid):
                        ids.add(vid)

    if scope == 'all':
        pool_payload = _load_json(root / 'hn_pool.json', {})
        if isinstance(pool_payload, dict):
            _add_videos(pool_payload.get('videos'))

    return sorted(ids)


def collect_channel_avatars(data_root=DEFAULT_DATA_ROOT):
    """Collect ``{channel_id: normalized_avatar_url}`` from ``channels.json``."""
    root = Path(data_root)
    payload = _load_json(root / 'channels.json', {})
    channels = payload.get('channels') if isinstance(payload, dict) else []
    avatars = {}
    for channel in channels or []:
        if not isinstance(channel, dict):
            continue
        cid = str(channel.get('id') or '').strip()
        url = str(channel.get('thumbnail') or '').strip()
        if not cid or not url or not _CHANNEL_ID_RE.fullmatch(cid):
            continue
        avatars[cid] = _AVATAR_SIZE_RE.sub('=s160', url)
    return avatars


def _atomic_write(dest_path, content):
    dest = Path(dest_path)
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_name(f'.{dest.name}.tmp')
    tmp.write_bytes(content)
    tmp.replace(dest)


def _download_thumb(video_id, dest_path, *, session, timeout=10):
    """Download ``hqdefault.jpg`` (falling back to ``mqdefault.jpg``) if valid."""
    for kind in ('hqdefault', 'mqdefault'):
        url = thumbnail_url(video_id, kind)
        try:
            response = session.get(url, timeout=timeout)
        except Exception:
            continue
        if getattr(response, 'status_code', None) != 200:
            continue
        content = getattr(response, 'content', b'') or b''
        if _is_valid_image(content, min_thumb_width=PLACEHOLDER_MAX_WIDTH):
            _atomic_write(dest_path, content)
            return True
    return False


def _download_avatar(channel_id, url, dest_path, *, session, timeout=10):
    """Download a channel avatar image if valid."""
    del channel_id
    try:
        response = session.get(url, timeout=timeout)
    except Exception:
        return False
    if getattr(response, 'status_code', None) != 200:
        return False
    content = getattr(response, 'content', b'') or b''
    if _is_valid_image(content):
        _atomic_write(dest_path, content)
        return True
    return False


def _existing_valid(path, *, min_thumb_width=0):
    try:
        if not path.is_file():
            return False
        return _is_valid_image(path.read_bytes(), min_thumb_width=min_thumb_width)
    except OSError:
        return False


def cache_media_assets(
    data_root=DEFAULT_DATA_ROOT,
    media_root=DEFAULT_MEDIA_ROOT,
    manifest_path=DEFAULT_MANIFEST_PATH,
    public_manifest_path=DEFAULT_PUBLIC_MANIFEST_PATH,
    scope='visible',
    force=False,
    workers=12,
    timeout=10,
    session=None,
):
    """Download missing thumbnails and channel avatars into ``media_root`` and write manifests."""
    data_root = Path(data_root)
    media_root = Path(media_root)
    thumbs_dir = media_root / 'thumbs'
    avatars_dir = media_root / 'avatars'
    thumbs_dir.mkdir(parents=True, exist_ok=True)
    avatars_dir.mkdir(parents=True, exist_ok=True)

    video_ids = collect_video_ids(data_root, scope=scope)
    avatars = collect_channel_avatars(data_root)

    thumbs_cached = thumbs_downloaded = thumbs_failed = 0
    avatars_cached = avatars_downloaded = avatars_failed = 0

    thumb_tasks = []
    for vid in video_ids:
        dest = thumbs_dir / f'{vid}.jpg'
        if not force and _existing_valid(dest, min_thumb_width=PLACEHOLDER_MAX_WIDTH):
            thumbs_cached += 1
        else:
            thumb_tasks.append((vid, dest))

    avatar_tasks = []
    for cid, url in avatars.items():
        dest = avatars_dir / f'{cid}.jpg'
        if not force and _existing_valid(dest):
            avatars_cached += 1
        else:
            avatar_tasks.append((cid, url, dest))

    thread_local = threading.local()

    def _get_session():
        if session is not None:
            return session
        client = getattr(thread_local, 'session', None)
        if client is None:
            client = requests.Session()
            client.headers.update({'User-Agent': _USER_AGENT})
            thread_local.session = client
        return client

    if thumb_tasks or avatar_tasks:
        max_workers = 1 if session is not None else max(1, int(workers or 1))
        if max_workers == 1:
            client = _get_session()
            for vid, dest in thumb_tasks:
                if _download_thumb(vid, dest, session=client, timeout=timeout):
                    thumbs_downloaded += 1
                else:
                    thumbs_failed += 1
            for cid, url, dest in avatar_tasks:
                if _download_avatar(cid, url, dest, session=client, timeout=timeout):
                    avatars_downloaded += 1
                else:
                    avatars_failed += 1
        else:
            def _run_thumb(vid, dest):
                return _download_thumb(vid, dest, session=_get_session(), timeout=timeout)

            def _run_avatar(cid, url, dest):
                return _download_avatar(cid, url, dest, session=_get_session(), timeout=timeout)

            with ThreadPoolExecutor(max_workers=max_workers) as pool:
                futures = {}
                for vid, dest in thumb_tasks:
                    fut = pool.submit(_run_thumb, vid, dest)
                    futures[fut] = 'thumb'
                for cid, url, dest in avatar_tasks:
                    fut = pool.submit(_run_avatar, cid, url, dest)
                    futures[fut] = 'avatar'
                for fut in as_completed(futures):
                    kind = futures[fut]
                    ok = False
                    try:
                        ok = bool(fut.result())
                    except Exception:
                        ok = False
                    if kind == 'thumb':
                        if ok:
                            thumbs_downloaded += 1
                        else:
                            thumbs_failed += 1
                    else:
                        if ok:
                            avatars_downloaded += 1
                        else:
                            avatars_failed += 1

    thumb_manifest = {}
    for path in sorted(thumbs_dir.glob('*.jpg')):
        vid = path.stem
        if _VIDEO_ID_RE.fullmatch(vid) and _existing_valid(path, min_thumb_width=PLACEHOLDER_MAX_WIDTH):
            thumb_manifest[vid] = f'/media/thumbs/{vid}.jpg'

    avatar_manifest = {}
    for path in sorted(avatars_dir.glob('*.jpg')):
        cid = path.stem
        if _CHANNEL_ID_RE.fullmatch(cid) and _existing_valid(path):
            avatar_manifest[cid] = f'/media/avatars/{cid}.jpg'

    manifest = {
        'generated_at': datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z'),
        'thumbs': thumb_manifest,
        'avatars': avatar_manifest,
    }
    if manifest_path is not None:
        _write_json(manifest_path, manifest)
    if public_manifest_path is not None:
        _write_json(public_manifest_path, manifest)

    return {
        'thumbs_total': len(video_ids),
        'thumbs_cached': thumbs_cached,
        'thumbs_downloaded': thumbs_downloaded,
        'thumbs_failed': thumbs_failed,
        'avatars_total': len(avatars),
        'avatars_cached': avatars_cached,
        'avatars_downloaded': avatars_downloaded,
        'avatars_failed': avatars_failed,
    }
