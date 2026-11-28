"""Isolated feed builder for MySpace-only (``myspace:*``) lifestyle & maker channels.

Keeps personal-space channels completely isolated from Explore feeds (``picks``,
``ai``, ``podcast``, ``editorial``, ``community``) while sharing the same
playability, duration, language, and Chinese-enrichment pipelines.
"""
from __future__ import annotations

from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
import html
import json
import os
from pathlib import Path
import re
import xml.etree.ElementTree as ET

import requests

from .core import (
    Client,
    content_type_blocked,
    freshness_sort_key,
    interleave_by_channel,
    iso_now,
    is_official_short_promo,
    language_gate,
    load_fresh_feed_records,
    metadata_cache_days,
    published_at_dt,
    video_record,
    visible_language_blocked,
    youtube_videos,
)
from .playability import playability_reason
from .scoring import has_chapters_from_description
from .sources import myspace_channel_sources, myspace_topics_for_source

RSS_URL = 'https://www.youtube.com/feeds/videos.xml'
ATOM_NS = '{http://www.w3.org/2005/Atom}'
YT_NS = '{http://www.youtube.com/xml/schemas/2015}'
MEDIA_NS = '{http://search.yahoo.com/mrss/}'

_SHORTS_RE = re.compile(r'(?:/shorts/|#shorts?\b)', re.IGNORECASE)
_TRAILER_RE = re.compile(r'\b(?:official\s+)?(?:teaser|trailer)\b', re.IGNORECASE)
_WATCH_HEADERS = {
    'User-Agent': (
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) '
        'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    ),
    'Accept-Language': 'en-US,en;q=0.9',
}
_AVATAR_SIZE_RE = re.compile(r'=s\d+')
_HTML_TAG_RE = re.compile(r'<[^>]+>')


def _extract_json_assignment(html_text, marker_patterns):
    """Extract the first JSON object assigned to any marker in ``html_text``."""
    decoder = json.JSONDecoder()
    for pat in marker_patterns:
        match = re.search(pat, html_text)
        if not match:
            continue
        start = html_text.find('{', match.end())
        if start < 0:
            continue
        try:
            obj, _end = decoder.raw_decode(html_text, start)
            if isinstance(obj, dict):
                return obj
        except json.JSONDecodeError:
            continue
    return None


def _extract_owner_avatar(yt_initial_data):
    """Extract channel owner avatar URL from ``ytInitialData``."""
    if not isinstance(yt_initial_data, dict):
        return ''
    try:
        contents = (
            yt_initial_data.get('contents', {})
            .get('twoColumnWatchNextResults', {})
            .get('results', {})
            .get('results', {})
            .get('contents', [])
        )
        for item in contents:
            owner = (
                (item or {})
                .get('videoSecondaryInfoRenderer', {})
                .get('owner', {})
                .get('videoOwnerRenderer', {})
            )
            thumbs = (owner.get('thumbnail') or {}).get('thumbnails') or []
            if thumbs:
                url = str(thumbs[-1].get('url') or '').strip()
                if url:
                    return _AVATAR_SIZE_RE.sub('=s160', url)
    except Exception:
        pass
    return ''


def fetch_watch_metadata(video_id, session=None, timeout=15, retries=2):
    """Fetch duration, full description, playability, and avatar from YouTube watch page."""
    url = f'https://www.youtube.com/watch?v={video_id}'
    last_error = None
    for attempt in range(max(1, int(retries))):
        try:
            resp = (session or requests).get(
                url,
                headers=_WATCH_HEADERS,
                cookies={'CONSENT': 'YES+cb'},
                timeout=timeout,
            )
            if getattr(resp, 'status_code', 200) != 200:
                raise RuntimeError(f'Watch HTTP {resp.status_code}')
            html_text = resp.text
            player = _extract_json_assignment(
                html_text,
                [r'(?:var\s+)?ytInitialPlayerResponse\s*=\s*', r'window\["ytInitialPlayerResponse"\]\s*=\s*'],
            ) or {}
            initial_data = _extract_json_assignment(
                html_text,
                [r'(?:var\s+)?ytInitialData\s*=\s*', r'window\["ytInitialData"\]\s*=\s*'],
            ) or {}
            details = player.get('videoDetails') or {}
            playability = player.get('playabilityStatus') or {}
            status = str(playability.get('status') or '').strip().upper()
            dur = _safe_int(details.get('lengthSeconds'), 0)
            desc = str(details.get('shortDescription') or '').strip()
            views = _safe_int(details.get('viewCount'), 0)
            is_live = bool(details.get('isLiveContent') and dur == 0)
            avatar = _extract_owner_avatar(initial_data)
            return {
                'duration_seconds': dur,
                'description': desc,
                'view_count': views,
                'playability_status': status or 'OK',
                'is_live': is_live,
                'channel_thumbnail': avatar,
                'has_chapters': has_chapters_from_description(desc),
            }
        except Exception as error:
            last_error = error
            if attempt + 1 >= max(1, int(retries)) or session is not None:
                return {'error': str(last_error)}
    return {'error': str(last_error)}


def _clean_hn_comment_html(raw_html):
    text = str(raw_html or '')
    text = text.replace('<p>', '\n').replace('</p>', '')
    text = _HTML_TAG_RE.sub('', text)
    text = html.unescape(text)
    text = re.sub(r'\s+', ' ', text).strip()
    return text


def attach_hn_quotes(videos, session=None, timeout=10, max_workers=6):
    """Enrich videos lacking ``quotes`` with matching HN community discussion quotes."""
    pending = [v for v in videos if isinstance(v, dict) and v.get('id') and not v.get('quotes')]
    if not pending:
        return 0

    def _fetch_one(video):
        vid = video['id']
        try:
            resp = (session or requests).get(
                'https://hn.algolia.com/api/v1/search',
                params={'query': vid, 'tags': 'comment', 'hitsPerPage': 5},
                timeout=timeout,
            )
            if getattr(resp, 'status_code', 200) != 200:
                return vid, []
            hits = (resp.json() or {}).get('hits') or []
        except Exception:
            return vid, []
        quotes = []
        for hit in hits:
            text = _clean_hn_comment_html(hit.get('comment_text') or '')
            if len(text) < 40:
                continue
            oid = str(hit.get('objectID') or '').strip()
            if not oid:
                continue
            quotes.append({
                'author': str(hit.get('author') or 'hn').strip() or 'hn',
                'text': text[:600],
                'url': f'https://news.ycombinator.com/item?id={oid}',
                'source': 'hn',
            })
            if len(quotes) >= 3:
                break
        return vid, quotes

    added = 0
    by_id = {v['id']: v for v in pending}
    if session is not None:
        for video in pending:
            vid, quotes = _fetch_one(video)
            if quotes:
                by_id[vid]['quotes'] = quotes
                added += 1
        return added

    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        for vid, quotes in executor.map(_fetch_one, pending):
            if quotes:
                by_id[vid]['quotes'] = quotes
                added += 1
    return added


def _safe_int(value, default=0):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _is_short_entry(link, title, description=''):
    text = f'{link or ""} {title or ""} {description or ""}'
    return bool(_SHORTS_RE.search(text))


def parse_channel_rss_rich(xml_text):
    """Parse a YouTube Atom feed into rich video entries for MySpace."""
    root = ET.fromstring(xml_text)
    feed_author = (root.findtext(f'{ATOM_NS}author/{ATOM_NS}name') or root.findtext(f'{ATOM_NS}title') or '').strip()
    entries, seen = [], set()
    for entry in root.findall(f'{ATOM_NS}entry'):
        video_id = (entry.findtext(f'{YT_NS}videoId') or '').strip()
        if not video_id:
            entry_id = (entry.findtext(f'{ATOM_NS}id') or '').strip()
            if entry_id.startswith('yt:video:'):
                video_id = entry_id[len('yt:video:'):]
        if not video_id or video_id in seen:
            continue
        seen.add(video_id)
        link = ''
        for link_el in entry.findall(f'{ATOM_NS}link'):
            if link_el.get('rel') in (None, 'alternate') and link_el.get('href'):
                link = link_el.get('href').strip()
                break
        title = (entry.findtext(f'{ATOM_NS}title') or '').strip()
        channel = (entry.findtext(f'{ATOM_NS}author/{ATOM_NS}name') or feed_author).strip()
        channel_id = (entry.findtext(f'{YT_NS}channelId') or '').strip()
        published_at = (entry.findtext(f'{ATOM_NS}published') or entry.findtext(f'{ATOM_NS}updated') or '').strip()
        group = entry.find(f'{MEDIA_NS}group')
        description = ''
        view_count = 0
        if group is not None:
            description = (group.findtext(f'{MEDIA_NS}description') or '').strip()
            stats = group.find(f'{MEDIA_NS}community/{MEDIA_NS}statistics')
            if stats is not None:
                view_count = _safe_int(stats.get('views'), 0)
        entries.append({
            'id': video_id,
            'title': title,
            'channel': channel,
            'channel_id': channel_id,
            'published_at': published_at,
            'description': description,
            'view_count': view_count,
            'link': link,
            'is_short': _is_short_entry(link, title, description),
        })
    return entries


def fetch_channel_rss_rich(channel_id, session=None, timeout=15, retries=2):
    """Fetch and parse a channel's public YouTube Atom feed (0 YouTube quota units)."""
    last_error = None
    for attempt in range(max(1, int(retries))):
        try:
            response = (session or requests).get(
                RSS_URL,
                params={'channel_id': channel_id},
                timeout=timeout,
            )
            if getattr(response, 'status_code', 200) != 200:
                raise RuntimeError(f'RSS HTTP {response.status_code}')
            return parse_channel_rss_rich(response.text)
        except Exception as error:
            last_error = error
            if attempt + 1 >= max(1, int(retries)) or session is not None:
                raise
    raise last_error


def _load_json(path, default):
    try:
        return json.loads(Path(path).read_text(encoding='utf8'))
    except (OSError, json.JSONDecodeError, TypeError):
        return default


def _write_json(path, payload):
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n', encoding='utf8')


def _known_local_videos(root):
    """Hydrate RSS preview entries with any full records already present locally."""
    by_id = {}
    root = Path(root)
    for filename in ('myspace_feed.json', 'hn_pool.json', 'editorial.json', 'catalog.json'):
        payload = _load_json(root / filename, None)
        items = payload if isinstance(payload, list) else (payload.get('videos') if isinstance(payload, dict) else [])
        for video in items or []:
            if not isinstance(video, dict) or not video.get('id'):
                continue
            vid = video['id']
            prior = by_id.get(vid)
            if prior is None or (int(video.get('duration_seconds') or 0) > int(prior.get('duration_seconds') or 0)):
                by_id[vid] = dict(video)
    return by_id


def _rss_preview_record(entry, source):
    """Build a valid MySpace record from a public Atom entry when API metadata is absent."""
    vid = entry['id']
    description = entry.get('description') or ''
    return {
        'id': vid,
        'title': entry.get('title') or '',
        'channel': entry.get('channel') or source.get('display_name') or '',
        'channel_id': entry.get('channel_id') or source.get('external_id') or '',
        'published_at': entry.get('published_at') or '',
        'description': description,
        'default_audio_language': source.get('language') or 'en',
        'default_language': source.get('language') or 'en',
        'duration_seconds': 0,
        'view_count': _safe_int(entry.get('view_count'), 0),
        'like_count': None,
        'comment_count': None,
        'has_captions': None,
        'has_chapters': has_chapters_from_description(description),
        'thumb': f'https://i.ytimg.com/vi/{vid}/hqdefault.jpg',
        'thumb_kind': 'hqdefault',
        '_rss_preview': True,
    }


def _usable_myspace_cache(output):
    """Return fresh cached records that already have full API metadata (non-preview)."""
    cached = load_fresh_feed_records('myspace_feed', root=output, cache_days=metadata_cache_days())
    return {
        vid: rec for vid, rec in cached.items()
        if not rec.get('_rss_preview') and int(rec.get('duration_seconds') or 0) > 0
    }


def _resolve_youtube_key():
    return (os.environ.get('YOUTUBE_API_KEY') or '').strip()


def curated_myspace_feed(
    sources_file='config/sources.yaml',
    output='site/src/data',
    public_output='site/public',
    client=None,
    quota_limit=8000,
    rss_fetcher=None,
    watch_fetcher=None,
    fetch_hn_quotes=None,
    rss_only=False,
    per_channel_limit=6,
):
    """Fetch and filter MySpace-only channels into ``myspace_feed.json``.

    Never writes to ``picks.json`` or any Explore feed. When ``rss_only`` is True
    or ``YOUTUBE_API_KEY`` is unset (and no mock ``client`` is passed), uses public
    YouTube Atom feeds + local hydration + YouTube watch-page metadata so every
    video has real duration, full description/chapters, and channel avatar.
    """
    sources = myspace_channel_sources(path=sources_file, status='active')
    live_mode = rss_fetcher is None
    rss_fetcher = rss_fetcher or fetch_channel_rss_rich
    if watch_fetcher is None and live_mode:
        watch_fetcher = fetch_watch_metadata
    if fetch_hn_quotes is None:
        fetch_hn_quotes = live_mode
    source_by_cid = {}
    for source in sources:
        cid = source.get('external_id')
        if cid:
            source_by_cid[cid] = source

    entries_by_id = {}
    channel_entries = {}
    channels_ok = 0
    channels_failed = []
    for source in sources:
        cid = source.get('external_id')
        if not cid:
            continue
        try:
            raw_entries = rss_fetcher(cid)
        except Exception as error:
            channels_failed.append(source.get('id') or cid)
            print(f"MySpace RSS skipped: {source.get('display_name', cid)} ({error})")
            continue
        channels_ok += 1
        kept_for_channel = []
        for entry in raw_entries or []:
            if not isinstance(entry, dict) or not entry.get('id'):
                continue
            vid = entry['id']
            if entry.get('is_short') or _is_short_entry(entry.get('link'), entry.get('title'), entry.get('description')):
                continue
            entry = dict(entry)
            entry.setdefault('channel_id', cid)
            if not entry.get('channel_id'):
                entry['channel_id'] = cid
            if not entry.get('channel'):
                entry['channel'] = source.get('display_name') or ''
            kept_for_channel.append(entry)
            if vid not in entries_by_id:
                entries_by_id[vid] = entry
        channel_entries[cid] = kept_for_channel

    key = _resolve_youtube_key()
    use_api = (not rss_only) and (client is not None or bool(key))
    dropped_playability = Counter()
    dropped_short = dropped_language = dropped_visible = dropped_content = dropped_official = 0
    units = 0

    records = []
    if use_api:
        client = client or Client(interval=.05, db=None, quota_limit=quota_limit)
        cached = _usable_myspace_cache(output)
        all_ids = list(entries_by_id.keys())
        pending = [vid for vid in all_ids if vid not in cached]
        raws = youtube_videos(client, key or 'test-only', pending) if pending else []
        units += (len(pending) + 49) // 50 if pending else 0
        found_ids = {raw.get('id') for raw in raws if raw.get('id')}
        dropped_playability['missing'] += sum(1 for vid in pending if vid not in found_ids)
        fetched_at = iso_now()
        for vid in all_ids:
            if vid in cached:
                records.append(dict(cached[vid]))
        for raw in raws:
            reason = playability_reason(raw)
            if reason:
                dropped_playability[reason] += 1
                continue
            record = video_record(raw)
            record['_metadata_fetched_at'] = fetched_at
            desc = (raw.get('snippet') or {}).get('description') or ''
            if desc:
                record['description'] = desc
            records.append(record)
    else:
        local_known = _known_local_videos(output)
        candidate_recs = []
        pending_watch_ids = []
        seen_candidates = set()
        for cid, entries in channel_entries.items():
            source = source_by_cid[cid]
            for entry in entries:
                vid = entry['id']
                if vid in seen_candidates:
                    continue
                seen_candidates.add(vid)
                known = local_known.get(vid)
                if known and int(known.get('duration_seconds') or 0) > 0:
                    rec = dict(known)
                    rec.pop('_rss_preview', None)
                    candidate_recs.append(rec)
                else:
                    rec = _rss_preview_record(entry, source)
                    candidate_recs.append(rec)
                    if watch_fetcher is not None and not _TRAILER_RE.search(rec.get('title') or ''):
                        pending_watch_ids.append(vid)

        watch_results = {}
        if watch_fetcher is not None and pending_watch_ids:
            with ThreadPoolExecutor(max_workers=8) as executor:
                future_map = {executor.submit(watch_fetcher, vid): vid for vid in pending_watch_ids}
                for future in as_completed(future_map):
                    vid = future_map[future]
                    try:
                        watch_results[vid] = future.result() or {}
                    except Exception as error:
                        watch_results[vid] = {'error': str(error)}

        fetched_at = iso_now()
        for rec in candidate_recs:
            vid = rec['id']
            meta = watch_results.get(vid)
            if meta:
                if meta.get('error'):
                    continue
                status = str(meta.get('playability_status') or 'OK').upper()
                if status != 'OK' or meta.get('is_live'):
                    dropped_playability[status.lower()] += 1
                    continue
                dur = _safe_int(meta.get('duration_seconds'), 0)
                if dur <= 0:
                    continue
                rec['duration_seconds'] = dur
                if len(meta.get('description') or '') >= len(rec.get('description') or ''):
                    rec['description'] = meta['description']
                rec['has_chapters'] = bool(meta.get('has_chapters')) or has_chapters_from_description(rec.get('description') or '')
                rec['view_count'] = max(_safe_int(rec.get('view_count'), 0), _safe_int(meta.get('view_count'), 0))
                if meta.get('channel_thumbnail'):
                    rec['channel_thumbnail'] = meta['channel_thumbnail']
                rec['_metadata_source'] = 'watch_page'
                rec['_metadata_fetched_at'] = fetched_at
                rec.pop('_rss_preview', None)
            records.append(rec)

    require_nonzero_duration = use_api or (watch_fetcher is not None)
    filtered = []
    seen_ids = set()
    for record in records:
        vid = record.get('id')
        if not vid or vid in seen_ids:
            continue
        cid = record.get('channel_id') or entries_by_id.get(vid, {}).get('channel_id') or ''
        source = source_by_cid.get(cid)
        if not source:
            continue
        if _is_short_entry('', record.get('title'), record.get('description')):
            dropped_short += 1
            continue
        min_dur = int(source.get('min_duration_seconds') or 0)
        dur = int(record.get('duration_seconds') or 0)
        if require_nonzero_duration and dur <= 0:
            dropped_short += 1
            continue
        if dur > 0 and min_dur > 0 and dur < min_dur:
            dropped_short += 1
            continue
        if dur == 0 and _TRAILER_RE.search(record.get('title') or ''):
            dropped_short += 1
            continue
        if not language_gate(record):
            dropped_language += 1
            continue
        if visible_language_blocked(record, 'editorial'):
            dropped_visible += 1
            continue
        blocked, _reason = content_type_blocked(record, 'editorial')
        if blocked:
            dropped_content += 1
            continue
        if is_official_short_promo(record, 'editorial'):
            dropped_official += 1
            continue
        record['myspace_topics'] = myspace_topics_for_source(source)
        seen_ids.add(vid)
        filtered.append(record)

    # Sort each topic bucket by freshness and interleave channels, capping per channel.
    topic_buckets = {}
    for record in filtered:
        for tid in record.get('myspace_topics') or []:
            topic_buckets.setdefault(tid, []).append(record)

    topics_map = {}
    selected_ids = set()
    for tid, bucket in sorted(topic_buckets.items()):
        bucket.sort(key=freshness_sort_key)
        per_ch = {}
        capped = []
        for item in bucket:
            cid = item.get('channel_id') or item.get('channel') or ''
            count = per_ch.get(cid, 0)
            if count >= per_channel_limit:
                continue
            per_ch[cid] = count + 1
            capped.append(item)
        interleaved = interleave_by_channel(capped)
        topics_map[tid] = [item['id'] for item in interleaved]
        selected_ids.update(topics_map[tid])

    final_videos = [rec for rec in filtered if rec['id'] in selected_ids]
    final_videos.sort(key=freshness_sort_key)
    if fetch_hn_quotes and final_videos:
        quotes_added = attach_hn_quotes(final_videos)
        print(f"MySpace HN quotes attached: {quotes_added}/{len(final_videos)}")

    out_path = Path(output) / 'myspace_feed.json'
    existing_payload = _load_json(out_path, {})
    if not final_videos and isinstance(existing_payload, dict) and existing_payload.get('videos'):
        print('MySpace feed: 0 videos fetched; retaining existing myspace_feed.json snapshot')
        return existing_payload

    mode_label = 'api' if use_api else ('watch_metadata' if watch_fetcher is not None else 'rss_preview')
    payload = {
        'generated_at': iso_now(),
        'source': 'myspace_curated',
        'mode': mode_label,
        'channels_configured': len(sources),
        'channels_ok': channels_ok,
        'channels_failed': channels_failed,
        'dropped_short': dropped_short,
        'dropped_language': dropped_language,
        'dropped_visible_language': dropped_visible,
        'dropped_content_type': dropped_content,
        'dropped_official_short': dropped_official,
        'quota_units_approx': units,
        'final_count': len(final_videos),
        'topics': topics_map,
        'videos': final_videos,
    }
    for reason, count in dropped_playability.items():
        payload[f'dropped_{reason}'] = count

    _write_json(out_path, payload)
    if public_output:
        _write_json(Path(public_output) / 'myspace_feed.json', payload)
    print(f"MySpace feed ({payload['mode']}): {len(final_videos)} videos across {len(topics_map)} topics from {channels_ok}/{len(sources)} channels")
    return payload


def sync_myspace_feed_into_topics(data_root='site/src/data', public_root='site/public'):
    """Merge freshly fetched ``myspace_feed.json`` IDs into existing ``topics.json``."""
    data_root = Path(data_root)
    feed = _load_json(data_root / 'myspace_feed.json', {})
    topics_payload = _load_json(data_root / 'topics.json', {})
    if not isinstance(feed, dict) or not isinstance(topics_payload, dict):
        return topics_payload
    feed_videos = {v['id']: v for v in feed.get('videos') or [] if isinstance(v, dict) and v.get('id')}
    feed_topics = feed.get('topics') or {}
    if not feed_videos or not feed_topics:
        return topics_payload

    from .build_topics import _added_last_24h, _load_editorial, write_topic_artifacts
    pool = (_load_json(data_root / 'hn_pool.json', {}) or {}).get('videos') or []
    lookup = _load_json(data_root / 'topic_lookup.json', {})
    editorial = _load_editorial(str(data_root))
    combined_pool = list(pool) + list(feed_videos.values())

    for topic in topics_payload.get('topics') or []:
        tid = topic.get('id')
        new_ids = feed_topics.get(tid) or []
        if new_ids:
            existing_ids = [vid for vid in (topic.get('video_ids') or []) if vid not in new_ids]
            # Place fresh interleaved MySpace feed IDs up front alongside classics.
            merged_ids = []
            seen = set()
            for vid in list(new_ids) + existing_ids:
                if vid and vid not in seen:
                    seen.add(vid)
                    merged_ids.append(vid)
            topic['video_ids'] = merged_ids
            ch_ids = list(topic.get('source_channel_ids') or [])
            for vid in merged_ids:
                cid = (feed_videos.get(vid) or {}).get('channel_id')
                if cid and cid not in ch_ids:
                    ch_ids.append(cid)
            topic['source_channel_ids'] = ch_ids
        topic_lookup_ext = dict(lookup)
        for vid in topic.get('video_ids') or []:
            topic_lookup_ext.setdefault(vid, tid)
        topic['added_last_24h'] = _added_last_24h(tid, editorial, combined_pool, topic_lookup_ext)

    topics_payload['generated_at'] = iso_now()
    write_topic_artifacts(topics_payload, lookup, output_dir=str(data_root))
    if public_root:
        _write_json(Path(public_root) / 'topics.json', topics_payload)
    return topics_payload
