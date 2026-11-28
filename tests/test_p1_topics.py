import json
from pathlib import Path

from ytrec.build_topics import is_news_recap_title, retag_topic_lookup

ROOT = Path(__file__).resolve().parents[1]

EXPECTED_BRAIN_TOPICS = [
    'business-investing',
    'maker',
    'curiosity-science',
    'how-things-work',
    'tech-history',
]
EXPECTED_LIFESTYLE_TOPICS = [
    'world-lens',
    'documentary',
    'ninth-art',
    'comedy-talk',
    'wanderlust',
    'nature-wild',
    'live-music',
]
RETIRED_HARDCORE_TOPICS = {'clojure', 'cpp', 'systems', 'programming', 'conferences', 'mit'}


def _topics():
    return json.loads((ROOT / 'site/src/data/topics.json').read_text(encoding='utf8'))


def _templates():
    return json.loads((ROOT / 'site/src/data/templates.json').read_text(encoding='utf8'))


def _pool():
    return json.loads((ROOT / 'site/src/data/hn_pool.json').read_text(encoding='utf8'))['videos']


def _combined_videos_by_id():
    by_id = {video['id']: video for video in _pool() if video.get('id')}
    for filename in ('myspace_feed.json', 'music.json'):
        path = ROOT / 'site/src/data' / filename
        if not path.exists():
            continue
        payload = json.loads(path.read_text(encoding='utf8'))
        for video in payload.get('videos') or []:
            if video.get('id') and video['id'] not in by_id:
                by_id[video['id']] = video
    return by_id


def test_shipped_topic_count_is_exact_twelve_and_hardcore_retired():
    payload = _topics()
    assert payload['count'] == 12
    assert len(payload['topics']) == 12
    ids = [topic['id'] for topic in payload['topics']]
    assert ids == EXPECTED_BRAIN_TOPICS + EXPECTED_LIFESTYLE_TOPICS
    assert not (RETIRED_HARDCORE_TOPICS & set(ids))


def test_every_topic_has_enough_videos_and_keywords():
    for topic in _topics()['topics']:
        assert len(topic['video_ids']) >= 8, topic['id']
        assert len(set(topic['video_ids'])) == len(topic['video_ids']), topic['id']
        assert len(topic['keywords']) >= 5, topic['id']
        assert topic['name_zh'] and topic['aliases_en']
        assert topic['source_channel_ids']
        assert topic.get('group') in {'brain', 'lifestyle'}, topic['id']


def test_topic_display_names_are_unique():
    names = [topic['name_zh'] for topic in _topics()['topics']]
    assert len(names) == len(set(names))


def test_maker_and_how_things_work_exclude_dry_hardware_and_repair():
    topics = {topic['id']: topic for topic in _topics()['topics']}
    by_id = _combined_videos_by_id()

    maker_channels = {(by_id[vid].get('channel') or '').lower() for vid in topics['maker']['video_ids'] if vid in by_id}
    for banned in ('ben eater', 'bigclivedotcom', 'ave'):
        assert banned not in maker_channels

    how_channels = {(by_id[vid].get('channel') or '').lower() for vid in topics['how-things-work']['video_ids'] if vid in by_id}
    for banned in ('linus tech tips', 'louis rossmann', 'gamers nexus', 'der8auer en'):
        assert banned not in how_channels


def test_comedy_split_separates_world_lens_and_comedy_talk():
    topics = {topic['id']: topic for topic in _topics()['topics']}
    by_id = _combined_videos_by_id()

    world_channels = {(by_id[vid].get('channel') or '').lower() for vid in topics['world-lens']['video_ids'] if vid in by_id}
    world_titles = {(by_id[vid].get('title') or '').lower() for vid in topics['world-lens']['video_ids'] if vid in by_id}
    assert 'lastweektonight' not in world_channels
    assert not any('george carlin' in title for title in world_titles)
    assert not any('jon stewart' in title for title in world_titles)
    assert not any('rowan atkinson' in title for title in world_titles)

    comedy_titles = {(by_id[vid].get('title') or '').lower() for vid in topics['comedy-talk']['video_ids'] if vid in by_id}
    assert any('last week tonight' in title for title in comedy_titles)
    assert any('george carlin' in title for title in comedy_titles)


def test_templates_reference_known_topics_with_six_videos():
    topics = {topic['id']: topic for topic in _topics()['topics']}
    templates = _templates()['templates']
    assert len(templates) == 3
    assert [template['id'] for template in templates] == ['ai-business', 'geek-maker', 'curiosity-world']
    for template in templates:
        columns = template['columns']
        assert len(columns) == 5, template['id']
        for column in columns:
            assert column['kind'] in {'feed', 'topic'}, (template['id'], column)
            column_id = column.get('source') if column['kind'] == 'feed' else column.get('topic_id')
            column_id = column_id or column.get('id')
            assert column_id, (template['id'], column)
            if column['kind'] != 'topic':
                continue
            assert column_id in topics, f"{template['id']} references missing {column_id}"
            assert len(topics[column_id]['video_ids']) >= 6, f"{template['id']} column {column_id} under 6 videos"


def test_public_templates_match_source():
    public = json.loads((ROOT / 'site/public/templates.json').read_text(encoding='utf8'))
    assert _templates() == public


def test_hot_topics_strip_hides_when_none_added_today():
    script = (ROOT / 'site/src/scripts/myspace.js').read_text(encoding='utf8')
    assert 'topics.filter(topic => Number(topic.added_last_24h) > 0)' in script
    assert 'host.hidden = !hot.length' in script


def test_pool_ids_have_a_primary_topic():
    pool = _pool()
    lookup = json.loads((ROOT / 'site/src/data/topic_lookup.json').read_text(encoding='utf8'))
    missing = [video['id'] for video in pool if video['id'] not in lookup]
    assert not missing


def test_news_recap_is_not_retagged_as_classic_talk():
    lookup = {
        'news-recap': 'classic-talks',
        'real-ted': 'classic-talks',
        'commencement': 'classic-talks',
    }
    metadata = {
        'news-recap': {'title': 'Google Loses $500B in 12 Hours | DoorDash Buys Instacart for $17B | Kalshi Raises $1B'},
        'real-ted': {'title': 'How Great Leaders Inspire Action | Simon Sinek | TED'},
        'commencement': {'title': 'Steve Jobs Stanford Commencement Speech 2005'},
    }
    retagged, changed = retag_topic_lookup(lookup, metadata)
    assert is_news_recap_title(metadata['news-recap']['title'])
    assert not is_news_recap_title(metadata['real-ted']['title'])
    assert not is_news_recap_title(metadata['commencement']['title'])
    assert changed == 1
    assert 'news-recap' not in retagged
    assert retagged['real-ted'] == 'classic-talks'
    assert retagged['commencement'] == 'classic-talks'


def test_20vc_news_episode_has_no_classic_talk_chip():
    lookup = json.loads((ROOT / 'site/src/data/topic_lookup.json').read_text(encoding='utf8'))
    assert lookup.get('4nKt18AZDsQ') != 'classic-talks'
