"""Filter, label, and refresh behavior for the 工具教程 channel."""
from datetime import datetime, timezone
import json
from pathlib import Path
import subprocess

import pytest
import yaml

from ytrec.tutorials import (
    build_seed_payload,
    curate_tutorials,
    load_config,
    near_duplicate,
    screen_tutorial,
    tutorials_feed,
)

ROOT = Path(__file__).resolve().parents[1]
NOW = datetime(2026, 12, 5, tzinfo=timezone.utc)
CONFIG = load_config(ROOT / 'config/tutorial_sources.yaml')

EXPECTED_FRESHNESS = {
    'CODaDnHwe2M': 'current',
    'aEK0bvZDNFg': 'current',
    'MkVcHbviYOw': 'current',
    'l6cr7gy5l9E': 'current',
    'ifW-Aj9LOXQ': 'current',
    'xBSLmwVTsRc': 'current',
    '1ruyEeWvEbY': 'current',
    '2ocXTWgzZk8': 'current',
    'Lp3HxGLQBfk': 'current',
    'px7XlbYgk7I': 'outdated',
    '7XzjQa8z0uc': 'current',
    'oBvuhcdSsuw': 'current',
    'o3CX_Y59_74': 'current',
    '6eBSHbLKuN0': 'outdated',
    'gv0WHhKelSE': 'outdated',
    'ntDIxaeo3Wg': 'current',
    'C2GpeepcmYs': 'current',
    'kZ-zzHVUrO4': 'outdated',
}
OFFICIAL_IDS = {'CODaDnHwe2M', 'aEK0bvZDNFg', 'px7XlbYgk7I', '6eBSHbLKuN0', 'gv0WHhKelSE'}
X_SOURCES = {
    'MkVcHbviYOw': 'https://x.com/petergyang/status/2089401696946634801',
    'l6cr7gy5l9E': 'https://x.com/petergyang/status/2099502180378296394',
}
MUSE_IDS = {'xBSLmwVTsRc', '1ruyEeWvEbY', '2ocXTWgzZk8', 'Lp3HxGLQBfk'}
SEED_ORDER = [
    'aEK0bvZDNFg', 'CODaDnHwe2M', 'l6cr7gy5l9E', 'MkVcHbviYOw', 'ifW-Aj9LOXQ',
    'xBSLmwVTsRc', '1ruyEeWvEbY', '2ocXTWgzZk8', 'Lp3HxGLQBfk',
    'oBvuhcdSsuw', '7XzjQa8z0uc', 'o3CX_Y59_74', 'px7XlbYgk7I',
    'C2GpeepcmYs', 'ntDIxaeo3Wg', 'gv0WHhKelSE', '6eBSHbLKuN0', 'kZ-zzHVUrO4',
]


def _video(**overrides):
    base = {
        'id': 'aaaaaaaaaaa',
        'title': 'How to Use Grok Bot',
        'description': 'A follow-along tutorial.',
        'channel': 'Grok',
        'channel_id': 'UCxgo0OMZU9SiaYpJsuZKWkQ',
        'published_at': '2026-11-01T04:00:00Z',
        'duration_seconds': 600,
        'view_count': 10,
    }
    base.update(overrides)
    return base


def _decision(video, config=CONFIG):
    decision, record = screen_tutorial(video, config, now=NOW)
    return decision, record


def test_approved_seed_is_labeled_and_ranked():
    payload = build_seed_payload(CONFIG, now=NOW)
    videos = payload['videos']
    assert [video['id'] for video in videos] == SEED_ORDER
    assert set(EXPECTED_FRESHNESS) == {video['id'] for video in videos}
    by_id = {video['id']: video for video in videos}
    for video_id, freshness in EXPECTED_FRESHNESS.items():
        video = by_id[video_id]
        assert video['freshness'] == freshness
        assert video['source_type'] == ('官方' if video_id in OFFICIAL_IDS else '大神')
        assert video['tool'] in {'grok-bot', 'muse', 'codex', 'claude-code'}
        assert video['tool_label']
        assert video['duration_seconds'] >= 60
        assert video['seed'] is True
        assert video.get('x_source', '') == X_SOURCES.get(video_id, '')
        if video_id in MUSE_IDS:
            assert '地区限制' in video['region_note']
        else:
            assert video['region_note'] == ''
    assert payload['pending'] == []


def test_committed_feed_contains_the_approved_seed():
    feed = json.loads((ROOT / 'site/src/data/tutorials.json').read_text(encoding='utf8'))
    ids = [video['id'] for video in feed['videos']]
    assert set(EXPECTED_FRESHNESS) <= set(ids)
    zh = json.loads((ROOT / 'site/src/data/zh.json').read_text(encoding='utf8'))['videos']
    public = json.loads((ROOT / 'site/public/zh.json').read_text(encoding='utf8'))['videos']
    for seed in CONFIG['seeds']:
        for store in (zh, public):
            entry = store[seed['id']]
            assert entry['title_zh'] == seed['title_zh']
            assert entry['blurb_zh'] == seed['blurb_zh']


def test_hard_filters_drop_shorts_wrong_products_and_non_howto():
    short, _ = _decision(_video(duration_seconds=45, title='Grok Bot in 45 seconds'))
    assert short == 'short'
    shorts_link, _ = _decision(_video(link='https://www.youtube.com/shorts/aaaaaaaaaaa', title='Grok Bot #shorts'))
    assert shorts_link == 'short'
    trading, _ = _decision(_video(title='Grok Bot trading bot tutorial for crypto'))
    assert trading == 'wrong_product'
    news, _ = _decision(_video(title='Grok explains the news today'))
    assert news == 'off_topic'
    musescore, _ = _decision(_video(
        title='How to use MuseScore',
        channel='Kevin Stratvert',
        channel_id='UCfJT_eYDTmDE-ovKaxVE1ig',
    ))
    assert musescore == 'wrong_product'
    old_model, _ = _decision(_video(
        title='What is the OpenAI Codex model',
        description='A 2021 explainer of the Codex model.',
        channel='OpenAI',
        channel_id='UCXZCJLdBC09xxGZ6gcdrc6A',
        published_at='2021-08-10T04:00:00Z',
        duration_seconds=400,
    ))
    assert old_model == 'obsolete_era'
    chat, _ = _decision(_video(
        title='Claude chat tips for better prompts',
        channel='Anthropic',
        channel_id='UCrDwWp7EBBv4NwvScIpBDOA',
    ))
    assert chat == 'off_topic'
    launch, _ = _decision(_video(
        title='Announcing Claude Code',
        channel='Anthropic',
        channel_id='UCrDwWp7EBBv4NwvScIpBDOA',
    ))
    assert launch == 'not_howto'
    podcast, _ = _decision(_video(
        title='Claude Code podcast interview',
        channel='Anthropic',
        channel_id='UCrDwWp7EBBv4NwvScIpBDOA',
    ))
    assert podcast == 'not_howto'
    review, _ = _decision(_video(
        title='Honest review of Claude Code',
        channel='Anthropic',
        channel_id='UCrDwWp7EBBv4NwvScIpBDOA',
    ))
    assert review == 'not_howto'
    kept_decision, kept = _decision(_video(
        title='Claude Code walkthrough for developers',
        channel='Anthropic',
        channel_id='UCrDwWp7EBBv4NwvScIpBDOA',
    ))
    assert kept_decision == 'keep'
    assert kept['tool'] == 'claude-code'
    assert kept['source_type'] == '官方'
    assert kept['freshness'] == 'current'


def test_unknown_channel_is_pending_not_live():
    decision, record = _decision(_video(
        id='bbbbbbbbbbb',
        title='How to Use Grok Bot',
        channel='Some New Creator',
        channel_id='UCunknownchannelxxxxxxxx',
    ))
    assert decision == 'pending'
    curated = curate_tutorials([_video(
        id='bbbbbbbbbbb',
        title='How to Use Grok Bot',
        channel='Some New Creator',
        channel_id='UCunknownchannelxxxxxxxx',
    )], CONFIG, now=NOW)
    assert curated['videos'] == []
    assert curated['pending'][0]['reason'] == 'unknown_channel'
    assert curated['pending'][0]['id'] == 'bbbbbbbbbbb'
    assert record['reason'] == 'unknown_channel'


def test_unplayable_videos_are_dropped():
    private, _ = _decision(_video(privacy_status='private'))
    assert private == 'not_public'
    blocked, _ = _decision(_video(embeddable=False))
    assert blocked == 'not_embeddable'
    raw_blocked, _ = _decision(_video(raw={'id': 'aaaaaaaaaaa', 'status': {'privacyStatus': 'public', 'uploadStatus': 'processed', 'embeddable': False}}))
    assert raw_blocked == 'not_embeddable'


def test_near_duplicates_keep_the_newer_lesson_and_protect_seeds():
    older = _video(id='oldlesson111', title='Grok Bot 201 workshop', published_at='2026-10-01T04:00:00Z', duration_seconds=3000)
    newer = _video(id='newlesson111', title='Grok Bot 201 workshop replay', published_at='2026-11-02T04:00:00Z', duration_seconds=2000)
    assert near_duplicate(
        {**older, 'tool': 'grok-bot'},
        {**newer, 'tool': 'grok-bot'},
    )
    different = _video(
        id='othertopic1', title='Grok Bot use cases for travel',
        channel='Peter Yang', channel_id='UCnpBg7yqNauHtlNSpOl5-cg',
    )
    curated = curate_tutorials([older, newer, different], CONFIG, now=NOW)
    ids = {video['id'] for video in curated['videos']}
    assert 'newlesson111' in ids
    assert 'oldlesson111' not in ids
    assert 'othertopic1' in ids

    seed_dup = _video(id='CODaDnHwe2M', title='Grok Bot 101', published_at='2026-11-16T04:00:00Z', duration_seconds=3464)
    copy = _video(id='copylesson11', title='Grok Bot 101 full workshop', published_at='2026-12-01T04:00:00Z', duration_seconds=4000)
    protected = curate_tutorials([seed_dup, copy], CONFIG, now=NOW)
    protected_ids = {video['id'] for video in protected['videos']}
    assert 'CODaDnHwe2M' in protected_ids
    assert 'copylesson11' not in protected_ids


def test_cap_keeps_every_compliant_seed_and_only_a_few_extras():
    config = json.loads(json.dumps(CONFIG))
    config['max_per_tool'] = 2
    extra = _video(id='extralesson1', title='Grok Bot setup tutorial', published_at='2026-12-01T04:00:00Z')
    from ytrec.tutorials import seed_records
    curated = curate_tutorials([*seed_records(config), extra], config, now=NOW)
    grok = [video['id'] for video in curated['videos'] if video['tool'] == 'grok-bot']
    assert set(video_id for video_id, _fresh in EXPECTED_FRESHNESS.items() if video_id in {
        'CODaDnHwe2M', 'aEK0bvZDNFg', 'MkVcHbviYOw', 'l6cr7gy5l9E', 'ifW-Aj9LOXQ',
    }) <= set(grok)
    assert 'extralesson1' not in grok


def test_refresh_pins_seeds_and_does_not_search_when_the_tool_is_full(tmp_path, monkeypatch):
    config = {
        'label': '工具教程',
        'freshness_days': 365,
        'min_duration_seconds': 60,
        'max_per_tool': 6,
        'keyword_search_cap': 4,
        'keyword_search_min_current': 2,
        'tools': [{
            'id': 'grok-bot',
            'label': 'Grok Bot',
            'keywords': ['Grok Bot tutorial'],
            'channels': [{
                'name': 'Grok',
                'handle': 'Grok',
                'youtube_channel_id': 'UCxgo0OMZU9SiaYpJsuZKWkQ',
                'role': 'official',
                'weight': 100,
            }],
        }],
        'pending_channels': [],
        'seeds': [{
            'id': 'CODaDnHwe2M',
            'tool': 'grok-bot',
            'title': 'Grok Bot 101',
            'title_zh': '入门',
            'blurb_zh': '跟着做',
            'channel': 'Grok',
            'channel_id': 'UCxgo0OMZU9SiaYpJsuZKWkQ',
            'duration_seconds': 3464,
            'published_at': '2026-11-16T04:00:00Z',
            'view_count': 10,
        }, {
            'id': 'aEK0bvZDNFg',
            'tool': 'grok-bot',
            'title': 'Grok Bot 201',
            'title_zh': '进阶',
            'blurb_zh': '串起来',
            'channel': 'Grok',
            'channel_id': 'UCxgo0OMZU9SiaYpJsuZKWkQ',
            'duration_seconds': 3492,
            'published_at': '2026-11-18T04:00:00Z',
            'view_count': 11,
        }],
    }
    config_path = tmp_path / 'tutorial_sources.yaml'
    config_path.write_text(yaml.safe_dump(config, allow_unicode=True), encoding='utf8')
    calls = []

    def rss(_channel_id):
        return [
            {'id': 'launchvid111', 'title': 'Announcing Grok Bot', 'description': '', 'published_at': '2026-12-01T00:00:00Z', 'link': 'https://www.youtube.com/watch?v=launchvid111'},
            {'id': 'newhowto1111', 'title': 'Grok Bot tutorial for beginners', 'description': 'Follow along.', 'published_at': '2026-12-02T00:00:00Z', 'channel': 'Grok'},
        ]

    class FakeClient:
        def get(self, url, params, youtube=True):
            calls.append(url)
            if url.endswith('search'):
                return {'items': [{
                    'id': {'videoId': 'outsider111'},
                    'snippet': {
                        'title': 'Grok Bot tutorial',
                        'description': '',
                        'channelTitle': 'Random',
                        'channelId': 'UCnotallowlistedxxxxxxx',
                        'publishedAt': '2026-12-03T00:00:00Z',
                    },
                }]}
            ids = set((params.get('id') or '').split(','))
            items = []
            for video_id, title, duration in (
                ('CODaDnHwe2M', 'Grok Bot 101', 'PT57M44S'),
                ('aEK0bvZDNFg', 'Grok Bot 201', 'PT58M12S'),
                ('newhowto1111', 'Grok Bot tutorial for beginners', 'PT12M'),
            ):
                if video_id in ids:
                    items.append({
                        'id': video_id,
                        'snippet': {
                            'title': title,
                            'description': 'A workshop.',
                            'channelTitle': 'Grok',
                            'channelId': 'UCxgo0OMZU9SiaYpJsuZKWkQ',
                            'publishedAt': '2026-12-02T00:00:00Z',
                        },
                        'contentDetails': {'duration': duration},
                        'statistics': {'viewCount': '20'},
                        'status': {'privacyStatus': 'public', 'uploadStatus': 'processed', 'embeddable': True},
                    })
            return {'items': items}

    monkeypatch.setenv('YOUTUBE_API_KEY', 'test-key')
    output = tmp_path / 'data'
    payload = tutorials_feed(
        config_path, client=FakeClient(), output=output, seed_only=False,
        rss_fetcher=rss, now=NOW, sync_zh=False,
    )
    ids = [video['id'] for video in payload['videos']]
    assert 'CODaDnHwe2M' in ids
    assert 'aEK0bvZDNFg' in ids
    assert 'newhowto1111' in ids
    assert 'launchvid111' not in ids
    assert not any(url.endswith('search') for url in calls)
    assert json.loads((output / 'tutorials.json').read_text(encoding='utf8'))['videos']


def test_refresh_keeps_published_tutorials_missing_from_rss(tmp_path, monkeypatch):
    """A lesson that has left the latest RSS page stays until it fails screening."""
    config = {
        'label': '工具教程',
        'freshness_days': 365,
        'min_duration_seconds': 60,
        'max_per_tool': 6,
        'keyword_search_cap': 0,
        'keyword_search_min_current': 2,
        'tools': [{
            'id': 'grok-bot',
            'label': 'Grok Bot',
            'keywords': ['Grok Bot tutorial'],
            'channels': [{
                'name': 'Grok',
                'handle': 'Grok',
                'youtube_channel_id': 'UCxgo0OMZU9SiaYpJsuZKWkQ',
                'role': 'official',
                'weight': 100,
            }],
        }],
        'pending_channels': [],
        'seeds': [],
    }
    config_path = tmp_path / 'tutorial_sources.yaml'
    config_path.write_text(yaml.safe_dump(config, allow_unicode=True), encoding='utf8')
    output = tmp_path / 'data'
    output.mkdir()

    def published(video_id, title, fetched_at):
        return {
            'id': video_id,
            'title': title,
            'description': 'Follow along.',
            'channel': 'Grok',
            'channel_id': 'UCxgo0OMZU9SiaYpJsuZKWkQ',
            'published_at': '2026-10-01T04:00:00Z',
            'duration_seconds': 900,
            'view_count': 40,
            'tool': 'grok-bot',
            'tool_label': 'Grok Bot',
            'source_type': '官方',
            'source_weight': 100,
            'freshness': 'current',
            'seed': False,
            '_metadata_fetched_at': fetched_at,
        }

    (output / 'tutorials.json').write_text(json.dumps({
        'generated_at': '2026-12-04T00:00:00Z',
        'videos': [
            published('keptfresh111', 'Grok Bot tutorial that left the RSS page', '2026-12-04T00:00:00Z'),
            published('keptstale111', 'Grok Bot walkthrough with expired metadata', '2025-01-01T00:00:00Z'),
            published('goneoffline1', 'Grok Bot guide that went offline', '2025-01-01T00:00:00Z'),
        ],
    }), encoding='utf8')
    requested = []

    class FakeClient:
        def get(self, url, params, youtube=True):
            assert not url.endswith('search')
            ids = [video_id for video_id in (params.get('id') or '').split(',') if video_id]
            requested.extend(ids)
            items = []
            if 'keptstale111' in ids:
                items.append({
                    'id': 'keptstale111',
                    'snippet': {
                        'title': 'Grok Bot walkthrough with expired metadata',
                        'description': 'Follow along.',
                        'channelTitle': 'Grok',
                        'channelId': 'UCxgo0OMZU9SiaYpJsuZKWkQ',
                        'publishedAt': '2026-10-01T04:00:00Z',
                    },
                    'contentDetails': {'duration': 'PT15M'},
                    'statistics': {'viewCount': '41'},
                    'status': {'privacyStatus': 'public', 'uploadStatus': 'processed', 'embeddable': True},
                })
            return {'items': items}

    monkeypatch.setenv('YOUTUBE_API_KEY', 'test-key')
    payload = tutorials_feed(
        config_path, client=FakeClient(), output=output, rss_fetcher=lambda _channel: [],
        now=NOW, sync_zh=False,
    )
    ids = {video['id'] for video in payload['videos']}
    assert 'keptfresh111' in ids
    assert 'keptstale111' in ids
    assert 'goneoffline1' not in ids
    assert 'keptfresh111' not in requested
    assert 'keptstale111' in requested
    assert 'goneoffline1' in requested


def test_keyword_search_sends_unknown_channels_to_pending(tmp_path, monkeypatch):
    config = {
        'label': '工具教程',
        'freshness_days': 365,
        'min_duration_seconds': 60,
        'max_per_tool': 6,
        'keyword_search_cap': 1,
        'keyword_search_min_current': 2,
        'tools': [{
            'id': 'muse',
            'label': 'Muse',
            'region_note': 'Meta Muse 可能有地区限制，部分步骤无法在所有地区复现。',
            'keywords': ['Meta Muse tutorial'],
            'channels': [{
                'name': 'Kevin Stratvert',
                'handle': 'KevinStratvert',
                'youtube_channel_id': 'UCfJT_eYDTmDE-ovKaxVE1ig',
                'role': 'expert',
                'weight': 80,
            }],
        }],
        'pending_channels': [],
        'seeds': [],
    }
    config_path = tmp_path / 'tutorial_sources.yaml'
    config_path.write_text(yaml.safe_dump(config, allow_unicode=True), encoding='utf8')

    class FakeClient:
        def get(self, url, params, youtube=True):
            if url.endswith('search'):
                return {'items': [{
                    'id': {'videoId': 'outsider111'},
                    'snippet': {
                        'title': 'How to Use Meta Muse',
                        'description': '',
                        'channelTitle': 'Random',
                        'channelId': 'UCnotallowlistedxxxxxxx',
                        'publishedAt': '2026-12-03T00:00:00Z',
                    },
                }, {
                    'id': {'videoId': 'kevinmuse11'},
                    'snippet': {
                        'title': 'How to Use Meta Muse',
                        'description': 'Beginner tutorial.',
                        'channelTitle': 'Kevin Stratvert',
                        'channelId': 'UCfJT_eYDTmDE-ovKaxVE1ig',
                        'publishedAt': '2026-12-03T00:00:00Z',
                    },
                }]}
            ids = set((params.get('id') or '').split(','))
            items = []
            if 'kevinmuse11' in ids:
                items.append({
                    'id': 'kevinmuse11',
                    'snippet': {
                        'title': 'How to Use Meta Muse',
                        'description': 'Beginner tutorial.',
                        'channelTitle': 'Kevin Stratvert',
                        'channelId': 'UCfJT_eYDTmDE-ovKaxVE1ig',
                        'publishedAt': '2026-12-03T00:00:00Z',
                    },
                    'contentDetails': {'duration': 'PT8M'},
                    'statistics': {'viewCount': '30'},
                    'status': {'privacyStatus': 'public', 'uploadStatus': 'processed', 'embeddable': True},
                })
            return {'items': items}

    monkeypatch.setenv('YOUTUBE_API_KEY', 'test-key')
    payload = tutorials_feed(
        config_path, client=FakeClient(), output=tmp_path / 'out', rss_fetcher=lambda _channel: [],
        now=NOW, sync_zh=False,
    )
    assert [video['id'] for video in payload['videos']] == ['kevinmuse11']
    assert payload['videos'][0]['tool'] == 'muse'
    assert payload['videos'][0]['source_type'] == '大神'
    assert '地区限制' in payload['videos'][0]['region_note']
    assert payload['pending'][0]['id'] == 'outsider111'
    assert payload['pending'][0]['reason'] == 'unknown_channel'
    assert payload['searches'] == 1


def test_missing_api_key_points_at_seed_only(monkeypatch):
    monkeypatch.delenv('YOUTUBE_API_KEY', raising=False)
    with pytest.raises(RuntimeError, match='--seed-only'):
        tutorials_feed(seed_only=False, sync_zh=False)


def test_tutorial_card_labels_render_tool_source_freshness_and_x_source():
    subprocess.run(['node', '--input-type=module', '-e', r'''
import assert from 'node:assert/strict';
import { renderTutorialCardExtra, renderTutorialDetailHtml, tutorialFacts } from './site/src/lib/tutorial-labels.mjs';
import { pageUrl, sortVideos } from './site/src/lib/pagination.mjs';

const current = renderTutorialCardExtra({
  tool: 'grok-bot', tool_label: 'Grok Bot', source_type: '大神', freshness: 'current',
  x_source: 'https://x.com/petergyang/status/1', region_note: '',
  zh: { blurb_zh: '手把手搭五个 Bot。' },
});
assert.match(current, /Grok Bot/);
assert.match(current, /大神/);
assert.match(current, /当前/);
assert.match(current, /来自 X/);
assert.match(current, /手把手搭五个 Bot。/);
assert.doesNotMatch(current, /<a /);

const stale = renderTutorialDetailHtml({
  tool_label: 'Codex', source_type: '官方', freshness: 'outdated',
  region_note: '', x_source: '',
});
assert.match(stale, /可能过时/);
assert.match(stale, /官方/);
assert.doesNotMatch(stale, /来自 X/);

const muse = renderTutorialDetailHtml({
  tool_label: 'Muse', source_type: '大神', freshness: 'current',
  region_note: 'Meta Muse 可能有地区限制，部分步骤无法在所有地区复现。',
  x_source: 'https://x.com/Muse/status/1',
});
assert.match(muse, /可能有地区限制/);
assert.match(muse, /href="https:\/\/x\.com\/Muse\/status\/1"/);
assert.match(muse, /X 来源帖/);

const cardRegion = renderTutorialCardExtra({
  tool_label: 'Muse', source_type: '大神', freshness: 'current', region_note: '长说明',
});
assert.match(cardRegion, /可能有地区限制/);
assert.doesNotMatch(cardRegion, /长说明/);

assert.equal(tutorialFacts({ title: 'plain' }), null);
assert.equal(pageUrl('tutorials', 1), '/tutorials/');
assert.equal(pageUrl('tutorials', 2), '/tutorials/page/2/');
const ranked = [{ id: 'b', view_count: 1 }, { id: 'a', view_count: 99 }];
assert.deepEqual(sortVideos(ranked, 'tutorials').map(video => video.id), ['b', 'a']);
'''], cwd=ROOT, check=True)
