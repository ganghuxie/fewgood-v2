# fewgood. 产品迭代总纲（PRD & 多窗口协作指南）

> 本文档是 `fewgood-v2` 迭代的单一事实来源（Single Source of Truth）。新开任何子窗口开工前，请先阅读本总纲及对应模块施工图 `docs/modules/<模块名>.md`，保持全站定位、视觉与验收标准一致。

---

## 1. 产品总定位与核心原则（已拍板：方案 A）

* **产品定位**：面向中文科技 / AI / 独立开发者人群的高信噪比全球深度长视频与播客策展站（`fewgood.io`）。
* **核心理念**：
  * **少而精、有边界感**：反算法无限刷屏，每天只看值得花时间的好内容。
  * **观看前决策辅助**：先看清为什么值得看、核心观点与时长，再决定投入时间播放。
  * **纯净、克制、诚实**：全站统一口径为**「零弹窗无信息流广告 · 只看值得花时间的好内容」**（不误导为拦截 YouTube 原片贴片广告）。
* **栏目收敛范围（方案 A）**：
  * 主导航与默认 `我的空间` 栏目收拢为：**`精选`** / **`AI前沿`** / **`社区推荐`** / **`视频播客`** / **`音频播客`**。
  * 已下线 `趋势`、`音乐` 及音频播客中的 `搞笑` / `生活` 泛娱乐类目（保留旧静态路由防止老链接 404，但不出现在主导航与精选混排中）。

---

## 2. 开发目录与协作红线（所有执行窗口必须遵守）

1. **唯一工作目录**：`d:\AI工作空间\02_产品开发\fewgood\fewgood-v2`
   * 严禁改动上级目录 `d:\AI工作空间\02_产品开发\fewgood\` 中的原有文档或原始仓库文件。
   * **执行阶段划分**：当前阶段（模块三 ～ 模块五）只改 `site/` 前端体验与页面结构；等前端全部打磨完毕后，阶段三（模块六）再统一重构 `ytrec/` 筛选算法与新内容源。
2. **视觉体系规范（沿用模块二成果）**：
   * 严格复用 `site/src/styles/editorial.css` 中定义的设计变量（暖纸色浅色 `#faf8f3`、暖黑深色 `#14130f`、浅绿三套主题与 `Noto Serif SC` 衬线层级），保持编辑刊物策展质感，绝不做回 YouTube 风格。
   * **选择器安全红线**：栏目标题规则必须使用直接子选择器（例如 `.myspace-column > h2`、`> h2`），防止误伤视频卡片内部的 `h2.video-title` 或搜索结果标题。
3. **构建与浏览器验收标准**：
   * 在 `d:\AI工作空间\02_产品开发\fewgood\fewgood-v2\site` 目录下，设置 `$env:ASTRO_TELEMETRY_DISABLED='1'` 运行 `npm.cmd run build`。
   * 本地预览地址：`http://127.0.0.1:4321/`（`astro preview`）。
   * **新模块首版验收**：必须用浏览器实际验收**桌面端 `1440×900`（浅色 / 深色 / 浅绿三态）** 及 **移动端 `390×844`**，确认无错位、无裂图、无截断异常后方可交差。
   * **二轮小微调验收**（如改文案、修单个样式或单个交互）：只需**定点复测修改点和受影响页面**，不必全站三态重走一遍。
4. **沟通方式约定**：
   * 产品负责人是非技术人员：讨论需求与方案时多用**选择题**帮其拍板；汇报成果时用大白话说明**「改了什么用户体验 + 去哪个网址/页面看什么」**，少堆砌底层代码术语。
5. **省 Token 与高效检索红线**：
   * **严禁扫描编译产物与无关大目录**：列文件或搜索时必须避开 `site/dist/`、`site/.astro/`、`node_modules/`、`screenshots/`，只检索 `site/src/`、`docs/`、`tests/` 或目标子目录。
   * **按需读取，不读大文件全量**：文档只读 `docs/prd.md` 与当前模块施工图 `docs/modules/mX-*.md`；查看 `site/src/data/*.json` 结构时用短脚本抽样统计，不要直接整文件读取。

---

## 3. 分模块路线图与当前进度

* [x] **模块一 · 体验止血与方案 A 定位收敛**
  * 已修复子路由劫持、播客封面裂图、频道头像缺失、详情页播放器黑块、搜索外跳与丢频道名、4 列网格对齐、三态深浅主题，完成去泛娱乐化收拢。
* [x] **模块二 · 视觉体系「去 YouTube 化」与策展质感升级**
  * 已建立 `editorial.css` 设计令牌与暖纸/暖墨配色，引入 `Noto Serif SC` 衬线层级与下划线导航，修复详情页看点时间戳重复/浮点秒数、搜索页与移动端卡片标题两行截断。
* [x] **模块三 · 首页信息架构重构**（详见 `docs/modules/m3-home-ia.md`）
  * 已拆分「本周精选」（固定 8 条 + 预计总时长）与「HN社区推荐」（固定 4 条 + 预计总时长）两大板块，彻底取消首页无限滚动并新增底部收尾区；默认落点改为「探索世界 · 精选首页」，顶栏左置「探索世界 | 我的空间」且全站跨页可切换、二级分类导航稳定不变形；升级「我的空间」正文工具条、每栏 4 条精简展示与增强管理弹窗。
* [x] **模块四 · 观看前决策层前置 & 详情页精读流**（详见 `docs/modules/m4-detail-flow.md`）
  * 已在封面右下角标出「实际时长 · 速看/深度/长谈」、底部信息行保留精简播放量（`万观看`）与跨年推荐跨度、收拢首页顶栏导语；详情页 `/v/[id]/` 升级为电脑端左右同步分栏（支持一键「收起/展开导读」切宽屏）、手机端播放器置顶兼顾首屏导读，并实现看点/简介章节自动目录、时间戳联动高亮回滚、社区观点折叠及英文原片中文字幕提示。
* [x] **模块五 · 留存与传播功能补齐**（详见 `docs/modules/m5-retention-share.md`）
  * 构建期自动生成 `/rss.xml` 与 `/community/rss.xml`（仅在页脚与关于页保留克制入口，并支持阅读器自动发现）；基于 `uqr` 升级「分享」弹窗为带 16:9 封面图的去导读策展推荐海报卡片（首屏即见、支持保存高清 PNG 与复制链接，外链受限自动退化为暖纸文字版）；在 `AuthMenu.astro` 登录弹窗补充极简多端同步说明。
* [x] **阶段三（模块 6A） · 选片评分算法升级与播客门槛优化**（详见 `docs/modules/m6a-scoring-podcast.md`）
  * 已完成 `ytrec/scoring.py` 贝叶斯小样本互动平滑、大厂官号降权（`0.65`，≥20 分钟深谈豁免至 `0.85`，精选非社区官号限 2 席）、中英文标题党分级扣分与技术缩写白名单；在 `ytrec/zh.py` 增补兼容旧缓存与无 Key 环境的 `shelf_life`（`evergreen`/`timely`）与 `one_line_takeaway`（≤28 字）；收紧视频播客至 ≥30 分钟、`罗永浩的十字路口` 科技商业主题门槛与防闲聊/简介密度检查，并在 `config/audio_podcasts.yaml` 停用已下线的搞笑/生活 13 档音频播客。
* [x] **阶段三（模块 6B） · 高信噪比新内容源接入与数据重跑**（详见 `docs/modules/m6b-sources.md`）
  * 已接入 `Lobste.rs` 公开 JSON 共识源与 10 个高校公开课精选频道（新增 7 个核验频道 + 补标 3 个既有频道，统一 `≥ 20 分钟` 门槛），统一对齐全部中文生成链路至 Gemini（含 Flash 模型自动回退），完成真实联网刷新入池（`ai` 24 / `editorial` 71 / `community` 44 / `picks` 10）、全站 13,036 页构建、内链 0 死链与桌面三态/移动端浏览器验收；技术周刊 RSS 与 B 站高投币源按拍板延后。
* [x] **音频播客 · 科技AI 分类扩容与单集轻量化质控**
  * 新增 `科技AI` 分类（排在音频分类首位）并接入 8 档核验节目：2 档直连官方 Fireside RSS（《硅谷101》271 期、《晚点聊 LateTalk》189 期），6 档因小宇宙 RSS 重定向 HTML 挑战而走公开页降级（《张小珺Jùn｜商业访谈录》15 期、《十字路口Crossing》15 期、《OnBoard!》3 期、《乱翻书》15 期、《硬地骇客》14 期、《代码之外 Beyond Code》15 期）；补齐日更资讯区隔（`daily_update` 排除出近期精选并加「日更资讯」标）、近期精选优先 `≥35 分钟`深度长谈以及 Shownotes 密集赞助/带货软广检测降权与「含赞助」标注，完成全量抓取（35 档启用节目共 7,896 期）、9,796 页构建与桌面三态/移动端浏览器验收。
* [x] **模块 6B 补充迭代 · 体验打磨、定时闭环与 Batch 2 频道扩充**（详见 `docs/modules/m6b-sources.md` 第 4 节）
  * 完成侧边栏顺序重构、移除头像稍后观看红点、我的空间/管理栏目接入「音频播客」，并全站上线「方案 A（双段胶囊：`速看 / 深度 / 长谈`）」时长档位角标（修复封面图 `z-index` 遮挡）；将 HN `weekly-topics` 非阻塞并入每日 `refresh()` 并在 `daily-refresh.yml` 补齐 `GEMINI_API_KEY`；在 `config/sources.yaml` 新增/双挂 A 组视频播客（扩至 23 档，离线即时汇入 `Hard Fork` 与 `The Knowledge Project` 至 18 条）与 B 组纪实/泛商业探索源（扩至 29 档），完成 76 项相关单测、9,793 页构建与三态浏览器验收。

---

## 4. 多窗口文档协作约定

1. **总纲保持精简**：`docs/prd.md` 只保留全局定位、红线与总进度（控制在 1～2 页内），不堆砌单个模块的细碎细节。
2. **滚动出施工图**：每个新模块开工前，先在主控窗口用 `/grill-me` + `/plan` 与负责人拍板，并将该模块详细方案与「人话验收清单」写入 `docs/modules/mX-<名称>.md`。
3. **完工即刻回写**：子窗口验收通过后，在本文件第 3 节对应模块打 `[x]`，并在第 5 节追加 1～2 行改动摘要与核心文件清单。

---

## 5. 已完成模块记录（简要索引）

* **模块一（止血与方案 A 收拢）**：调整导航、默认栏目与音频过滤，核心文件 `site/src/lib/brand.mjs`、`site/src/components/Header.astro`、`site/src/lib/myspace-schema.mjs`、`site/src/components/AudioPodcastIndex.astro`。
* **模块二（视觉与刊物质感升级）**：新增暖纸/暖墨设计令牌与看点清洗逻辑，核心文件 `site/src/styles/editorial.css`、`site/src/components/Layout.astro`、`site/src/components/AudioPodcastLayout.astro`、`site/src/pages/v/[id].astro`、`site/src/pages/search.astro`。
* **模块三（首页信息架构重构）**：实现首页「本周精选（8 条）+ HN社区推荐（4 条）」上下两段式限量排版与收尾区、顶栏「探索世界 | 我的空间」全站稳定切换，以及「我的空间」正文工具条与 4 条精简栏目；核心文件 `site/src/lib/home-sections.mjs`、`site/src/pages/[...path].astro`、`site/src/components/VideoPage.astro`、`site/src/components/Header.astro`、`site/src/scripts/myspace.js`、`site/src/styles/editorial.css`、`docs/modules/m3-home-ia.md`。
* **模块四（观看前决策层前置 & 详情页精读流）**：实现封面「实际时长 · 档位」、精简播放量与推荐跨度、首页清爽导语文案，以及 `/v/[id]/` 电脑左右同步分栏（含「收起/展开导读」宽屏切换）/手机播放器置顶精读流、简介章节自动目录、时间戳联动、长评论折叠与英文原片字幕指引；核心文件 `site/src/lib/detail-flow.mjs`、`site/src/scripts/detail-flow.js`、`site/src/lib/format.mjs`、`site/src/lib/myspace-card.mjs`、`site/src/components/VideoPage.astro`、`site/src/pages/v/[id].astro`、`site/src/styles/editorial.css`、`docs/modules/m4-detail-flow.md`。
* **模块五（留存与传播功能补齐）**：构建产出 `/rss.xml` 与 `/community/rss.xml` 并在页脚与关于页提供克制订阅入口、基于 `uqr` 升级 `/v/[id]/`「分享」弹窗为首屏可见的杂志风策展海报卡片（16:9 封面图 + 标题/频道/时长档位/HN 背书 + 二维码，支持高清 PNG 导出与防跨域兜底），以及在 `AuthMenu.astro` 补充极简跨设备同步提示并对齐三态视觉；核心文件 `site/src/lib/rss.mjs`、`site/src/pages/rss.xml.js`、`site/src/pages/community/rss.xml.js`、`site/src/lib/share-poster.mjs`、`site/src/scripts/share-modal.js`、`site/src/components/Layout.astro`、`site/src/pages/about.astro`、`site/src/pages/v/[id].astro`、`site/src/components/AuthMenu.astro`、`site/src/styles/editorial.css`、`docs/modules/m5-retention-share.md`。
* **模块 6A（选片评分升级与播客门槛优化）**：落地互动率贝叶斯平滑（`m=2000`）、大厂官号降权与长深谈豁免、分级中英文标题党扣分与技术词白名单、`zh.json` 决策字段 `shelf_life` 与 `one_line_takeaway`（向后兼容旧缓存与无 Key 场景），以及视频播客 30 分钟/主题/防闲聊/简介密度门槛与音频播客搞笑/生活停用收敛；核心文件 `ytrec/scoring.py`、`ytrec/core.py`、`ytrec/zh.py`、`ytrec/podcast_whitelist.py`、`ytrec/audio_podcast.py`、`ytrec/sources.py`、`config/sources.yaml`、`config/podcast_channels.yaml`、`config/audio_podcasts.yaml`、`docs/modules/m6a-scoring-podcast.md`。
* **模块 6B（高信噪比新内容源接入与数据重跑）**：接入 `Lobste.rs` 免登录公开 JSON 社区共识源（`domain/youtu.be.json`、`t/video.json`、`hottest.json`）并落地双轨去重合并（跨源 `1.3x` 加分 + 独立 `≥15` 赞与 `≥10` 分钟入池）、新增/补标 10 个 `≥20` 分钟高校公开课频道、将中文摘要链路（`config.yaml`、`zh.py`、`lobsters.py`）统一对齐 Gemini 并支持 Flash 模型自动适配、升级前端诚实来源标签（`社区推荐`、`HN + Lobste.rs 共识`、`Lobste.rs X 赞`、`高校公开课`、`Lobste.rs 原帖 ↗`），并完成真实联网刷新与三态/移动端验收；核心文件 `config/sources.yaml`、`config.yaml`、`ytrec/lobsters.py`、`ytrec/sources.py`、`ytrec/scoring.py`、`ytrec/zh.py`、`ytrec/core.py`、`ytrec/podcast_whitelist.py`、`ytrec/offline.py`、`ytrec/__main__.py`、`site/src/lib/source-badge.mjs`、`site/src/components/VideoPage.astro`、`site/src/lib/myspace-card.mjs`、`site/src/lib/detail-flow.mjs`、`site/src/pages/v/[id].astro`、`site/src/styles/editorial.css`、`tests/test_m6b_sources.py`、`tests/test_source_badge.mjs`、`docs/modules/m6b-sources.md`。
* **音频播客（科技AI 分类与单集质控）**：在分类首位新增 `科技AI` 并接入 8 档核验节目（2 档 Fireside 官方 RSS + 6 档小宇宙公开页降级），在 `ytrec/audio_podcast.py` 与前端组件落地 `≥35 分钟`深度优先、`daily_update` 日更区隔与密集赞助/带货软广识别降权/标注，并补齐浅绿主题适配；核心文件 `config/audio_podcasts.yaml`、`site/src/data/audio_podcast_catalog.json`、`ytrec/audio_podcast.py`、`site/src/lib/audio-podcast.mjs`、`site/src/components/AudioPodcastIndex.astro`、`site/src/components/AudioPodcastShowPage.astro`、`site/src/components/AudioPodcastEpisodePage.astro`、`site/src/components/AudioPodcastLayout.astro`、`tests/test_audio_podcast.py`、`tests/test_audio_index_layout.py`、`tests/test_audio_design_packager.py`、`tests/test_weekly_audio_picks.py`、`tests/test_audio_podcast_preview.py`。
* **模块 6B 补充迭代（体验打磨、定时闭环与 Batch 2 频道扩充）**：调整侧边栏与红点提示、将「音频播客」接入我的空间/管理栏目并全站上线「方案 A（双段胶囊：`速看 / 深度 / 长谈`）」时长角标；将 `weekly-topics` 并入每日 `refresh()` 并在 `daily-refresh.yml` 传递 `GEMINI_API_KEY`；在 `config/sources.yaml` 新增/双挂 18 条频道配置（视频播客扩至 23 档、探索精选扩至 29 档，并离线即时汇入 `Hard Fork` 与 `The Knowledge Project` 至 18 条）；核心文件 `config/sources.yaml`、`ytrec/__main__.py`、`.github/workflows/daily-refresh.yml`、`site/src/lib/detail-flow.mjs`、`site/src/styles/editorial.css`、`site/src/scripts/myspace.js`、`site/src/pages/myspace-audio.json.js`、`docs/modules/m6b-sources.md`。
