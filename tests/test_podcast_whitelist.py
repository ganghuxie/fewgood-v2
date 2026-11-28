from ytrec.podcast_whitelist import (
    MIN_DURATION,
    load_podcast_channels,
    podcast_has_structural_density,
    podcast_quality_gate,
)
from ytrec.core import build_picks, is_podcast_chitchat_blocked, is_podcast_topic_video, language_gate

CROSSROADS_ID = 'UC33VP_gIBzCVcEvaGKBocZA'


def test_whitelist_has_named_shows_and_duration():
    payload, channels, minimum = load_podcast_channels()
    names = {channel['name'] for channel in channels}
    for required in ('Dwarkesh', 'Lex Fridman', 'Acquired', "Lenny's Podcast", '20VC', 'Latent Space', 'No Priors', '硅谷101', '晚点 LatePost', '乱翻书'):
        assert required in names
    assert minimum >= 1800
    assert MIN_DURATION == 1800


def test_short_episode_would_be_dropped():
    short = dict(title='x', default_audio_language='en', duration_seconds=1799)
    assert language_gate(short)
    assert short['duration_seconds'] < MIN_DURATION
    assert podcast_quality_gate(short) == (False, 'short')


def test_zhang_xiaojun_label_is_correct():
    payload, channels, minimum = load_podcast_channels()
    names = {channel['name'] for channel in channels}
    assert '张小玺' not in names
    xiaojun = next(channel for channel in channels if channel['name'] == '张小珺')
    assert xiaojun['handle'] == 'xiaojunpodcast'
    assert xiaojun['youtube_channel_id'] == 'UC3Sv1JuKpbOx3csUO8FAo5g'
    assert xiaojun['youtube_title'] == 'Zhang Xiaojun Podcast'


def test_chinese_podcast_topic_chitchat_and_structural_density_gates():
    crossroads_tech = {
        'id': 'cr-tech',
        'title': '深度对谈 AI 大模型与芯片创业',
        'channel': '罗永浩的十字路口',
        'channel_id': CROSSROADS_ID,
        'duration_seconds': 3600,
        'default_audio_language': 'zh',
        'description': '00:00 开场\n15:00 大模型算力与工程实践讨论，内容详尽扎实。',
    }
    crossroads_casual = {
        'id': 'cr-casual',
        'title': '和老朋友聊聊生活感悟与美食',
        'channel': '罗永浩的十字路口',
        'channel_id': CROSSROADS_ID,
        'duration_seconds': 3600,
        'default_audio_language': 'zh',
        'description': '本期聊聊日常生活和旅行趣事，适合周末放松收听的长时间对话记录。' * 2,
    }
    chitchat = {
        'id': 'sv-clip',
        'title': '直播回放：周末闲聊与花絮切片',
        'channel': '硅谷101',
        'channel_id': 'UCd5AYYgeVHSO8eafpnkix6A',
        'duration_seconds': 2400,
        'default_audio_language': 'zh',
        'description': '本期聊了AI大模型技术趋势与硅谷最新行业观察，干货满满欢迎收听。' * 2,
    }
    thin_desc = {
        'id': 'thin-1',
        'title': 'AI 基础设施深度访谈',
        'channel': '晚点 LatePost',
        'channel_id': 'UCy5_zPTtj0aW8Tg8v3UpNNw',
        'duration_seconds': 2400,
        'default_audio_language': 'zh',
        'description': '欢迎订阅关注 https://example.com/sub',
    }

    assert is_podcast_topic_video(crossroads_tech) is True
    assert is_podcast_topic_video(crossroads_casual) is False
    assert is_podcast_chitchat_blocked(chitchat) is True
    assert podcast_has_structural_density(crossroads_tech) is True
    assert podcast_has_structural_density(thin_desc) is False

    assert podcast_quality_gate(crossroads_tech) == (True, None)
    assert podcast_quality_gate(crossroads_casual) == (False, 'topic_gate')
    assert podcast_quality_gate(chitchat) == (False, 'chitchat')
    assert podcast_quality_gate(thin_desc) == (False, 'low_density')

    picks = build_picks({
        'community': {'videos': []},
        'ai': {'videos': []},
        'podcast': {'videos': [crossroads_casual, chitchat]},
    })
    assert picks['videos'] == []
