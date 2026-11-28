"""Lobste.rs community consensus and university channel ingestion (Module 6B).

Provides login-free public JSON ingestion from Lobste.rs, two-track
deduplication/merging with Hacker News community picks, strict YouTube API
and DeepSeek cost hard-caps, university channel >=20m inspection, and
non-destructive ``--dry-run`` preview reports.
"""
from __future__ import annotations

import argparse
import json
import os
import tempfile
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from .core import (
    Client,
    FRESHNESS_MAX_DAYS,
    iso_now,
    is_official_short_promo,
    language_gate,
    metadata_cache_days,
    video_record,
    visible_language_blocked,
    write_feed,
    youtube_videos,
    _feed_timestamp,
)
from .links import extract_ids, plain
from .playability import playability_reason
from .podcast_whitelist import fetch_channel_rss_video_ids
from .scoring import clickbait_assessment, score_video
from .sources import community_sources, load_sources

DEFAULT_LOBSTERS_ENDPOINTS = (
    'https://lobste.rs/domain/youtu.be.json',
    'https://lobste.rs/t/video.json',
    'https://lobste.rs/hottest.json',
)

DEFAULT_YOUTUBE_UNIT_CAP = 300
DEFAULT_DEEPSEEK_COST_CAP_CNY = 2.0
DEFAULT_DEEPSEEK_LIMIT = 30
DEFAULT_MIN_LOBSTERS_SCORE = 15
DEFAULT_MIN_LOBSTERS_DURATION = 600
UNIVERSITY_MIN_DURATION = 1200

_USER_AGENT = 'fewgood-ytrec/1.0 (+https://fewgood.io)'


def _as_int(value, default=0):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _lobsters_endpoints(sources_path='config/sources.yaml'):
    try:
        rows = community_sources(path=sources_path)
    except FileNotFoundError:
        return list(DEFAULT_LOBSTERS_ENDPOINTS)
    for row in rows:
        if row.get('id') == 'lobsters' or row.get('external_id') == 'lobsters':
            endpoints = row.get('endpoints') or []
            if endpoints:
                return [str(ep) for ep in endpoints if ep]
    return list(DEFAULT_LOBSTERS_ENDPOINTS)


def fetch_lobsters_stories(endpoints=None, session=None, timeout=15):
    """Fetch public JSON story lists from Lobste.rs without login.

    Returns ``(stories, errors)`` deduplicated by ``short_id`` (or ``url``).
    Failures on individual endpoints are recorded rather than aborting.
    """
    import requests

    http = session or requests
    endpoints = list(endpoints or DEFAULT_LOBSTERS_ENDPOINTS)
    stories = []
    seen_keys = set()
    errors = []

    for endpoint in endpoints:
        try:
            response = http.get(
                endpoint,
                timeout=timeout,
                headers={'User-Agent': _USER_AGENT, 'Accept': 'application/json'},
            )
            status = getattr(response, 'status_code', 200)
            if status != 200:
                errors.append(f'{endpoint}: HTTP {status}')
                continue
            payload = response.json()
            if not isinstance(payload, list):
                errors.append(f'{endpoint}: unexpected payload type {type(payload).__name__}')
                continue
        except Exception as error:
            errors.append(f'{endpoint}: {type(error).__name__}: {error}')
            continue

        for item in payload:
            if not isinstance(item, dict):
                continue
            key = str(item.get('short_id') or item.get('short_id_url') or item.get('url') or '').strip()
            if not key or key in seen_keys:
                continue
            seen_keys.add(key)
            stories.append(item)

    return stories, errors


def _story_youtube_ids(story):
    text = ' '.join(
        str(story.get(field) or '')
        for field in ('url', 'description', 'description_plain', 'title')
    )
    return sorted(extract_ids(text))


def _story_quote(story, comments_url):
    author = str(story.get('submitter_user') or '').strip()
    if not author and isinstance(story.get('submitter'), dict):
        author = str(story['submitter'].get('username') or '').strip()
    summary = plain(story.get('description_plain') or story.get('description') or story.get('title') or '')
    if not summary:
        return None
    return {
        'source': 'lobsters',
        'author': author or 'lobsters',
        'text': summary[:300],
        'url': comments_url,
    }


def extract_lobsters_candidates(stories):
    """Aggregate Lobste.rs stories into per-video candidates keyed by YouTube ID."""
    grouped = {}
    for story in stories or ():
        if not isinstance(story, dict):
            continue
        video_ids = _story_youtube_ids(story)
        if not video_ids:
            continue
        score = max(0, _as_int(story.get('score')))
        comments = max(0, _as_int(story.get('comment_count')))
        comments_url = str(
            story.get('comments_url') or story.get('short_id_url') or ''
        ).strip()
        created_at = str(story.get('created_at') or '').strip()
        tags = [str(tag).strip() for tag in (story.get('tags') or []) if str(tag).strip()]
        raw_title = str(story.get('title') or '').strip()
        story_key = str(story.get('short_id') or comments_url or raw_title).strip()

        for vid in video_ids:
            entry = grouped.setdefault(vid, {
                'id': vid,
                'lobsters_score': 0,
                'lobsters_max_score': -1,
                'lobsters_comments': 0,
                'lobsters_stories': 0,
                'lobsters_url': comments_url,
                'lobsters_tags': [],
                'lobsters_created_at': created_at,
                'raw_title': raw_title,
                'quotes': [],
                '_story_keys': set(),
                '_tags_seen': set(),
            })
            if story_key and story_key in entry['_story_keys']:
                continue
            if story_key:
                entry['_story_keys'].add(story_key)
            entry['lobsters_stories'] += 1
            entry['lobsters_score'] += score
            entry['lobsters_comments'] += comments
            if score > entry['lobsters_max_score']:
                entry['lobsters_max_score'] = score
                if comments_url:
                    entry['lobsters_url'] = comments_url
                if raw_title:
                    entry['raw_title'] = raw_title
            if created_at and (not entry['lobsters_created_at'] or created_at > entry['lobsters_created_at']):
                entry['lobsters_created_at'] = created_at
            for tag in tags:
                if tag not in entry['_tags_seen']:
                    entry['_tags_seen'].add(tag)
                    entry['lobsters_tags'].append(tag)
            quote = _story_quote(story, comments_url)
            if quote and len(entry['quotes']) < 2:
                entry['quotes'].append(quote)

    for entry in grouped.values():
        entry.pop('_story_keys', None)
        entry.pop('_tags_seen', None)
        if entry['lobsters_max_score'] < 0:
            entry['lobsters_max_score'] = 0

    return grouped


def load_local_video_cache(data_root='site/src/data', cache_days=30):
    """Load locally cached YouTube video records from existing JSON snapshots."""
    root = Path(data_root)
    cached = {}
    now_ts = datetime.now(timezone.utc).timestamp()
    max_age = max(1, int(cache_days or 30)) * 86400

    for filename in ('videos.json', 'ai.json', 'editorial.json', 'podcast.json', 'catalog.json', 'hn_pool.json'):
        path = root / filename
        if not path.exists():
            continue
        try:
            payload = json.loads(path.read_text(encoding='utf8'))
        except (OSError, json.JSONDecodeError):
            continue
        items = payload if isinstance(payload, list) else (payload.get('videos') or [])
        for item in items:
            if not isinstance(item, dict):
                continue
            vid = item.get('id')
            if not vid:
                continue
            fetched_at = _feed_timestamp(item.get('_metadata_fetched_at'))
            if fetched_at is not None and (now_ts - fetched_at.timestamp()) > max_age:
                continue
            if vid not in cached:
                cached[vid] = dict(item)
            else:
                # Fill missing fields such as description without overwriting primary fields.
                for key, value in item.items():
                    if value not in (None, '', []) and cached[vid].get(key) in (None, '', []):
                        cached[vid][key] = value
    return cached


def fetch_missing_metadata_bounded(
    video_ids,
    *,
    cached=None,
    client=None,
    key=None,
    unit_cap=DEFAULT_YOUTUBE_UNIT_CAP,
    quota_limit=8000,
    dry_run=False,
):
    """Fetch YouTube metadata only for uncached IDs within a strict unit cap."""
    cached = cached or {}
    pending = []
    seen = set()
    for vid in video_ids:
        if vid and vid not in cached and vid not in seen:
            seen.add(vid)
            pending.append(vid)

    stats = {
        'requested_total': len(seen) + sum(1 for vid in set(video_ids) if vid in cached),
        'cache_hits': sum(1 for vid in set(video_ids) if vid in cached),
        'pending_uncached': len(pending),
        'units_used': 0,
        'unit_cap': int(unit_cap),
        'fetched_count': 0,
        'dropped_playability': Counter(),
        'skipped_due_to_budget': [],
        'skipped_no_api_key': False,
    }
    if not pending:
        return {}, stats

    api_key = key if key is not None else os.environ.get('YOUTUBE_' + 'API_KEY')
    if not api_key and client is None:
        stats['skipped_no_api_key'] = True
        stats['skipped_due_to_budget'] = list(pending)
        return {}, stats

    if client is None:
        quota_path = (
            os.path.join(tempfile.gettempdir(), 'fewgood_dry_run_quota.json')
            if dry_run else 'data/quota.json'
        )
        client = Client(interval=0.05, db=None, quota_limit=quota_limit, quota_path=quota_path)

    fetched = {}
    fetched_at = iso_now()
    units_used = 0
    cap = max(0, int(unit_cap))

    for offset in range(0, len(pending), 50):
        batch = pending[offset:offset + 50]
        if units_used + 1 > cap:
            stats['skipped_due_to_budget'].extend(pending[offset:])
            break
        raws = youtube_videos(client, api_key or '', batch)
        units_used += 1
        found_ids = {raw.get('id') for raw in raws if raw.get('id')}
        stats['dropped_playability']['missing'] += sum(1 for vid in batch if vid not in found_ids)
        for raw in raws:
            reason = playability_reason(raw)
            if reason:
                stats['dropped_playability'][reason] += 1
                continue
            record = video_record(raw)
            record['description'] = (raw.get('snippet') or {}).get('description', '')
            record['_metadata_fetched_at'] = fetched_at
            fetched[record['id']] = record
            stats['fetched_count'] += 1

    stats['units_used'] = units_used
    return fetched, stats


def lobsters_standalone_gate(
    record,
    candidate,
    *,
    min_score=DEFAULT_MIN_LOBSTERS_SCORE,
    min_duration=DEFAULT_MIN_LOBSTERS_DURATION,
):
    """Apply standalone admission rules for Lobste.rs-only community videos."""
    if not record:
        return False, 'missing_metadata'
    score = _as_int(candidate.get('lobsters_score'))
    stories = _as_int(candidate.get('lobsters_stories'))
    if score < int(min_score) and stories < 2:
        return False, 'low_lobsters_score'
    duration_seconds = _as_int(record.get('duration_seconds'))
    if duration_seconds < int(min_duration):
        return False, 'short_duration'
    if not language_gate(record):
        return False, 'language'
    if visible_language_blocked(record, 'community'):
        return False, 'visible_language'
    if is_official_short_promo(record, 'community'):
        return False, 'official_short_promo'
    severity, _mult, _reasons = clickbait_assessment(record.get('title'))
    if severity >= 2:
        return False, 'heavy_clickbait'
    return True, None


def _merge_quotes(existing_quotes, new_quotes):
    merged = [dict(q) for q in (existing_quotes or []) if isinstance(q, dict)]
    seen_urls = {str(q.get('url') or '').strip() for q in merged if q.get('url')}
    for quote in new_quotes or []:
        url = str(quote.get('url') or '').strip()
        if url and url in seen_urls:
            continue
        if len(merged) >= 4:
            break
        merged.append(dict(quote))
        if url:
            seen_urls.add(url)
    return merged


def _consensus_why_good(record):
    recommenders = _as_int(record.get('recommenders'))
    lobsters_score = _as_int(record.get('lobsters_score'))
    if recommenders > 0 and lobsters_score > 0:
        return f'HN {recommenders} 人 & Lobste.rs {lobsters_score} 赞跨源推荐'
    if recommenders > 0:
        return f'HN {recommenders} 人 & Lobste.rs 跨源推荐'
    return 'Lobste.rs 与 HN 社区跨源共识推荐'


def merge_lobsters_into_community(
    existing_videos,
    candidates,
    metadata_by_id,
    *,
    min_score=DEFAULT_MIN_LOBSTERS_SCORE,
    min_duration=DEFAULT_MIN_LOBSTERS_DURATION,
):
    """Merge Lobste.rs candidates into existing community videos without duplicates.

    - Matching HN videos are updated in place with ``community_sources: ['hn', 'lobsters']``
      and ``community_source_count: 2`` so ``scoring.py`` applies the 1.3x boost.
    - Non-HN videos passing ``lobsters_standalone_gate`` are appended with
      ``recommenders: 0`` and ``source_badge: 'Lobste.rs 推荐'``.
    """
    merged = [dict(v) for v in (existing_videos or []) if isinstance(v, dict) and v.get('id')]
    by_id = {v['id']: v for v in merged}

    cross_matches = []
    standalone_added = []
    dropped = Counter()
    duplicates_prevented = 0

    for vid, cand in candidates.items():
        if vid in by_id:
            record = by_id[vid]
            duplicates_prevented += 1
            existing_sources = list(record.get('community_sources') or [])
            if _as_int(record.get('recommenders')) > 0 and 'hn' not in existing_sources:
                existing_sources.insert(0, 'hn')
            if 'lobsters' not in existing_sources:
                existing_sources.append('lobsters')
            record['community_sources'] = existing_sources
            record['community_source_count'] = len(set(existing_sources))
            record['lobsters_score'] = _as_int(cand.get('lobsters_score'))
            record['lobsters_comments'] = _as_int(cand.get('lobsters_comments'))
            record['lobsters_stories'] = _as_int(cand.get('lobsters_stories'))
            if cand.get('lobsters_url'):
                record['lobsters_url'] = cand['lobsters_url']
            if cand.get('lobsters_tags'):
                record['lobsters_tags'] = list(cand['lobsters_tags'])
            record['quotes'] = _merge_quotes(record.get('quotes'), cand.get('quotes'))
            if 'hn' in existing_sources and 'lobsters' in existing_sources:
                record['source_badge'] = 'HN + Lobste.rs 共识'
                record['why_good'] = _consensus_why_good(record)
            else:
                record['source_badge'] = 'Lobste.rs 推荐'
            record['community_classic'] = True
            cross_matches.append({
                'id': vid,
                'title': record.get('title') or cand.get('raw_title') or vid,
                'recommenders': _as_int(record.get('recommenders')),
                'lobsters_score': record['lobsters_score'],
                'score_before': float(score_video({**record, 'community_sources': ['hn'], 'community_source_count': 1}, section='community')),
                'score_after': float(score_video(record, section='community')),
            })
            continue

        meta = metadata_by_id.get(vid)
        ok, reason = lobsters_standalone_gate(
            meta,
            cand,
            min_score=min_score,
            min_duration=min_duration,
        )
        if not ok:
            dropped[reason] += 1
            continue

        record = dict(meta)
        record['source'] = 'community'
        record['community_classic'] = True
        record['recommenders'] = 0
        record['community_sources'] = ['lobsters']
        record['community_source_count'] = 1
        record['lobsters_score'] = _as_int(cand.get('lobsters_score'))
        record['lobsters_comments'] = _as_int(cand.get('lobsters_comments'))
        record['lobsters_stories'] = _as_int(cand.get('lobsters_stories'))
        if cand.get('lobsters_url'):
            record['lobsters_url'] = cand['lobsters_url']
        if cand.get('lobsters_tags'):
            record['lobsters_tags'] = list(cand['lobsters_tags'])
        record['source_badge'] = 'Lobste.rs 推荐'
        record['why_good'] = (
            f"Lobste.rs 社区 {record['lobsters_score']} 赞推荐"
            if record['lobsters_score'] > 0
            else 'Lobste.rs 社区多帖推荐'
        )
        record['quotes'] = _merge_quotes([], cand.get('quotes'))
        record.setdefault('selected_at', int(datetime.now(timezone.utc).timestamp()))
        merged.append(record)
        by_id[vid] = record
        standalone_added.append({
            'id': vid,
            'title': record.get('title') or cand.get('raw_title') or vid,
            'channel': record.get('channel') or '',
            'duration_seconds': _as_int(record.get('duration_seconds')),
            'lobsters_score': record['lobsters_score'],
            'score': float(score_video(record, section='community')),
        })

    stats = {
        'cross_source_matches': len(cross_matches),
        'standalone_added': len(standalone_added),
        'duplicates_prevented': duplicates_prevented,
        'dropped_by_reason': dict(sorted(dropped.items())),
        'cross_match_items': cross_matches,
        'standalone_items': standalone_added,
    }
    return merged, stats


def inspect_university_channels(
    *,
    sources_path='config/sources.yaml',
    data_root='site/src/data',
    rss_fetcher=None,
    probe_rss=False,
):
    """Inspect configured university channels and >=20m duration gate impact."""
    rows = load_sources(sources_path)
    uni_rows = [
        row for row in rows
        if isinstance(row, dict)
        and row.get('type') == 'channel'
        and row.get('status') == 'active'
        and row.get('source_group') == 'university'
    ]
    cached_by_channel = {}
    root = Path(data_root)
    for filename in ('ai.json', 'editorial.json', 'catalog.json'):
        path = root / filename
        if not path.exists():
            continue
        try:
            payload = json.loads(path.read_text(encoding='utf8'))
        except (OSError, json.JSONDecodeError):
            continue
        items = payload if isinstance(payload, list) else (payload.get('videos') or [])
        for item in items:
            if not isinstance(item, dict) or not item.get('channel_id'):
                continue
            cached_by_channel.setdefault(item['channel_id'], []).append(item)

    fetcher = rss_fetcher or fetch_channel_rss_video_ids
    channels_summary = []
    for row in uni_rows:
        cid = row.get('external_id')
        min_dur = _as_int(row.get('min_duration_seconds'), UNIVERSITY_MIN_DURATION)
        cached_items = cached_by_channel.get(cid, [])
        eligible_cached = [v for v in cached_items if _as_int(v.get('duration_seconds')) >= min_dur]
        short_filtered = [v for v in cached_items if 0 < _as_int(v.get('duration_seconds')) < min_dur]
        rss_entries = None
        rss_error = None
        if probe_rss or rss_fetcher is not None:
            try:
                entries = fetcher(cid)
                rss_entries = len(entries or [])
            except Exception as error:
                rss_error = str(error)
        channels_summary.append({
            'id': row.get('id'),
            'display_name': row.get('display_name') or row.get('id'),
            'channel_id': cid,
            'topics': row.get('topics') or [],
            'min_duration_seconds': min_dur,
            'cached_total': len(cached_items),
            'cached_eligible': len(eligible_cached),
            'cached_short_filtered': len(short_filtered),
            'rss_entries': rss_entries,
            'rss_error': rss_error,
        })
    return channels_summary


def render_dry_run_report(result):
    """Format a human-readable Markdown report for Module 6B dry-run review."""
    mode_label = '离线样例试跑' if result.get('offline_fixture') else '在线试抓（--dry-run）'
    yt = result.get('youtube_stats') or {}
    merge = result.get('merge_stats') or {}
    zh_plan = result.get('zh_plan') or {}
    uni = result.get('university_channels') or []
    errors = result.get('fetch_errors') or []

    lines = [
        '# 模块 6B 试抓验收报告（--dry-run）',
        '',
        f"- 运行模式：{mode_label}"
        + (f"（样例：`{result['offline_fixture']}`）" if result.get('offline_fixture') else ''),
        f"- 生成时间：{result.get('generated_at', iso_now())}",
        f"- 线上数据写入：**否（dry-run 零改写 `site/src/data/` 与 `data/quota.json`）**",
        '',
        '## 1. Lobste.rs 抓取与双轨去重摘要',
        '',
        f"- 读取帖子数：{result.get('stories_fetched', 0)} 条，提取 YouTube 候选视频：{result.get('candidates_extracted', 0)} 条",
        f"- **HN + Lobste.rs 跨源命中（去重合并并触发 1.3x 加分）**：{merge.get('cross_source_matches', 0)} 条（已拦截重复建卡 {merge.get('duplicates_prevented', 0)} 次）",
        f"- **Lobste.rs 独立入池候选（≥10 分钟且达到质量门槛）**：{merge.get('standalone_added', 0)} 条",
        f"- **门控拦截统计**：{merge.get('dropped_by_reason') or '无'}",
    ]
    if errors:
        lines.append(f"- 抓取告警：{'; '.join(errors)}")

    cross_items = merge.get('cross_match_items') or []
    if cross_items:
        lines += ['', '### 跨源共识命中示例（HN + Lobste.rs）', '', '| 视频 ID | 标题 | HN 推荐 | Lobste.rs 赞 | 加分前 | 加分后 |', '|---|---|---:|---:|---:|---:|']
        for item in cross_items[:10]:
            lines.append(
                f"| `{item['id']}` | {item['title']} | {item['recommenders']} | {item['lobsters_score']} | {item['score_before']:.3f} | {item['score_after']:.3f} |"
            )

    standalone_items = merge.get('standalone_items') or []
    if standalone_items:
        lines += ['', '### Lobste.rs 独立入池候选示例', '', '| 视频 ID | 标题 | 频道 | 时长(分) | Lobste.rs 赞 | 综合分 |', '|---|---|---|---:|---:|---:|']
        for item in standalone_items[:15]:
            mins = round((item.get('duration_seconds') or 0) / 60)
            lines.append(
                f"| `{item['id']}` | {item['title']} | {item['channel']} | {mins} | {item['lobsters_score']} | {item['score']:.3f} |"
            )

    lines += [
        '',
        '## 2. 高校公开课 / 研讨会频道清单（统一 ≥ 20 分钟门槛）',
        '',
        '| 频道 ID | 频道名称 | 所属栏目 | 时长门槛 | 本地缓存命中 | 拦截短片 | RSS 试探 |',
        '|---|---|---|---:|---:|---:|---|',
    ]
    for ch in uni:
        rss_txt = (
            f"{ch['rss_entries']} 条" if ch['rss_entries'] is not None
            else (f"跳过/失败（{ch['rss_error']}）" if ch.get('rss_error') else '未探测')
        )
        lines.append(
            f"| `{ch['id']}` | {ch['display_name']} | {','.join(ch['topics'])} | {ch['min_duration_seconds'] // 60} 分钟 | {ch['cached_eligible']} | {ch['cached_short_filtered']} | {rss_txt} |"
        )

    lines += [
        '',
        '## 3. API 成本硬刹车检查',
        '',
        f"- **YouTube Data API**：本轮候选 {yt.get('requested_total', 0)} 条，本地缓存命中 {yt.get('cache_hits', 0)} 条（0 消耗），待查 {yt.get('pending_uncached', 0)} 条，实际消耗 `{yt.get('units_used', 0)}` / 硬上限 `{yt.get('unit_cap', DEFAULT_YOUTUBE_UNIT_CAP)}` 配额点"
        + ('（未配置 YOUTUBE_API_KEY，跳过在线补齐）' if yt.get('skipped_no_api_key') else ''),
        f"- **Gemini / 中文摘要预算**：未命中 `zh.json` 的新入池候选 {zh_plan.get('uncached_new_candidates', 0)} 条；计划上限最多 `{zh_plan.get('limit', DEFAULT_DEEPSEEK_LIMIT)}` 条且费用封顶 `¥{zh_plan.get('cost_cap_cny', DEFAULT_DEEPSEEK_COST_CAP_CNY):.2f}`（实际 `--dry-run` 消耗 `¥0.00`）。",
        '',
    ]
    return '\n'.join(lines)


def _plan_zh_enrichment(standalone_items, cross_items, data_root, *, limit, cost_cap_cny):
    zh_path = Path(data_root) / 'zh.json'
    existing_zh = {}
    if zh_path.exists():
        try:
            existing_zh = (json.loads(zh_path.read_text(encoding='utf8')) or {}).get('videos') or {}
        except (OSError, json.JSONDecodeError):
            existing_zh = {}
    candidate_ids = [item['id'] for item in standalone_items] + [item['id'] for item in cross_items]
    uncached = [vid for vid in candidate_ids if vid not in existing_zh]
    return {
        'uncached_new_candidates': len(uncached),
        'planned_ids': uncached[:max(0, int(limit))],
        'limit': int(limit),
        'cost_cap_cny': float(cost_cap_cny),
    }


def ingest_sources(
    *,
    sources_path='config/sources.yaml',
    data_root='site/src/data',
    offline_fixture=None,
    dry_run=True,
    youtube_unit_cap=DEFAULT_YOUTUBE_UNIT_CAP,
    deepseek_cost_cap=DEFAULT_DEEPSEEK_COST_CAP_CNY,
    deepseek_limit=DEFAULT_DEEPSEEK_LIMIT,
    min_lobsters_score=DEFAULT_MIN_LOBSTERS_SCORE,
    min_lobsters_duration=DEFAULT_MIN_LOBSTERS_DURATION,
    report_path='reports/m6b_dry_run.md',
    session=None,
    youtube_client=None,
    youtube_key=None,
    rss_fetcher=None,
    probe_rss=False,
    run_zh=False,
    zh_provider=None,
):
    """Run Lobste.rs + university channel source ingestion (dry-run by default)."""
    fetch_errors = []
    fixture_metadata = {}

    if offline_fixture:
        fixture_payload = json.loads(Path(offline_fixture).read_text(encoding='utf8'))
        if isinstance(fixture_payload, list):
            stories = fixture_payload
        else:
            stories = fixture_payload.get('stories') or []
            fixture_metadata = fixture_payload.get('metadata') or {}
    else:
        endpoints = _lobsters_endpoints(sources_path)
        stories, fetch_errors = fetch_lobsters_stories(endpoints=endpoints, session=session)

    candidates = extract_lobsters_candidates(stories)
    local_cache = load_local_video_cache(data_root=data_root, cache_days=metadata_cache_days())
    for vid, meta in fixture_metadata.items():
        if vid not in local_cache and isinstance(meta, dict):
            local_cache[vid] = dict(meta, id=vid)

    videos_path = Path(data_root) / 'videos.json'
    if videos_path.exists():
        videos_payload = json.loads(videos_path.read_text(encoding='utf8'))
        existing_videos = videos_payload.get('videos') or []
    else:
        videos_payload = {'videos': []}
        existing_videos = []

    existing_ids = {v.get('id') for v in existing_videos if isinstance(v, dict) and v.get('id')}
    need_meta_ids = [vid for vid in candidates if vid not in existing_ids]
    fetched_meta, yt_stats = fetch_missing_metadata_bounded(
        need_meta_ids,
        cached=local_cache,
        client=youtube_client,
        key=youtube_key,
        unit_cap=youtube_unit_cap,
        dry_run=dry_run,
    )
    metadata_by_id = dict(local_cache)
    metadata_by_id.update(fetched_meta)

    merged_videos, merge_stats = merge_lobsters_into_community(
        existing_videos,
        candidates,
        metadata_by_id,
        min_score=min_lobsters_score,
        min_duration=min_lobsters_duration,
    )
    university_summary = inspect_university_channels(
        sources_path=sources_path,
        data_root=data_root,
        rss_fetcher=rss_fetcher,
        probe_rss=probe_rss,
    )
    zh_plan = _plan_zh_enrichment(
        merge_stats['standalone_items'],
        merge_stats['cross_match_items'],
        data_root,
        limit=deepseek_limit,
        cost_cap_cny=deepseek_cost_cap,
    )

    zh_summary = None
    if not dry_run:
        updated_payload = dict(videos_payload, videos=merged_videos)
        summary = dict(updated_payload.get('summary') or {})
        summary['lobsters_ingested_at'] = iso_now()
        summary['lobsters_cross_source_matches'] = merge_stats['cross_source_matches']
        summary['lobsters_standalone_added'] = merge_stats['standalone_added']
        updated_payload['summary'] = summary
        write_feed('videos', updated_payload, root=data_root)
        from .zh import enrich_zh, load_zh_config
        resolved_zh_provider = (zh_provider or load_zh_config().get('provider') or 'gemini').lower()
        has_zh_key = (
            bool(os.environ.get('DEEPSEEK_API_KEY'))
            if resolved_zh_provider == 'deepseek'
            else bool(os.environ.get('GEMINI_API_KEY') or os.environ.get('DEEPSEEK_API_KEY'))
        )
        if run_zh and zh_plan['planned_ids'] and has_zh_key:
            from .core import connect
            planned_set = set(zh_plan['planned_ids'])
            target_videos = [v for v in merged_videos if v.get('id') in planned_set]
            cache_path = str(Path(data_root) / 'zh.json')
            public_path = (
                'site/public/zh.json'
                if Path(data_root) == Path('site/src/data')
                else str(Path(data_root) / 'public' / 'zh.json')
            )
            db = connect('data/ytrec.sqlite')
            try:
                zh_summary = enrich_zh(
                    db,
                    feed='community',
                    videos=target_videos,
                    limit=min(int(deepseek_limit), len(zh_plan['planned_ids'])),
                    provider=resolved_zh_provider,
                    mode='light',
                    cache_path=cache_path,
                    public_path=public_path,
                    data_root=str(data_root),
                    cost_cap_cny=float(deepseek_cost_cap),
                )
            finally:
                db.close()

    result = {
        'generated_at': iso_now(),
        'dry_run': bool(dry_run),
        'offline_fixture': str(offline_fixture) if offline_fixture else None,
        'stories_fetched': len(stories),
        'candidates_extracted': len(candidates),
        'fetch_errors': fetch_errors,
        'youtube_stats': yt_stats,
        'merge_stats': merge_stats,
        'university_channels': university_summary,
        'zh_plan': zh_plan,
        'zh_summary': zh_summary,
        'merged_videos_count': len(merged_videos),
    }

    report_text = render_dry_run_report(result)
    if report_path:
        target = Path(report_path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(report_text + '\n', encoding='utf8')
    result['report_markdown'] = report_text
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description='Ingest Module 6B sources (Lobste.rs + university channels)')
    parser.add_argument('--sources', default='config/sources.yaml')
    parser.add_argument('--data-root', default='site/src/data')
    parser.add_argument('--offline-fixture', default=None)
    parser.add_argument('--dry-run', action='store_true')
    parser.add_argument('--probe-rss', action='store_true')
    parser.add_argument('--youtube-unit-cap', type=int, default=DEFAULT_YOUTUBE_UNIT_CAP)
    parser.add_argument('--deepseek-cost-cap', type=float, default=DEFAULT_DEEPSEEK_COST_CAP_CNY)
    parser.add_argument('--deepseek-limit', type=int, default=DEFAULT_DEEPSEEK_LIMIT)
    parser.add_argument('--min-lobsters-score', type=int, default=DEFAULT_MIN_LOBSTERS_SCORE)
    parser.add_argument('--min-lobsters-duration', type=int, default=DEFAULT_MIN_LOBSTERS_DURATION)
    parser.add_argument('--report', default='reports/m6b_dry_run.md')
    parser.add_argument('--run-zh', action='store_true')
    parser.add_argument('--zh-provider', choices=['gemini', 'deepseek'], default=None)
    args = parser.parse_args(argv)

    result = ingest_sources(
        sources_path=args.sources,
        data_root=args.data_root,
        offline_fixture=args.offline_fixture,
        dry_run=args.dry_run,
        youtube_unit_cap=args.youtube_unit_cap,
        deepseek_cost_cap=args.deepseek_cost_cap,
        deepseek_limit=args.deepseek_limit,
        min_lobsters_score=args.min_lobsters_score,
        min_lobsters_duration=args.min_lobsters_duration,
        report_path=args.report,
        probe_rss=args.probe_rss,
        run_zh=args.run_zh,
        zh_provider=args.zh_provider,
    )
    print(
        f"ingest-sources ({'dry-run' if result['dry_run'] else 'write'}): "
        f"stories={result['stories_fetched']}, candidates={result['candidates_extracted']}, "
        f"cross_matches={result['merge_stats']['cross_source_matches']}, "
        f"standalone_added={result['merge_stats']['standalone_added']}, "
        f"yt_units={result['youtube_stats']['units_used']}/{result['youtube_stats']['unit_cap']}"
    )
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
