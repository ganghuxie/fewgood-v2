# 模块 6B 施工图：高信噪比新内容源接入（Lobste.rs 与高校公开课）

> 本模块对应总纲阶段三（模块六）第二部分，聚焦 `ytrec/`、`config/`、前端来源标签展示与自动化测试。按拍板节奏，本轮先交付接入代码、单测与 `--dry-run` 试抓验收报告，待负责人确认后再决定是否执行正式刷新与全站发布。

---

## 1. 核心目标与已拍板决策

1. **本轮接入范围（极简两件套）**
   * **必做项 1 · Lobste.rs 技术社区外链共识**：通过官方免登录公开 JSON 接口（`youtube.com` / `youtu.be` 域名聚合、`t/video` 与 `hottest`），提取工程师社区高信噪比推荐视频。
   * **必做项 2 · 高校公开课 / 研讨会精选频道**：在 `config/sources.yaml` 中为已有 `Stanford HAI`、`MIT CSAIL`、`Stanford GSB` 补标 `高校公开课`，并新增 **7 个**已核验频道（`Stanford Online`、`MIT OpenCourseWare`、`CMU Database Group`、`Carnegie Mellon University`、`Stanford`、`UC Television (UCTV)`、`Harvard CS50`），统一施加 `≥ 20 分钟（1200s）` 时长门槛防课程预告片刷屏。
   * **明确延后项**：技术周刊/独立博客 RSS 外链与 B 站高收藏投币比源本轮不接入（其中 B 站涉及风控签名、防盗链及非 11 位 ID 架构改造，留待后续专项评估）。

2. **归类方式与前端诚实来源标签**
   * **栏目归类**：不新增主导航，Lobste.rs 并入 `community`（社区推荐），高校公开课按频道归属并入 `ai` / `editorial`，并统一参与首页「精选」混排。
   * **前端诚实标签**：
     * 首页社区板块标题调整为「社区推荐」，副标题体现 Hacker News 与 Lobste.rs 等技术社区；
     * 同时命中 HN 与 Lobste.rs 的视频，卡片与详情页显示 **`HN + Lobste.rs 共识`**；
     * 仅来自 Lobste.rs 的视频显示 **`Lobste.rs X 赞`**（或 `Lobste.rs 推荐`），原帖摘录外链标为 `Lobste.rs 原帖 ↗`；
     * 高校公开课频道视频显示 **`高校公开课`** 标签；
     * 原有 HN 推荐视频保持 **`HN X 人推荐`** / **`社区精选`** 不变。

3. **双轨去重与准入规则**
   * **跨源合并去重**：与 HN 命中同一 11 位 YouTube ID 时原地合并、绝不重复建卡；写入 `community_sources: ['hn', 'lobsters']` 与 `community_source_count: 2`，自动触发 `ytrec/scoring.py` 的 **1.3 倍跨源共识加分**。
   * **独立入池门槛**：仅被 Lobste.rs 推荐、未达 HN 历史门槛的视频，需同时满足 `Lobste.rs 分值 ≥ 15`（或出现于 ≥ 2 条独立帖子）、时长 `≥ 10 分钟（600s）`、可正常播放、中英语言门控、非重度标题党与非品牌短宣发，方可进入 `community` 候选池（`recommenders` 诚实保持为 `0`）。

4. **API 成本硬刹车**
   * **YouTube Data API**：优先复用 `site/src/data/` 30 天本地缓存（命中 0 消耗）；新增缺失元数据请求单次硬上限 **`300` 配额点**（到达上限即安全截断并记录）。
   * **DeepSeek 中文摘要**：`zh.json` 已缓存视频绝不重跑；新片摘要调用沿用 `--cost-cap 2.0`（单次封顶 ¥2.00）且单次最多处理 **`30` 条**新片。

5. **验收节奏**
   * 本轮默认只执行 `--dry-run`（小范围试抓或离线样例验收），产出 `reports/m6b_dry_run.md` 报告，**不改写 `site/src/data/*.json` 与 `site/public/*.json` 线上数据快照**。

---

## 2. 核心改动文件清单

* `config/sources.yaml` & `ytrec/sources.py`：新增 `lobsters` 社区源配置（`domain/youtu.be.json`、`t/video.json`、`hottest.json`，已清理无效的 `domain/youtube.com.json`）、补标 3 个现有高校频道并新增 7 个高校公开课频道；透传 `source_group` / `source_badge` / `min_duration_seconds`。
* `config.yaml`、`ytrec/zh.py`、`ytrec/lobsters.py` & `ytrec/__main__.py`：新增 Lobste.rs 抓取、YouTube ID 提取、双轨合并去重、独立入池门控、YouTube `300` 配额点与中文摘要预算控制器及 `python -m ytrec ingest-sources`；全链路中文文案生成（含 `topic_provider`、`enrich_before_export` 与 `ingest-sources --run-zh`）统一对齐 Gemini（`GEMINI_API_KEY`）并支持可用的 Gemini Flash 模型自动回退与切换。
* `ytrec/scoring.py`、`ytrec/core.py`、`ytrec/podcast_whitelist.py`、`ytrec/offline.py`：支持 `lobsters_score` 外链评分映射、跨源 `×1.3` 加分、高校频道 `≥ 20 分钟` 门槛与 `高校公开课` 字段透传。
* `site/src/lib/source-badge.mjs`、`site/src/components/VideoPage.astro`、`site/src/lib/myspace-card.mjs`、`site/src/lib/detail-flow.mjs`、`site/src/pages/v/[id].astro`、`site/src/styles/editorial.css`：前端诚实来源标签与社区观点来源展示。
* `tests/test_m6b_sources.py`、`tests/test_source_badge.mjs`、`tests/fixtures/m6b_lobsters_sample.json`、`reports/m6b_dry_run.md`、`reports/m6b_live_run.md`：单测与试抓/正式刷新报告。

---

## 3. 人话验收清单

- [x] **双源不重复且自动加分**：同一视频既被 HN 又被 Lobste.rs 推荐时只出现一条记录，并触发 1.3 倍跨源加分（离线及单测验证通过）。
- [x] **Lobste.rs 独立优质长片可入池**：高赞长视频（≥10 分钟、≥15 赞）共 6 条正式进入「社区推荐」候选，短视频、低赞水帖、非目标语言与缺失元数据被门控拦截。
- [x] **高校公开课专注长谈/正课**：10 个高校频道配置有效（AI 24 条、editorial 71 条中多条新高校长谈入池），卡片和详情页诚实显示「高校公开课」。
- [x] **预算与 Gemini 链路对齐生效**：YouTube 复用本地缓存，单次新源补齐仅耗 1 配额点（全轮 `ai_feed` + 新源共 31 / 8000），`topic_provider` / `enrich_before_export` / `ingest-sources --run-zh` 全量对齐 Gemini 且在 `gemini-3.5-flash` 限流时自动切换至 `gemini-3.5-flash-lite` 零中断完成新片中文标题、导读与一句话收获生成。
- [x] **整站构建与三态浏览器验收通过**：`npm.cmd run build` 生成 13,036 页、0 死链；桌面 `1440×900`（浅色/深色/浅绿三态）与移动端 `390×844` 均 0 横向溢出，文案与来源标签显示完整清晰。

---

## 4. 模块 6B 补充迭代（2026-11-28：体验打磨、定时闭环与第二批频道扩充）

> 本节汇总模块 6B 落地后的全部补充调整、定时链路补齐与 Batch 2 频道扩充，方便后续新窗口直接对齐现状。

### 4.1 前端体验微调与「方案 A」时长档位角标
* **侧边栏顺序调整**（`site/src/components/Sidebar.astro`、`site/src/styles/editorial.css`）：菜单顺序重排为 `收藏 / 历史 → 添加到桌面 / 外观主题 → 分割线 → 已关注 + 关注频道列表`，`已关注` 不再被设置项隔开。
* **顶栏红点去重**（`site/src/components/AuthMenu.astro`、`tests/test_t312u.py`）：移除用户头像上的 `data-library-count="watchLater"`，稍后观看未读计数仅在顶栏时钟图标处显示。
* **「我的空间 / 管理栏目」接入音频播客**（`site/src/lib/brand.mjs`、`site/src/pages/myspace-audio.json.js`、`site/src/scripts/myspace.js`、`site/src/styles/editorial.css`、`tests/test_myspace_schema.mjs`）：新增静态接口 `/myspace-audio.json`（12 条近期精选），「管理栏目」下拉支持添加 `音频播客`，并在我的空间渲染每栏 4 张播客卡片直达 `/audio-podcast/`。
* **全站封面「方案 A」时长档位胶囊上线**（`site/src/lib/detail-flow.mjs`、`site/src/lib/format.mjs`、`site/src/styles/editorial.css`、`site/src/components/VideoPage.astro`、`site/src/lib/myspace-card.mjs`、`site/src/pages/search.astro`、`site/src/components/LibraryPage.astro`、`site/src/components/LibraryTabs.astro`、`site/src/pages/following.astro`、`site/src/pages/v/[id].astro`、`tests/test_detail_flow.mjs`）：
  * 将 `.duration, .sr-duration` 提升至 `z-index: 2`，修复此前被 `.thumbnail img`（`z-index: 1`）遮挡导致右下角时长消失的问题；
  * 统一渲染**黑底时长 + 彩色档位**双段胶囊：绿色 `#2e7d57` **速看**（`<20m`）、暖琥珀 `#b4691e` **深度**（`20–60m`）、靛青 `#4c4a8a` **长谈**（`≥60m`），详情页「观看前导读」`.reading-pill-duration` 同步同款样式；
  * 保持 `class="duration"` 与 `aria-label="<clock> · <tier>"` 契约，并对外层公共 helper（`durationTierKey`、`durationBadgeParts`、`renderDurationBadgeHtml`）集中维护、全站复用。

### 4.2 定时增量刷新与密钥闭环
* **HN 细分主题并入每日自动刷新**（`ytrec/__main__.py`）：新增非阻塞 `refresh_weekly_topics(config)` 并挂载在 `refresh()` 中（位于 `lobsters.ingest_sources` 之后、`rebuild_offline()` 之前；Algolia 异常仅打告警不中断主流程），同步将 `config/topics.yaml` 纳入自动提交清单；不新增额外 cron，满足单 cron 契约。
* **补齐 LLM 翻译密钥传递**（`.github/workflows/daily-refresh.yml`、`tests/test_p3_sources.py`）：在 `Full refresh` 步骤 `env:` 中补齐 `GEMINI_API_KEY: ${{ secrets.GEMINI_API_KEY }}` 与可选 `DEEPSEEK_API_KEY: ${{ secrets.DEEPSEEK_API_KEY }}`。

### 4.3 第二批频道扩充（Batch 2，写入 `config/sources.yaml`）
* **扩充后各主题活跃频道容量**：`ai` `48`、`podcast` **`23`**（原 12）、`editorial` **`29`**（原 22）、`music` `6`、`community` `2`。
* **A 组 · 视频播客扩充（+2 站内双挂 + 9 新增核验 = +11）**：
  * **站内双挂（保留原 `notes` 字段）**：`knowledge-project`（`@tkppodcast`）、`hard-fork`（`@hardfork`）；已通过 `ytrec.offline.rebuild_offline()` 将 `editorial.json` 中 5 条已有真实 `≥30m` 单集即时汇入 `site/src/data/podcast.json`（扩充至 18 条，并在 `editorial.json` 自动去重）。
  * **新增 9 档核验活跃频道（均经 YouTube RSS HTTP 200 核验）**：`diary-of-a-ceo`（`@TheDiaryOfACEO`）、`my-first-million`（`@MyFirstMillionPod`）、`all-in-podcast`（`@allin`）、`bg2-pod`（`@Bg2Pod`）、`huberman-lab`（`@hubermanlab`）、`tim-ferriss`（`@timferriss`）、`crossing-koji`（`十字路口 Crossing`，`@kojiyang`）、`shengfm`（`声动活泼`，`@shengfm`）、`thirteen-talks`（`十三邀 Thirteen Talks`，`@THIRTEENTALKS`）。
  * **如实跳过**：`OnBoard!` 暂无独立活跃 YouTube 官方主频道，维持仅接入「音频播客」。
* **B 组 · 探索池（`editorial`）纪实与通俗商业科普（+7 新增核验）**：
  * `johnny-harris`（`≥10m`）、`coldfusion`（`≥10m`）、`wendover-productions`（`≥10m`）、`vox`（`≥8m`）、`asianometry`（`≥10m`）、`xiao-lin-shuo`（`小Lin说`，`@xiao_lin_shuo`，`≥10m`）、`mediastorm`（`影视飓风 Mediastorm`，`@mediastorm6801`，`≥20m` 过滤短评测）。

### 4.4 新窗口交接红线与上线待办
* **配置文件红线**：后续扩充频道一律只修改 `config/sources.yaml`，**严禁修改 `config/podcast_channels.yaml`**（`tests/test_p3_sources.py` 校验 59 条历史基线）；仅 `Lex Fridman` 允许同时拥有 `ai` 与 `podcast` 标签；保持 `.github/workflows/daily-refresh.yml` 与 `weekly-audio-picks.yml` 各仅 1 条 cron。
* **待办（负责人侧）**：将最新改动推送到 GitHub `master` 后，在仓库 **Settings → Secrets and variables → Actions** 中添加 `GEMINI_API_KEY`，再手动跑一次 **Actions → Daily data refresh (`full`)**，即可全量拉入 16 个全新接入频道的最新视频并自动生成中文标题与导读。
* **最新验收状态**：`node tests/test_detail_flow.mjs` 及 `pytest tests/test_p3_sources.py tests/test_m6b_sources.py tests/test_podcast_whitelist.py tests/test_p0.py tests/test_zh.py -q`（76 项）全部通过；`npm.cmd run build` 生成 9,793 页；桌面 `1440×900`（浅色/深色/浅绿三态）与移动端 `390×844` 浏览器实测 `podcast`（18 卡）与全站「方案 A」时长角标均正常显示、0 重叠、0 横向溢出。
