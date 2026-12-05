"""Curated 「工具教程」 feed.

How-to videos only, for Grok Bot, Meta Muse, Codex, and Claude Code.
Allowlisted official and confirmed-expert channels publish; everyone else
lands in ``pending`` for review. The approved seed stays in the feed while the
video is still public, embeddable, and on-product.

Quota: channel uploads come from the public RSS feed (0 units). ``search.list``
runs only when a tool has fewer than the configured number of current
tutorials, and never more than ``keyword_search_cap`` calls per refresh.
"""
from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import re

import yaml

from .core import (
    Client,
    iso_now,
    load_fresh_feed_records,
    published_at_dt,
    quota_line,
    video_record,
    write_feed_if_not_sharply_smaller,
    youtube_key,
    youtube_videos,
    YOUTUBE_API,
)
from .playability import playability_reason

UTC = timezone.utc
DEFAULT_CONFIG = 'config/tutorial_sources.yaml'
FEED_NAME = 'tutorials'
SOURCE_TYPE = {'official': '官方', 'expert': '大神'}
X_STATUS_RE = re.compile(r'https?://(?:www\.)?(?:x|twitter)\.com/[A-Za-z0-9_]+/status/\d+', re.I)
HOWTO_RE = re.compile(
    r'(tutorial|how[\s-]to|walk[\s-]?through|getting started|crash course|'
    r'step[\s-]by[\s-]step|best practices|\bguide\b|\b101\b|\b201\b|'
    r'for beginners|for developers|\bmastering\b|in one video|\bset[\s-]?up\b|'
    r'use cases?|\bbeginners?\b|\bworkshop\b|\bhow i\b|上手|教程|入门|实操)',
    re.I,
)
STRONG_HOWTO_RE = re.compile(
    r'(tutorial|how[\s-]to|walk[\s-]?through|getting started|crash course|'
    r'step[\s-]by[\s-]step|best practices|\bguide\b|\b101\b|\b201\b|'
    r'for beginners|for developers|\bmastering\b|\bworkshop\b|上手|教程|入门)',
    re.I,
)
HARD_EXCLUDE_RE = re.compile(
    r'(keynote|launch event|product launch|\bannouncing\b|news recap|weekly news|'
    r'news roundup|\broundup\b|everything announced|\bwe just shipped\b|'
    r'#\s*shorts\b)',
    re.I,
)
SOFT_EXCLUDE_RE = re.compile(
    r'(\bpodcast\b|\binterview\b|honest review|\bmy review\b|worth it\?)',
    re.I,
)
NEAR_DUP_STOP = {
    'the', 'a', 'an', 'to', 'of', 'and', 'for', 'with', 'in', 'on', 'how', 'use',
    'your', 'you', 'my', 'video', 'tutorial', 'guide', 'full', 'updated', 'new',
    'official', '2024', '2025', '2026', 'from', 'this', 'that', 'into', 'one',
}


def load_config(path=DEFAULT_CONFIG):
    payload = yaml.safe_load(Path(path).read_text(encoding='utf8')) or {}
    payload.setdefault('tools', [])
    payload.setdefault('seeds', [])
    payload.setdefault('pending_channels', [])
    payload.setdefault('freshness_days', 365)
    payload.setdefault('min_duration_seconds', 60)
    payload.setdefault('max_per_tool', 6)
    payload.setdefault('keyword_search_cap', 4)
    payload.setdefault('keyword_search_min_current', 2)
    payload.setdefault('pending_limit', 40)
    return payload


def _parse_day(value):
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace('Z', '+00:00'))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC)


def _blob(*parts):
    return ' '.join(str(part or '') for part in parts).lower()


def _title(video):
    return str(video.get('title') or '')


def channel_index(config):
    """Map channel id -> tool id -> channel row. Pending channels are separate."""
    by_tool = {}
    pending = {}
    for tool in config.get('tools') or []:
        tool_id = tool.get('id')
        if not tool_id:
            continue
        for channel in tool.get('channels') or []:
            channel_id = channel.get('youtube_channel_id')
            if not channel_id:
                continue
            by_tool.setdefault(channel_id, {})[tool_id] = {**channel, 'tool_id': tool_id}
    for channel in config.get('pending_channels') or []:
        channel_id = channel.get('youtube_channel_id')
        if channel_id:
            pending[channel_id] = channel
    return by_tool, pending


def tool_by_id(config):
    return {tool.get('id'): tool for tool in config.get('tools') or [] if tool.get('id')}


def seed_by_id(config):
    return {seed.get('id'): seed for seed in config.get('seeds') or [] if seed.get('id')}


def tool_match_score(tool_id, text):
    """Return a positive score, 0 for no match, or -1 for a wrong product."""
    if tool_id == 'grok-bot':
        if any(bad in text for bad in ('trading bot', 'crypto', 'memecoin', 'solana')):
            return -1
        if 'grok bot' in text or 'grokbot' in text:
            return 3
        return 0
    if tool_id == 'muse':
        if 'musescore' in text or 'muse spark' in text:
            return -1
        if 'meta muse' in text or 'muse.ai' in text or 'muse ai' in text:
            return 3
        if re.search(r'\bmuse\b', text) and any(token in text for token in ('meta', 'ai agent', 'personal assistant')):
            return 2
        return 0
    if tool_id == 'codex':
        if not re.search(r'\bcodex\b', text):
            return 0
        if 'trading bot' in text or 'crypto' in text:
            return -1
        return 2
    if tool_id == 'claude-code':
        if 'claude code' in text:
            return 3
        return 0
    return 0


def assign_tool(video, config, channels):
    """Pick the allowlisted tool this video is actually about."""
    channel_id = video.get('channel_id') or ''
    options = channels.get(channel_id) or {}
    if not options:
        return None, 'unknown_channel'
    text = _blob(video.get('title'), video.get('description'))
    best_id, best_score = None, 0
    wrong = False
    for tool_id in options:
        score = tool_match_score(tool_id, text)
        if score < 0:
            wrong = True
            continue
        if score > best_score:
            best_id, best_score = tool_id, score
    if best_id:
        return best_id, ''
    return None, 'wrong_product' if wrong else 'off_topic'


def is_short_video(video, *, min_duration=60, skip_duration=False):
    link = str(video.get('link') or video.get('url') or '')
    title = _title(video)
    if '/shorts/' in link or re.search(r'#\s*shorts\b', title, re.I):
        return True
    if skip_duration:
        return False
    try:
        duration = int(video.get('duration_seconds') or 0)
    except (TypeError, ValueError):
        duration = 0
    return duration < min_duration


def obsolete_reason(video, tool_id, tool_cfg, text):
    published = published_at_dt(video)
    obsolete_before = _parse_day((tool_cfg or {}).get('obsolete_before'))
    if obsolete_before and published and published < obsolete_before:
        return 'obsolete_era'
    if tool_id == 'codex':
        if 'codex model' in text and not any(token in text for token in ('cli', 'agent', 'desktop', 'ide', 'vscode')):
            return 'obsolete_model_explainer'
        early_cli = published and published < datetime(2025, 6, 1, tzinfo=UTC)
        if early_cli and 'codex cli' in text and 'getting started' not in text and 'tutorial' not in text:
            return 'obsolete_early_cli'
    return ''


def label_freshness(video, tool_cfg, config, now):
    published = published_at_dt(video)
    if published is None:
        return 'outdated'
    outdated_before = _parse_day((tool_cfg or {}).get('outdated_before'))
    if outdated_before and published < outdated_before:
        return 'outdated'
    window = timedelta(days=int(config.get('freshness_days') or 365))
    if published < now - window:
        return 'outdated'
    return 'current'


def _x_source(video, seed):
    for candidate in ((seed or {}).get('x_source'), video.get('x_source')):
        value = str(candidate or '').strip()
        if value.startswith('http'):
            return value
    match = X_STATUS_RE.search(_blob(video.get('description'), video.get('title')))
    return match.group(0) if match else ''


def screen_tutorial(video, config, *, now=None, channels=None, skip_duration=False):
    """Decide whether one video can enter the live tutorials feed.

    Returns ``(decision, record)`` where decision is ``keep``, ``pending``,
    or a drop reason. ``record`` is the labeled video when the decision is
    ``keep`` or ``pending``.
    """
    now = now or datetime.now(UTC)
    if now.tzinfo is None:
        now = now.replace(tzinfo=UTC)
    channels = channels if channels is not None else channel_index(config)[0]
    pending_channels = channel_index(config)[1]
    seeds = seed_by_id(config)
    tools = tool_by_id(config)
    min_duration = int(config.get('min_duration_seconds') or 60)
    video_id = str(video.get('id') or '')
    if not video_id:
        return 'missing', None
    if is_short_video(video, min_duration=min_duration, skip_duration=skip_duration):
        return 'short', None

    raw = video.get('raw')
    if isinstance(raw, dict):
        reason = playability_reason(raw)
        if reason:
            return reason, None
    if video.get('embeddable') is False:
        return 'not_embeddable', None
    privacy = str(video.get('privacy_status') or '')
    if privacy and privacy != 'public':
        return 'not_public', None

    channel_id = video.get('channel_id') or ''
    if channel_id and channel_id in pending_channels and video_id not in seeds:
        return 'pending', _pending_record(video, 'pending_channel')
    tool_id, assign_reason = assign_tool(video, config, channels)
    if assign_reason == 'unknown_channel':
        return 'pending', _pending_record(video, 'unknown_channel')
    if not tool_id:
        return assign_reason or 'off_topic', None

    tool_cfg = tools.get(tool_id) or {}
    text = _blob(video.get('title'), video.get('description'))
    title = _title(video)
    obsolete = obsolete_reason(video, tool_id, tool_cfg, text)
    if obsolete and video_id not in seeds:
        return obsolete, None
    if HARD_EXCLUDE_RE.search(title):
        return 'not_howto', None
    is_seed = video_id in seeds
    if not is_seed:
        if not HOWTO_RE.search(title):
            return 'not_howto', None
        if SOFT_EXCLUDE_RE.search(title) and not STRONG_HOWTO_RE.search(title):
            return 'not_howto', None

    channel_row = (channels.get(channel_id) or {}).get(tool_id) or {}
    seed = seeds.get(video_id) or {}
    role = channel_row.get('role') or ('official' if seed.get('source_type') == '官方' else 'expert')
    labeled = dict(video)
    labeled.pop('raw', None)
    labeled.update(
        tool=tool_id,
        tool_label=tool_cfg.get('label') or tool_id,
        source_type=SOURCE_TYPE.get(role, '大神'),
        source_weight=int(channel_row.get('weight') or (100 if role == 'official' else 60)),
        freshness=label_freshness(video, tool_cfg, config, now),
        x_source=_x_source(video, seed),
        x_author=str(seed.get('x_author') or video.get('x_author') or ''),
        region_note=str(tool_cfg.get('region_note') or ''),
        seed=is_seed,
    )
    if seed.get('title') and not labeled.get('title'):
        labeled['title'] = seed['title']
    if seed.get('channel') and not labeled.get('channel'):
        labeled['channel'] = seed['channel']
    return 'keep', labeled


def _pending_record(video, reason):
    return {
        'id': video.get('id'),
        'title': video.get('title') or '',
        'channel': video.get('channel') or '',
        'channel_id': video.get('channel_id') or '',
        'published_at': video.get('published_at') or '',
        'reason': reason,
    }


def _topic_tokens(title):
    words = re.sub(r'[^a-z0-9]+', ' ', str(title or '').lower()).split()
    return [word for word in words if word not in NEAR_DUP_STOP and len(word) > 1]


def near_duplicate(left, right):
    """Same channel and tool, and the titles are the same lesson."""
    if (left.get('channel_id') or '') != (right.get('channel_id') or ''):
        return False
    if (left.get('tool') or '') != (right.get('tool') or ''):
        return False
    if left.get('id') == right.get('id'):
        return False
    a, b = set(_topic_tokens(left.get('title'))), set(_topic_tokens(right.get('title')))
    if not a or not b:
        return False
    shared = len(a & b)
    union = len(a | b)
    shorter = min(len(a), len(b))
    jaccard = shared / union
    contain = shared / shorter
    return (shared >= 3 and contain >= 0.75) or jaccard >= 0.62


def _published_ts(video):
    published = published_at_dt(video)
    return published.timestamp() if published else 0


def dedupe_near(videos):
    """Drop near-duplicate lessons. Approved seeds are not dropped for each other."""
    ordered = sorted(videos, key=lambda video: (
        0 if video.get('seed') else 1,
        -_published_ts(video),
        -int(video.get('duration_seconds') or 0),
        str(video.get('id') or ''),
    ))
    kept = []
    for video in ordered:
        prior = next((item for item in kept if near_duplicate(item, video)), None)
        if prior is None or (video.get('seed') and prior.get('seed')):
            kept.append(video)
    return kept


def _rank_key(video, tool_order):
    freshness = 0 if video.get('freshness') == 'current' else 1
    return (
        tool_order.get(video.get('tool'), 99),
        freshness,
        -int(video.get('source_weight') or 0),
        -_published_ts(video),
        str(video.get('id') or ''),
    )


def curate_tutorials(videos, config, *, now=None):
    """Filter, label, de-duplicate, and cap a candidate list. No network."""
    now = now or datetime.now(UTC)
    if now.tzinfo is None:
        now = now.replace(tzinfo=UTC)
    channels, _pending = channel_index(config)
    dropped = Counter()
    pending = []
    kept = []
    seen = set()
    for video in videos:
        video_id = video.get('id')
        if not video_id or video_id in seen:
            continue
        seen.add(video_id)
        decision, record = screen_tutorial(video, config, now=now, channels=channels)
        if decision == 'keep' and record:
            kept.append(record)
        elif decision == 'pending' and record:
            pending.append(record)
        else:
            dropped[decision] += 1
    kept = dedupe_near(kept)
    pre_cap = len(kept)
    tool_order = {tool.get('id'): index for index, tool in enumerate(config.get('tools') or [])}
    max_per_tool = int(config.get('max_per_tool') or 6)
    by_tool = {}
    for video in kept:
        by_tool.setdefault(video.get('tool'), []).append(video)
    curated = []
    for tool_id, group in by_tool.items():
        ordered = sorted(group, key=lambda video: _rank_key(video, tool_order))
        seed_ids = {video.get('id') for video in ordered if video.get('seed')}
        chosen = set(seed_ids)
        if len(chosen) < max_per_tool:
            for video in ordered:
                if video.get('id') in chosen:
                    continue
                chosen.add(video.get('id'))
                if len(chosen) >= max_per_tool:
                    break
        curated.extend(video for video in ordered if video.get('id') in chosen)
        dropped['display_cap'] += len(ordered) - len(chosen)
    curated.sort(key=lambda video: _rank_key(video, tool_order))
    limit = int(config.get('pending_limit') or 40)
    return {
        'videos': curated,
        'pending': pending[:limit],
        'dropped': dict(dropped),
        'pre_cap_count': pre_cap,
    }


def seed_records(config):
    records = []
    for seed in config.get('seeds') or []:
        if not seed.get('id'):
            continue
        records.append({
            'id': seed['id'],
            'title': seed.get('title') or '',
            'description': seed.get('description') or seed.get('title') or '',
            'channel': seed.get('channel') or '',
            'channel_id': seed.get('channel_id') or '',
            'published_at': seed.get('published_at') or '',
            'duration_seconds': int(seed.get('duration_seconds') or 0),
            'view_count': int(seed.get('view_count') or 0),
            'x_source': seed.get('x_source') or '',
            'x_author': seed.get('x_author') or '',
            'thumb': f"https://i.ytimg.com/vi/{seed['id']}/hqdefault.jpg",
        })
    return records


def _public_video(video):
    """Drop pipeline-only fields the site does not need to render."""
    hidden = {'raw', 'link', 'url'}
    return {key: value for key, value in video.items() if key not in hidden}


def build_seed_payload(config, *, now=None):
    now = now or datetime.now(UTC)
    curated = curate_tutorials(seed_records(config), config, now=now)
    return _payload(config, curated, quota_units=0, now=now, channels_checked=0, searches=0)


def _payload(config, curated, *, quota_units, now, channels_checked, searches):
    videos = [_public_video(video) for video in curated['videos']]
    return {
        'generated_at': now.astimezone(UTC).replace(microsecond=0).isoformat().replace('+00:00', 'Z'),
        'channel': FEED_NAME,
        'label': config.get('label') or '工具教程',
        'window_days': int(config.get('freshness_days') or 365),
        'exclude_shorts_under_seconds': int(config.get('min_duration_seconds') or 60),
        'max_per_tool': int(config.get('max_per_tool') or 6),
        'quota_units_approx': quota_units,
        'channels_checked': channels_checked,
        'searches': searches,
        'seed_ids': [seed.get('id') for seed in config.get('seeds') or [] if seed.get('id')],
        'dropped': curated['dropped'],
        'pending': curated['pending'],
        'pre_cap_count': curated['pre_cap_count'],
        'final_count': len(videos),
        'videos': videos,
    }


def _zh_entry(seed, now):
    return {
        'title_zh': seed.get('title_zh') or '',
        'blurb_zh': seed.get('blurb_zh') or '',
        'highlights': [],
        'comments_zh': [],
        'has_transcript': False,
        'source_basis': 'tutorial_seed',
        'updated_at': now.astimezone(UTC).replace(microsecond=0).isoformat().replace('+00:00', 'Z'),
    }


def _usable_zh(entry):
    return isinstance(entry, dict) and str(entry.get('title_zh') or '').strip() and str(entry.get('blurb_zh') or '').strip()


def sync_seed_zh(config, *, paths=('site/src/data/zh.json', 'site/public/zh.json'), now=None):
    """Insert approved Chinese titles and blurbs without replacing usable copy."""
    now = now or datetime.now(UTC)
    written = []
    for path in paths:
        target = Path(path)
        if not target.exists():
            continue
        text = target.read_text(encoding='utf8')
        data = json.loads(text)
        videos = data.setdefault('videos', {})
        missing = []
        for seed in config.get('seeds') or []:
            video_id = seed.get('id')
            if not video_id or not seed.get('title_zh') or not seed.get('blurb_zh'):
                continue
            if _usable_zh(videos.get(video_id)):
                continue
            missing.append((video_id, _zh_entry(seed, now)))
        if not missing:
            continue
        needle = '\n  },\n  "stats":'
        index = text.rfind(needle)
        if index < 0:
            for video_id, entry in missing:
                videos[video_id] = entry
            target.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
        else:
            block = ''
            for video_id, entry in missing:
                body = json.dumps(entry, ensure_ascii=False, indent=2).replace('\n', '\n    ')
                block += ',\n    ' + json.dumps(video_id, ensure_ascii=False) + ': ' + body
            target.write_text(text[:index] + block + text[index:], encoding='utf8')
        written.append(str(target))
    return written


def _published_records(root):
    """Return every tutorial already written to the feed, fresh or stale."""
    path = Path(root) / f'{FEED_NAME}.json'
    try:
        payload = json.loads(path.read_text(encoding='utf8'))
    except (OSError, json.JSONDecodeError, TypeError):
        return []
    videos = payload.get('videos') if isinstance(payload, dict) else None
    return [dict(video) for video in videos or [] if isinstance(video, dict) and video.get('id')]


def _live_channels(config):
    seen = set()
    channels = []
    for tool in config.get('tools') or []:
        for channel in tool.get('channels') or []:
            channel_id = channel.get('youtube_channel_id')
            if not channel_id or channel_id in seen:
                continue
            seen.add(channel_id)
            channels.append(channel)
    return channels


def _preview_from_rss(entry, channel):
    return {
        'id': entry.get('id'),
        'title': entry.get('title') or '',
        'description': entry.get('description') or '',
        'channel': entry.get('channel') or channel.get('name') or '',
        'channel_id': channel.get('youtube_channel_id') or entry.get('channel_id') or '',
        'published_at': entry.get('published_at') or '',
        'link': entry.get('link') or '',
        'view_count': int(entry.get('view_count') or 0),
    }


def _record_from_raw(raw, fetched_at):
    record = video_record(raw)
    snippet = raw.get('snippet') or {}
    record['description'] = snippet.get('description') or ''
    record['_metadata_fetched_at'] = fetched_at
    thumbs = (snippet.get('thumbnails') or {})
    thumb = (thumbs.get('high') or thumbs.get('medium') or thumbs.get('default') or {}).get('url')
    if thumb:
        record['thumb'] = thumb
    record['raw'] = raw
    return record


def _search_items(client, key, query):
    response = client.get(
        YOUTUBE_API + 'search',
        dict(part='snippet', type='video', q=query, maxResults=5, order='date', key=key),
        youtube=True,
    )
    found = []
    for item in response.get('items') or []:
        video_id = (item.get('id') or {}).get('videoId')
        snippet = item.get('snippet') or {}
        if not video_id:
            continue
        found.append({
            'id': video_id,
            'title': snippet.get('title') or '',
            'description': snippet.get('description') or '',
            'channel': snippet.get('channelTitle') or '',
            'channel_id': snippet.get('channelId') or '',
            'published_at': snippet.get('publishedAt') or '',
        })
    return found


def tutorials_feed(config_path=DEFAULT_CONFIG, client=None, output='site/src/data', quota_limit=8000,
                   *, seed_only=False, rss_fetcher=None, now=None, sync_zh=True):
    """Refresh ``tutorials.json``. Without a key, call ``seed_only=True``."""
    config = load_config(config_path)
    now = now or datetime.now(UTC)
    if now.tzinfo is None:
        now = now.replace(tzinfo=UTC)
    if seed_only:
        payload = build_seed_payload(config, now=now)
        payload = write_feed_if_not_sharply_smaller(FEED_NAME, payload, output, pre_cap_count=payload['pre_cap_count'])
        if sync_zh:
            sync_seed_zh(config, now=now)
        print(f"Tutorials: {len(payload.get('videos', []))} seed videos; no YouTube requests")
        return payload

    key = os.environ.get('YOUTUBE_API_KEY')
    if not key:
        raise RuntimeError('Set YOUTUBE_API_KEY to refresh 工具教程. Without a key, run: python -m ytrec tutorials --seed-only')
    from .myspace_feed import fetch_channel_rss_rich
    rss_fetcher = rss_fetcher or fetch_channel_rss_rich
    client = client or Client(interval=.05, db=None, quota_limit=quota_limit)
    channels, _pending_channels = channel_index(config)
    units = 0
    discovered = {}
    for channel in _live_channels(config):
        channel_id = channel.get('youtube_channel_id')
        try:
            entries = rss_fetcher(channel_id)
        except Exception as error:
            print(f"Tutorials channel skipped: {channel.get('name', channel_id)} ({error})")
            continue
        for entry in entries or []:
            if not isinstance(entry, dict) or not entry.get('id'):
                continue
            preview = _preview_from_rss(entry, channel)
            if is_short_video(preview, min_duration=int(config.get('min_duration_seconds') or 60), skip_duration=True):
                continue
            decision, _record = screen_tutorial(preview, config, now=now, channels=channels, skip_duration=True)
            if decision == 'keep':
                discovered[preview['id']] = preview

    seeds = seed_by_id(config)
    for seed in seed_records(config):
        discovered.setdefault(seed['id'], seed)

    # RSS only lists the latest uploads. A lesson already on the channel can
    # fall off that page, or have been found by search, and must be screened
    # again instead of disappearing. Fresh metadata is reused; expired
    # records are refreshed with videos.list below.
    cached = load_fresh_feed_records(FEED_NAME, root=output)
    for record in _published_records(output):
        discovered.setdefault(record['id'], record)

    to_fetch = [video_id for video_id in discovered if video_id not in cached]
    raws = youtube_videos(client, key, to_fetch) if to_fetch else []
    units += (len(to_fetch) + 49) // 50 if to_fetch else 0
    found = {raw.get('id'): raw for raw in raws if raw.get('id')}
    candidates = []
    for video_id, preview in discovered.items():
        if video_id in found:
            candidates.append(_record_from_raw(found[video_id], iso_now()))
        elif video_id in cached:
            candidates.append(dict(cached[video_id]))
        elif video_id in seeds and video_id not in to_fetch:
            candidates.append(preview)
        # A seed that was requested and is missing from videos.list is offline.

    preview_curated = curate_tutorials(candidates, config, now=now)
    searches = 0
    search_pending = []
    search_cap = int(config.get('keyword_search_cap') or 0)
    min_current = int(config.get('keyword_search_min_current') or 0)
    if search_cap > 0:
        current_counts = Counter(
            video.get('tool') for video in preview_curated['videos'] if video.get('freshness') == 'current'
        )
        extra_ids = []
        for tool in config.get('tools') or []:
            if searches >= search_cap:
                break
            if current_counts[tool.get('id')] >= min_current:
                continue
            query = (tool.get('keywords') or [None])[0]
            if not query:
                continue
            try:
                hits = _search_items(client, key, query)
            except Exception as error:
                print(f"Tutorials search skipped: {tool.get('id')} ({error})")
                continue
            searches += 1
            units += 100
            for hit in hits:
                if hit['id'] in discovered:
                    continue
                if hit.get('channel_id') in channels:
                    if hit['id'] in cached:
                        # Already paid for this metadata. Screen the cached record.
                        discovered[hit['id']] = cached[hit['id']]
                        candidates.append(dict(cached[hit['id']]))
                    else:
                        extra_ids.append(hit)
                        discovered[hit['id']] = hit
                else:
                    search_pending.append(_pending_record(hit, 'unknown_channel'))
        if extra_ids:
            extra_raws = youtube_videos(client, key, [item['id'] for item in extra_ids])
            units += (len(extra_ids) + 49) // 50
            candidates.extend(_record_from_raw(raw, iso_now()) for raw in extra_raws if raw.get('id'))
    curated = curate_tutorials(candidates, config, now=now)
    if search_pending:
        curated['pending'] = [*curated['pending'], *search_pending]

    pending_limit = int(config.get('pending_limit') or 40)
    curated['pending'] = curated['pending'][:pending_limit]
    payload = _payload(config, curated, quota_units=units, now=now, channels_checked=len(_live_channels(config)), searches=searches)
    payload = write_feed_if_not_sharply_smaller(FEED_NAME, payload, output, pre_cap_count=payload['pre_cap_count'])
    if sync_zh:
        sync_seed_zh(config, now=now)
    print(
        f"Tutorials: {len(payload.get('videos', []))} videos, "
        f"{len(payload.get('pending') or [])} pending; approximate YouTube quota units: {units}"
    )
    print(quota_line(quota_limit))
    return payload
