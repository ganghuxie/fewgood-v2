import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

from ytrec import myspace_feed
from ytrec import offline
from ytrec.build_topics import build_topics
from ytrec.core import build_picks
from ytrec.sources import myspace_channel_sources, sources_for_topic
from ytrec.zh import load_inventory_videos

ROOT = Path(__file__).resolve().parents[1]


def _recent_iso(days=1):
    return (datetime.now(timezone.utc) - timedelta(days=days)).isoformat().replace('+00:00', 'Z')


def test_parse_channel_rss_rich_filters_shorts_and_extracts_fields():
    xml = """<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015"
      xmlns:media="http://search.yahoo.com/mrss/"
      xmlns="http://www.w3.org/2005/Atom">
  <title>Test Channel</title>
  <author><name>Test Channel</name></author>
  <entry>
    <id>yt:video:short000001</id>
    <yt:videoId>short000001</yt:videoId>
    <yt:channelId>UCtest000000000000000001</yt:channelId>
    <title>Quick Trick #shorts</title>
    <link rel="alternate" href="https://www.youtube.com/shorts/short000001"/>
    <published>2026-11-27T12:00:00+00:00</published>
    <media:group>
      <media:description>Short vertical clip</media:description>
      <media:community><media:statistics views="9000"/></media:community>
    </media:group>
  </entry>
  <entry>
    <id>yt:video:long0000001</id>
    <yt:videoId>long0000001</yt:videoId>
    <yt:channelId>UCtest000000000000000001</yt:channelId>
    <title>How Dishwashers Actually Work</title>
    <link rel="alternate" href="https://www.youtube.com/watch?v=long0000001"/>
    <published>2026-11-26T12:00:00+00:00</published>
    <media:group>
      <media:description>Deep dive into modern dishwasher engineering.</media:description>
      <media:community><media:statistics views="420000"/></media:community>
    </media:group>
  </entry>
</feed>
"""
    entries = myspace_feed.parse_channel_rss_rich(xml)
    assert len(entries) == 2
    assert entries[0]['id'] == 'short000001'
    assert entries[0]['is_short'] is True
    assert entries[1]['id'] == 'long0000001'
    assert entries[1]['is_short'] is False
    assert entries[1]['view_count'] == 420000
    assert 'dishwasher engineering' in entries[1]['description']


def test_curated_myspace_feed_rss_preview_and_api_gates_stay_isolated(tmp_path, monkeypatch):
    sources_yaml = tmp_path / 'sources.yaml'
    sources_yaml.write_text(
        json.dumps({
            'sources': [
                {
                    'id': 'test-wander',
                    'type': 'channel',
                    'external_id': 'UCwander0000000000000001',
                    'handle': 'testwander',
                    'display_name': 'Test Wander',
                    'tier': 3,
                    'daily_cap': 1,
                    'language': 'en',
                    'status': 'active',
                    'min_duration_seconds': 720,
                    'topics': ['myspace:wanderlust'],
                },
                {
                    'id': 'test-explore',
                    'type': 'channel',
                    'external_id': 'UCexplor0000000000000001',
                    'handle': 'testexplore',
                    'display_name': 'Test Explore',
                    'tier': 3,
                    'daily_cap': 1,
                    'language': 'en',
                    'status': 'active',
                    'topics': ['editorial'],
                },
            ]
        }),
        encoding='utf8',
    )
    assert [s['id'] for s in myspace_channel_sources(path=sources_yaml)] == ['test-wander']
    assert [s['id'] for s in sources_for_topic('editorial', path=sources_yaml)] == ['test-explore']

    def fake_rss(cid):
        assert cid == 'UCwander0000000000000001'
        return [
            {
                'id': 'wanderShort',
                'title': 'Tokyo #shorts',
                'channel': 'Test Wander',
                'channel_id': cid,
                'published_at': _recent_iso(1),
                'description': 'Short',
                'view_count': 1000,
                'link': 'https://www.youtube.com/shorts/wanderShort',
                'is_short': True,
            },
            {
                'id': 'wanderTooSh',
                'title': 'Quick 4m walk',
                'channel': 'Test Wander',
                'channel_id': cid,
                'published_at': _recent_iso(2),
                'description': 'Under 12m threshold',
                'view_count': 5000,
                'link': 'https://www.youtube.com/watch?v=wanderTooSh',
                'is_short': False,
            },
            {
                'id': 'wanderLong1',
                'title': 'Crossing Northern Japan by Train',
                'channel': 'Test Wander',
                'channel_id': cid,
                'published_at': _recent_iso(1),
                'description': 'Full documentary journey across Hokkaido.',
                'view_count': 150000,
                'link': 'https://www.youtube.com/watch?v=wanderLong1',
                'is_short': False,
            },
        ]

    out_dir = tmp_path / 'data'
    pub_dir = tmp_path / 'public'
    monkeypatch.delenv('YOUTUBE_API_KEY', raising=False)

    preview = myspace_feed.curated_myspace_feed(
        sources_file=str(sources_yaml),
        output=str(out_dir),
        public_output=str(pub_dir),
        rss_fetcher=fake_rss,
        rss_only=True,
    )
    assert preview['mode'] == 'rss_preview'
    assert 'wanderShort' not in [v['id'] for v in preview['videos']]
    assert 'wanderLong1' in preview['topics']['wanderlust']
    assert (pub_dir / 'myspace_feed.json').exists()

    class FakeClient:
        def get(self, _url, params, youtube=False):
            assert youtube is True
            return {
                'items': [
                    {
                        'id': 'wanderTooSh',
                        'snippet': {
                            'publishedAt': _recent_iso(2),
                            'title': 'Quick 4m walk',
                            'channelTitle': 'Test Wander',
                            'channelId': 'UCwander0000000000000001',
                            'defaultAudioLanguage': 'en',
                            'description': 'Under 12m',
                        },
                        'contentDetails': {'duration': 'PT4M'},
                        'statistics': {'viewCount': '5000', 'likeCount': '100'},
                    },
                    {
                        'id': 'wanderLong1',
                        'snippet': {
                            'publishedAt': _recent_iso(1),
                            'title': 'Crossing Northern Japan by Train',
                            'channelTitle': 'Test Wander',
                            'channelId': 'UCwander0000000000000001',
                            'defaultAudioLanguage': 'en',
                            'description': 'Full documentary journey across Hokkaido.',
                        },
                        'contentDetails': {'duration': 'PT24M'},
                        'statistics': {'viewCount': '150000', 'likeCount': '9000'},
                    },
                ]
            }

    api_payload = myspace_feed.curated_myspace_feed(
        sources_file=str(sources_yaml),
        output=str(out_dir),
        public_output=str(pub_dir),
        client=FakeClient(),
        rss_fetcher=fake_rss,
        rss_only=False,
    )
    assert api_payload['mode'] == 'api'
    assert [v['id'] for v in api_payload['videos']] == ['wanderLong1']
    assert api_payload['dropped_short'] >= 1

    # Explore isolation: rebuild_offline and build_picks must never ingest myspace_feed.json.
    (out_dir / 'editorial.json').write_text(json.dumps({
        'videos': [{
            'id': 'exploreVid01',
            'title': 'Explore Science Documentary',
            'channel': 'Test Explore',
            'channel_id': 'UCexplor0000000000000001',
            'published_at': _recent_iso(1),
            'duration_seconds': 900,
            'view_count': 20000,
            'default_audio_language': 'en',
        }]
    }), encoding='utf8')
    (out_dir / 'videos.json').write_text(json.dumps({'videos': []}), encoding='utf8')
    (out_dir / 'ai.json').write_text(json.dumps({'videos': []}), encoding='utf8')
    (out_dir / 'podcast.json').write_text(json.dumps({'videos': []}), encoding='utf8')

    summary, updated = offline.rebuild_offline(root=str(out_dir), write=True)
    assert summary['picks'] == 1
    picks_ids = [v['id'] for v in updated['picks']['videos']]
    assert picks_ids == ['exploreVid01']
    assert 'wanderLong1' not in picks_ids

    # zh inventory includes myspace_feed.json videos for Chinese title/blurb enrichment.
    (out_dir / 'topics.json').write_text(json.dumps({'topics': []}), encoding='utf8')
    (out_dir / 'hn_pool.json').write_text(json.dumps({'videos': []}), encoding='utf8')
    (out_dir / 'channels.json').write_text(json.dumps({'channels': []}), encoding='utf8')
    zh_videos = load_inventory_videos('visible', data_root=str(out_dir))
    assert any(v['id'] == 'wanderLong1' for v in zh_videos)
