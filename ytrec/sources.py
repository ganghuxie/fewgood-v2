"""Load the repo-static source table from ``config/sources.yaml``.

The table is the authoritative list of curated channels and the single HN
community source.  Feed builders still accept the legacy per-topic YAML files
so existing callers keep working; the helpers here union both representations.
"""
from pathlib import Path

import yaml

DEFAULT_SOURCES = 'config/sources.yaml'
SOURCE_TOPICS = ('ai', 'podcast', 'music', 'editorial', 'community')
MYSPACE_TOPIC_PREFIX = 'myspace:'


def is_myspace_topic(topic):
    """Return True if ``topic`` is a MySpace-only topic tag (``myspace:<id>``)."""
    return isinstance(topic, str) and topic.startswith(MYSPACE_TOPIC_PREFIX) and len(topic) > len(MYSPACE_TOPIC_PREFIX)


def myspace_topic_id(topic):
    """Strip the ``myspace:`` prefix from a topic tag, or return None."""
    if not is_myspace_topic(topic):
        return None
    return topic[len(MYSPACE_TOPIC_PREFIX):]


def myspace_topics_for_source(source):
    """Return MySpace topic IDs (without prefix) declared on a source row."""
    if not isinstance(source, dict):
        return []
    out = []
    for topic in source.get('topics') or []:
        tid = myspace_topic_id(topic)
        if tid and tid not in out:
            out.append(tid)
    return out


def myspace_channel_sources(topic_id=None, sources=None, path=None, status='active'):
    """Return active channel rows feeding MySpace-only topics.

    If ``topic_id`` is given (with or without ``myspace:``), only rows matching
    that MySpace topic are returned. Otherwise all active channel rows with at
    least one ``myspace:*`` topic are returned.
    """
    rows = load_sources(path) if sources is None else sources
    wanted = myspace_topic_id(topic_id) if is_myspace_topic(topic_id) else (str(topic_id) if topic_id else None)
    matched = []
    for source in rows:
        if not isinstance(source, dict):
            continue
        if source.get('type') != 'channel' or not source.get('external_id'):
            continue
        if status is not None and source.get('status') != status:
            continue
        tids = myspace_topics_for_source(source)
        if not tids:
            continue
        if wanted is not None and wanted not in tids:
            continue
        matched.append(source)
    return matched


def load_sources(path=None):
    """Return every source row from ``sources.yaml``."""
    target = Path(path or DEFAULT_SOURCES)
    payload = yaml.safe_load(target.read_text(encoding='utf8')) or {}
    return payload.get('sources') or []


def sources_for_topic(topic, sources=None, path=None, status='active'):
    """Return source rows that may feed ``topic`` (and match ``status``)."""
    rows = load_sources(path) if sources is None else sources
    return [
        source for source in rows
        if topic in (source.get('topics') or [])
        and (status is None or source.get('status') == status)
    ]


def channel_sources_for_topic(topic, sources=None, path=None, status='active'):
    """Return active channel rows for a topic that have a YouTube id."""
    return [
        source for source in sources_for_topic(topic, sources=sources, path=path, status=status)
        if source.get('type') == 'channel' and source.get('external_id')
    ]


def channel_from_source(source):
    """Map a sources.yaml row to the legacy channel-config shape."""
    row = {
        'name': source.get('display_name') or source.get('id'),
        'youtube_channel_id': source.get('external_id'),
        'handle': source.get('handle') or '',
        '_source_id': source.get('id'),
    }
    for key in ('source_group', 'source_badge', 'min_duration_seconds'):
        if source.get(key) is not None:
            row[key] = source.get(key)
    myspace_topics = myspace_topics_for_source(source)
    if myspace_topics:
        row['myspace_topics'] = myspace_topics
    return row


def community_sources(sources=None, path=None, status='active'):
    """Return configured community consensus rows (e.g. HN, Lobste.rs)."""
    return [
        source for source in sources_for_topic('community', sources=sources, path=path, status=status)
        if source.get('type') == 'community'
    ]


def source_metadata_by_channel_id(sources=None, path=None, status='active'):
    """Map YouTube channel_id -> optional display/filter metadata from sources.yaml."""
    rows = load_sources(path) if sources is None else sources
    mapping = {}
    for source in rows:
        if not isinstance(source, dict) or source.get('type') != 'channel':
            continue
        if status is not None and source.get('status') != status:
            continue
        channel_id = source.get('external_id')
        if not channel_id:
            continue
        meta = {}
        for key in ('source_group', 'source_badge', 'min_duration_seconds'):
            if source.get(key) is not None:
                meta[key] = source.get(key)
        if meta:
            mapping[channel_id] = meta
    return mapping


def channels_for_topic(topic, legacy_channels=(), path=None, status='active'):
    """Union legacy channel rows with active sources.yaml rows for ``topic``.

    Legacy rows come first so their display names/handles remain stable.  Rows
    are deduplicated by YouTube channel id; the two intentional Latent Space
    ids remain distinct because they are different channels.
    """
    merged = []
    seen = set()
    for channel in legacy_channels or ():
        channel_id = channel.get('youtube_channel_id')
        if channel_id and channel_id in seen:
            continue
        if channel_id:
            seen.add(channel_id)
        merged.append(dict(channel))
    for source in channel_sources_for_topic(topic, path=path, status=status):
        channel_id = source.get('external_id')
        if not channel_id or channel_id in seen:
            continue
        seen.add(channel_id)
        merged.append(channel_from_source(source))
    return merged
