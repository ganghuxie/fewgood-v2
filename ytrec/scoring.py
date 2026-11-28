"""V1 scoring for 今日精选 candidate ranking.

The formula is intentionally separate from feed ordering. Callers collect the
Stage 1 pool first, then use these helpers to rank candidates within each
column (community / AI / podcast).
"""
import math
import re
from datetime import datetime, timezone
from pathlib import Path
from statistics import median

from .sources import load_sources


UTC = timezone.utc
RECENT_DAYS = 7
FRESHNESS_MAX_DAYS = 30
MIN_DURATION_SECONDS = 8 * 60
LONG_DURATION_SECONDS = 20 * 60

TIER_MULTIPLIERS = {1: 0.65, 2: 1.2, 3: 1.0, 4: 1.3}
DEEP_OFFICIAL_TIER_MULTIPLIER = 0.85
OFFICIAL_BRAND_CLIP_MULTIPLIER = 0.75
FREQUENCY_MULTIPLIERS = {0: 1.0, 1: 0.5, 2: 0.2}

ENGAGEMENT_PRIOR_VIEWS = 2000.0
ENGAGEMENT_PRIOR_RATE = 0.015
ENGAGEMENT_TARGET_RATE = 0.05

CLICKBAIT_MILD_MULTIPLIER = 0.82
CLICKBAIT_HEAVY_MULTIPLIER = 0.55

_PROJECT_ROOT = Path(__file__).resolve().parents[1]
_DEFAULT_SOURCES = _PROJECT_ROOT / 'config' / 'sources.yaml'

_TECH_ACRONYMS = frozenset({
    'AI', 'ML', 'DL', 'LLM', 'LLMS', 'GPT', 'AGI', 'ASI', 'RAG', 'GPU', 'GPUS',
    'CPU', 'CPUS', 'TPU', 'NPU', 'CUDA', 'API', 'APIS', 'SDK', 'CLI', 'SQL',
    'NOSQL', 'HTML', 'CSS', 'JS', 'TS', 'HTTP', 'HTTPS', 'TCP', 'UDP', 'IP',
    'DNS', 'SSH', 'TLS', 'SSL', 'OS', 'VM', 'KV', 'MCP', 'RLHF', 'SFT', 'MOE',
    'LORA', 'CNN', 'RNN', 'GAN', 'VAE', 'NLP', 'CV', 'ROS', 'FPGA', 'ASIC',
    'ARM', 'RISC', 'SIMD', 'LLVM', 'WASM', 'JSON', 'YAML', 'XML', 'AWS', 'GCP',
    'CI', 'CD', 'SRE', 'UI', 'UX', 'AR', 'VR', 'XR', 'MIT', 'CMU', 'ICLR',
    'ICML', 'CVPR', 'USENIX', 'TED', 'YC', 'VC', 'CEO', 'CTO', 'IPO', 'SAAS',
    'B2B', 'QA', 'FP8', 'FP16', 'BF16', 'INT4', 'INT8', 'VLLM', 'GGUF', 'ONNX',
    'PYTORCH', 'TRITON', 'UNIX', 'POSIX', 'UTF', 'ASCII', 'IEEE', 'NASA', 'CERN',
    'DARPA', 'UCL', 'UCTV', 'GSB', 'HAI', 'HBR', 'NPR', 'PBS', 'BBC', 'KEXP',
    'CSAIL',
})

_LEGIT_METRIC_RE = re.compile(
    r'\b\d+(?:\.\d+)?x\s+(?:faster|slower|smaller|cheaper|less|speedup|throughput|'
    r'latency|memory|efficient|reduction)\b|'
    r'\b\d+(?:\.\d+)?%\s+(?:faster|slower|smaller|cheaper|less|reduction|improvement|accuracy)\b',
    re.IGNORECASE,
)

_CLICKBAIT_HEAVY_RE = re.compile(
    r"你绝对想不到|震惊|不敢相信|全网疯传|彻底炸裂|炸裂全网|彻底变天|一夜变天|"
    r"全完了|彻底完了|毁灭级|吊打一切|颠覆认知|"
    r"\bshocking\b|you\s*(?:won['’]?t|will\s+not)\s+believe|"
    r"this\s+changes\s+everything|everything\s+(?:just\s+)?changed|"
    r"mind[\s-]?blown|game[\s-]?changer|it['’]?s\s+over\s+for|"
    r"\bis\s+dead\b|destroys\s+(?:everything|all|the\s+competition)|"
    r"broke\s+the\s+internet|the\s+end\s+of\s+(?:coding|programming|software)",
    re.IGNORECASE,
)
_CLICKBAIT_MILD_RE = re.compile(
    r"必看|千万别|再不用就晚了|彻底淘汰|太恐怖了|太逆天了|逆天了|杀疯了|王炸|"
    r"\b(?:insane|insanely|unbelievable|mindblowing|rip\s+[A-Za-z0-9]+)\b|"
    r"\b(?:stop\s+using|don['’]?t\s+use|you\s+need\s+to\s+(?:watch|know|see)|"
    r"nobody\s+is\s+talking\s+about)\b",
    re.IGNORECASE,
)
_CLICKBAIT_EXAGGERATED_NUM_RE = re.compile(
    r"\b(?:100x|1000x|10,?000x|10x\s+(?:your|developer|engineer|income|productivity))\b|"
    r"\$\d{3,}[kKmM]?\s*(?:/|\bper\b)\s*(?:day|week|month)",
    re.IGNORECASE,
)
_CLICKBAIT_PUNCT_RE = re.compile(r'[!！]{2,}|[?？]{2,}|!\?|\?!')
_EMOJI_RE = re.compile('[\U0001F300-\U0001FAFF\u2600-\u27BF]')
_TIMESTAMP_LINE_RE = re.compile(
    r'^\s*(?:\d{1,2}:)?\d{1,2}:\d{2}(?:\s|$)', re.MULTILINE,
)
_GENERIC_SOURCE_LABELS = frozenset({
    'community', 'videos', 'ai', 'podcast', 'editorial', 'music', 'picks',
})


class ScoreResult(float):
    """A numeric final score with its component parts available for reports."""

    def __new__(cls, final, parts, *, excluded=False):
        value = float(final)
        result = super().__new__(cls, value)
        result.final = value
        result.parts = dict(parts)
        result.excluded = bool(excluded)
        return result

    def __getitem__(self, key):
        if key in ('score', 'final'):
            return self.final
        if key in ('score_parts', 'parts'):
            return self.parts
        if key == 'excluded':
            return self.excluded
        return self.parts[key]

    @property
    def score(self):
        return self.final

    @property
    def score_parts(self):
        return self.parts

    def get(self, key, default=None):
        try:
            return self[key]
        except KeyError:
            return default


def _as_number(value):
    if isinstance(value, bool):
        return float(value)
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _as_int(value, default=0):
    number = _as_number(value)
    return default if number is None else int(number)


def _now_utc(value=None):
    value = value or datetime.now(UTC)
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def _published_at(value):
    raw = value.get('published_at') if isinstance(value, dict) else value
    if not raw:
        return None
    try:
        parsed = datetime.fromisoformat(str(raw).replace('Z', '+00:00'))
    except (TypeError, ValueError):
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC)


def _age_days(video, now=None):
    published = _published_at(video)
    if published is None:
        return None
    return (_now_utc(now) - published).total_seconds() / 86400


def load_source_rows(sources=None):
    """Normalize a sources argument into rows suitable for tier matching.

    ``None`` loads the repo's ``config/sources.yaml``. A path loads that file,
    a payload with a ``sources`` key is unwrapped, and mappings of channel id
    to tier are also accepted for tests and small callers.
    """
    if sources is None:
        return load_sources(_DEFAULT_SOURCES)
    if isinstance(sources, (str, Path)):
        return load_sources(sources)
    if isinstance(sources, dict):
        if 'sources' in sources:
            rows = sources.get('sources') or []
        else:
            rows = []
            for external_id, value in sources.items():
                row = dict(value) if isinstance(value, dict) else {'tier': value}
                row.setdefault('external_id', external_id)
                rows.append(row)
        return rows
    return list(sources)


def _source_tier(video, sources=None):
    channel_id = str(video.get('channel_id') or '')
    channel_name = str(video.get('channel') or '').strip().lower()
    for row in load_source_rows(sources):
        if not isinstance(row, dict):
            continue
        external_id = str(row.get('external_id') or row.get('youtube_channel_id') or '')
        if channel_id and external_id == channel_id:
            tier = _as_int(row.get('tier'), 3)
            return tier if tier in TIER_MULTIPLIERS else 3
        if not channel_id and channel_name:
            names = {
                str(row.get('display_name') or '').strip().lower(),
                str(row.get('handle') or '').strip().lower(),
                str(row.get('id') or '').strip().lower(),
            }
            if channel_name in names - {''}:
                tier = _as_int(row.get('tier'), 3)
                return tier if tier in TIER_MULTIPLIERS else 3
    return 3


def _clean_source_name(value):
    if isinstance(value, dict):
        value = value.get('id') or value.get('source') or value.get('name')
    name = str(value or '').strip().lower()
    if not name or name in _GENERIC_SOURCE_LABELS:
        return None
    if name.startswith(('search:', 'channel_uploads:', 'existing:')):
        return None
    return name


def independent_community_source_count(video):
    """Return the number of distinct community sources attached to a video."""
    for key in ('community_source_count', 'independent_source_count'):
        if video.get(key) is not None:
            return max(0, _as_int(video.get(key)))
    for key in ('community_sources', 'independent_sources', 'source_hits'):
        value = video.get(key)
        if isinstance(value, bool):
            names = {_clean_source_name(value)}
        elif isinstance(value, int):
            return max(0, value)
        elif isinstance(value, dict):
            names = {_clean_source_name(item) for item in value}
        elif isinstance(value, (list, tuple, set)):
            names = {_clean_source_name(item) for item in value}
        elif value is None:
            continue
        else:
            names = {_clean_source_name(value)}
        return len(names - {None})
    value = video.get('sources')
    if isinstance(value, dict):
        value = list(value)
    if isinstance(value, (list, tuple, set)):
        return len({_clean_source_name(item) for item in value} - {None})
    return 0


def has_chapters_from_description(description):
    """Return True when a description contains at least two timestamp lines."""
    return len(_TIMESTAMP_LINE_RE.findall(str(description or ''))) >= 2


def has_chapters(video):
    flag = video.get('has_chapters')
    if flag is not None:
        return bool(flag)
    chapters = video.get('chapters')
    if isinstance(chapters, bool):
        return chapters
    if isinstance(chapters, (list, tuple, set)):
        return len(chapters) >= 2
    if chapters is not None:
        return _as_int(chapters) > 0
    description = video.get('description') or video.get('description_snippet') or ''
    return has_chapters_from_description(description)


def has_captions(video):
    for key in ('has_captions', 'captions'):
        if video.get(key) is not None:
            return bool(video.get(key))
    caption = video.get('caption')
    if caption is None:
        return False
    if isinstance(caption, bool):
        return caption
    return str(caption).strip().lower() == 'true'


def clickbait_assessment(title):
    """Return ``(severity, multiplier, reasons)`` for a video title.

    Severity is 0 (clean, 1.0), 1 (mild clickbait, 0.82), or >=2 (heavy, 0.55).
    Common uppercase technical acronyms (LLM, GPU, CUDA, SQL, API, ...) and
    legitimate performance numbers (e.g. ``10x faster``) are exempted.
    """
    text = str(title or '').strip()
    if not text:
        return 0, 1.0, []
    severity = 0
    reasons = []
    if _CLICKBAIT_HEAVY_RE.search(text):
        severity += 2
        reasons.append('heavy_phrase')
    if _CLICKBAIT_MILD_RE.search(text):
        severity += 1
        reasons.append('mild_phrase')
    cleaned_for_nums = _LEGIT_METRIC_RE.sub(' ', text)
    if _CLICKBAIT_EXAGGERATED_NUM_RE.search(cleaned_for_nums):
        severity += 1
        reasons.append('exaggerated_number')

    tokens = [
        token for token in re.findall(r'[A-Za-z0-9]+', text)
        if not (token.isupper() and token in _TECH_ACRONYMS)
    ]
    letters = [ch for token in tokens for ch in token if ch.isalpha()]
    caps_tokens = [token for token in tokens if token.isalpha() and token.isupper()]
    caps_words = [token for token in caps_tokens if len(token) >= 4]
    if len(letters) >= 15 and len(caps_tokens) >= 4:
        upper_ratio = sum(ch.isupper() for ch in letters) / len(letters)
        if upper_ratio > 0.80:
            severity += 2
            reasons.append('all_caps')
        elif upper_ratio > 0.60:
            severity += 1
            reasons.append('mostly_caps')
    elif len(caps_words) >= 3:
        severity += 1
        reasons.append('caps_words')

    if _CLICKBAIT_PUNCT_RE.search(text):
        severity += 1
        reasons.append('excessive_punct')
    if len(_EMOJI_RE.findall(text)) >= 3:
        severity += 1
        reasons.append('excessive_emoji')

    if severity >= 2:
        return severity, CLICKBAIT_HEAVY_MULTIPLIER, reasons
    if severity == 1:
        return severity, CLICKBAIT_MILD_MULTIPLIER, reasons
    return 0, 1.0, []


def is_clickbait_title(title):
    """Return True when a title triggers the clickbait assessment."""
    severity, _multiplier, _reasons = clickbait_assessment(title)
    return severity > 0


def channel_median_views(videos, now=None):
    """Median views per channel among unique videos published in the last 30 days."""
    reference = _now_utc(now)
    by_channel = {}
    seen = set()
    for video in videos:
        video_id = str(video.get('id') or '')
        if video_id and video_id in seen:
            continue
        channel_id = str(video.get('channel_id') or '')
        if not channel_id:
            continue
        published = _published_at(video)
        if published is None:
            continue
        if (reference - published).total_seconds() > FRESHNESS_MAX_DAYS * 86400:
            continue
        views = _as_number(video.get('view_count'))
        if views is None:
            continue
        if video_id:
            seen.add(video_id)
        by_channel.setdefault(channel_id, []).append(views)
    return {channel_id: median(values) for channel_id, values in by_channel.items() if values}


def _external_score(video):
    recommenders = video.get('recommenders')
    if recommenders is None:
        recommenders = video.get('hn_score')
    recommenders = max(0, _as_int(recommenders))
    if not recommenders:
        lobsters_score = max(0, _as_int(video.get('lobsters_score')))
        if not lobsters_score:
            return 0.0
        recommenders = lobsters_score * 3
    score = min(1.0, math.log10(1 + recommenders) / math.log10(1 + 300))
    if independent_community_source_count(video) >= 2:
        score = min(1.0, score * 1.3)
    return score


def _relative_score(video, channel_median):
    views = _as_number(video.get('view_count'))
    if views is None or views < 0:
        return 0.0, 1.0
    median_views = _as_number(channel_median)
    ratio = 1.0 if median_views is None or median_views <= 0 else views / median_views
    return min(1.0, math.log10(max(1.0, ratio)) / 1.0), ratio


def _engagement_details(video):
    """Return ``(smoothed_score, raw_score, confidence)`` using Bayesian smoothing."""
    views = _as_number(video.get('view_count'))
    if views is None or views <= 0:
        return 0.0, 0.0, 0.0
    likes = max(0.0, _as_number(video.get('like_count')) or 0.0)
    comments = max(0.0, _as_number(video.get('comment_count')) or 0.0)
    interactions = likes + 2.0 * comments
    raw_rate = interactions / views
    smoothed_rate = (
        (interactions + ENGAGEMENT_PRIOR_VIEWS * ENGAGEMENT_PRIOR_RATE)
        / (views + ENGAGEMENT_PRIOR_VIEWS)
    )
    return (
        min(1.0, smoothed_rate / ENGAGEMENT_TARGET_RATE),
        min(1.0, raw_rate / ENGAGEMENT_TARGET_RATE),
        views / (views + ENGAGEMENT_PRIOR_VIEWS),
    )


def _engagement_score(video):
    smoothed, _raw, _confidence = _engagement_details(video)
    return smoothed


def is_deep_official_content(video):
    """True for substantive >=20m official talks with chapters or community backing."""
    from .core import ai_title_promo_blocked

    duration_seconds = _as_int(video.get('duration_seconds'))
    if duration_seconds < LONG_DURATION_SECONDS:
        return False
    if ai_title_promo_blocked(video):
        return False
    recommenders = _as_int(video.get('recommenders') if video.get('recommenders') is not None else video.get('hn_score'))
    return has_chapters(video) or independent_community_source_count(video) >= 1 or recommenders >= 30


def _structure_score(video):
    from .core import is_official_brand_clip

    duration_seconds = _as_int(video.get('duration_seconds'))
    score = 0.0
    if duration_seconds >= MIN_DURATION_SECONDS:
        score += 0.30
    if duration_seconds >= LONG_DURATION_SECONDS:
        score += 0.10
    if has_chapters(video):
        score += 0.15
    if has_captions(video):
        score += 0.10
    if not is_clickbait_title(video.get('title')):
        score += 0.20
    if not is_official_brand_clip(video):
        score += 0.15
    return min(1.0, score)


def _freshness_multiplier(video, section, now=None):
    if section == 'community':
        return 1.0, None, False
    age_days = _age_days(video, now=now)
    if age_days is None or age_days > FRESHNESS_MAX_DAYS:
        return 0.7, age_days, True
    if age_days <= RECENT_DAYS:
        return 1.0, age_days, False
    return 0.7, age_days, False


def score_video(video, *, channel_median_views=None, already_picked_from_channel=0,
                now=None, sources=None, section=None):
    """Score one 今日精选 candidate with the 6A formula.

    ``section`` is the source column (community / ai / podcast / editorial).
    It defaults to the record's ``source`` or ``feed`` field. Community videos
    always receive tier 4 and never age-decay. ``already_picked_from_channel``
    is the number accepted into the current 今日精选 list so far.
    """
    from .core import is_official_brand_clip

    video = video or {}
    section = section or video.get('source') or video.get('feed')
    recommenders = video.get('recommenders')
    if recommenders is None:
        recommenders = video.get('hn_score')
    community = section in ('community', 'videos') or (
        not section and (_as_int(recommenders) > 0
                         or independent_community_source_count(video) > 0)
    )
    if community and section in (None, 'videos'):
        section = 'community'

    s_ext = _external_score(video)
    s_rel, ratio = _relative_score(video, channel_median_views)
    s_eng, s_eng_raw, eng_confidence = _engagement_details(video)
    s_str = _structure_score(video)
    raw = 0.40 * s_ext + 0.25 * s_rel + 0.20 * s_eng + 0.15 * s_str

    tier = 4 if community else _source_tier(video, sources)
    official_brand = is_official_brand_clip(video)
    deep_official = is_deep_official_content(video) if (tier == 1 or official_brand) else False
    if tier == 1 and deep_official:
        c_tier = DEEP_OFFICIAL_TIER_MULTIPLIER
    else:
        c_tier = TIER_MULTIPLIERS.get(tier, 1.0)
    c_official = (
        OFFICIAL_BRAND_CLIP_MULTIPLIER
        if (tier not in (1, 4) and official_brand and not deep_official)
        else 1.0
    )
    cb_severity, c_clickbait, cb_reasons = clickbait_assessment(video.get('title'))

    picked_count = max(0, _as_int(already_picked_from_channel))
    frequency_excluded = picked_count >= 3
    c_freq = 0.0 if frequency_excluded else FREQUENCY_MULTIPLIERS.get(picked_count, 0.2)
    c_fresh, age_days, freshness_excluded = _freshness_multiplier(video, section, now=now)
    excluded = frequency_excluded or freshness_excluded
    final = 0.0 if excluded else min(1.0, raw * c_tier * c_official * c_clickbait * c_freq * c_fresh)

    parts = {
        's_ext': s_ext,
        's_rel': s_rel,
        's_eng': s_eng,
        's_eng_raw': s_eng_raw,
        'eng_confidence': eng_confidence,
        's_str': s_str,
        'raw': raw,
        'c_tier': c_tier,
        'c_official': c_official,
        'official_brand': official_brand,
        'deep_official': deep_official,
        'c_clickbait': c_clickbait,
        'clickbait_severity': cb_severity,
        'clickbait_reasons': cb_reasons,
        'c_freq': c_freq,
        'c_fresh': c_fresh,
        'tier': tier,
        'ratio': ratio,
        'age_days': age_days,
        'community_sources': independent_community_source_count(video),
        'has_chapters': has_chapters(video),
        'has_captions': has_captions(video),
        'clickbait': cb_severity > 0,
    }
    return ScoreResult(final, parts, excluded=excluded)
