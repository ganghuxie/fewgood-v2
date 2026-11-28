import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

from ytrec import __main__ as cli
from ytrec.lobsters import (
    DEFAULT_DEEPSEEK_COST_CAP_CNY,
    DEFAULT_DEEPSEEK_LIMIT,
    DEFAULT_YOUTUBE_UNIT_CAP,
    extract_lobsters_candidates,
    fetch_lobsters_stories,
    fetch_missing_metadata_bounded,
    ingest_sources,
    lobsters_standalone_gate,
    merge_lobsters_into_community,
)
from ytrec.podcast_whitelist import curated_editorial_feed
from ytrec.scoring import score_video
from ytrec.sources import community_sources, load_sources, source_metadata_by_channel_id

ROOT = Path(__file__).resolve().parents[1]

NEW_UNI_IDS = {
    'stanford-online',
    'mit-opencourseware',
    'cmu-database-group',
    'carnegie-mellon',
    'stanford-university',
    'uc-television',
    'harvard-cs50',
}
TAGGED_UNI_IDS = NEW_UNI_IDS | {'stanford-hai', 'mit-csail', 'stanford-gsb'}


def _iso_recent(days=2):
    return (datetime.now(timezone.utc) - timedelta(days=days)).isoformat().replace('+00:00', 'Z')


def test_sources_yaml_has_lobsters_and_ten_university_channels():
    rows = load_sources(ROOT / 'config' / 'sources.yaml')
    comm = {row['id']: row for row in community_sources(rows)}
    assert {'hacker-news', 'lobsters'} <= set(comm)
    assert comm['lobsters']['type'] == 'community'
    assert comm['lobsters']['tier'] == 4
    assert len(comm['lobsters']['endpoints']) >= 3

    uni = {
        row['id']: row for row in rows
        if row.get('source_group') == 'university' and row.get('status') == 'active'
    }
    assert TAGGED_UNI_IDS <= set(uni)
    for row in uni.values():
        assert row['source_badge'] == '高校公开课'
        assert int(row['min_duration_seconds']) >= 1200

    meta_map = source_metadata_by_channel_id(rows)
    assert meta_map['UCEBb1b_L6zDS3xTUrIALZOw']['source_badge'] == '高校公开课'
    assert meta_map['UCEBb1b_L6zDS3xTUrIALZOw']['min_duration_seconds'] == 1200


def test_fetch_lobsters_stories_deduplicates_and_tolerates_single_endpoint_error():
    class FakeResp:
        def __init__(self, status_code, payload):
            self.status_code = status_code
            self._payload = payload

        def json(self):
            return self._payload

    class FakeSession:
        def get(self, url, **_kwargs):
            if 'broken' in url:
                return FakeResp(503, [])
            if 'youtube.com' in url:
                return FakeResp(200, [
                    {'short_id': 's1', 'url': 'https://youtu.be/vidAlpha001', 'score': 20},
                    {'short_id': 's2', 'url': 'https://youtube.com/watch?v=vidBeta0002', 'score': 12},
                ])
            return FakeResp(200, [
                {'short_id': 's1', 'url': 'https://youtu.be/vidAlpha001', 'score': 20},
            ])

    stories, errors = fetch_lobsters_stories(
        endpoints=[
            'https://lobste.rs/domain/youtube.com.json',
            'https://lobste.rs/broken.json',
            'https://lobste.rs/t/video.json',
        ],
        session=FakeSession(),
    )
    assert len(stories) == 2
    assert len(errors) == 1
    assert 'HTTP 503' in errors[0]


def test_extract_and_merge_cross_source_prevents_duplicates_and_boosts_score():
    stories = [
        {
            'short_id': 'a1',
            'title': 'Classic HN & Lobsters Talk',
            'url': 'https://www.youtube.com/watch?v=hnShared001',
            'score': 45,
            'comment_count': 12,
            'comments_url': 'https://lobste.rs/s/a1/classic',
            'submitter_user': 'alice',
            'description_plain': 'Great engineering talk.',
            'tags': ['systems', 'video'],
        },
        {
            'short_id': 'b1',
            'title': 'Standalone Deep Dive',
            'url': 'https://youtu.be/lobOnly0002',
            'score': 28,
            'comment_count': 6,
            'comments_url': 'https://lobste.rs/s/b1/deep_dive',
            'submitter_user': 'bob',
            'description_plain': 'Detailed systems internals.',
            'tags': ['compilers'],
        },
    ]
    candidates = extract_lobsters_candidates(stories)
    assert set(candidates) == {'hnShared001', 'lobOnly0002'}

    existing = [{
        'id': 'hnShared001',
        'title': 'Classic HN & Lobsters Talk',
        'channel': 'MIT CSAIL',
        'channel_id': 'UCBpxspUNl1Th33XbugiHJzw',
        'published_at': _iso_recent(100),
        'duration_seconds': 3200,
        'view_count': 80000,
        'like_count': 2400,
        'comment_count': 120,
        'recommenders': 40,
        'months': 24,
        'span_days': 700,
        'quotes': [{'author': 'hn_user', 'text': 'Worth watching.', 'url': 'https://news.ycombinator.com/item?id=1'}],
        'community_classic': True,
    }]
    meta = {
        'lobOnly0002': {
            'id': 'lobOnly0002',
            'title': 'Standalone Deep Dive',
            'channel': 'Compilers Lab',
            'channel_id': 'UCcompilers000000000001',
            'published_at': _iso_recent(3),
            'default_audio_language': 'en',
            'duration_seconds': 1800,
            'view_count': 12000,
            'like_count': 500,
            'comment_count': 30,
        }
    }

    baseline = float(score_video(existing[0], section='community'))
    merged, stats = merge_lobsters_into_community(existing, candidates, meta)

    assert len(merged) == 2
    assert stats['cross_source_matches'] == 1
    assert stats['duplicates_prevented'] == 1
    assert stats['standalone_added'] == 1

    shared = next(v for v in merged if v['id'] == 'hnShared001')
    assert shared['community_sources'] == ['hn', 'lobsters']
    assert shared['community_source_count'] == 2
    assert shared['source_badge'] == 'HN + Lobste.rs 共识'
    assert len(shared['quotes']) == 2
    assert float(score_video(shared, section='community')) > baseline

    standalone = next(v for v in merged if v['id'] == 'lobOnly0002')
    assert standalone['recommenders'] == 0
    assert standalone['lobsters_score'] == 28
    assert standalone['source_badge'] == 'Lobste.rs 推荐'
    assert float(score_video(standalone, section='community')) > 0.0


def test_lobsters_standalone_gate_filters_short_low_score_and_clickbait():
    base_meta = {
        'id': 'v1234567890',
        'title': 'Kernel Architecture Deep Dive',
        'channel': 'Systems',
        'channel_id': 'UC1',
        'default_audio_language': 'en',
        'duration_seconds': 900,
    }
    assert lobsters_standalone_gate(base_meta, {'lobsters_score': 20, 'lobsters_stories': 1}) == (True, None)
    assert lobsters_standalone_gate(base_meta, {'lobsters_score': 6, 'lobsters_stories': 1}) == (False, 'low_lobsters_score')
    assert lobsters_standalone_gate(base_meta, {'lobsters_score': 8, 'lobsters_stories': 2}) == (True, None)
    assert lobsters_standalone_gate({**base_meta, 'duration_seconds': 450}, {'lobsters_score': 25}) == (False, 'short_duration')
    assert lobsters_standalone_gate({**base_meta, 'title': 'SHOCKING!! THIS CHANGES EVERYTHING'}, {'lobsters_score': 25}) == (False, 'heavy_clickbait')
    assert lobsters_standalone_gate({**base_meta, 'default_audio_language': 'es'}, {'lobsters_score': 25}) == (False, 'language')


def test_university_channel_enforces_20m_gate_and_attaches_source_badge(tmp_path, monkeypatch):
    monkeypatch.setenv('YOUTUBE_API_KEY', 'test-key')
    sources_path = tmp_path / 'sources.yaml'
    sources_path.write_text(
        json.dumps({
            'sources': [{
                'id': 'mit-ocw-test',
                'type': 'channel',
                'external_id': 'UCEBb1b_L6zDS3xTUrIALZOw',
                'handle': 'mitocw',
                'display_name': 'MIT OpenCourseWare',
                'tier': 2,
                'daily_cap': 1,
                'language': 'en',
                'status': 'active',
                'source_group': 'university',
                'source_badge': '高校公开课',
                'min_duration_seconds': 1200,
                'topics': ['editorial'],
            }]
        }),
        encoding='utf8',
    )

    class FakeClient:
        def get(self, _url, _params, youtube=False):
            return {
                'items': [
                    {
                        'id': 'uniShort001',
                        'snippet': {'publishedAt': _iso_recent(1), 'title': 'Course Trailer', 'channelTitle': 'MIT OpenCourseWare', 'channelId': 'UCEBb1b_L6zDS3xTUrIALZOw', 'defaultAudioLanguage': 'en'},
                        'contentDetails': {'duration': 'PT5M'},
                        'statistics': {'viewCount': '500', 'likeCount': '20'},
                    },
                    {
                        'id': 'uniLong0002',
                        'snippet': {'publishedAt': _iso_recent(1), 'title': 'Lecture 1: Linear Algebra', 'channelTitle': 'MIT OpenCourseWare', 'channelId': 'UCEBb1b_L6zDS3xTUrIALZOw', 'defaultAudioLanguage': 'en'},
                        'contentDetails': {'duration': 'PT48M'},
                        'statistics': {'viewCount': '20000', 'likeCount': '900'},
                    },
                ]
            }

    out_dir = tmp_path / 'out'
    feed = curated_editorial_feed(
        client=FakeClient(),
        output=str(out_dir),
        sources_file=str(sources_path),
        rss_fetcher=lambda _cid: [
            {'id': 'uniShort001', 'published_at': _iso_recent(1)},
            {'id': 'uniLong0002', 'published_at': _iso_recent(1)},
        ],
    )
    assert [v['id'] for v in feed['videos']] == ['uniLong0002']
    assert feed['videos'][0]['source_badge'] == '高校公开课'
    assert feed['videos'][0]['source_group'] == 'university'


def test_youtube_budget_hard_cap_and_cache_reuse():
    class CountingClient:
        def __init__(self):
            self.calls = 0

        def get(self, _url, params, youtube=False):
            self.calls += 1
            ids = params['id'].split(',')
            return {
                'items': [{
                    'id': vid,
                    'snippet': {'publishedAt': _iso_recent(1), 'title': f'Title {vid}', 'channelTitle': 'Ch', 'channelId': 'UC1', 'defaultAudioLanguage': 'en'},
                    'contentDetails': {'duration': 'PT20M'},
                    'statistics': {'viewCount': '1000', 'likeCount': '50'},
                } for vid in ids]
            }

    cached = {'cached00001': {'id': 'cached00001', 'title': 'Cached', 'duration_seconds': 1500}}
    ids = ['cached00001'] + [f'uncached{i:03d}' for i in range(120)]
    client = CountingClient()
    fetched, stats = fetch_missing_metadata_bounded(
        ids,
        cached=cached,
        client=client,
        key='test-key',
        unit_cap=2,
        dry_run=True,
    )
    assert client.calls == 2
    assert stats['cache_hits'] == 1
    assert stats['units_used'] == 2
    assert len(fetched) == 100
    assert len(stats['skipped_due_to_budget']) == 20


def test_dry_run_ingest_does_not_modify_data_and_cli_exposes_caps(tmp_path):
    data_dir = tmp_path / 'data'
    data_dir.mkdir()
    videos_file = data_dir / 'videos.json'
    original_payload = {
        'videos': [{
            'id': 'ji5_MqicxSo',
            'title': "Randy Pausch's Last Lecture",
            'channel': 'Carnegie Mellon University',
            'channel_id': 'UCf-COwmdNelXvbj-KaMCuLw',
            'published_at': '2007-12-20T00:00:00Z',
            'duration_seconds': 4587,
            'view_count': 20000000,
            'recommenders': 63,
            'months': 36,
            'span_days': 4000,
            'community_classic': True,
        }]
    }
    videos_file.write_text(json.dumps(original_payload), encoding='utf8')
    before_text = videos_file.read_text(encoding='utf8')
    report_path = tmp_path / 'report.md'

    result = ingest_sources(
        sources_path=str(ROOT / 'config' / 'sources.yaml'),
        data_root=str(data_dir),
        offline_fixture=str(ROOT / 'tests' / 'fixtures' / 'm6b_lobsters_sample.json'),
        dry_run=True,
        youtube_unit_cap=DEFAULT_YOUTUBE_UNIT_CAP,
        deepseek_cost_cap=DEFAULT_DEEPSEEK_COST_CAP_CNY,
        deepseek_limit=DEFAULT_DEEPSEEK_LIMIT,
        report_path=str(report_path),
    )
    assert videos_file.read_text(encoding='utf8') == before_text
    assert result['merge_stats']['cross_source_matches'] == 1
    assert result['merge_stats']['standalone_added'] == 2
    assert result['youtube_stats']['units_used'] == 0
    assert report_path.exists()
    report_txt = report_path.read_text(encoding='utf8')
    assert 'HN + Lobste.rs 跨源命中' in report_txt
    assert '高校公开课' in report_txt
    assert '¥2.00' in report_txt

    import inspect
    cli_src = inspect.getsource(cli.main)
    assert "'ingest-sources'" in cli_src
    assert '--youtube-unit-cap' in cli_src
    assert '--deepseek-cost-cap' in cli_src
