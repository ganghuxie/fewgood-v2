import json
import subprocess
from pathlib import Path

from ytrec.media_cache import (
    cache_media_assets,
    collect_channel_avatars,
    collect_video_ids,
)


ROOT = Path(__file__).resolve().parents[1]


def _jpeg(width, height, pad=220):
    sof = b'\x08' + height.to_bytes(2, 'big') + width.to_bytes(2, 'big') + b'\x03' + b'\x00' * 9
    header = b'\xff\xd8\xff\xe0\x00\x02\xff\xc0' + (len(sof) + 2).to_bytes(2, 'big') + sof
    return header + b'\x00' * max(0, pad - len(header))


class _FakeResponse:
    def __init__(self, status_code=200, content=b''):
        self.status_code = status_code
        self.content = content


class _FakeSession:
    def __init__(self, handler):
        self.handler = handler
        self.urls = []

    def get(self, url, timeout=10):
        del timeout
        self.urls.append(url)
        return self.handler(url)


def _write_json(path, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def test_collect_video_ids_and_channel_avatars(tmp_path):
    data_root = tmp_path / 'data'
    _write_json(data_root / 'picks.json', {'videos': [{'id': 'aAb7hSCtvGw'}, {'id': 'bad'}]})
    _write_json(data_root / 'podcast.json', {'videos': [{'id': '2hJkprFnzhY'}]})
    _write_json(
        data_root / 'topics.json',
        {'topics': [{'id': 'ai', 'video_ids': [f'vid0000000{i}' for i in range(10)]}]},
    )
    _write_json(data_root / 'hn_pool.json', {'videos': [{'id': 'poolVideo01'}]})
    _write_json(
        data_root / 'channels.json',
        {
            'channels': [
                {
                    'id': 'UCSHZKyawb77ixDdsGog4iWA',
                    'thumbnail': 'https://yt3.ggpht.com/ytc/abc=s240-c-k-c0x00ffffff-no-rj',
                },
                {'id': 'UCempty', 'thumbnail': ''},
            ]
        },
    )

    visible_ids = collect_video_ids(data_root, scope='visible', topic_top_n=3)
    assert visible_ids == sorted(['2hJkprFnzhY', 'aAb7hSCtvGw', 'vid00000000', 'vid00000001', 'vid00000002'])

    all_ids = collect_video_ids(data_root, scope='all', topic_top_n=3)
    assert 'poolVideo01' in all_ids

    avatars = collect_channel_avatars(data_root)
    assert avatars == {
        'UCSHZKyawb77ixDdsGog4iWA': 'https://yt3.ggpht.com/ytc/abc=s160-c-k-c0x00ffffff-no-rj'
    }


def test_cache_media_assets_skips_placeholder_and_is_incremental(tmp_path):
    data_root = tmp_path / 'src_data'
    media_root = tmp_path / 'public' / 'media'
    manifest_path = data_root / 'media_manifest.json'
    public_manifest_path = tmp_path / 'public' / 'media-manifest.json'

    _write_json(data_root / 'podcast.json', {'videos': [{'id': 'hQVTIJBZook'}, {'id': 'jVkLVRt6c1U'}]})
    _write_json(
        data_root / 'channels.json',
        {
            'channels': [
                {
                    'id': 'UCchan00001',
                    'thumbnail': 'https://yt3.ggpht.com/ytc/chan1=s240-c-k-c0x00ffffff-no-rj',
                },
                {
                    'id': 'UCbadimg002',
                    'thumbnail': 'https://yt3.ggpht.com/ytc/chan2=s240-c-k-c0x00ffffff-no-rj',
                },
            ]
        },
    )

    def handler(url):
        if 'hQVTIJBZook/hqdefault.jpg' in url:
            return _FakeResponse(200, _jpeg(120, 90))
        if 'hQVTIJBZook/mqdefault.jpg' in url:
            return _FakeResponse(200, _jpeg(320, 180))
        if 'jVkLVRt6c1U/hqdefault.jpg' in url:
            return _FakeResponse(200, _jpeg(480, 360))
        if 'chan1=s160' in url:
            return _FakeResponse(200, _jpeg(160, 160))
        if 'chan2=s160' in url:
            return _FakeResponse(200, b'<html>not an image</html>' * 20)
        return _FakeResponse(404, b'')

    session1 = _FakeSession(handler)
    summary1 = cache_media_assets(
        data_root=data_root,
        media_root=media_root,
        manifest_path=manifest_path,
        public_manifest_path=public_manifest_path,
        scope='visible',
        workers=1,
        session=session1,
    )
    assert summary1 == {
        'thumbs_total': 2,
        'thumbs_cached': 0,
        'thumbs_downloaded': 2,
        'thumbs_failed': 0,
        'avatars_total': 2,
        'avatars_cached': 0,
        'avatars_downloaded': 1,
        'avatars_failed': 1,
    }
    assert (media_root / 'thumbs' / 'hQVTIJBZook.jpg').is_file()
    assert (media_root / 'thumbs' / 'jVkLVRt6c1U.jpg').is_file()
    assert (media_root / 'avatars' / 'UCchan00001.jpg').is_file()
    assert not (media_root / 'avatars' / 'UCbadimg002.jpg').exists()

    manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    assert manifest['thumbs'] == {
        'hQVTIJBZook': '/media/thumbs/hQVTIJBZook.jpg',
        'jVkLVRt6c1U': '/media/thumbs/jVkLVRt6c1U.jpg',
    }
    assert manifest['avatars'] == {'UCchan00001': '/media/avatars/UCchan00001.jpg'}
    assert json.loads(public_manifest_path.read_text(encoding='utf-8')) == manifest

    session2 = _FakeSession(handler)
    summary2 = cache_media_assets(
        data_root=data_root,
        media_root=media_root,
        manifest_path=manifest_path,
        public_manifest_path=public_manifest_path,
        scope='visible',
        workers=1,
        session=session2,
    )
    assert summary2['thumbs_cached'] == 2
    assert summary2['thumbs_downloaded'] == 0
    assert summary2['avatars_cached'] == 1
    assert summary2['avatars_downloaded'] == 0
    assert [u for u in session2.urls if 'chan2' not in u] == []


def test_format_mjs_prefers_local_thumb_and_preserves_remote_fallback():
    subprocess.run(
        [
            'node',
            '--input-type=module',
            '-e',
            '''
import assert from 'node:assert/strict';
import { heroThumbFor, isLocalMediaUrl, thumbFor, thumbSrcset, thumbUrl } from './site/src/lib/format.mjs';

const id = '2hJkprFnzhY';
const local = `/media/thumbs/${id}.jpg`;

assert.equal(isLocalMediaUrl(local), true);
assert.equal(isLocalMediaUrl('https://i.ytimg.com/vi/x/hqdefault.jpg'), false);

assert.equal(thumbFor({ id, local_thumb: local, thumb: thumbUrl(id, 'maxresdefault'), thumb_verified: true }), local);
assert.equal(heroThumbFor({ id, local_thumb: local, thumb_verified: true }), local);
assert.equal(thumbSrcset({ id, local_thumb: local }), `${local} 480w`);
assert.equal(thumbSrcset({ id, thumbnail: local }), `${local} 480w`);

assert.equal(thumbFor({ id, thumb: thumbUrl(id, 'maxresdefault'), thumb_verified: true }), thumbUrl(id, 'hqdefault'));
assert.equal(heroThumbFor({ id, thumb: thumbUrl(id, 'maxresdefault'), thumb_verified: true }), thumbUrl(id, 'maxresdefault'));
assert.equal(
  thumbSrcset({ id }),
  `${thumbUrl(id, 'mqdefault')} 320w, ${thumbUrl(id, 'hqdefault')} 480w, ${thumbUrl(id, 'sddefault')} 640w`
);
''',
        ],
        cwd=ROOT,
        check=True,
    )
